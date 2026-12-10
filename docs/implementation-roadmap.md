# Matter — Phase 0: Architecture Audit & Implementation Roadmap

**Audit Date:** December 9, 2026  
**Codebase Version:** `0.1.0` (`matter-editor` / `src-tauri` crate `matter`)  
**Design Direction:** *Living Interface — expressive outside, focused inside* (Material 3 Expressive + calm monochrome identity)

---

## 1. Executive Summary & Concrete Audit Findings

Matter has a clean, modular foundation built on **Tauri 2**, **Rust**, **React 19**, **TypeScript (`strict: true`)**, **Vite 7**, **Tailwind CSS 4**, **CodeMirror 6**, **Base UI (`@base-ui/react`)**, **Motion 12**, **Zustand 5**, and **Lucide** icons. The CodeMirror 6 invariants (single persistent `EditorView`, `DocumentRegistry`, `Compartment`-based reconfiguration, zero document text in Zustand) and Tauri 2 security boundaries (`AuthorizedPaths` + least-privilege `capabilities/default.json`) are already well enforced.

Directly inspecting the live codebase surfaced the following concrete realities and gaps that must guide Phases 1–4:

1. **Default Theme Accent vs. Monochrome Identity (`src/store/useSettingsStore.ts`, `index.html`, `src/styles/tokens.css`)**:
   - Although the `monochrome` palette is fully implemented in `src/styles/tokens.css` (lines 270–365), both `DEFAULT_SETTINGS.accent` in `src/store/useSettingsStore.ts` (line 33) and the initial HTML attributes in `index.html` (line 2, `data-accent="cobalt"`) still default to `'cobalt'` on a fresh launch.
2. **Residual `"Matter"` References (`src-tauri/capabilities/default.json`, `.agents/skills/`)**:
   - `src-tauri/capabilities/default.json` still describes `"Least-privilege capability for Matter main editor window"`, and the 5 custom project skills in `.agents/skills/*/SKILL.md` (plus `.agents/skills/m3-expressive-design/SKILL.md` mentioning `--matter-*`) still refer to `Matter`.
3. **Fragmented Motion Presets (`src/motion/springs.ts`, `NavigationRail.tsx`, `FileTreeNode.tsx`, `src/styles/index.css`)**:
   - `src/motion/springs.ts` exports 5 `M3_SPRING` presets wrapped in `<MotionConfig reducedMotion="user">` + `<LazyMotion features={domMax}>` in `src/App.tsx`.
   - However, `src/components/layout/NavigationRail.tsx` defines separate ad-hoc constants (`RAIL_TOP_SPRING`, `RAIL_MORPH_SPRING`) and `src/components/explorer/FileTreeNode.tsx` defines `TREE_EXPAND_TRANSITION`, while `src/styles/index.css` mixes CSS transitions (`.m3-state-layer`, `.m3-morph-pill`, `.m3-connected-btn`, `.m3-drag-handle-v`) and keyframes (`@keyframes matter-pop-in`) that use token durations (`--md-sys-motion-*`).
4. **Instantaneous Project Switching Without Transition or Race Cancellation (`src/store/useWorkspaceStore.ts`)**:
   - `useWorkspaceStore.openWorkspace()` swaps `workspaceRoot`, `dirCache`, and `expandedDirs` synchronously after `authorizeWorkspace` + `readDirLazy`, then fires `watchWorkspace` and `refreshWorkspaceFiles` unawaited. There is no request generation/cancellation guard if the user switches projects rapidly, no cross-fade/spatial workspace transition, and existing open tabs from the previous project remain open without a defined lifecycle policy.
5. **Capture-Phase Global Shortcut Interception (`src/App.tsx`, `src/commands/commandRegistry.ts`)**:
   - `src/App.tsx` attaches `handleGlobalKeyDown` on `window` with `{ capture: true }`, matching both `event.code` and `event.key` (to handle non-Latin layouts like Russian ЙЦУКЕН and chords like `Ctrl+K Ctrl+O`), while `src-tauri/tauri.conf.json` disables WebView2 native shortcuts (`"browserAcceleratorKeys": false`).
   - Any future interactive surface that depends on `Ctrl+*` keys—especially a **Terminal** (`Ctrl+C`, `Ctrl+D`, `Ctrl+K`, `Ctrl+R`, `Ctrl+W`) or **Diagram Canvas** (`Ctrl+Z`, `Ctrl+S`, `Ctrl+F`)—must be explicitly routed in capture-phase dispatch before reaching `commandRegistry.ts` commands.
6. **Watcher Feedback Loops on Workspace-Local Files (`src-tauri/src/watcher.rs`, `src/editor/editorController.ts`)**:
   - `watcher.rs` ignores `node_modules`, `/.git/` / `\.git\`, and `.matter-tmp-`, and emits `matter://fs-changed` batches every 350 ms. On every emitted batch, `editorController.handleExternalFsChanges()` refreshes the workspace root directory and file index. Workspace-local state files (e.g., `.matter/tasks.json` or exported diagrams) could trigger redundant Explorer refreshes if not filtered or suppressed on self-write.
7. **Persistent `codemirror-host` Pattern Ready for Multi-Surface Reuse (`src/components/editor/EditorWorkspace.tsx`)**:
   - `EditorWorkspace.tsx` keeps `<div ref={cmContainerRef} data-testid="codemirror-host">` mounted and toggles visibility via CSS (`showEditorCanvas ? 'flex flex-col' : 'hidden'`) when `viewMode === 'settings'` or no tab is active. This cleanly preserves CodeMirror's single `EditorView` and provides a proven pattern for hosting non-CodeMirror canvas views alongside code tabs.

---

## 2. Current Architecture Overview

```mermaid
flowchart TB
  subgraph Shell["React 19 + M3 Expressive UI Shell (src/)"]
    App["App.tsx (MotionConfig + LazyMotion domMax + Capture Hotkeys)"]
    Rail["NavigationRail (explorer | search | settings)"]
    Side["Sidebar Sheet (ExplorerSidebar | WorkspaceSearchPanel)"]
    Workspace["EditorWorkspace (TabBar | Breadcrumbs | SettingsView | WelcomeState)"]
    Bottom["BottomPanel (search | output | problems)"]
    Status["StatusBar (useCursorStore + Encoding/EOL/Language)"]
    Overlays["Overlays (CommandPalette | QuickOpen | ConfirmDialog | ToastHost)"]
  end

  subgraph Core["CodeMirror 6 & Command Core"]
    Cmd["commandRegistry.ts (20 commands + chords + code matching)"]
    Ctrl["editorController.ts"]
    Reg["DocumentRegistry (Map<DocumentId, EditorState> + 13 Compartments)"]
    Host["EditorHost (1 persistent EditorView + rAF metrics/scroll)"]
    Lang["languages.ts (lazy grammars) & languageService.ts (JSON lint)"]
  end

  subgraph State["Zustand Stores & Services"]
    Stores["useEditorStore | useCursorStore | useWorkspaceStore | useSettingsStore | useUiStore"]
    Persist["persistence.ts (plugin-store matter-preferences.json / localStorage)"]
    Platform["platform.ts (Tauri IPC invoke / Virtual FS fallback)"]
  end

  subgraph Rust["Tauri 2 Rust Backend (src-tauri/)"]
    Lib["lib.rs (dialog + store plugins, 13 IPC commands)"]
    Sec["security.rs (AuthorizedPaths + dunce::canonicalize)"]
    FS["fs_commands.rs (lazy dir, encoding_rs, atomic temp write, mtime conflict)"]
    Search["search.rs (spawn_blocking + ignore + regex)"]
    Watch["watcher.rs (notify debouncer 350ms -> matter://fs-changed)"]
  end

  App --> Rail & Side & Workspace & Bottom & Status & Overlays
  Cmd --> Ctrl & Stores & Platform
  Ctrl --> Reg & Host & Lang & Stores & Persist & Platform
  Workspace --> Host
  Platform --> Lib
  Lib --> Sec & FS & Search & Watch
```

### 2.1 Desktop Shell, Capabilities & Rust Services (`src-tauri/`)

| Module | Responsibilities & Verified Details |
|---|---|
| `src-tauri/tauri.conf.json` | Custom frameless main window (`1280x800`, min `900x600`, `decorations: false`, `shadow: true`, `center: true`, `browserAcceleratorKeys: false`). `csp: null`. |
| `src-tauri/capabilities/default.json` | Least-privilege capability (`windows: ["main"]`): `core:default`, `core:window:allow-{close,minimize,toggle-maximize,start-dragging,is-maximized,set-title}`, `dialog:default`, `store:default`. No `fs:*` or `shell:*` grants. |
| `src-tauri/Cargo.toml` | Crates: `tauri` 2, `tauri-plugin-dialog` 2, `tauri-plugin-store` 2, `serde`, `serde_json`, `dunce`, `ignore` 0.4, `regex` 1, `notify` 6, `notify-debouncer-mini` 0.4, `encoding_rs` 0.8, `thiserror` 2 (+ dev `tempfile` 3). |
| `src-tauri/src/lib.rs` | Initializes `dialog` & `store` plugins, manages `AuthorizedPaths` & `WorkspaceWatcher`, exposes 13 commands (`authorize_workspace`, `authorize_file`, `read_dir_lazy`, `read_text_file`, `write_text_file`, `create_entry`, `rename_entry`, `delete_entry`, `stat_file`, `search_workspace`, `list_workspace_files`, `watch_workspace`, `unwatch_workspace`). |
| `src-tauri/src/security.rs` | `AuthorizedPaths` (`RwLock<HashSet<PathBuf>>` for `workspaces` and `files`). Uses `dunce::canonicalize`, blocks `..` (`Component::ParentDir`), and validates new targets by canonicalizing nearest existing ancestor. |
| `src-tauri/src/fs_commands.rs` | Lazy directory reads with exclusions (`read_dir_impl`); binary NUL check, BOM/encoding detection (`UTF-8`, `UTF-8 BOM`, `UTF-16 LE/BE`, `Windows-1252`), 2 MB `is_large` & 20 MB `too_large` thresholds; atomic sibling temp write (`.<stem>.matter-tmp-<pid>`) with `sync_all` + `fs::rename` and `expected_mtime_ms` optimistic locking (`CONFLICT:`). |
| `src-tauri/src/search.rs` | `spawn_blocking` workspace search (`WalkBuilder` respecting `.gitignore` + excluded dirs, 2 MB file cap, 500 default match cap) and `list_workspace_files` (5,000 file cap). |
| `src-tauri/src/watcher.rs` | Recursive `notify` debouncer (350 ms) filtering `node_modules`, `.git`, `.matter-tmp-`, emitting `matter://fs-changed` events via `AppHandle::emit`. |

### 2.2 Frontend Shell, CodeMirror 6 Core & Stores (`src/`)

- **Layout Hierarchy (`src/App.tsx`, `src/components/`)**:
  - `TitleBar.tsx`: Custom drag region (`data-tauri-drag-region`), brand badge, `WorkspaceSwitcher` popover (`Base UI Popover`), Quick Open pill, connected action bar (`.m3-connected-group`), and Tauri window controls.
  - `NavigationRail.tsx`: Vertical rail with New File FAB, adjacent top items (`Explorer`, `Search`) sharing `layoutId="m3-rail-top-pill"`, and bottom `Settings` button with local morph + gear rotation.
  - Side Sheet (`ExplorerSidebar.tsx` / `WorkspaceSearchPanel.tsx`): Resizable container (`200px–480px` base, scaled by `uiFontSize / 13` in `App.tsx`) using `FileTreeNode.tsx` (`React.memo`, lazy expand, vertical scope lines, Base UI `ContextMenu`, inline create/rename).
  - `EditorWorkspace.tsx`: Hosts `SettingsView.tsx`, `TabBar.tsx` (animated pill `m3-active-tab-pill`, pin/close context menu), `Breadcrumbs.tsx`, external-conflict/large-file banners, persistent `codemirror-host`, binary/oversized guards, and `WelcomeState`.
  - `BottomPanel.tsx`: Collapsible/resizable (`140px–460px`) panel with tabs `search`, `output`, `problems`. Default `bottomPanelOpen: false`, `bottomPanelTab: 'output'`.
  - `StatusBar.tsx`: Save state pill, Problems badge, cursor telemetry (`useCursorStore`), connected `Spaces / Encoding / Line Ending` capsule, and language selector popover.
  - Overlays: `CommandPalette.tsx`, `QuickOpen.tsx`, `ConfirmDialog.tsx`, `ToastHost.tsx`.
- **CodeMirror 6 Core (`src/editor/`)**:
  - `EditorHost.ts`: Single persistent `EditorView`, `view.setState(record.state)`, `requestAnimationFrame` scroll restoration and cursor metric throttling.
  - `DocumentRegistry.ts`: Owns `Map<DocumentId, DocumentRecord>` with `savedText: Text` for exact undo-to-clean dirty detection and 13 `EditorCompartments` (`src/editor/compartments.ts`).
  - `languages.ts`: Lazy-loaded dynamic `import()` per grammar (`typescript`, `tsx`, `javascript`, `jsx`, `json`, `html`, `css`, `python`, `markdown`, `rust`, `plaintext`) paired with Vite manual chunks (`cm-core`, `cm-lang-web`, `cm-lang-sys` in `vite.config.ts`).
  - `languageService.ts`: Decoupled `LanguageServiceProvider` interface, currently implementing real JSON syntax parsing only.
  - `theme.ts` & `searchPanel.ts`: 100% CSS custom property themed; `@codemirror/search` custom M3 panel.
- **State & Persistence (`src/store/`, `src/services/`)**:
  - `useEditorStore` (tab metadata + `viewMode: 'editor' | 'settings'`), `useCursorStore` (rAF telemetry), `useWorkspaceStore` (tree cache, search state, logs, diagnostics), `useSettingsStore` (`theme`, `accent`, `density`, `uiFontSize` 12–20 px, editor settings, `excludedDirs`, `restorePreviousSession`), `useUiStore` (dialogs & toasts).
  - `persistence.ts`: Debounced writes via `@tauri-apps/plugin-store` (`matter-preferences.json`, `autoSave: false`, explicit `store.save()`) under `matter.settings.v1` and `matter.session.v1`, falling back to `localStorage` in non-Tauri environments.
  - `platform.ts`: Dual-mode bridge invoking Tauri commands when `window.__TAURI_INTERNALS__` exists and running a full in-memory Virtual FS fallback in Vitest/Playwright.

### 2.3 Design Tokens, Skills & Current Test Coverage

- **Tokens (`src/styles/tokens.css`, `src/styles/index.css`)**:
  - Supports Light/Dark themes across 7 palettes (`monochrome`, `cobalt`, `sage`, `terracotta`, `plum`, `teal`, `amber`), a 10-step M3 Expressive shape scale, `rem`-based bar heights/rail widths (`--matter-titlebar-height`, etc.), Roboto Flex variable typography classes, and `@media (prefers-reduced-motion: reduce)` token zeroing.
- **Project Skills (`.agents/skills/`)**:
  - `codemirror6-engineering`, `desktop-performance`, `frontend-quality-assurance`, `m3-expressive-design`, `material-3`, `tauri-desktop-engineering`.
- **Current Tests & Coverage Gaps (`tests/`, `src-tauri/`)**:
  - **Vitest (`pnpm.cmd run test`) — 10 tests across 3 files**: `tests/editor/documentRegistry.test.ts` (5 tests), `tests/editor/searchReplace.test.ts` (1 test), `tests/app/workspaceAndCommands.test.tsx` (4 tests). *Gaps*: no dedicated unit tests for `persistence.ts`, `fuzzy.ts`, `languageService.ts`, or error/conflict branches in `editorController.ts`.
  - **Rust (`cargo test --manifest-path src-tauri/Cargo.toml`) — 6 unit tests**: `security.rs` (3), `fs_commands.rs` (2), `search.rs` (1). *Gaps*: no tests for `create_entry`, `rename_entry`, `delete_entry`, `stat_file`, `list_workspace_files`, or `watcher.rs`.
  - **Playwright (`pnpm.cmd run test:e2e`) — 1 E2E spec**: `tests/e2e/matter.spec.ts` covering welcome -> open folder -> expand/collapse tree -> CodeMirror edit/search -> Light/Dark -> Settings/Monochrome + 20 px scaling across `1280x800`, `1440x900`, `1920x1080`. *Gaps*: no reduced-motion test, no multi-workspace switch test, and `App.tsx` still emits React `act(...)` warnings in `workspaceAndCommands.test.tsx` from async startup hydration.

---

## 3. Feature-by-Feature Implementation Blueprint

### 3.1 Phase 1: Cohesive Motion System, Project-Switching Transitions & Optional Project Info Card

- **Relevant Existing Components & Services**:
  - `src/motion/springs.ts`, `src/styles/tokens.css`, `src/styles/index.css`
  - `src/App.tsx`, `src/components/layout/TitleBar.tsx`, `src/components/layout/NavigationRail.tsx`, `src/components/explorer/ExplorerSidebar.tsx`, `src/components/explorer/FileTreeNode.tsx`, `src/components/editor/EditorWorkspace.tsx`
  - `src/store/useWorkspaceStore.ts`, `src/store/useSettingsStore.ts`, `src/editor/editorController.ts`
  - `src-tauri/src/fs_commands.rs`, `src-tauri/src/security.rs`, `src/services/platform.ts`
- **Reusable Parts**:
  - `<MotionConfig reducedMotion="user">`, `<LazyMotion features={domMax}>`, and `<LayoutGroup>` already wrap `App.tsx`.
  - `M3_SPRING` tokens, `.m3-state-layer` / `.m3-morph-pill`, and `useSettingsStore` + `SettingsView` UI toggles.
  - `AuthorizedPaths::validate_existing` and `platform.ts` dual Tauri/Virtual-FS pattern.
- **New Modules & Abstractions Needed**:
  1. **Unified Motion Layer (`src/motion/`)**:
     - `src/motion/tokens.ts`: Centralize all springs and transitions—absorb the orphaned presets from `NavigationRail.tsx` (`RAIL_TOP_SPRING`, `RAIL_MORPH_SPRING`) and `FileTreeNode.tsx` (`TREE_EXPAND_TRANSITION`) into named semantic presets (e.g., `spatialNav`, `effectsFade`, `disclosure`, `sheetPresence`).
     - `src/motion/variants.ts`: Shared enter/exit/switch variants (`projectSwitchVariants`, `panelContentVariants`, `cardPresenceVariants`) restricted to GPU-friendly `opacity` and `transform` (or explicit container dimensions outside `.cm-editor`).
     - Clear CSS-vs-Motion rule: CSS tokens govern micro-hover/press state layers and colors; Motion governs structural presence, shared indicators, and surface transitions.
  2. **Project-Switching Lifecycle Guard (`useWorkspaceStore` + `EditorController`)**:
     - Add a monotonic `workspaceGeneration` counter (and `isSwitchingWorkspace` transient flag) to `useWorkspaceStore`. Every async call in `openWorkspace`, `refreshWorkspaceFiles`, and `runWorkspaceSearch` checks generation before committing state so stale results from a previous folder never overwrite the newly opened project.
     - Key the Explorer tree and workspace header chip cleanly so switching projects produces a subtle, brief cross-transition (`~150–180 ms`) while `unwatchWorkspace` / `watchWorkspace` cleanly rebinds.
  3. **Optional Project Info Card (`src/components/explorer/ProjectInfoCard.tsx`)**:
     - Gated by a new `showProjectInfoCard: boolean` setting in `MatterSettings` (`SettingsView.tsx` + `CommandPalette` toggle).
     - Styled using calm monochrome tonal surfaces (`surface-container-low` / `outline-variant`) at the top of `ExplorerSidebar` or `WelcomeState`.
     - Backed by a dedicated Rust command `get_workspace_summary(root)` guarded by `AuthorizedPaths`: performs shallow capped inspection (root manifests `package.json`, `Cargo.toml`, `pyproject.toml`; `.git/HEAD` file read without spawning a `git.exe` child process; bounded top-level/indexed stats) off the UI thread (`spawn_blocking`).
- **Performance, Security & Persistence Risks**:
  - *Motion & Layout Thrash*: Animating layout widths/heights on containers wrapping CodeMirror can trigger `.cm-editor` measure passes; keep project-switch transitions scoped to `opacity`/`transform` inside Explorer/header surfaces, never inside `.matter-cm-host`.
  - *Large Repo Stalls*: Scanning tens of thousands of files on `openWorkspace` just to populate a project card would block UX. Cap traversal/summary calculation or reuse bounded `list_workspace_files` metadata with strict time/count limits.
  - *Settings Migration*: Adding `showProjectInfoCard` to `MatterSettings` merges cleanly with `DEFAULT_SETTINGS` during `useSettingsStore.hydrate()`, preserving backward compatibility.

---

### 3.2 Phase 2: Lightweight Interactive Terminal in Bottom Panel

- **Relevant Existing Components & Services**:
  - `src/components/panel/BottomPanel.tsx` (`BottomPanelTab`, `PanelTabButton`, drag resize handle)
  - `src/store/useWorkspaceStore.ts` (`bottomPanelOpen`, `bottomPanelTab`, `bottomPanelHeight`, `workspaceRoot`)
  - `src/commands/commandRegistry.ts` (`handleGlobalKeyDown`, `view.toggleBottomPanel`), `src/App.tsx`
  - `src-tauri/capabilities/default.json`, `src-tauri/src/security.rs`, `src-tauri/src/lib.rs`, `src/services/platform.ts`
- **Reusable Parts**:
  - `BottomPanel` already provides the animated M3 bottom sheet, drag-to-resize grip, header tab switcher, and persisted `bottomPanelOpen`/`bottomPanelHeight` session fields.
  - `useWorkspaceStore.workspaceRoot` supplies the active working directory; `AuthorizedPaths::validate_existing` validates that any spawned PTY CWD is inside an authorized workspace.
  - `src/styles/tokens.css` provides monochrome ANSI contrast base colors (`--md-sys-color-surface`, `--md-sys-color-on-surface`, `--md-sys-color-primary`, semantic status tokens).
- **New Modules & Abstractions Needed**:
  1. **Rust PTY Backend (`src-tauri/src/terminal.rs`)**:
     - Use **Windows ConPTY via `portable-pty`** (not `tauri-plugin-shell`, which lacks interactive PTY resize/signals and widens capability surface).
     - Managed `TerminalManager` state storing active `TerminalSession` handles (`session_id`, master PTY writer, child killer, dimensions) plus Windows Job Object (`JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE`) to ensure child process trees never linger after tab close or app crash. Hook `tauri::RunEvent::Exit` / `ExitRequested` in `src-tauri/src/lib.rs` to tear down all PTYs.
     - IPC commands (registered in `lib.rs` invoke handler, keeping `capabilities/default.json` locked down without `shell:allow-execute`): `terminal_spawn` (strictly allowlisted shells: `pwsh.exe`, `powershell.exe`, `cmd.exe`, validated CWD via `AuthorizedPaths`), `terminal_write`, `terminal_resize`, `terminal_kill`.
     - Use Tauri 2 `tauri::ipc::Channel` or a coalescing 16 ms / 16 KB chunk ring buffer so high-volume output (`cargo test`, `dir /s`) never floods WebView2 IPC.
  2. **Frontend Terminal Engine (`src/terminal/`)**:
     - `src/terminal/terminalHost.ts` & `src/terminal/terminalRegistry.ts`: Mirror `EditorHost` / `DocumentRegistry`. Keep scrollback buffer and PTY state completely outside React/Zustand.
     - **Lazy-loaded renderer**: Dynamically `import('@xterm/xterm')` and `@xterm/addon-fit` only when the Terminal tab is opened so startup bundle and non-terminal sessions pay zero cost; style with Matter's monochrome theme (`tokens.css` variables) and `JetBrains Mono Variable`.
     - Add a simulated shell responder in `src/services/platform.ts` for Vitest/Playwright when `!isTauriRuntime()`.
  3. **Capture-Phase Shortcut Arbitration (`src/commands/commandRegistry.ts`)**:
     - Inspect `(event.target as HTMLElement | null)?.closest('.matter-terminal-host')`. When focused in the terminal, allow PTY keys (`Ctrl+C`, `Ctrl+D`, `Ctrl+L`, `Ctrl+R`, `Ctrl+W`, `Ctrl+K`, `Ctrl+F` unless explicitly opted out) to pass to xterm, while keeping global shell toggles (`Ctrl+J` toggle bottom panel, `Ctrl+Shift+P` Command Palette, `Ctrl+B` sidebar) working consistently.
- **Performance, Security & Persistence Risks**:
  - *Orphaned Windows Processes*: Closing Matter via the custom `TitleBar` close button or task kill can leave `powershell.exe` / child build processes orphaned unless tied to a Windows Job Object + `RunEvent::Exit` cleanup.
  - *IPC & Render Saturation*: Infinite `while` loops printing to stdout can freeze WebView2 if emitted line-by-line. Batch PTY output reads in Rust (e.g., 16 ms flush / max frame cap) and render in xterm's canvas/WebGL/DOM viewport without React state updates.
  - *Shell Command Injection*: Never interpolate strings into `cmd /c ...` from untrusted workspace files; always spawn directly from a curated shell executable allowlist with explicit `cwd` validation.
  - *Persistence*: Do NOT persist raw terminal scrollback or replay arbitrary shell commands automatically on startup; persist at most the user's preferred default shell profile and last active `BottomPanelTab` (`'search' | 'output' | 'problems' | 'terminal'`).

---

### 3.3 Phase 3: Project-Aware Task Manager

- **Relevant Existing Components & Services**:
  - `src/components/layout/NavigationRail.tsx`, `src/App.tsx`, `src/components/panel/BottomPanel.tsx`
  - `src/store/useWorkspaceStore.ts`, `src/editor/editorController.ts`, `src/commands/commandRegistry.ts`, `src/services/platform.ts`
  - `src-tauri/src/fs_commands.rs`, `src-tauri/src/watcher.rs`
- **Reusable Parts**:
  - `editorController.openFilePath(path, { line })` for clicking a task linked to a file and line.
  - `platform.writeTextFile` / `platform.readTextFile` + atomic Rust writes (`fs_commands.rs`), or `persistence.ts` store pattern.
  - `ConfirmDialog` for destructive task deletion, `CommandPalette` for fast task actions, and Phase 2 `TerminalHost` if optional runnable command tasks are supported.
- **New Modules & Abstractions Needed**:
  1. **Domain Model & Store (`src/tasks/types.ts`, `src/store/useTaskStore.ts`)**:
     - Versioned schema (`schemaVersion: 1`): `TaskItem` (`id`, `title`, `notes?`, `status: 'todo' | 'in_progress' | 'done'`, `priority: 'low' | 'normal' | 'high'`, `linkedFile?: { relativePath: string; line?: number }`, optional `command?: string` *manual run only*, `createdAt`, `updatedAt`).
     - Isolated Zustand store `useTaskStore` scoped to the active `workspaceRoot` so task edits never trigger `EditorWorkspace` or `FileTreeNode` re-renders.
  2. **Project-Scoped Persistence Adapter (`src/tasks/taskPersistence.ts`)**:
     - Load on workspace open; flush pending debounced writes before switching `workspaceRoot`.
     - If stored in `<workspaceRoot>/.matter/tasks.json`, suppress self-induced `matter://fs-changed` reloads (by recording expected `mtimeMs` / pending self-write path) so saving a task does not trigger redundant Explorer refreshes or toast loops.
  3. **UI Surface (`src/components/tasks/TaskPanel.tsx` or `TaskSidebar.tsx`)**:
     - Accessible via `NavigationRail` (`Tasks` destination) or `BottomPanel`, using restrained monochrome chips/counters, Base UI accessible controls, and one-click code deep links.
- **Performance, Security & Persistence Risks**:
  - *Untrusted Command Execution*: If tasks include a `command` field stored inside repo `.matter/tasks.json`, opening a third-party repository must **never** auto-execute tasks. Command execution must require an explicit user click (and optionally a trust confirmation the first time a repo command runs).
  - *External Edit Conflicts & Corrupt JSON*: Validate parsed task JSON defensively with fallback/recovery notice rather than crashing on malformed `.matter/tasks.json`; respect `mtimeMs` checks on write.
  - *Workspace Switch Data Loss*: Always flush or key pending debounced saves per `workspaceRoot` so switching projects never saves Project A's tasks into Project B's path.

---

### 3.4 Phase 4: Lightweight Vector Drawing & Diagram Workspace

- **Relevant Existing Components & Services**:
  - `src/components/editor/EditorWorkspace.tsx` (preserves persistent `codemirror-host` via CSS visibility)
  - `src/components/editor/TabBar.tsx`, `src/store/useEditorStore.ts`, `src/editor/editorController.ts`
  - `src/services/platform.ts`, `src/components/overlays/ConfirmDialog.tsx`, `src/commands/commandRegistry.ts`
  - `src/styles/tokens.css` (monochrome strokes, subtle tints, reduced-motion tokens)
- **Reusable Parts**:
  - Persistent `codemirror-host` hiding pattern in `EditorWorkspace.tsx` guarantees CodeMirror's single `EditorView` is never destroyed when viewing or editing diagrams.
  - `platform.readTextFile` / `platform.writeTextFile` (atomic temp write + `mtimeMs` conflict guard) and `ConfirmDialog` unsaved-change flow.
  - `TitleBar`, `StatusBar`, and `useUiStore` notifications.
- **New Modules & Abstractions Needed**:
  1. **Canvas Engine & Separate Diagram Registry (`src/canvas/`)** — *Strict separation from `DocumentRegistry`*:
     - **Never** overload CodeMirror `EditorState` with vector geometry or store 60 fps drag coordinates in Zustand.
     - `src/canvas/types.ts`: Versioned JSON document model (`.matter-diagram.json`, e.g., nodes `rect | ellipse | diamond | text`, orthogonal/bezier connectors, viewport `pan`/`zoom`, theme-token color roles rather than hardcoded hex so diagrams adapt cleanly between Light/Dark/Monochrome).
     - `src/canvas/diagramRegistry.ts`: Separate registry managing open diagram scenes, dedicated command-pattern undo/redo stack (`pushCommand`, `undo`, `redo`), `savedVersion` dirty tracking, and `diskMtimeMs`.
     - `src/canvas/CanvasEngine.tsx`: Lazy-loaded (`React.lazy` chunk) **SVG-first** interactive vector workspace using `pointermove` / `requestAnimationFrame` DOM transforms for 60 fps pan/zoom/drag, committing state snapshots only on `pointerup`. Supports grid snap, marquee selection, inline text editing, and sanitized SVG / PNG export.
  2. **Workspace Hosting Model (`TabKind` vs. Dedicated `ViewMode`)**:
     - Extend tab metadata cleanly (`kind: 'code' | 'diagram'`) OR add `viewMode: 'editor' | 'settings' | 'diagram'` (details in Section 7) without altering CodeMirror paths for code tabs.
  3. **Capture-Phase Shortcut Routing (`src/commands/commandRegistry.ts`)**:
     - Route `Ctrl+S` (save active diagram), `Ctrl+Z` / `Ctrl+Shift+Z` (diagram undo/redo), `Ctrl+0` (zoom to fit), `Delete` / `Backspace` when focus is inside `.matter-canvas-host`.
- **Performance, Security & Persistence Risks**:
  - *React Re-render Storms on Drag/Pan*: Mutating Zustand on every `pointermove` would drop frames. Drive live pointer preview via refs/rAF and commit to `DiagramRegistry` on `pointerup`.
  - *SVG / Import XSS*: If diagrams import or export `.svg`, or load `.matter-diagram.json` from untrusted repos, strictly validate schema types and sanitize SVG output (no `<script>`, `<foreignObject>`, or `on*` event attributes).
  - *Bundle Size Bloat*: Keep the diagram workspace zero-dependency or minimal and lazy-loaded so initial editor startup (`index-*.js` currently 674 kB) does not regress.

---

## 4. Cross-Cutting Architectural Risk Register

| Risk | Severity | Affected Phases | Concrete Mitigation Strategy |
|---|---|---|---|
| **Capture-phase shortcut collisions** (`App.tsx` `window` capture intercepts `Ctrl+W`, `Ctrl+K`, `Ctrl+F`, `Ctrl+Z`, `Ctrl+P`) | **High** | 2, 3, 4 | Introduce explicit focus-surface context resolution in `handleGlobalKeyDown` (`.matter-terminal-host` vs `.matter-canvas-host` vs `.cm-editor`) with clear pass-through rules and unit tests. |
| **Windows ConPTY orphan processes & IPC stdout flood** | **High** | 2 | Use `portable-pty` inside a Windows Job Object (`JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE`), clean up on `RunEvent::Exit`, validate CWD via `AuthorizedPaths`, and batch PTY reads in Rust (16 ms / bounded frame size). |
| **Async race conditions on project switch** | **Medium–High** | 1, 3 | Add `workspaceGeneration` monotonic token to `useWorkspaceStore`; ignore stale `readDirLazy` / `listWorkspaceFiles` / `searchWorkspace` / task-load responses after root changes; flush pending task writes before switching. |
| **File watcher self-trigger loops** (`.matter/tasks.json` or diagram auto-save triggers `matter://fs-changed` root refresh) | **Medium** | 1, 3, 4 | Track recent self-written path + `mtimeMs` in `editorController` / `taskPersistence` (and filter `.matter/.tmp` patterns in `watcher.rs`) to avoid redundant reloads. |
| **React / Motion layout thrash touching `.cm-editor`** | **Medium** | 1, 2, 4 | Keep all `m.*` animations (`opacity`, `transform`) outside `.matter-cm-host`; centralize presets in `src/motion/`; respect `prefers-reduced-motion: reduce`. |
| **Untrusted workspace repo execution / SVG XSS** | **High** | 3, 4 | Never auto-execute `.matter/tasks.json` commands on folder open; require explicit user trigger + workspace trust confirmation; schema-validate diagram JSON and prohibit unsafe SVG tags/attributes. |
| **Initial JS bundle growth & startup latency** | **Medium** | 2, 4 | Load `@xterm/xterm` and `CanvasEngine` strictly via dynamic `import()` / `React.lazy` with dedicated `vite.config.ts` manual chunks; keep `codemirror-host` startup lightweight. |

---

## 5. Recommended Implementation Order & Rationale

```mermaid
flowchart LR
  Pre["Pre-Phase Alignment\n(Default Monochrome Check,\nResidual 'Matter' Docs/Caps)"]
  P1["Phase 1: Motion System,\nProject Switch & Info Card"]
  P2["Phase 2: Interactive Terminal\n(BottomPanel + ConPTY)"]
  P3["Phase 3: Project-Aware\nTask Manager"]
  P4["Phase 4: Lightweight Vector\nDrawing & Diagram Workspace"]

  Pre --> P1
  P1 --> P2
  P2 --> P3
  P1 --> P4
  P3 -. optional link/run .-> P2
```

1. **Pre-Phase Alignment (Quick Hygiene)**: Align on whether `DEFAULT_SETTINGS.accent` (`useSettingsStore.ts`) and `index.html` should switch to `'monochrome'` by default, and clean up residual `"Matter"` labels in `src-tauri/capabilities/default.json` and `.agents/skills/*`.
2. **Phase 1 First — Motion System, Project Transitions & Project Info Card**: Unifies `src/motion/` before new animated panels are built, establishes workspace-switching generation guards and transition lifecycle, and adds `get_workspace_summary` without introducing heavy runtime dependencies.
3. **Phase 2 Second — Interactive Terminal in Bottom Panel**: Establishes the Rust async event/Channel pipeline, Windows ConPTY lifecycle, capture-phase shortcut routing (`commandRegistry.ts`), and interactive non-CodeMirror `BottomPanel` tab architecture. Building Terminal before Task Manager also unlocks optional runnable command tasks in Phase 3 cleanly.
4. **Phase 3 Third — Project-Aware Task Manager**: Reuses Phase 1 workspace lifecycle/persistence guards (and optionally Phase 2 terminal execution), plus existing `editorController.openFilePath` deep links.
5. **Phase 4 Last — Vector Drawing & Diagram Workspace**: Has the highest UI surface and data-model complexity; benefits from the stabilized motion system, shortcut arbitration patterns, and workspace/file persistence conventions established in Phases 1–3.

---

## 6. Testing & Verification Strategy per Phase

All phases must preserve all existing checks (`pnpm.cmd run typecheck`, `pnpm.cmd run lint`, **10** Vitest tests, **6** Rust tests, **1** Playwright E2E spec across Light/Dark at `1280x800`, `1440x900`, `1920x1080`, and native Tauri Windows launch).

| Phase | Unit / Component Tests (Vitest + RTL) | Rust Backend Tests (`cargo test`) | Playwright E2E & Native Tauri Checks |
|---|---|---|---|
| **Phase 1** | Test centralized motion presets & reduced-motion resolution; test `workspaceGeneration` race cancellation in `useWorkspaceStore.openWorkspace`; test `ProjectInfoCard` toggle visibility & persistence. | Test `get_workspace_summary` (`AuthorizedPaths` enforcement, `.git/HEAD` parsing, manifest detection, bounded large-dir safety, traversal rejection). | E2E project switching (`openWorkspace` transitions), `ProjectInfoCard` toggle in Dark Monochrome + Light Cobalt at `1280x800`/`1440x900`/`1920x1080`, plus `emulateMedia({ reducedMotion: 'reduce' })`. |
| **Phase 2** | Test `TerminalRegistry` disposal & virtual transport; test capture-phase hotkey routing inside `.matter-terminal-host` (`Ctrl+C`, `Ctrl+W`, `Ctrl+K` passed through; `Ctrl+J` toggles bottom panel). | Test `terminal_spawn` shell allowlist & CWD `AuthorizedPaths` validation, resize bounds, clean kill + orphan-free drop cleanup (with ConPTY integration test). | E2E BottomPanel Terminal tab open/close, prompt input/output round-trip via virtual bridge, no impact on CodeMirror typing. Native Tauri Windows manual check: `pwsh`/`cmd`, resize, long output, app exit cleans up child shells. |
| **Phase 3** | Test `useTaskStore` CRUD, priority/status filtering, malformed JSON recovery, flush on `openWorkspace` switch, and `editorController.openFilePath` line jump. | Reuse/add `fs_commands` tests for `.matter/tasks.json` nested creation, atomic save, `mtimeMs` conflict handling, and watcher filtering. | E2E task create, status toggle, reload persistence across theme switches (`Light`/`Dark`). Native Tauri check: external edit to `.matter/tasks.json` updates safely without UI flicker. |
| **Phase 4** | Test `DiagramRegistry` undo/redo command stack, dirty/save version tracking, schema validation on load, SVG XSS sanitization, and `DocumentRegistry` / `EditorHost` non-interference (`container.querySelectorAll('.cm-editor').length === 1`). | Reuse `fs_commands` atomic save/read tests for `.matter-diagram.json` and `.svg` exports through `AuthorizedPaths`. | E2E create/edit diagram shapes, switch back to code tab verifying cursor/scroll/content preservation in CodeMirror, save prompt on dirty diagram close, visual audit at `1280x800` & `1920x1080`. |

---

## 7. Decisions Requiring Special Attention Before Implementation

1. **Default Accent Palette on Fresh Install (`monochrome` vs `cobalt`)**: Should `DEFAULT_SETTINGS.accent` in `src/store/useSettingsStore.ts` and `data-accent` in `index.html` be changed to `'monochrome'` so new users get the Living Interface monochrome look immediately?
2. **Open Tabs Policy When Switching Projects**: When opening a different workspace via `TitleBar` or `Quick Open`, should Matter (a) keep existing tabs open (current behavior), (b) save & restore open tabs *per workspace* (prompting first if dirty tabs exist), or (c) close clean tabs automatically?
3. **Terminal Session & Shell Scope (Phase 2)**: Should the Terminal launch a single session (`pwsh.exe` / `powershell.exe`) or support multiple terminal sub-tabs, and which exact shortcuts (`Ctrl+J`, `Ctrl+Shift+P`, `Ctrl+Tab`, `Ctrl+V`) should remain global vs. forwarded directly to the PTY?
4. **Task Manager Storage Location & Execution Capability (Phase 3)**: Should tasks live inside the repository (`.matter/tasks.json`, shareable via Git) or in app-local preferences keyed by workspace hash? Also, should tasks remain strictly a lightweight code-linked checklist or include optional manually-triggered terminal command runners?
5. **Diagram Workspace Navigation & Persistence Format (Phase 4)**: Should diagrams open as first-class file tabs alongside `.ts`/`.md` tabs inside `TabBar` + `EditorWorkspace`, or live in a dedicated `NavigationRail` mode? And is an SVG-first custom vector scene (`.matter-diagram.json` + `.svg` export) approved over adding heavy external canvas libraries?
6. **Residual `"Matter"` Cleanup**: Approve updating `src-tauri/capabilities/default.json` and `.agents/skills/*` strings from `"Matter"` to `"Matter"` during pre-phase hygiene.
