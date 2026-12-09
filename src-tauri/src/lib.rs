mod fs_commands;
mod project_info;
mod search;
mod security;
mod watcher;

use security::AuthorizedPaths;
use watcher::WorkspaceWatcher;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_store::Builder::new().build())
        .manage(AuthorizedPaths::new())
        .manage(WorkspaceWatcher::default())
        .invoke_handler(tauri::generate_handler![
            fs_commands::authorize_workspace,
            fs_commands::authorize_file,
            fs_commands::read_dir_lazy,
            fs_commands::read_text_file,
            fs_commands::write_text_file,
            fs_commands::create_entry,
            fs_commands::rename_entry,
            fs_commands::delete_entry,
            fs_commands::stat_file,
            project_info::inspect_workspace,
            search::search_workspace,
            search::list_workspace_files,
            watcher::watch_workspace,
            watcher::unwatch_workspace,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Matter Tauri application");
}
