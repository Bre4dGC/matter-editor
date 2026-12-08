use std::collections::HashSet;
use std::fs;
use std::path::Path;

use ignore::WalkBuilder;
use regex::RegexBuilder;
use serde::{Deserialize, Serialize};
use tauri::State;

use crate::fs_commands::decode_bytes;
use crate::security::AuthorizedPaths;

const MAX_SEARCHABLE_FILE_BYTES: u64 = 2 * 1024 * 1024;

#[derive(Debug, Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct SearchMatchDto {
    pub line_number: usize,
    pub column: usize,
    pub match_length: usize,
    pub line_text: String,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct FileSearchResultDto {
    pub path: String,
    pub relative_path: String,
    pub matches: Vec<SearchMatchDto>,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct WorkspaceSearchResponse {
    pub files: Vec<FileSearchResultDto>,
    pub total_matches: usize,
    pub truncated: bool,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct WorkspaceFileItem {
    pub path: String,
    pub relative_path: String,
    pub name: String,
}

#[tauri::command]
pub async fn search_workspace(
    root: String,
    query: String,
    case_sensitive: bool,
    whole_word: bool,
    use_regex: bool,
    excluded_dirs: Option<Vec<String>>,
    max_results: Option<usize>,
    auth: State<'_, AuthorizedPaths>,
) -> Result<WorkspaceSearchResponse, String> {
    let canonical_root = auth
        .validate_existing(Path::new(&root))
        .map_err(|e| e.to_string())?;
    let excludes = excluded_dirs.unwrap_or_else(default_excluded_dirs);
    let limit = max_results.unwrap_or(500);

    tauri::async_runtime::spawn_blocking(move || {
        search_workspace_impl(
            &canonical_root,
            &query,
            case_sensitive,
            whole_word,
            use_regex,
            &excludes,
            limit,
        )
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn list_workspace_files(
    root: String,
    excluded_dirs: Option<Vec<String>>,
    max_files: Option<usize>,
    auth: State<'_, AuthorizedPaths>,
) -> Result<Vec<WorkspaceFileItem>, String> {
    let canonical_root = auth
        .validate_existing(Path::new(&root))
        .map_err(|e| e.to_string())?;
    let excludes = excluded_dirs.unwrap_or_else(default_excluded_dirs);
    let limit = max_files.unwrap_or(5000);

    tauri::async_runtime::spawn_blocking(move || {
        list_workspace_files_impl(&canonical_root, &excludes, limit)
    })
    .await
    .map_err(|e| e.to_string())?
}

pub fn default_excluded_dirs() -> Vec<String> {
    vec![
        "node_modules".to_string(),
        ".git".to_string(),
        "dist".to_string(),
        "build".to_string(),
        "target".to_string(),
        ".next".to_string(),
    ]
}

pub fn search_workspace_impl(
    root: &Path,
    query: &str,
    case_sensitive: bool,
    whole_word: bool,
    use_regex: bool,
    excluded_dirs: &[String],
    max_results: usize,
) -> Result<WorkspaceSearchResponse, String> {
    if query.is_empty() {
        return Ok(WorkspaceSearchResponse {
            files: Vec::new(),
            total_matches: 0,
            truncated: false,
        });
    }

    let pattern = if use_regex {
        if whole_word {
            format!(r"\b(?:{})\b", query)
        } else {
            query.to_string()
        }
    } else {
        let escaped = regex::escape(query);
        if whole_word {
            format!(r"\b{}\b", escaped)
        } else {
            escaped
        }
    };

    let matcher = RegexBuilder::new(&pattern)
        .case_insensitive(!case_sensitive)
        .build()
        .map_err(|e| format!("Invalid search pattern: {}", e))?;

    let excluded: HashSet<String> = excluded_dirs.iter().cloned().collect();
    let mut files = Vec::new();
    let mut total_matches = 0usize;
    let mut truncated = false;

    let walker = WalkBuilder::new(root)
        .hidden(false)
        .git_ignore(true)
        .filter_entry(move |entry| {
            if entry.depth() == 0 {
                return true;
            }
            if entry.file_type().map(|ft| ft.is_dir()).unwrap_or(false) {
                let name = entry.file_name().to_string_lossy();
                return !excluded.contains(name.as_ref());
            }
            true
        })
        .build();

    for result in walker {
        if total_matches >= max_results {
            truncated = true;
            break;
        }
        let entry = match result {
            Ok(e) => e,
            Err(_) => continue,
        };
        if !entry.file_type().map(|ft| ft.is_file()).unwrap_or(false) {
            continue;
        }
        let meta = match entry.metadata() {
            Ok(m) => m,
            Err(_) => continue,
        };
        if meta.len() > MAX_SEARCHABLE_FILE_BYTES {
            continue;
        }
        let bytes = match fs::read(entry.path()) {
            Ok(b) => b,
            Err(_) => continue,
        };
        let (_, text, is_binary) = decode_bytes(&bytes);
        if is_binary {
            continue;
        }

        let mut file_matches = Vec::new();
        for (idx, line) in text.lines().enumerate() {
            for m in matcher.find_iter(line) {
                let char_col = line[..m.start()].chars().count() + 1;
                let match_len = m.as_str().chars().count();
                let preview: String = line.chars().take(240).collect();
                file_matches.push(SearchMatchDto {
                    line_number: idx + 1,
                    column: char_col,
                    match_length: match_len,
                    line_text: preview,
                });
                total_matches += 1;
                if total_matches >= max_results {
                    truncated = true;
                    break;
                }
            }
            if truncated {
                break;
            }
        }

        if !file_matches.is_empty() {
            let rel = entry
                .path()
                .strip_prefix(root)
                .unwrap_or(entry.path())
                .to_string_lossy()
                .replace('\\', "/");
            files.push(FileSearchResultDto {
                path: entry.path().to_string_lossy().into_owned(),
                relative_path: rel,
                matches: file_matches,
            });
        }
    }

    Ok(WorkspaceSearchResponse {
        files,
        total_matches,
        truncated,
    })
}

pub fn list_workspace_files_impl(
    root: &Path,
    excluded_dirs: &[String],
    max_files: usize,
) -> Result<Vec<WorkspaceFileItem>, String> {
    let excluded: HashSet<String> = excluded_dirs.iter().cloned().collect();
    let mut items = Vec::new();

    let walker = WalkBuilder::new(root)
        .hidden(false)
        .git_ignore(true)
        .filter_entry(move |entry| {
            if entry.depth() == 0 {
                return true;
            }
            if entry.file_type().map(|ft| ft.is_dir()).unwrap_or(false) {
                let name = entry.file_name().to_string_lossy();
                return !excluded.contains(name.as_ref());
            }
            true
        })
        .build();

    for result in walker {
        if items.len() >= max_files {
            break;
        }
        let entry = match result {
            Ok(e) => e,
            Err(_) => continue,
        };
        if !entry.file_type().map(|ft| ft.is_file()).unwrap_or(false) {
            continue;
        }
        let rel = entry
            .path()
            .strip_prefix(root)
            .unwrap_or(entry.path())
            .to_string_lossy()
            .replace('\\', "/");
        let name = entry.file_name().to_string_lossy().into_owned();
        items.push(WorkspaceFileItem {
            path: entry.path().to_string_lossy().into_owned(),
            relative_path: rel,
            name,
        });
    }

    items.sort_by(|a, b| a.relative_path.to_lowercase().cmp(&b.relative_path.to_lowercase()));
    Ok(items)
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::tempdir;

    #[test]
    fn searches_workspace_and_skips_excluded_dirs() {
        let dir = tempdir().unwrap();
        let src = dir.path().join("src");
        let nm = dir.path().join("node_modules").join("pkg");
        fs::create_dir_all(&src).unwrap();
        fs::create_dir_all(&nm).unwrap();

        fs::write(src.join("app.ts"), "export const matterTheme = 'cobalt';\n").unwrap();
        fs::write(nm.join("dep.js"), "const matterTheme = 'ignored';\n").unwrap();

        let res = search_workspace_impl(
            dir.path(),
            "matterTheme",
            true,
            true,
            false,
            &default_excluded_dirs(),
            100,
        )
        .unwrap();

        assert_eq!(res.total_matches, 1);
        assert_eq!(res.files.len(), 1);
        assert_eq!(res.files[0].relative_path, "src/app.ts");
    }
}
