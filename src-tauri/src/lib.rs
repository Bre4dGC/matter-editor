mod fs_commands;
mod project_info;
mod search;
mod security;
mod terminal;
mod watcher;

use security::AuthorizedPaths;
use tauri::Manager;
use terminal::TerminalManager;
use watcher::WorkspaceWatcher;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let app = tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_store::Builder::new().build())
        .manage(AuthorizedPaths::new())
        .manage(WorkspaceWatcher::default())
        .manage(TerminalManager::new())
        .invoke_handler(tauri::generate_handler![
            fs_commands::authorize_workspace,
            fs_commands::authorize_file,
            fs_commands::read_dir_lazy,
            fs_commands::read_text_file,
            fs_commands::write_text_file,
            fs_commands::write_binary_file,
            fs_commands::create_entry,
            fs_commands::rename_entry,
            fs_commands::delete_entry,
            fs_commands::stat_file,
            project_info::inspect_workspace,
            search::search_workspace,
            search::list_workspace_files,
            watcher::watch_workspace,
            watcher::unwatch_workspace,
            terminal::terminal_list_shells,
            terminal::terminal_spawn,
            terminal::terminal_write,
            terminal::terminal_resize,
            terminal::terminal_kill,
        ])
        .build(tauri::generate_context!())
        .expect("error while building Matter Tauri application");

    app.run(|app_handle, event| {
        if matches!(event, tauri::RunEvent::Exit) {
            app_handle.state::<TerminalManager>().kill_all();
        }
    });
}
