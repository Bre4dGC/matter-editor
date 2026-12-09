use std::collections::{HashMap, HashSet};
use std::fs;
use std::path::{Path, PathBuf};

use ignore::WalkBuilder;
use serde::{Deserialize, Serialize};
use tauri::State;

use crate::security::AuthorizedPaths;

const MAX_INSPECTED_CODE_FILES: usize = 2_500;
const MAX_MANIFEST_BYTES: u64 = 256 * 1024;
const RELIABLE_MIN_FILES: usize = 3;
const RELIABLE_MIN_BYTES: u64 = 1024;

#[derive(Debug, Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct LanguageBreakdownItem {
    pub name: String,
    pub bytes: u64,
    pub file_count: usize,
    pub percentage: Option<f64>,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct WorkspaceOverviewDto {
    pub root_path: String,
    pub name: String,
    pub git_branch: Option<String>,
    pub languages: Vec<LanguageBreakdownItem>,
    pub has_reliable_language_stats: bool,
    pub frameworks: Vec<String>,
    pub total_code_files: usize,
    pub sampled_partial: bool,
}

#[tauri::command]
pub async fn inspect_workspace(
    root: String,
    excluded_dirs: Option<Vec<String>>,
    auth: State<'_, AuthorizedPaths>,
) -> Result<WorkspaceOverviewDto, String> {
    let canonical_root = auth
        .validate_existing(Path::new(&root))
        .map_err(|e| e.to_string())?;
    let excludes = excluded_dirs.unwrap_or_default();

    tauri::async_runtime::spawn_blocking(move || inspect_workspace_impl(&canonical_root, &excludes))
        .await
        .map_err(|e| e.to_string())?
}

pub fn inspect_workspace_impl(
    root: &Path,
    excluded_dirs: &[String],
) -> Result<WorkspaceOverviewDto, String> {
    let root_path = root.to_string_lossy().into_owned();
    let name = root
        .file_name()
        .map(|n| n.to_string_lossy().into_owned())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| root_path.clone());

    let git_branch = read_git_branch(root);
    let frameworks = detect_frameworks(root);

    let mut excluded: HashSet<String> = built_in_excluded_dirs()
        .iter()
        .map(|s| (*s).to_string())
        .collect();
    for item in excluded_dirs {
        if !item.trim().is_empty() {
            excluded.insert(item.trim().to_string());
        }
    }

    let walker = WalkBuilder::new(root)
        .hidden(false)
        .git_ignore(true)
        .filter_entry(move |entry| {
            if entry.depth() == 0 {
                return true;
            }
            if entry.file_type().map(|ft| ft.is_dir()).unwrap_or(false) {
                let dir_name = entry.file_name().to_string_lossy();
                return !excluded.contains(dir_name.as_ref());
            }
            true
        })
        .build();

    let mut stats: HashMap<&'static str, (u64, usize)> = HashMap::new();
    let mut total_code_files: usize = 0;
    let mut total_code_bytes: u64 = 0;
    let mut sampled_partial = false;

    for result in walker {
        let entry = match result {
            Ok(e) => e,
            Err(_) => continue,
        };
        if !entry.file_type().map(|ft| ft.is_file()).unwrap_or(false) {
            continue;
        }
        let path = entry.path();
        if is_generated_or_lockfile(path) {
            continue;
        }
        let Some(lang) = language_for_path(path) else {
            continue;
        };

        if total_code_files >= MAX_INSPECTED_CODE_FILES {
            sampled_partial = true;
            break;
        }

        let len = entry.metadata().map(|m| m.len()).unwrap_or(0);
        total_code_files += 1;
        total_code_bytes = total_code_bytes.saturating_add(len);
        let bucket = stats.entry(lang).or_insert((0, 0));
        bucket.0 = bucket.0.saturating_add(len);
        bucket.1 += 1;
    }

    let mut sorted: Vec<(&'static str, u64, usize)> = stats
        .into_iter()
        .map(|(lang, (bytes, count))| (lang, bytes, count))
        .collect();
    sorted.sort_by(|a, b| b.1.cmp(&a.1).then_with(|| b.2.cmp(&a.2)).then_with(|| a.0.cmp(b.0)));

    let has_reliable_language_stats =
        !sampled_partial && total_code_files >= RELIABLE_MIN_FILES && total_code_bytes >= RELIABLE_MIN_BYTES;

    let mut condensed: Vec<(String, u64, usize)> = Vec::new();
    for (idx, (lang, bytes, count)) in sorted.into_iter().enumerate() {
        if idx < 4 {
            condensed.push((lang.to_string(), bytes, count));
        } else if let Some(other) = condensed.get_mut(4) {
            other.1 = other.1.saturating_add(bytes);
            other.2 += count;
        } else {
            condensed.push(("Other".to_string(), bytes, count));
        }
    }

    let total_for_filter = condensed.len();
    let mut languages: Vec<LanguageBreakdownItem> = Vec::new();
    for (lang, bytes, file_count) in condensed {
        let percentage = if has_reliable_language_stats && total_code_bytes > 0 {
            let pct = ((bytes as f64 / total_code_bytes as f64) * 1000.0).round() / 10.0;
            if pct < 0.5 && total_for_filter > 1 && lang != "Other" {
                continue;
            }
            Some(pct)
        } else {
            None
        };
        languages.push(LanguageBreakdownItem {
            name: lang,
            bytes,
            file_count,
            percentage,
        });
    }

    Ok(WorkspaceOverviewDto {
        root_path,
        name,
        git_branch,
        languages,
        has_reliable_language_stats,
        frameworks,
        total_code_files,
        sampled_partial,
    })
}

fn built_in_excluded_dirs() -> &'static [&'static str] {
    &[
        "node_modules",
        ".git",
        "target",
        "dist",
        "build",
        "out",
        ".next",
        ".nuxt",
        ".svelte-kit",
        ".turbo",
        ".cache",
        "coverage",
        "vendor",
        "venv",
        ".venv",
        "__pycache__",
        ".mypy_cache",
        ".pytest_cache",
        "Pods",
        "DerivedData",
        "bin",
        "obj",
        ".idea",
        ".vscode",
    ]
}

fn is_generated_or_lockfile(path: &Path) -> bool {
    let Some(name) = path.file_name().and_then(|n| n.to_str()) else {
        return false;
    };
    let lower = name.to_lowercase();
    matches!(
        lower.as_str(),
        "package-lock.json"
            | "pnpm-lock.yaml"
            | "yarn.lock"
            | "cargo.lock"
            | "poetry.lock"
            | "composer.lock"
    ) || lower.ends_with(".min.js")
        || lower.ends_with(".min.css")
        || lower.ends_with(".map")
        || lower.ends_with(".d.ts")
}

fn language_for_path(path: &Path) -> Option<&'static str> {
    let ext = path.extension()?.to_str()?.to_lowercase();
    match ext.as_str() {
        "ts" | "tsx" | "mts" | "cts" => Some("TypeScript"),
        "js" | "jsx" | "mjs" | "cjs" => Some("JavaScript"),
        "rs" => Some("Rust"),
        "py" | "pyi" => Some("Python"),
        "go" => Some("Go"),
        "java" => Some("Java"),
        "kt" | "kts" => Some("Kotlin"),
        "c" | "h" => Some("C"),
        "cpp" | "cc" | "cxx" | "hpp" | "hxx" => Some("C++"),
        "cs" => Some("C#"),
        "swift" => Some("Swift"),
        "rb" => Some("Ruby"),
        "php" => Some("PHP"),
        "html" | "htm" => Some("HTML"),
        "css" | "scss" | "sass" | "less" => Some("CSS"),
        "vue" => Some("Vue"),
        "svelte" => Some("Svelte"),
        "sql" => Some("SQL"),
        "sh" | "bash" | "zsh" | "ps1" => Some("Shell"),
        "lua" => Some("Lua"),
        "dart" => Some("Dart"),
        "zig" => Some("Zig"),
        _ => None,
    }
}

fn read_bounded_text(path: &Path, max_bytes: u64) -> Option<String> {
    let meta = fs::metadata(path).ok()?;
    if !meta.is_file() || meta.len() > max_bytes {
        return None;
    }
    fs::read_to_string(path).ok()
}

fn read_git_branch(root: &Path) -> Option<String> {
    let dot_git = root.join(".git");
    let head_path: PathBuf = if dot_git.is_dir() {
        dot_git.join("HEAD")
    } else if dot_git.is_file() {
        let pointer = read_bounded_text(&dot_git, 512)?;
        let raw_dir = pointer
            .lines()
            .next()?
            .strip_prefix("gitdir:")?
            .trim();
        let resolved = Path::new(raw_dir);
        if resolved.is_absolute() {
            resolved.join("HEAD")
        } else {
            root.join(resolved).join("HEAD")
        }
    } else {
        return None;
    };

    let head = read_bounded_text(&head_path, 512)?;
    let line = head.lines().next()?.trim();
    if let Some(ref_path) = line.strip_prefix("ref:") {
        let trimmed = ref_path.trim();
        if let Some(branch) = trimmed.strip_prefix("refs/heads/") {
            return Some(branch.to_string());
        }
        return trimmed.rsplit('/').next().map(|s| s.to_string());
    }
    if line.len() >= 7 && line.chars().all(|c| c.is_ascii_hexdigit()) {
        return Some(line[..7].to_string());
    }
    None
}

fn push_unique_framework(list: &mut Vec<String>, name: &str) {
    if list.len() < 4 && !list.iter().any(|existing| existing == name) {
        list.push(name.to_string());
    }
}

fn detect_frameworks(root: &Path) -> Vec<String> {
    let mut frameworks = Vec::new();

    if root.join("src-tauri/tauri.conf.json").is_file() || root.join("tauri.conf.json").is_file() {
        push_unique_framework(&mut frameworks, "Tauri");
    }

    if let Some(pkg_raw) = read_bounded_text(&root.join("package.json"), MAX_MANIFEST_BYTES) {
        if let Ok(pkg) = serde_json::from_str::<serde_json::Value>(&pkg_raw) {
            let mut dep_keys: HashSet<String> = HashSet::new();
            for section in ["dependencies", "devDependencies", "peerDependencies"] {
                if let Some(obj) = pkg.get(section).and_then(|v| v.as_object()) {
                    for key in obj.keys() {
                        dep_keys.insert(key.clone());
                    }
                }
            }
            let js_rules: &[(&[&str], &str)] = &[
                (&["@tauri-apps/api", "@tauri-apps/cli"], "Tauri"),
                (&["next"], "Next.js"),
                (&["react", "react-dom"], "React"),
                (&["vue"], "Vue"),
                (&["svelte"], "Svelte"),
                (&["@angular/core"], "Angular"),
                (&["astro"], "Astro"),
                (&["electron"], "Electron"),
                (&["vite"], "Vite"),
                (&["tailwindcss", "@tailwindcss/vite"], "Tailwind CSS"),
                (&["@nestjs/core"], "NestJS"),
                (&["fastify"], "Fastify"),
                (&["express"], "Express"),
            ];
            for (keys, label) in js_rules {
                if keys.iter().any(|k| dep_keys.contains(*k)) {
                    push_unique_framework(&mut frameworks, label);
                }
            }
        }
    }

    if let Some(cargo_raw) = read_bounded_text(&root.join("Cargo.toml"), MAX_MANIFEST_BYTES) {
        let mut in_deps = false;
        let mut cargo_deps: HashSet<String> = HashSet::new();
        for raw_line in cargo_raw.lines() {
            let line = raw_line.trim();
            if line.is_empty() || line.starts_with('#') {
                continue;
            }
            if line.starts_with('[') && line.ends_with(']') {
                let section = line.trim_matches(|c| c == '[' || c == ']').trim();
                in_deps = matches!(
                    section,
                    "dependencies" | "dev-dependencies" | "build-dependencies"
                ) || section.ends_with(".dependencies");
                continue;
            }
            if in_deps {
                if let Some((key, _)) = line.split_once('=') {
                    cargo_deps.insert(key.trim().to_string());
                }
            }
        }
        for (crate_name, label) in [
            ("tauri", "Tauri"),
            ("axum", "Axum"),
            ("actix-web", "Actix"),
            ("tokio", "Tokio"),
        ] {
            if cargo_deps.contains(crate_name) {
                push_unique_framework(&mut frameworks, label);
            }
        }
    }

    for py_manifest in ["pyproject.toml", "requirements.txt"] {
        if let Some(py_raw) = read_bounded_text(&root.join(py_manifest), MAX_MANIFEST_BYTES) {
            let lower = py_raw.to_lowercase();
            for (needle, label) in [
                ("fastapi", "FastAPI"),
                ("django", "Django"),
                ("flask", "Flask"),
            ] {
                if lower.contains(needle) {
                    push_unique_framework(&mut frameworks, label);
                }
            }
        }
    }

    frameworks
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::tempdir;

    #[test]
    fn detects_languages_frameworks_and_git_branch_while_excluding_vendor_dirs() {
        let dir = tempdir().unwrap();
        let src = dir.path().join("src");
        let nm = dir.path().join("node_modules").join("huge-vendor");
        let git = dir.path().join(".git");
        fs::create_dir_all(&src).unwrap();
        fs::create_dir_all(&nm).unwrap();
        fs::create_dir_all(&git).unwrap();

        fs::write(git.join("HEAD"), "ref: refs/heads/feat/living-motion\n").unwrap();
        fs::write(
            dir.path().join("package.json"),
            r#"{"name":"sample","dependencies":{"react":"^19.0.0"},"devDependencies":{"vite":"^7.0.0"}}"#,
        )
        .unwrap();

        let ts_body = "export function computeMotion(x: number): number {\n  return x * 1.618;\n}\n".repeat(12);
        fs::write(src.join("a.ts"), &ts_body).unwrap();
        fs::write(src.join("b.tsx"), &ts_body).unwrap();
        fs::write(src.join("c.rs"), "pub fn tick() -> u32 { 42 }\n".repeat(10)).unwrap();
        fs::write(nm.join("ignored.js"), "console.log('ignored');\n".repeat(200)).unwrap();
        fs::write(src.join("bundle.min.js"), "x=1;".repeat(400)).unwrap();

        let overview = inspect_workspace_impl(dir.path(), &[]).unwrap();
        assert_eq!(overview.git_branch.as_deref(), Some("feat/living-motion"));
        assert!(overview.frameworks.contains(&"React".to_string()));
        assert!(overview.frameworks.contains(&"Vite".to_string()));
        assert!(overview.has_reliable_language_stats);
        assert_eq!(overview.total_code_files, 3);
        assert_eq!(overview.languages[0].name, "TypeScript");
        assert!(overview.languages[0].percentage.is_some());
        assert!(!overview.languages.iter().any(|l| l.name == "JavaScript"));
    }

    #[test]
    fn omits_percentages_when_code_sample_is_too_small() {
        let dir = tempdir().unwrap();
        fs::write(dir.path().join("tiny.ts"), "export const x = 1;\n").unwrap();

        let overview = inspect_workspace_impl(dir.path(), &[]).unwrap();
        assert!(!overview.has_reliable_language_stats);
        assert_eq!(overview.languages.len(), 1);
        assert_eq!(overview.languages[0].name, "TypeScript");
        assert!(overview.languages[0].percentage.is_none());
    }

    #[test]
    fn returns_empty_languages_for_docs_only_workspace() {
        let dir = tempdir().unwrap();
        fs::write(dir.path().join("README.md"), "# Notes\n\nJust markdown.").unwrap();
        fs::write(dir.path().join("config.json"), "{}").unwrap();

        let overview = inspect_workspace_impl(dir.path(), &[]).unwrap();
        assert!(overview.languages.is_empty());
        assert!(!overview.has_reliable_language_stats);
        assert_eq!(overview.git_branch, None);
    }

    #[test]
    fn unauthorized_workspace_fails_security_validation() {
        let allowed = tempdir().unwrap();
        let blocked = tempdir().unwrap();
        let auth = AuthorizedPaths::new();
        auth.authorize_workspace(allowed.path()).unwrap();

        assert!(auth.validate_existing(blocked.path()).is_err());
    }
}
