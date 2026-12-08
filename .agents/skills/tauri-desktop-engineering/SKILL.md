---
name: tauri-desktop-engineering
description: >-
  Guides Tauri 2 Rust backend commands, capabilities, AuthorizedPaths security validation,
  Windows path handling, atomic file writes, and frontend IPC integration. Use when editing
  src-tauri/ or src/services/platform.ts.
---

# Tauri 2 Desktop Engineering Skill

## Security Model
1. **Least-Privilege Capabilities**: Keep `src-tauri/capabilities/default.json` restricted to `core:default`, explicit `core:window:*` actions, `dialog:default`, and `store:default`. Do NOT grant unrestricted `fs:*` or `shell:*` permissions.
2. **AuthorizedPaths Guard (`src-tauri/src/security.rs`)**:
   - Every filesystem/search/watcher command MUST validate input paths through `AuthorizedPaths`.
   - Paths are only authorized via native OS pickers (`dialog`), explicit `authorize_workspace` / `authorize_file` calls for persisted recent entries, or child paths under an authorized workspace root.
   - Always normalize with `dunce::canonicalize` to strip Windows `\\?\` UNC prefixes and block `..` / symlink escapes.
   - For non-existent targets (create/save-as), canonicalize the nearest existing ancestor and reject `..` segments.

## Filesystem Reliability
- **Reads**: Detect binary content (NUL bytes / invalid UTF-8 ratio), decode UTF-8 / UTF-16 / Windows-1252 via `encoding_rs`, detect `LF` vs `CRLF`, and flag large files (`> 2 MB` warning, `> 20 MB` read-only/guard).
- **Atomic Writes**: Check `expected_mtime_ms` before overwriting (unless `force == true`) to prevent clobbering external edits. Write to a sibling temp file and rename/replace atomically, returning the updated `mtime_ms`.
- **Search**: Use `ignore::WalkBuilder` + `regex`, skipping `.git`, `node_modules`, `dist`, `build`, `target`, and binary/oversized files.

## Verification
Run `cargo test --manifest-path src-tauri/Cargo.toml` after any Rust change.
