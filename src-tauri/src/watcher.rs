use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::Duration;

use notify::RecursiveMode;
use notify_debouncer_mini::{new_debouncer, DebounceEventResult, Debouncer};
use serde::Serialize;
use tauri::{AppHandle, Emitter, State};

use crate::security::AuthorizedPaths;

#[derive(Default)]
pub struct WorkspaceWatcher {
    inner: Mutex<Option<ActiveWatcher>>,
}

struct ActiveWatcher {
    _debouncer: Debouncer<notify::RecommendedWatcher>,
    _root: PathBuf,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FsChangePayload {
    pub paths: Vec<String>,
}

#[tauri::command]
pub fn watch_workspace(
    root: String,
    app: AppHandle,
    auth: State<'_, AuthorizedPaths>,
    watcher_state: State<'_, WorkspaceWatcher>,
) -> Result<(), String> {
    let canonical = auth
        .validate_existing(Path::new(&root))
        .map_err(|e| e.to_string())?;

    let app_handle = app.clone();
    let mut debouncer = new_debouncer(
        Duration::from_millis(350),
        move |res: DebounceEventResult| {
            if let Ok(events) = res {
                let paths: Vec<String> = events
                    .into_iter()
                    .map(|ev| ev.path.to_string_lossy().into_owned())
                    .filter(|p| {
                        !p.contains("node_modules")
                            && !p.contains("\\.git\\")
                            && !p.contains("/.git/")
                            && !p.contains(".matter-tmp-")
                    })
                    .collect();
                if !paths.is_empty() {
                    let _ = app_handle.emit("matter://fs-changed", FsChangePayload { paths });
                }
            }
        },
    )
    .map_err(|e| e.to_string())?;

    debouncer
        .watcher()
        .watch(&canonical, RecursiveMode::Recursive)
        .map_err(|e| e.to_string())?;

    if let Ok(mut guard) = watcher_state.inner.lock() {
        *guard = Some(ActiveWatcher {
            _debouncer: debouncer,
            _root: canonical,
        });
    }

    Ok(())
}

#[tauri::command]
pub fn unwatch_workspace(watcher_state: State<'_, WorkspaceWatcher>) -> Result<(), String> {
    if let Ok(mut guard) = watcher_state.inner.lock() {
        *guard = None;
    }
    Ok(())
}
