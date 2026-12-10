use std::collections::HashSet;
use std::fs;
use std::io::Write;
use std::path::{Component, Path, PathBuf};
use std::time::UNIX_EPOCH;

use encoding_rs::{UTF_16BE, UTF_16LE, UTF_8, WINDOWS_1252};
use serde::{Deserialize, Serialize};
use tauri::State;

use crate::security::AuthorizedPaths;

const LARGE_FILE_BYTES: u64 = 2 * 1024 * 1024;
const MAX_EDITABLE_BYTES: u64 = 20 * 1024 * 1024;

#[derive(Debug, Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct DirEntryDto {
    pub name: String,
    pub path: String,
    pub is_dir: bool,
    pub size_bytes: u64,
    pub mtime_ms: u64,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct ReadFileResult {
    pub path: String,
    pub name: String,
    pub content: String,
    pub encoding: String,
    pub line_ending: String,
    pub size_bytes: u64,
    pub mtime_ms: u64,
    pub is_binary: bool,
    pub is_large: bool,
    pub too_large: bool,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct WriteFileResult {
    pub path: String,
    pub mtime_ms: u64,
    pub size_bytes: u64,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct FileStatDto {
    pub path: String,
    pub exists: bool,
    pub is_dir: bool,
    pub size_bytes: u64,
    pub mtime_ms: u64,
}

#[tauri::command]
pub fn authorize_workspace(path: String, auth: State<'_, AuthorizedPaths>) -> Result<String, String> {
    let canonical = auth
        .authorize_workspace(Path::new(&path))
        .map_err(|e| e.to_string())?;
    Ok(canonical.to_string_lossy().into_owned())
}

#[tauri::command]
pub fn authorize_file(path: String, auth: State<'_, AuthorizedPaths>) -> Result<String, String> {
    let p = Path::new(&path);
    let resolved = if p.exists() {
        auth.authorize_file(p)
    } else {
        auth.authorize_save_target(p)
    }
    .map_err(|e| e.to_string())?;
    Ok(resolved.to_string_lossy().into_owned())
}

#[tauri::command]
pub fn read_dir_lazy(
    path: String,
    excluded_dirs: Option<Vec<String>>,
    auth: State<'_, AuthorizedPaths>,
) -> Result<Vec<DirEntryDto>, String> {
    let canonical = auth
        .validate_existing(Path::new(&path))
        .map_err(|e| e.to_string())?;
    read_dir_impl(&canonical, &excluded_dirs.unwrap_or_default())
}

#[tauri::command]
pub fn read_text_file(
    path: String,
    auth: State<'_, AuthorizedPaths>,
) -> Result<ReadFileResult, String> {
    let canonical = auth
        .validate_existing(Path::new(&path))
        .map_err(|e| e.to_string())?;
    read_text_file_impl(&canonical)
}

#[tauri::command]
pub fn write_text_file(
    path: String,
    content: String,
    line_ending: String,
    expected_mtime_ms: Option<u64>,
    force: Option<bool>,
    auth: State<'_, AuthorizedPaths>,
) -> Result<WriteFileResult, String> {
    let target_path = Path::new(&path);
    let validated = if target_path.exists() {
        auth.validate_existing(target_path)
    } else {
        auth.validate_new_target(target_path)
    }
    .map_err(|e| e.to_string())?;

    write_text_file_impl(
        &validated,
        &content,
        &line_ending,
        expected_mtime_ms,
        force.unwrap_or(false),
    )
}

#[tauri::command]
pub fn write_binary_file(
    path: String,
    bytes: Vec<u8>,
    auth: State<'_, AuthorizedPaths>,
) -> Result<WriteFileResult, String> {
    let target_path = Path::new(&path);
    let validated = if target_path.exists() {
        auth.validate_existing(target_path)
    } else {
        auth.validate_new_target(target_path)
    }
    .map_err(|e| e.to_string())?;

    write_binary_file_impl(&validated, &bytes)
}

pub fn write_binary_file_impl(path: &Path, bytes: &[u8]) -> Result<WriteFileResult, String> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }

    let tmp_path = temp_sibling_path(path);
    {
        let mut file = fs::File::create(&tmp_path).map_err(|e| e.to_string())?;
        file.write_all(bytes).map_err(|e| e.to_string())?;
        file.sync_all().map_err(|e| e.to_string())?;
    }
    if let Err(err) = fs::rename(&tmp_path, path) {
        let _ = fs::remove_file(&tmp_path);
        return Err(err.to_string());
    }

    let meta = fs::metadata(path).map_err(|e| e.to_string())?;
    Ok(WriteFileResult {
        path: path.to_string_lossy().into_owned(),
        mtime_ms: metadata_mtime_ms(&meta),
        size_bytes: meta.len(),
    })
}

#[tauri::command]
pub fn create_entry(
    parent_path: String,
    relative_name: String,
    is_dir: bool,
    auth: State<'_, AuthorizedPaths>,
) -> Result<String, String> {
    let parent = auth
        .validate_existing(Path::new(&parent_path))
        .map_err(|e| e.to_string())?;
    let rel = Path::new(&relative_name);
    if rel.is_absolute()
        || rel
            .components()
            .any(|c| matches!(c, Component::ParentDir | Component::RootDir | Component::Prefix(_)))
    {
        return Err("Invalid entry name".to_string());
    }
    let target = parent.join(rel);
    let validated = auth
        .validate_new_target(&target)
        .map_err(|e| e.to_string())?;

    if validated.exists() {
        return Err(format!("'{}' already exists", relative_name));
    }

    if is_dir {
        fs::create_dir_all(&validated).map_err(|e| e.to_string())?;
    } else {
        if let Some(dir) = validated.parent() {
            fs::create_dir_all(dir).map_err(|e| e.to_string())?;
        }
        fs::OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(&validated)
            .map_err(|e| e.to_string())?;
    }

    Ok(validated.to_string_lossy().into_owned())
}

#[tauri::command]
pub fn rename_entry(
    old_path: String,
    new_name: String,
    auth: State<'_, AuthorizedPaths>,
) -> Result<String, String> {
    if new_name.trim().is_empty() || new_name.contains('/') || new_name.contains('\\') {
        return Err("New name must be a valid single filename".to_string());
    }
    let old_canonical = auth
        .validate_existing(Path::new(&old_path))
        .map_err(|e| e.to_string())?;
    let parent = old_canonical
        .parent()
        .ok_or_else(|| "Cannot rename root directory".to_string())?;
    let new_target = parent.join(new_name.trim());
    let validated_new = auth
        .validate_new_target(&new_target)
        .map_err(|e| e.to_string())?;

    if validated_new.exists() && validated_new != old_canonical {
        return Err(format!("Target '{}' already exists", new_name.trim()));
    }

    fs::rename(&old_canonical, &validated_new).map_err(|e| e.to_string())?;
    Ok(validated_new.to_string_lossy().into_owned())
}

#[tauri::command]
pub fn delete_entry(path: String, auth: State<'_, AuthorizedPaths>) -> Result<(), String> {
    let canonical = auth
        .validate_existing(Path::new(&path))
        .map_err(|e| e.to_string())?;
    if canonical.is_dir() {
        fs::remove_dir_all(&canonical).map_err(|e| e.to_string())?;
    } else {
        fs::remove_file(&canonical).map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[tauri::command]
pub fn stat_file(path: String, auth: State<'_, AuthorizedPaths>) -> Result<FileStatDto, String> {
    let p = Path::new(&path);
    if !p.exists() {
        let _ = auth.validate_new_target(p).map_err(|e| e.to_string())?;
        return Ok(FileStatDto {
            path,
            exists: false,
            is_dir: false,
            size_bytes: 0,
            mtime_ms: 0,
        });
    }
    let canonical = auth.validate_existing(p).map_err(|e| e.to_string())?;
    let meta = fs::metadata(&canonical).map_err(|e| e.to_string())?;
    Ok(FileStatDto {
        path: canonical.to_string_lossy().into_owned(),
        exists: true,
        is_dir: meta.is_dir(),
        size_bytes: meta.len(),
        mtime_ms: metadata_mtime_ms(&meta),
    })
}

pub fn read_dir_impl(dir: &Path, excluded_dirs: &[String]) -> Result<Vec<DirEntryDto>, String> {
    let excluded: HashSet<&str> = excluded_dirs.iter().map(|s| s.as_str()).collect();
    let mut entries = Vec::new();
    let read_dir = fs::read_dir(dir).map_err(|e| e.to_string())?;
    for item in read_dir {
        let entry = match item {
            Ok(e) => e,
            Err(_) => continue,
        };
        let name = entry.file_name().to_string_lossy().into_owned();
        if excluded.contains(name.as_str()) {
            continue;
        }
        let meta = match entry.metadata() {
            Ok(m) => m,
            Err(_) => continue,
        };
        entries.push(DirEntryDto {
            name,
            path: entry.path().to_string_lossy().into_owned(),
            is_dir: meta.is_dir(),
            size_bytes: meta.len(),
            mtime_ms: metadata_mtime_ms(&meta),
        });
    }

    entries.sort_by(|a, b| {
        b.is_dir
            .cmp(&a.is_dir)
            .then_with(|| a.name.to_lowercase().cmp(&b.name.to_lowercase()))
    });
    Ok(entries)
}

pub fn read_text_file_impl(path: &Path) -> Result<ReadFileResult, String> {
    let meta = fs::metadata(path).map_err(|e| e.to_string())?;
    let size_bytes = meta.len();
    let mtime_ms = metadata_mtime_ms(&meta);
    let name = path
        .file_name()
        .map(|n| n.to_string_lossy().into_owned())
        .unwrap_or_else(|| path.to_string_lossy().into_owned());

    if size_bytes > MAX_EDITABLE_BYTES {
        return Ok(ReadFileResult {
            path: path.to_string_lossy().into_owned(),
            name,
            content: String::new(),
            encoding: "UTF-8".to_string(),
            line_ending: "LF".to_string(),
            size_bytes,
            mtime_ms,
            is_binary: false,
            is_large: true,
            too_large: true,
        });
    }

    let bytes = fs::read(path).map_err(|e| e.to_string())?;
    let (encoding_label, decoded, is_binary) = decode_bytes(&bytes);
    if is_binary {
        return Ok(ReadFileResult {
            path: path.to_string_lossy().into_owned(),
            name,
            content: String::new(),
            encoding: "Binary".to_string(),
            line_ending: "LF".to_string(),
            size_bytes,
            mtime_ms,
            is_binary: true,
            is_large: size_bytes > LARGE_FILE_BYTES,
            too_large: false,
        });
    }

    let line_ending = detect_line_ending(&decoded).to_string();
    let normalized = if line_ending == "CRLF" {
        decoded.replace("\r\n", "\n")
    } else {
        decoded
    };

    Ok(ReadFileResult {
        path: path.to_string_lossy().into_owned(),
        name,
        content: normalized,
        encoding: encoding_label,
        line_ending,
        size_bytes,
        mtime_ms,
        is_binary: false,
        is_large: size_bytes > LARGE_FILE_BYTES,
        too_large: false,
    })
}

pub fn write_text_file_impl(
    path: &Path,
    content: &str,
    line_ending: &str,
    expected_mtime_ms: Option<u64>,
    force: bool,
) -> Result<WriteFileResult, String> {
    if !force && path.exists() {
        if let Some(expected) = expected_mtime_ms {
            let meta = fs::metadata(path).map_err(|e| e.to_string())?;
            let current_mtime = metadata_mtime_ms(&meta);
            if current_mtime != expected && expected > 0 {
                return Err(format!(
                    "CONFLICT: File was modified on disk (expected mtime {}, found {})",
                    expected, current_mtime
                ));
            }
        }
    }

    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }

    let formatted = if line_ending.eq_ignore_ascii_case("CRLF") {
        let unix = content.replace("\r\n", "\n");
        unix.replace('\n', "\r\n")
    } else {
        content.replace("\r\n", "\n")
    };

    let tmp_path = temp_sibling_path(path);
    {
        let mut file = fs::File::create(&tmp_path).map_err(|e| e.to_string())?;
        file.write_all(formatted.as_bytes())
            .map_err(|e| e.to_string())?;
        file.sync_all().map_err(|e| e.to_string())?;
    }
    if let Err(err) = fs::rename(&tmp_path, path) {
        let _ = fs::remove_file(&tmp_path);
        return Err(err.to_string());
    }

    let meta = fs::metadata(path).map_err(|e| e.to_string())?;
    Ok(WriteFileResult {
        path: path.to_string_lossy().into_owned(),
        mtime_ms: metadata_mtime_ms(&meta),
        size_bytes: meta.len(),
    })
}

fn temp_sibling_path(path: &Path) -> PathBuf {
    let parent = path.parent().unwrap_or_else(|| Path::new("."));
    let stem = path
        .file_name()
        .map(|n| n.to_string_lossy().into_owned())
        .unwrap_or_else(|| "file".to_string());
    let pid = std::process::id();
    parent.join(format!(".{}.matter-tmp-{}", stem, pid))
}

fn metadata_mtime_ms(meta: &fs::Metadata) -> u64 {
    meta.modified()
        .ok()
        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

pub fn decode_bytes(bytes: &[u8]) -> (String, String, bool) {
    if bytes.is_empty() {
        return ("UTF-8".to_string(), String::new(), false);
    }
    if bytes.starts_with(&[0xEF, 0xBB, 0xBF]) {
        let (cow, _, had_errors) = UTF_8.decode(&bytes[3..]);
        if !had_errors {
            return ("UTF-8 BOM".to_string(), cow.into_owned(), false);
        }
    }
    if bytes.starts_with(&[0xFF, 0xFE]) {
        let (cow, _, _) = UTF_16LE.decode(&bytes[2..]);
        return ("UTF-16 LE".to_string(), cow.into_owned(), false);
    }
    if bytes.starts_with(&[0xFE, 0xFF]) {
        let (cow, _, _) = UTF_16BE.decode(&bytes[2..]);
        return ("UTF-16 BE".to_string(), cow.into_owned(), false);
    }

    let sample_len = bytes.len().min(8192);
    if bytes[..sample_len].contains(&0) {
        return ("Binary".to_string(), String::new(), true);
    }

    if let Ok(utf8) = std::str::from_utf8(bytes) {
        return ("UTF-8".to_string(), utf8.to_string(), false);
    }

    let (cow, _, _) = WINDOWS_1252.decode(bytes);
    ("Windows-1252".to_string(), cow.into_owned(), false)
}

fn detect_line_ending(text: &str) -> &'static str {
    let mut crlf = 0usize;
    let mut lf = 0usize;
    let bytes = text.as_bytes();
    for (idx, &b) in bytes.iter().enumerate() {
        if b == b'\n' {
            if idx > 0 && bytes[idx - 1] == b'\r' {
                crlf += 1;
            } else {
                lf += 1;
            }
        }
    }
    if crlf > lf {
        "CRLF"
    } else {
        "LF"
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::tempdir;

    #[test]
    fn detects_binary_and_text_encodings() {
        let dir = tempdir().unwrap();
        let bin_path = dir.path().join("image.bin");
        fs::write(&bin_path, [0x89, 0x50, 0x4E, 0x47, 0x00, 0x01]).unwrap();
        let bin_res = read_text_file_impl(&bin_path).unwrap();
        assert!(bin_res.is_binary);

        let crlf_path = dir.path().join("win.txt");
        fs::write(&crlf_path, "line1\r\nline2\r\n").unwrap();
        let crlf_res = read_text_file_impl(&crlf_path).unwrap();
        assert!(!crlf_res.is_binary);
        assert_eq!(crlf_res.line_ending, "CRLF");
        assert_eq!(crlf_res.content, "line1\nline2\n");
    }

    #[test]
    fn atomic_write_preserves_line_endings_and_detects_conflict() {
        let dir = tempdir().unwrap();
        let file = dir.path().join("note.md");
        let w1 = write_text_file_impl(&file, "hello\nworld", "CRLF", None, false).unwrap();
        let raw = fs::read_to_string(&file).unwrap();
        assert_eq!(raw, "hello\r\nworld");

        // Conflict when expected mtime mismatches
        let conflict = write_text_file_impl(&file, "next", "LF", Some(w1.mtime_ms + 999), false);
        assert!(conflict.unwrap_err().starts_with("CONFLICT:"));

        // Force overwrite succeeds
        let forced = write_text_file_impl(&file, "next", "LF", Some(w1.mtime_ms + 999), true);
        assert!(forced.is_ok());
    }

    #[test]
    fn atomic_write_creates_nested_mica_dir_and_preserves_siblings() {
        let dir = tempdir().unwrap();
        let mica_dir = dir.path().join(".matter");
        let sibling = mica_dir.join("notes.txt");
        let tasks = mica_dir.join("tasks.json");

        write_text_file_impl(&sibling, "keep-me", "LF", None, false).unwrap();
        let written =
            write_text_file_impl(&tasks, "{\"schemaVersion\":1,\"tasks\":[]}\n", "LF", None, false)
                .unwrap();

        assert!(written.mtime_ms > 0);
        assert_eq!(fs::read_to_string(&sibling).unwrap(), "keep-me");
        assert!(fs::read_to_string(&tasks).unwrap().contains("\"schemaVersion\":1"));
    }

    #[test]
    fn atomic_binary_write_saves_bytes_under_authorized_path() {
        let dir = tempdir().unwrap();
        let target = dir.path().join(".matter").join("diagrams").join("arch.png");
        let payload = [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A];

        let written = write_binary_file_impl(&target, &payload).unwrap();
        assert_eq!(written.size_bytes, payload.len() as u64);
        assert_eq!(fs::read(&target).unwrap(), payload);
    }
}
