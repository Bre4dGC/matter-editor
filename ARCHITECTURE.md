# Matter — Architecture & Engineering Decisions

## 1. System Architecture

Matter separates the **React 19 application shell**, the **CodeMirror 6 editing core**, and the **Tauri 2 Rust native backend** across explicit boundaries:

```
React 19 Shell (Zustand metadata + Base UI + Tailwind 4)
        │
        ▼ (EditorController)
CodeMirror 6 Core (Single EditorView + DocumentRegistry + Compartments)
        │
        ▼ (src/services/platform.ts)
Tauri 2 Rust Backend (AuthorizedPaths + fs_commands + search + watcher)
```

---

## 2. CodeMirror 6 Core (`src/editor/`)

- **Single Persistent `EditorView` (`EditorHost`)**:
  - One `EditorView` instance is mounted inside `EditorWorkspace`. Switching tabs snapshots the outgoing `EditorState` and `scrollTop`/`scrollLeft`, swaps to the target `EditorState` via `view.setState(record.state)`, and restores scroll position in `requestAnimationFrame`.
  - Future split editor groups only require instantiating an additional `EditorHost` sharing the same `DocumentRegistry`.
- **Stable `DocumentRegistry`**:
  - Stores one `DocumentRecord` per open document containing `EditorState`, `savedText: Text`, `scrollTop`, `scrollLeft`, `diskMtimeMs`, `encoding`, `lineEnding`, and `savedVersion`.
  - Dirty state is computed by `nextState.doc.eq(record.savedText)`, so undoing back to the saved snapshot accurately clears the dirty badge.
- **Dynamic `Compartment`s (`EditorCompartments`)**:
  - Language, tab size, indentation unit, word wrap, line numbers, active line, bracket matching, code folding, autocomplete, read-only state, typography, selection match highlighting, and JSON linting are each backed by a `Compartment`.
  - Preference updates reconfigure both the active `EditorView` and cached inactive `EditorState`s without recreating `EditorState` or losing undo history.
- **Zero Document Text in React/Zustand**:
  - `useEditorStore` stores only lightweight tab metadata (`id`, `path`, `name`, `isDirty`, `isPinned`, `languageId`, `encoding`, `lineEnding`).
  - Caret position and selection counts flow through an `rAF`-throttled callback into an isolated `useCursorStore`, keeping typing completely off the React render path.
- **Decoupled Language Intelligence (`languageService.ts`)**:
  - Syntax highlighting (Lezer grammars) is cleanly separated from semantic intelligence (`LanguageServiceProvider`).
  - Only real diagnostics (currently JSON syntax validation wired into `@codemirror/lint`) are surfaced in the editor and Problems panel.

---

## 3. Material 3 Expressive Design System & `md3.io` Evaluation

- **`md3.io` (`material` v3) Evaluation**:
  - Evaluated `material` (`floor/material`) for React 19 compatibility. While it supports React 19 via `material/react`, it relies on custom element wrappers and global CSS cascade layers (`mtrl.*`) sized primarily for web/mobile touch layouts, creating CSS cascade friction with Tailwind CSS 4 `@layer` and compact desktop code-editor ergonomics.
  - **Chosen Solution**: A native **Material 3 Expressive CSS token system** (`src/styles/tokens.css`) paired with **Base UI (`@base-ui/react`)** accessible headless primitives, **Lucide** icons, self-hosted variable fonts (`Roboto Flex Variable` + `JetBrains Mono Variable`), and **`motion/react` (`LazyMotion`)**.
- **Surface Hierarchy**:
  - Titlebar & Navigation Rail (`--md-sys-color-surface-container-low`) → Explorer & Bottom Panel (`--md-sys-color-surface-container`) → Inset Editor Canvas (`--md-sys-color-surface`) → Floating Command Palette / Quick Open / Dialogs (`--md-sys-color-surface-container-high`).
  - Both UI chrome and CodeMirror syntax tokens read from CSS variables so theme and accent updates are instantaneous.

---

## 4. Tauri 2 Rust Security & Native Integration (`src-tauri/`)

- **Least-Privilege Capabilities (`src-tauri/capabilities/default.json`)**:
  - Grants only `core:default`, explicit `core:window:*` titlebar controls, `dialog:default`, and `store:default`. No broad `fs` or `shell` scopes are exposed to the WebView.
- **`AuthorizedPaths` Guard (`src-tauri/src/security.rs`)**:
  - Every filesystem, search, and watcher command validates paths against an in-memory allowlist populated only via native OS dialogs or explicit workspace/file authorizations.
  - Uses `dunce::canonicalize` (stripping Windows `\\?\` UNC prefixes) and ancestor validation with `..` traversal rejection.
- **Safe File I/O (`fs_commands.rs`)**:
  - Binary detection, multi-encoding decoding (`encoding_rs`: UTF-8, UTF-8 BOM, UTF-16 LE/BE, Windows-1252), `LF`/`CRLF` preservation, atomic temp-file writes with `sync_all()`, and `mtime_ms` conflict detection.
- **Fast Search & Watching (`search.rs`, `watcher.rs`)**:
  - Workspace search uses `ignore::WalkBuilder` + `regex` on `spawn_blocking` threads; `notify-debouncer-mini` emits `matter://fs-changed` events.

---

## 5. Known Limitations & Future Roadmap

### Known Limitations
- **LSP Diagnostics**: Only JSON syntax validation is wired in the MVP; TypeScript/Rust/Python semantic diagnostics await an out-of-process LSP client bridge.
- **Single Editor Group**: Split editor panes are supported architecturally via `EditorHost` + shared `DocumentRegistry`, but only a single group is exposed in the MVP UI.
- **Very Large Files**: Files `> 2 MB` disable heavy extensions (folding, autocomplete, selection match highlight); files `> 20 MB` are blocked from loading into memory.

### Future Roadmap
1. Split editor groups & drag-and-drop tab reordering across groups.
2. Out-of-process LSP client (`rust-analyzer`, `typescript-language-server`, `pyright`) implementing `LanguageServiceProvider`.
3. Integrated terminal panel via `portable-pty` in Rust.
4. Git status gutter/tree badges and inline diff viewer (`@codemirror/merge`).
5. User-customizable keybindings JSON editor and custom syntax theme presets.
