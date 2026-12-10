//! Windows ConPTY pseudo-terminal backend for Matter.
//!
//! # Security Model
//! Terminal sessions execute interactive shells with the **permissions of the current
//! Windows user**. They are **NOT** sandboxed.
//! - Sessions are never auto-started on workspace open; the user must explicitly initiate them.
//! - Only curated shell identifiers (`auto`, `pwsh`, `powershell`, `cmd`) from an explicit
//!   backend allowlist can be spawned (never arbitrary frontend executables or command strings).
//! - Workspace working directories are validated through `AuthorizedPaths` before spawning.
//! - Session IDs are server-generated and every write/resize/kill targets only that session.
//! - On Windows, each spawned shell process tree is assigned to a Job Object configured with
//!   `JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE` so closing a tab or exiting Matter leaves no orphans.

use std::collections::HashMap;
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{mpsc, Arc, Mutex};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

use portable_pty::{native_pty_system, ChildKiller, CommandBuilder, MasterPty, PtySize};
use serde::Serialize;
use tauri::{AppHandle, Emitter, State};

use crate::security::AuthorizedPaths;

const MIN_COLS: u16 = 20;
const MAX_COLS: u16 = 500;
const MIN_ROWS: u16 = 5;
const MAX_ROWS: u16 = 200;
const MAX_SESSIONS: usize = 12;
const MAX_WRITE_BYTES: usize = 1_048_576;
const READ_CHUNK_SIZE: usize = 4_096;
const COALESCE_WINDOW: Duration = Duration::from_millis(12);
const COALESCE_MAX_BYTES: usize = 16_384;
const OUTPUT_QUEUE_CAPACITY: usize = 128;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ShellPreference {
    Auto,
    Pwsh,
    PowerShell,
    Cmd,
}

impl ShellPreference {
    pub fn parse(raw: Option<&str>) -> Result<Self, String> {
        match raw.map(str::trim).filter(|s| !s.is_empty()) {
            None | Some("auto") => Ok(Self::Auto),
            Some("pwsh") => Ok(Self::Pwsh),
            Some("powershell") => Ok(Self::PowerShell),
            Some("cmd") => Ok(Self::Cmd),
            Some(other) => Err(format!(
                "Unsupported shell identifier '{other}'. Allowed shells: auto, pwsh, powershell, cmd"
            )),
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ShellInfoDto {
    pub id: String,
    pub label: String,
    pub executable: String,
    pub available: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TerminalSessionDto {
    pub session_id: String,
    pub shell_id: String,
    pub shell_name: String,
    pub cwd: String,
    pub cols: u16,
    pub rows: u16,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TerminalOutputPayload {
    pub session_id: String,
    pub data: String,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TerminalExitPayload {
    pub session_id: String,
    pub exit_code: Option<i32>,
    pub error: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ResolvedShell {
    pub id: String,
    pub label: String,
    pub executable: PathBuf,
    pub args: Vec<&'static str>,
}

pub trait TerminalSink: Send + Sync + 'static {
    fn on_output(&self, session_id: String, data: String);
    fn on_exit(&self, session_id: String, exit_code: Option<i32>, error: Option<String>);
}

struct TauriTerminalSink {
    app: AppHandle,
}

impl TerminalSink for TauriTerminalSink {
    fn on_output(&self, session_id: String, data: String) {
        let _ = self.app.emit(
            "matter://terminal-output",
            TerminalOutputPayload { session_id, data },
        );
    }

    fn on_exit(&self, session_id: String, exit_code: Option<i32>, error: Option<String>) {
        let _ = self.app.emit(
            "matter://terminal-exit",
            TerminalExitPayload {
                session_id,
                exit_code,
                error,
            },
        );
    }
}

#[cfg(windows)]
mod win_job {
    use std::ffi::c_void;
    use windows_sys::Win32::Foundation::CloseHandle;
    use windows_sys::Win32::System::JobObjects::{
        AssignProcessToJobObject, CreateJobObjectW, JobObjectExtendedLimitInformation,
        SetInformationJobObject, TerminateJobObject, JOBOBJECT_EXTENDED_LIMIT_INFORMATION,
        JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE,
    };
    use windows_sys::Win32::System::Threading::{
        OpenProcess, PROCESS_SET_QUOTA, PROCESS_TERMINATE,
    };

    pub struct WindowsJobHandle(*mut c_void);

    // SAFETY: Windows Job Object handles are kernel handles safe to transfer/share across threads.
    unsafe impl Send for WindowsJobHandle {}
    unsafe impl Sync for WindowsJobHandle {}

    impl WindowsJobHandle {
        pub fn attach_pid(pid: u32) -> Option<Self> {
            unsafe {
                let job = CreateJobObjectW(std::ptr::null(), std::ptr::null());
                if job.is_null() {
                    return None;
                }

                let mut info: JOBOBJECT_EXTENDED_LIMIT_INFORMATION = std::mem::zeroed();
                info.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;
                let ok = SetInformationJobObject(
                    job,
                    JobObjectExtendedLimitInformation,
                    (&raw const info).cast(),
                    std::mem::size_of::<JOBOBJECT_EXTENDED_LIMIT_INFORMATION>() as u32,
                );
                if ok == 0 {
                    CloseHandle(job);
                    return None;
                }

                let proc_handle = OpenProcess(PROCESS_SET_QUOTA | PROCESS_TERMINATE, 0, pid);
                if proc_handle.is_null() {
                    CloseHandle(job);
                    return None;
                }

                let assigned = AssignProcessToJobObject(job, proc_handle);
                CloseHandle(proc_handle);
                if assigned == 0 {
                    CloseHandle(job);
                    return None;
                }

                Some(Self(job))
            }
        }

        pub fn terminate(&self) {
            unsafe {
                let _ = TerminateJobObject(self.0, 1);
            }
        }
    }

    impl Drop for WindowsJobHandle {
        fn drop(&mut self) {
            unsafe {
                if !self.0.is_null() {
                    let _ = TerminateJobObject(self.0, 1);
                    CloseHandle(self.0);
                    self.0 = std::ptr::null_mut();
                }
            }
        }
    }
}

#[cfg(not(windows))]
mod win_job {
    pub struct WindowsJobHandle;
    impl WindowsJobHandle {
        pub fn attach_pid(_pid: u32) -> Option<Self> {
            None
        }
        pub fn terminate(&self) {}
    }
}

struct TerminalSession {
    #[allow(dead_code)]
    id: String,
    master: Mutex<Option<Box<dyn MasterPty + Send>>>,
    writer: Mutex<Option<Box<dyn Write + Send>>>,
    killer: Mutex<Box<dyn ChildKiller + Send + Sync>>,
    job: Mutex<Option<win_job::WindowsJobHandle>>,
    closed: Arc<AtomicBool>,
}

impl TerminalSession {
    fn write_bytes(&self, bytes: &[u8]) -> Result<(), String> {
        if self.closed.load(Ordering::Acquire) {
            return Err("Terminal session has already closed".into());
        }
        let mut guard = self
            .writer
            .lock()
            .map_err(|_| "Terminal writer lock poisoned".to_string())?;
        let writer = guard
            .as_mut()
            .ok_or_else(|| "Terminal writer is closed".to_string())?;
        writer.write_all(bytes).map_err(|e| e.to_string())?;
        writer.flush().map_err(|e| e.to_string())
    }

    fn resize(&self, cols: u16, rows: u16) -> Result<(), String> {
        if self.closed.load(Ordering::Acquire) {
            return Err("Terminal session has already closed".into());
        }
        let guard = self
            .master
            .lock()
            .map_err(|_| "Terminal PTY lock poisoned".to_string())?;
        let master = guard
            .as_ref()
            .ok_or_else(|| "Terminal PTY is closed".to_string())?;
        master
            .resize(PtySize {
                rows,
                cols,
                pixel_width: 0,
                pixel_height: 0,
            })
            .map_err(|e| e.to_string())
    }

    fn terminate(&self) {
        self.closed.store(true, Ordering::Release);
        self.close_pty_and_tree();
    }

    fn close_pty_and_tree(&self) {
        if let Ok(mut job_guard) = self.job.lock() {
            if let Some(job) = job_guard.take() {
                job.terminate();
                drop(job);
            }
        }
        if let Ok(mut killer) = self.killer.lock() {
            let _ = killer.kill();
        }
        // Drop writer & master handles so the ConPTY reader thread receives EOF and exits promptly.
        if let Ok(mut writer_guard) = self.writer.lock() {
            *writer_guard = None;
        }
        if let Ok(mut master_guard) = self.master.lock() {
            *master_guard = None;
        }
    }
}

pub struct TerminalEngine {
    sessions: Arc<Mutex<HashMap<String, Arc<TerminalSession>>>>,
    seq: AtomicU64,
}

impl Default for TerminalEngine {
    fn default() -> Self {
        Self::new()
    }
}

impl TerminalEngine {
    pub fn new() -> Self {
        Self {
            sessions: Arc::new(Mutex::new(HashMap::new())),
            seq: AtomicU64::new(1),
        }
    }

    #[allow(dead_code)]
    pub fn active_count(&self) -> usize {
        self.sessions.lock().map(|g| g.len()).unwrap_or(0)
    }

    pub fn list_shells(&self) -> Vec<ShellInfoDto> {
        list_shells_with_probe(probe_executable_on_system)
    }

    pub fn spawn(
        &self,
        cwd: Option<&str>,
        cols: u16,
        rows: u16,
        shell: Option<&str>,
        auth: &AuthorizedPaths,
        sink: Arc<dyn TerminalSink>,
    ) -> Result<TerminalSessionDto, String> {
        let pref = ShellPreference::parse(shell)?;
        let resolved_shell = resolve_shell_with_probe(pref, probe_executable_on_system)
            .ok_or_else(|| "No supported Windows shell executable was found".to_string())?;

        self.spawn_resolved(cwd, cols, rows, resolved_shell, auth, sink)
    }

    pub fn spawn_resolved(
        &self,
        cwd: Option<&str>,
        cols: u16,
        rows: u16,
        resolved_shell: ResolvedShell,
        auth: &AuthorizedPaths,
        sink: Arc<dyn TerminalSink>,
    ) -> Result<TerminalSessionDto, String> {
        let clamped_cols = cols.clamp(MIN_COLS, MAX_COLS);
        let clamped_rows = rows.clamp(MIN_ROWS, MAX_ROWS);
        let validated_cwd = validate_terminal_cwd(cwd, auth)?;

        {
            let guard = self
                .sessions
                .lock()
                .map_err(|_| "Terminal session table lock poisoned".to_string())?;
            if guard.len() >= MAX_SESSIONS {
                return Err(format!(
                    "Maximum active terminal sessions ({MAX_SESSIONS}) reached. Close an existing terminal first."
                ));
            }
        }

        let pty_system = native_pty_system();
        let pair = pty_system
            .openpty(PtySize {
                rows: clamped_rows,
                cols: clamped_cols,
                pixel_width: 0,
                pixel_height: 0,
            })
            .map_err(|e| format!("Failed to create pseudo-terminal: {e}"))?;

        let mut cmd = CommandBuilder::new(&resolved_shell.executable);
        for arg in &resolved_shell.args {
            cmd.arg(arg);
        }
        cmd.cwd(&validated_cwd);
        cmd.env("TERM", "xterm-256color");
        cmd.env("COLORTERM", "truecolor");

        let mut child = pair
            .slave
            .spawn_command(cmd)
            .map_err(|e| format!("Failed to launch {}: {e}", resolved_shell.label))?;
        drop(pair.slave);

        let job_handle = child
            .process_id()
            .and_then(win_job::WindowsJobHandle::attach_pid);
        let killer = child.clone_killer();
        let mut reader = pair
            .master
            .try_clone_reader()
            .map_err(|e| format!("Failed to attach terminal output reader: {e}"))?;
        let writer = pair
            .master
            .take_writer()
            .map_err(|e| format!("Failed to attach terminal input writer: {e}"))?;

        let seq_num = self.seq.fetch_add(1, Ordering::Relaxed);
        let nanos = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|d| d.as_nanos())
            .unwrap_or(0);
        let session_id = format!("term-{seq_num}-{nanos}");
        let closed = Arc::new(AtomicBool::new(false));

        let session = Arc::new(TerminalSession {
            id: session_id.clone(),
            master: Mutex::new(Some(pair.master)),
            writer: Mutex::new(Some(writer)),
            killer: Mutex::new(killer),
            job: Mutex::new(job_handle),
            closed: Arc::clone(&closed),
        });

        {
            let mut guard = self
                .sessions
                .lock()
                .map_err(|_| "Terminal session table lock poisoned".to_string())?;
            guard.insert(session_id.clone(), Arc::clone(&session));
        }

        let (tx, rx) = mpsc::sync_channel::<Vec<u8>>(OUTPUT_QUEUE_CAPACITY);
        let reader_closed = Arc::clone(&closed);
        std::thread::Builder::new()
            .name(format!("matter-pty-read-{seq_num}"))
            .spawn(move || {
                let mut buf = [0u8; READ_CHUNK_SIZE];
                while !reader_closed.load(Ordering::Acquire) {
                    match reader.read(&mut buf) {
                        Ok(0) | Err(_) => break,
                        Ok(n) => {
                            if tx.send(buf[..n].to_vec()).is_err() {
                                break;
                            }
                        }
                    }
                }
            })
            .map_err(|e| {
                if let Ok(mut guard) = self.sessions.lock() {
                    guard.remove(&session_id);
                }
                session.terminate();
                format!("Failed to start terminal reader thread: {e}")
            })?;

        let emitter_closed = Arc::clone(&closed);
        let emitter_session_id = session_id.clone();
        let emitter_sink = Arc::clone(&sink);
        let emitter_handle = std::thread::Builder::new()
            .name(format!("matter-pty-emit-{seq_num}"))
            .spawn(move || {
                let mut pending_utf8: Vec<u8> = Vec::new();
                while let Ok(first) = rx.recv() {
                    if emitter_closed.load(Ordering::Acquire) {
                        break;
                    }
                    let mut batch = first;
                    let deadline = Instant::now() + COALESCE_WINDOW;
                    while batch.len() < COALESCE_MAX_BYTES {
                        let Some(remaining) = deadline.checked_duration_since(Instant::now()) else {
                            break;
                        };
                        match rx.recv_timeout(remaining) {
                            Ok(more) => batch.extend_from_slice(&more),
                            Err(mpsc::RecvTimeoutError::Timeout)
                            | Err(mpsc::RecvTimeoutError::Disconnected) => break,
                        }
                    }
                    if emitter_closed.load(Ordering::Acquire) {
                        break;
                    }
                    pending_utf8.extend_from_slice(&batch);
                    if let Some(decoded) = drain_utf8_text(&mut pending_utf8, false) {
                        if !decoded.is_empty() && !emitter_closed.load(Ordering::Acquire) {
                            emitter_sink.on_output(emitter_session_id.clone(), decoded);
                        }
                    }
                }

                // Flush any trailing incomplete UTF-8 sequence with U+FFFD if session wasn't killed.
                if !emitter_closed.load(Ordering::Acquire) {
                    if let Some(decoded) = drain_utf8_text(&mut pending_utf8, true) {
                        if !decoded.is_empty() {
                            emitter_sink.on_output(emitter_session_id.clone(), decoded);
                        }
                    }
                }
            })
            .map_err(|e| {
                if let Ok(mut guard) = self.sessions.lock() {
                    guard.remove(&session_id);
                }
                session.terminate();
                format!("Failed to start terminal emitter thread: {e}")
            })?;

        let wait_closed = Arc::clone(&closed);
        let wait_sessions = Arc::clone(&self.sessions);
        let wait_session = Arc::clone(&session);
        let wait_session_id = session_id.clone();
        let wait_sink = Arc::clone(&sink);
        std::thread::Builder::new()
            .name(format!("matter-pty-wait-{seq_num}"))
            .spawn(move || {
                let exit_code = child.wait().ok().map(|s| s.exit_code() as i32);
                if let Ok(mut guard) = wait_sessions.lock() {
                    guard.remove(&wait_session_id);
                }
                // Give ConPTY a moment to enqueue any final output, then close HPCON so reader hits EOF.
                if !wait_closed.load(Ordering::Acquire) {
                    std::thread::sleep(Duration::from_millis(35));
                }
                wait_session.close_pty_and_tree();
                let _ = emitter_handle.join();
                if !wait_closed.swap(true, Ordering::AcqRel) {
                    wait_sink.on_exit(wait_session_id, exit_code, None);
                }
            })
            .map_err(|e| {
                if let Ok(mut guard) = self.sessions.lock() {
                    guard.remove(&session_id);
                }
                session.terminate();
                format!("Failed to start terminal wait thread: {e}")
            })?;

        Ok(TerminalSessionDto {
            session_id,
            shell_id: resolved_shell.id,
            shell_name: resolved_shell.label,
            cwd: validated_cwd.to_string_lossy().into_owned(),
            cols: clamped_cols,
            rows: clamped_rows,
        })
    }

    pub fn write(&self, session_id: &str, data: &str) -> Result<(), String> {
        validate_session_id(session_id)?;
        if data.len() > MAX_WRITE_BYTES {
            return Err("Terminal input payload exceeds maximum size".into());
        }
        let session = self.get_session(session_id)?;
        session.write_bytes(data.as_bytes())
    }

    pub fn resize(&self, session_id: &str, cols: u16, rows: u16) -> Result<(), String> {
        validate_session_id(session_id)?;
        let session = self.get_session(session_id)?;
        session.resize(cols.clamp(MIN_COLS, MAX_COLS), rows.clamp(MIN_ROWS, MAX_ROWS))
    }

    pub fn kill(&self, session_id: &str) -> Result<(), String> {
        validate_session_id(session_id)?;
        let removed = {
            let mut guard = self
                .sessions
                .lock()
                .map_err(|_| "Terminal session table lock poisoned".to_string())?;
            guard.remove(session_id)
        };
        if let Some(session) = removed {
            session.terminate();
        }
        Ok(())
    }

    pub fn kill_all(&self) {
        let sessions: Vec<Arc<TerminalSession>> = {
            let Ok(mut guard) = self.sessions.lock() else {
                return;
            };
            guard.drain().map(|(_, s)| s).collect()
        };
        for session in sessions {
            session.terminate();
        }
    }

    fn get_session(&self, session_id: &str) -> Result<Arc<TerminalSession>, String> {
        let guard = self
            .sessions
            .lock()
            .map_err(|_| "Terminal session table lock poisoned".to_string())?;
        guard
            .get(session_id)
            .cloned()
            .ok_or_else(|| format!("Terminal session '{session_id}' not found or already closed"))
    }
}

pub struct TerminalManager {
    engine: TerminalEngine,
}

impl Default for TerminalManager {
    fn default() -> Self {
        Self::new()
    }
}

impl TerminalManager {
    pub fn new() -> Self {
        Self {
            engine: TerminalEngine::new(),
        }
    }

    pub fn kill_all(&self) {
        self.engine.kill_all();
    }
}

impl Drop for TerminalManager {
    fn drop(&mut self) {
        self.engine.kill_all();
    }
}

fn validate_session_id(id: &str) -> Result<(), String> {
    if id.is_empty()
        || !id.starts_with("term-")
        || !id
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '-')
    {
        return Err("Invalid terminal session identifier".into());
    }
    Ok(())
}

fn validate_terminal_cwd(cwd: Option<&str>, auth: &AuthorizedPaths) -> Result<PathBuf, String> {
    if let Some(raw) = cwd.map(str::trim).filter(|s| !s.is_empty()) {
        let canonical = auth
            .validate_existing(Path::new(raw))
            .map_err(|e| e.to_string())?;
        if !canonical.is_dir() {
            return Err(format!("Working directory '{}' is not a directory", canonical.display()));
        }
        return Ok(canonical);
    }

    if let Some(home) = std::env::var_os("USERPROFILE").or_else(|| std::env::var_os("HOME")) {
        let home_path = PathBuf::from(home);
        if home_path.is_dir() {
            return Ok(dunce::canonicalize(&home_path).unwrap_or(home_path));
        }
    }

    let current = std::env::current_dir().map_err(|e| e.to_string())?;
    Ok(dunce::canonicalize(&current).unwrap_or(current))
}

fn drain_utf8_text(buf: &mut Vec<u8>, flush_incomplete: bool) -> Option<String> {
    if buf.is_empty() {
        return None;
    }
    let mut out = String::new();
    let mut consumed = 0usize;

    loop {
        let slice = &buf[consumed..];
        if slice.is_empty() {
            break;
        }
        match std::str::from_utf8(slice) {
            Ok(valid) => {
                out.push_str(valid);
                consumed = buf.len();
                break;
            }
            Err(err) => {
                let valid_len = err.valid_up_to();
                if valid_len > 0 {
                    // SAFETY: `valid_up_to()` guarantees UTF-8 validity for `..valid_len`.
                    let valid_part =
                        unsafe { std::str::from_utf8_unchecked(&slice[..valid_len]) };
                    out.push_str(valid_part);
                    consumed += valid_len;
                }
                match err.error_len() {
                    Some(bad_len) => {
                        out.push('\u{FFFD}');
                        consumed += bad_len;
                    }
                    None => {
                        if flush_incomplete {
                            out.push('\u{FFFD}');
                            consumed = buf.len();
                        }
                        break;
                    }
                }
            }
        }
    }

    if consumed > 0 {
        buf.drain(..consumed);
    }
    if out.is_empty() {
        None
    } else {
        Some(out)
    }
}

fn probe_executable_on_system(candidates: &[PathBuf]) -> Option<PathBuf> {
    for candidate in candidates {
        if candidate.is_absolute() && candidate.is_file() {
            return Some(candidate.clone());
        }
    }

    let path_var = std::env::var_os("PATH")?;
    for dir in std::env::split_paths(&path_var) {
        for candidate in candidates {
            if !candidate.is_absolute() {
                let joined = dir.join(candidate);
                if joined.is_file() {
                    return Some(joined);
                }
            }
        }
    }
    None
}

fn pwsh_candidates() -> Vec<PathBuf> {
    #[cfg(windows)]
    {
        let mut list = vec![PathBuf::from("pwsh.exe")];
        if let Some(pf) = std::env::var_os("ProgramFiles") {
            list.push(PathBuf::from(pf).join("PowerShell").join("7").join("pwsh.exe"));
        }
        list.push(PathBuf::from(r"C:\Program Files\PowerShell\7\pwsh.exe"));
        list
    }
    #[cfg(not(windows))]
    {
        vec![PathBuf::from("pwsh")]
    }
}

fn windows_powershell_candidates() -> Vec<PathBuf> {
    #[cfg(windows)]
    {
        let mut list = vec![PathBuf::from("powershell.exe")];
        if let Some(sysroot) = std::env::var_os("SystemRoot") {
            list.push(
                PathBuf::from(sysroot)
                    .join("System32")
                    .join("WindowsPowerShell")
                    .join("v1.0")
                    .join("powershell.exe"),
            );
        }
        list
    }
    #[cfg(not(windows))]
    {
        Vec::new()
    }
}

fn cmd_candidates() -> Vec<PathBuf> {
    #[cfg(windows)]
    {
        let mut list = vec![PathBuf::from("cmd.exe")];
        if let Some(sysroot) = std::env::var_os("SystemRoot") {
            list.push(PathBuf::from(sysroot).join("System32").join("cmd.exe"));
        }
        list
    }
    #[cfg(not(windows))]
    {
        vec![PathBuf::from("/bin/sh")]
    }
}

pub fn list_shells_with_probe<F>(mut probe: F) -> Vec<ShellInfoDto>
where
    F: FnMut(&[PathBuf]) -> Option<PathBuf>,
{
    let pwsh_path = probe(&pwsh_candidates());
    let ps_path = probe(&windows_powershell_candidates());
    let cmd_path = probe(&cmd_candidates());

    vec![
        ShellInfoDto {
            id: "pwsh".into(),
            label: "PowerShell 7".into(),
            executable: pwsh_path
                .as_ref()
                .map(|p| p.to_string_lossy().into_owned())
                .unwrap_or_default(),
            available: pwsh_path.is_some(),
        },
        ShellInfoDto {
            id: "powershell".into(),
            label: "Windows PowerShell".into(),
            executable: ps_path
                .as_ref()
                .map(|p| p.to_string_lossy().into_owned())
                .unwrap_or_default(),
            available: ps_path.is_some(),
        },
        ShellInfoDto {
            id: "cmd".into(),
            label: "Command Prompt".into(),
            executable: cmd_path
                .as_ref()
                .map(|p| p.to_string_lossy().into_owned())
                .unwrap_or_default(),
            available: cmd_path.is_some(),
        },
    ]
}

pub fn resolve_shell_with_probe<F>(
    pref: ShellPreference,
    mut probe: F,
) -> Option<ResolvedShell>
where
    F: FnMut(&[PathBuf]) -> Option<PathBuf>,
{
    let make_pwsh = |path: PathBuf| ResolvedShell {
        id: "pwsh".into(),
        label: "PowerShell".into(),
        executable: path,
        args: vec!["-NoLogo"],
    };
    let make_powershell = |path: PathBuf| ResolvedShell {
        id: "powershell".into(),
        label: "Windows PowerShell".into(),
        executable: path,
        args: vec!["-NoLogo"],
    };
    let make_cmd = |path: PathBuf| ResolvedShell {
        id: "cmd".into(),
        label: "Command Prompt".into(),
        executable: path,
        args: Vec::new(),
    };

    match pref {
        ShellPreference::Pwsh => probe(&pwsh_candidates()).map(make_pwsh),
        ShellPreference::PowerShell => probe(&windows_powershell_candidates()).map(make_powershell),
        ShellPreference::Cmd => probe(&cmd_candidates()).map(make_cmd),
        ShellPreference::Auto => probe(&pwsh_candidates())
            .map(make_pwsh)
            .or_else(|| probe(&windows_powershell_candidates()).map(make_powershell))
            .or_else(|| probe(&cmd_candidates()).map(make_cmd)),
    }
}

#[tauri::command]
pub fn terminal_list_shells(manager: State<'_, TerminalManager>) -> Vec<ShellInfoDto> {
    manager.engine.list_shells()
}

#[tauri::command]
pub fn terminal_spawn(
    cwd: Option<String>,
    cols: u16,
    rows: u16,
    shell: Option<String>,
    app: AppHandle,
    auth: State<'_, AuthorizedPaths>,
    manager: State<'_, TerminalManager>,
) -> Result<TerminalSessionDto, String> {
    let sink: Arc<dyn TerminalSink> = Arc::new(TauriTerminalSink { app });
    manager
        .engine
        .spawn(cwd.as_deref(), cols, rows, shell.as_deref(), &auth, sink)
}

#[tauri::command]
pub fn terminal_write(
    session_id: String,
    data: String,
    manager: State<'_, TerminalManager>,
) -> Result<(), String> {
    manager.engine.write(&session_id, &data)
}

#[tauri::command]
pub fn terminal_resize(
    session_id: String,
    cols: u16,
    rows: u16,
    manager: State<'_, TerminalManager>,
) -> Result<(), String> {
    manager.engine.resize(&session_id, cols, rows)
}

#[tauri::command]
pub fn terminal_kill(
    session_id: String,
    manager: State<'_, TerminalManager>,
) -> Result<(), String> {
    manager.engine.kill(&session_id)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::Condvar;
    use tempfile::tempdir;

    struct RecordingSink {
        state: Mutex<RecordingState>,
        cv: Condvar,
        dsr_responder: Mutex<Option<Arc<TerminalEngine>>>,
    }

    #[derive(Default)]
    struct RecordingState {
        outputs: HashMap<String, String>,
        exits: Vec<(String, Option<i32>, Option<String>)>,
    }

    impl RecordingSink {
        fn new() -> Arc<Self> {
            Arc::new(Self {
                state: Mutex::new(RecordingState::default()),
                cv: Condvar::new(),
                dsr_responder: Mutex::new(None),
            })
        }

        fn with_engine(engine: &Arc<TerminalEngine>) -> Arc<Self> {
            Arc::new(Self {
                state: Mutex::new(RecordingState::default()),
                cv: Condvar::new(),
                dsr_responder: Mutex::new(Some(Arc::clone(engine))),
            })
        }

        fn wait_for_output(&self, session_id: &str, needle: &str, timeout: Duration) -> String {
            let deadline = Instant::now() + timeout;
            let mut guard = self.state.lock().unwrap();
            loop {
                if let Some(buf) = guard.outputs.get(session_id) {
                    if buf.contains(needle) {
                        return buf.clone();
                    }
                }
                let Some(rem) = deadline.checked_duration_since(Instant::now()) else {
                    return guard.outputs.get(session_id).cloned().unwrap_or_default();
                };
                let (next, _) = self.cv.wait_timeout(guard, rem).unwrap();
                guard = next;
            }
        }

        fn output_for(&self, session_id: &str) -> String {
            self.state
                .lock()
                .unwrap()
                .outputs
                .get(session_id)
                .cloned()
                .unwrap_or_default()
        }

        fn has_exited(&self, session_id: &str) -> Option<(Option<i32>, Option<String>)> {
            self.state
                .lock()
                .unwrap()
                .exits
                .iter()
                .find(|(id, _, _)| id == session_id)
                .map(|(_, code, err)| (*code, err.clone()))
        }
    }

    impl TerminalSink for RecordingSink {
        fn on_output(&self, session_id: String, data: String) {
            let needs_dsr = data.contains("\x1b[6n");
            {
                let mut guard = self.state.lock().unwrap();
                guard.outputs.entry(session_id.clone()).or_default().push_str(&data);
                self.cv.notify_all();
            }
            if needs_dsr {
                if let Some(engine) = self.dsr_responder.lock().unwrap().as_ref().cloned() {
                    let _ = engine.write(&session_id, "\x1b[1;1R");
                }
            }
        }

        fn on_exit(&self, session_id: String, exit_code: Option<i32>, error: Option<String>) {
            let mut guard = self.state.lock().unwrap();
            guard.exits.push((session_id, exit_code, error));
            self.cv.notify_all();
        }
    }

    #[test]
    fn resolve_shell_prefers_pwsh_and_falls_back_to_windows_powershell() {
        let both = resolve_shell_with_probe(ShellPreference::Auto, |cands| {
            if cands.iter().any(|p| p.to_string_lossy().contains("pwsh")) {
                Some(PathBuf::from(r"C:\Program Files\PowerShell\7\pwsh.exe"))
            } else {
                Some(PathBuf::from(r"C:\Windows\System32\WindowsPowerShell\v1.0\powershell.exe"))
            }
        })
        .unwrap();
        assert_eq!(both.id, "pwsh");
        assert_eq!(both.args, vec!["-NoLogo"]);

        let fallback = resolve_shell_with_probe(ShellPreference::Auto, |cands| {
            if cands.iter().any(|p| p.to_string_lossy().contains("powershell.exe")) {
                Some(PathBuf::from(r"C:\Windows\System32\WindowsPowerShell\v1.0\powershell.exe"))
            } else {
                None
            }
        })
        .unwrap();
        assert_eq!(fallback.id, "powershell");
        assert_eq!(fallback.label, "Windows PowerShell");
        assert_eq!(fallback.args, vec!["-NoLogo"]);
    }

    #[test]
    fn rejects_unauthorized_cwd_unknown_shell_and_invalid_session_ids() {
        let dir = tempdir().unwrap();
        let file = dir.path().join("not-a-dir.txt");
        std::fs::write(&file, "x").unwrap();

        let auth = AuthorizedPaths::new();
        let engine = TerminalEngine::new();
        let sink = RecordingSink::new();

        // Unauthorized directory
        let unauth_err = engine
            .spawn(
                Some(dir.path().to_str().unwrap()),
                80,
                24,
                Some("powershell"),
                &auth,
                sink.clone(),
            )
            .unwrap_err();
        assert!(unauth_err.contains("outside authorized"));

        // Unknown shell identifier
        auth.authorize_workspace(dir.path()).unwrap();
        let shell_err = engine
            .spawn(
                Some(dir.path().to_str().unwrap()),
                80,
                24,
                Some("bash.exe /c evil"),
                &auth,
                sink.clone(),
            )
            .unwrap_err();
        assert!(shell_err.contains("Unsupported shell identifier"));

        // Non-directory CWD inside authorized workspace
        let file_err = engine
            .spawn(
                Some(file.to_str().unwrap()),
                80,
                24,
                Some("powershell"),
                &auth,
                sink,
            )
            .unwrap_err();
        assert!(file_err.contains("not a directory"));

        // Invalid session identifiers
        assert!(engine.write("../bad", "ls\r").is_err());
        assert!(engine.resize("term-does-not-exist", 80, 24).is_err());
    }

    #[test]
    fn handles_failed_shell_launch_without_leaking_session() {
        let dir = tempdir().unwrap();
        let auth = AuthorizedPaths::new();
        auth.authorize_workspace(dir.path()).unwrap();

        let engine = TerminalEngine::new();
        let sink = RecordingSink::new();
        let missing = ResolvedShell {
            id: "powershell".into(),
            label: "Missing Shell".into(),
            executable: dir.path().join("definitely-missing-shell.exe"),
            args: vec![],
        };

        let res = engine.spawn_resolved(
            Some(dir.path().to_str().unwrap()),
            80,
            24,
            missing,
            &auth,
            sink,
        );
        assert!(res.is_err());
        assert_eq!(engine.active_count(), 0);
    }

    #[test]
    fn spawns_real_windows_powershell_runs_command_and_streams_output() {
        let dir = tempdir().unwrap();
        let auth = AuthorizedPaths::new();
        let canonical = auth.authorize_workspace(dir.path()).unwrap();

        let engine = Arc::new(TerminalEngine::new());
        let sink = RecordingSink::with_engine(&engine);
        let dto = engine
            .spawn(
                Some(canonical.to_str().unwrap()),
                100,
                26,
                Some("powershell"),
                &auth,
                sink.clone(),
            )
            .expect("Windows PowerShell ConPTY should spawn cleanly");

        assert_eq!(dto.shell_id, "powershell");
        assert_eq!(engine.active_count(), 1);

        // Run a normal command verifying working directory and output
        engine
            .write(
                &dto.session_id,
                "Write-Output ('__CWD__:' + (Get-Location).Path)\r",
            )
            .unwrap();
        let out = sink.wait_for_output(&dto.session_id, "__CWD__:", Duration::from_secs(12));
        assert!(out.contains("__CWD__:"), "Actual ConPTY output: {out:?}");
        sink.dsr_responder.lock().unwrap().take();

        engine.write(&dto.session_id, "exit 0\r").unwrap();
        let deadline = Instant::now() + Duration::from_secs(8);
        while sink.has_exited(&dto.session_id).is_none() && Instant::now() < deadline {
            std::thread::sleep(Duration::from_millis(50));
        }
        assert!(sink.has_exited(&dto.session_id).is_some());
        assert_eq!(engine.active_count(), 0);
    }

    #[test]
    fn interactive_command_and_ctrl_c_returns_to_prompt() {
        let dir = tempdir().unwrap();
        let auth = AuthorizedPaths::new();
        let canonical = auth.authorize_workspace(dir.path()).unwrap();

        let engine = Arc::new(TerminalEngine::new());
        let sink = RecordingSink::with_engine(&engine);
        let dto = engine
            .spawn(
                Some(canonical.to_str().unwrap()),
                100,
                24,
                Some("powershell"),
                &auth,
                sink.clone(),
            )
            .unwrap();

        // Wait until shell is warm
        engine
            .write(&dto.session_id, "Write-Output '__WARM__'\r")
            .unwrap();
        sink.wait_for_output(&dto.session_id, "__WARM__", Duration::from_secs(12));

        // 1) Interactive command awaiting user input (`Read-Host`)
        engine
            .write(
                &dto.session_id,
                "$val = Read-Host '__INPUT__'; Write-Output ('__GOT__:' + $val)\r",
            )
            .unwrap();
        sink.wait_for_output(&dto.session_id, "__INPUT__:", Duration::from_secs(8));
        engine.write(&dto.session_id, "matter_pty\r").unwrap();
        let after_input =
            sink.wait_for_output(&dto.session_id, "__GOT__:matter_pty", Duration::from_secs(8));
        assert!(after_input.contains("__GOT__:matter_pty"));

        // 2) Long-running command interrupted by Ctrl+C (\x03) returns control cleanly
        engine
            .write(&dto.session_id, "Start-Sleep -Seconds 30\r")
            .unwrap();
        std::thread::sleep(Duration::from_millis(350));
        engine.write(&dto.session_id, "\x03").unwrap();
        std::thread::sleep(Duration::from_millis(250));
        engine
            .write(&dto.session_id, "Write-Output '__RECOVERED__'\r")
            .unwrap();
        let recovered =
            sink.wait_for_output(&dto.session_id, "__RECOVERED__", Duration::from_secs(12));
        assert!(
            recovered.contains("__RECOVERED__"),
            "Actual ConPTY recovered output: {recovered:?}"
        );

        sink.dsr_responder.lock().unwrap().take();
        engine.kill(&dto.session_id).unwrap();
    }

    #[test]
    fn multiple_independent_sessions_resize_and_kill_all_leaves_no_orphans() {
        let dir1 = tempdir().unwrap();
        let dir2 = tempdir().unwrap();
        let auth = AuthorizedPaths::new();
        let c1 = auth.authorize_workspace(dir1.path()).unwrap();
        let c2 = auth.authorize_workspace(dir2.path()).unwrap();

        let engine = Arc::new(TerminalEngine::new());
        let sink = RecordingSink::with_engine(&engine);
        let s1 = engine
            .spawn(Some(c1.to_str().unwrap()), 80, 24, Some("powershell"), &auth, sink.clone())
            .unwrap();
        let s2 = engine
            .spawn(Some(c2.to_str().unwrap()), 80, 24, Some("powershell"), &auth, sink.clone())
            .unwrap();
        assert_eq!(engine.active_count(), 2);

        engine.write(&s1.session_id, "Write-Output '__ONE__'\r").unwrap();
        engine.write(&s2.session_id, "Write-Output '__TWO__'\r").unwrap();

        let o1 = sink.wait_for_output(&s1.session_id, "__ONE__", Duration::from_secs(12));
        let o2 = sink.wait_for_output(&s2.session_id, "__TWO__", Duration::from_secs(12));
        engine.resize(&s1.session_id, 120, 32).unwrap();
        assert!(o1.contains("__ONE__"), "Actual o1: {o1:?}");
        assert!(!o1.contains("__TWO__"));
        assert!(o2.contains("__TWO__"), "Actual o2: {o2:?}");
        assert!(!o2.contains("__ONE__"));

        // Killing session 1 removes it immediately and blocks further writes
        engine.kill(&s1.session_id).unwrap();
        assert_eq!(engine.active_count(), 1);
        assert!(engine.write(&s1.session_id, "Write-Output 'late'\r").is_err());

        // kill_all terminates remaining sessions without leaving orphans or emitting post-close output
        let len_before = sink.output_for(&s2.session_id).len();
        sink.dsr_responder.lock().unwrap().take();
        engine.kill_all();
        assert_eq!(engine.active_count(), 0);
        std::thread::sleep(Duration::from_millis(200));
        assert_eq!(sink.output_for(&s2.session_id).len(), len_before);
    }
}
