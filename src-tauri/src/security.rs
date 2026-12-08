use std::collections::HashSet;
use std::path::{Component, Path, PathBuf};
use std::sync::RwLock;

use thiserror::Error;

#[derive(Debug, Error)]
pub enum SecurityError {
    #[error("Path is empty or invalid")]
    InvalidPath,
    #[error("Path traversal segments ('..') are not allowed")]
    PathTraversal,
    #[error("Access denied: path '{0}' is outside authorized workspaces or files")]
    Unauthorized(String),
    #[error("Filesystem error: {0}")]
    Io(#[from] std::io::Error),
}

/// Tracks workspace roots and individual files explicitly authorized by the user
/// (via native OS picker dialogs or persisted recent entries).
#[derive(Default)]
pub struct AuthorizedPaths {
    workspaces: RwLock<HashSet<PathBuf>>,
    files: RwLock<HashSet<PathBuf>>,
}

impl AuthorizedPaths {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn authorize_workspace(&self, path: &Path) -> Result<PathBuf, SecurityError> {
        let canonical = canonicalize_clean(path)?;
        if !canonical.is_dir() {
            return Err(SecurityError::InvalidPath);
        }
        if let Ok(mut guard) = self.workspaces.write() {
            guard.insert(canonical.clone());
        }
        Ok(canonical)
    }

    pub fn authorize_file(&self, path: &Path) -> Result<PathBuf, SecurityError> {
        let canonical = canonicalize_clean(path)?;
        if let Ok(mut guard) = self.files.write() {
            guard.insert(canonical.clone());
        }
        Ok(canonical)
    }

    /// Authorizes a destination file path chosen via native Save As dialog.
    /// Canonicalizes the nearest existing parent directory and appends remaining segments.
    pub fn authorize_save_target(&self, path: &Path) -> Result<PathBuf, SecurityError> {
        let normalized = normalize_nonexistent_path(path)?;
        if let Ok(mut guard) = self.files.write() {
            guard.insert(normalized.clone());
        }
        Ok(normalized)
    }

    /// Validates an existing path against authorized workspaces or files.
    pub fn validate_existing(&self, path: &Path) -> Result<PathBuf, SecurityError> {
        let canonical = canonicalize_clean(path)?;
        if self.is_authorized(&canonical) {
            Ok(canonical)
        } else {
            Err(SecurityError::Unauthorized(canonical.display().to_string()))
        }
    }

    /// Validates a path that may not exist yet (e.g., creating a nested file or renaming).
    pub fn validate_new_target(&self, path: &Path) -> Result<PathBuf, SecurityError> {
        let normalized = normalize_nonexistent_path(path)?;
        if self.is_authorized(&normalized) {
            Ok(normalized)
        } else {
            Err(SecurityError::Unauthorized(normalized.display().to_string()))
        }
    }

    pub fn is_authorized(&self, candidate: &Path) -> bool {
        if let Ok(workspaces) = self.workspaces.read() {
            if workspaces.iter().any(|root| candidate.starts_with(root)) {
                return true;
            }
        }
        if let Ok(files) = self.files.read() {
            if files.contains(candidate) {
                return true;
            }
        }
        false
    }
}

pub fn canonicalize_clean(path: &Path) -> Result<PathBuf, SecurityError> {
    if path.as_os_str().is_empty() {
        return Err(SecurityError::InvalidPath);
    }
    Ok(dunce::canonicalize(path)?)
}

fn normalize_nonexistent_path(path: &Path) -> Result<PathBuf, SecurityError> {
    if path.as_os_str().is_empty() {
        return Err(SecurityError::InvalidPath);
    }
    if path
        .components()
        .any(|component| matches!(component, Component::ParentDir))
    {
        return Err(SecurityError::PathTraversal);
    }

    if path.exists() {
        return canonicalize_clean(path);
    }

    let mut missing_segments: Vec<std::ffi::OsString> = Vec::new();
    let mut current = path.to_path_buf();
    while !current.exists() {
        match current.file_name() {
            Some(name) => missing_segments.push(name.to_os_string()),
            None => return Err(SecurityError::InvalidPath),
        }
        match current.parent() {
            Some(parent) => current = parent.to_path_buf(),
            None => return Err(SecurityError::InvalidPath),
        }
    }

    let mut resolved = canonicalize_clean(&current)?;
    for segment in missing_segments.into_iter().rev() {
        resolved.push(segment);
    }
    Ok(resolved)
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::tempdir;

    #[test]
    fn allows_files_inside_authorized_workspace() {
        let dir = tempdir().unwrap();
        let file = dir.path().join("hello.ts");
        std::fs::write(&file, "const x = 1;").unwrap();

        let auth = AuthorizedPaths::new();
        auth.authorize_workspace(dir.path()).unwrap();

        let validated = auth.validate_existing(&file).unwrap();
        assert!(validated.ends_with("hello.ts"));
    }

    #[test]
    fn blocks_unauthorized_paths_and_parent_traversal() {
        let allowed_dir = tempdir().unwrap();
        let outside_dir = tempdir().unwrap();
        let outside_file = outside_dir.path().join("secret.txt");
        std::fs::write(&outside_file, "secret").unwrap();

        let auth = AuthorizedPaths::new();
        auth.authorize_workspace(allowed_dir.path()).unwrap();

        let err = auth.validate_existing(&outside_file).unwrap_err();
        assert!(matches!(err, SecurityError::Unauthorized(_)));

        let traversal = allowed_dir.path().join("..").join("escape.txt");
        let trav_err = auth.validate_new_target(&traversal).unwrap_err();
        assert!(matches!(trav_err, SecurityError::PathTraversal));
    }

    #[test]
    fn allows_authorized_standalone_file_only() {
        let dir = tempdir().unwrap();
        let picked = dir.path().join("picked.rs");
        let sibling = dir.path().join("sibling.rs");
        std::fs::write(&picked, "fn main() {}").unwrap();
        std::fs::write(&sibling, "fn other() {}").unwrap();

        let auth = AuthorizedPaths::new();
        auth.authorize_file(&picked).unwrap();

        assert!(auth.validate_existing(&picked).is_ok());
        assert!(matches!(
            auth.validate_existing(&sibling),
            Err(SecurityError::Unauthorized(_))
        ));
    }
}
