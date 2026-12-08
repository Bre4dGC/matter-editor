# Matter — Project Instructions (`AGENTS.md`)

## 1. Product Vision
**Matter** is a lightweight, fast, independently designed desktop code editor combining reliable code editing ergonomics with the visual language of **Material 3 Expressive**. Matter is not a VS Code clone; every visual surface, interaction, and architecture boundary is intentionally crafted for calm, long-session readability and crisp responsiveness.

---

## 2. Core Architecture & Stack
- **Desktop Shell**: Tauri 2 (Rust backend in `src-tauri/`), least-privilege capabilities (`src-tauri/capabilities/default.json`).
- **Frontend**: React 19 + TypeScript (`strict: true`, `noUncheckedIndexedAccess: true`) + Vite + `pnpm`.
- **Code Editing Engine**: **CodeMirror 6 ONLY** (`@codemirror/*`). Never introduce Monaco Editor, CodeMirror 5, or alternative editing engines.
- **Styling & UI**: Tailwind CSS 4 + CSS custom properties (`src/styles/tokens.css`), **Base UI (`@base-ui/react`)** accessible headless primitives, **Lucide** icons, `motion/react` (`LazyMotion`), self-hosted variable fonts (`Roboto Flex Variable` + `JetBrains Mono Variable`).
- **State Management**:
  - **Zustand** (`src/store/`): application-level metadata, UI layout, workspace tree cache, and settings ONLY.
  - **CodeMirror `EditorState`** (`src/editor/documentRegistry.ts`): single source of truth for document contents, undo history, selections, and folds.
  - **NEVER store document source text in Zustand or React state**, and **NEVER trigger React re-renders on every editor keystroke**.

---

## 3. CodeMirror 6 Invariants
1. Maintain a **single persistent `EditorView`** (`src/editor/editorHost.ts`) mounted inside `EditorWorkspace` (future split editor groups instantiate additional `EditorHost`s sharing the same `DocumentRegistry`).
2. Store one `DocumentRecord` per open document in `DocumentRegistry` (`Map<DocumentId, DocumentRecord>`) holding `EditorState`, `scrollTop`, `scrollLeft`, `savedText`, `savedDocVersion`, `diskMtimeMs`, encoding, and line ending.
3. Preserve cursor, selection, undo history, and scroll position when switching tabs (`view.setState(record.state)` + `requestAnimationFrame` scroll restoration).
4. Use CodeMirror **`Compartment`**s (`src/editor/compartments.ts`) for dynamic settings (theme, language, tab size, indentation, word wrap, line numbers, active line, bracket matching, folding, autocomplete, read-only, typography, linting). Never recreate `EditorState` for preference changes.
5. Keep language intelligence (`src/editor/languageService.ts`) cleanly decoupled from syntax highlighting so future LSP features (hover, go-to-def, references, semantic tokens) plug in without rewriting the editor core. Never fabricate diagnostics.

---

## 4. Material 3 Expressive Design Rules
- Use CSS custom properties (`--md-sys-color-*`, `--matter-syntax-*`, `--md-sys-shape-*`, `--md-sys-motion-*`) — **never hardcode hex colors** in components.
- Preserve tonal hierarchy: `--md-sys-color-surface-container-low` (rail/titlebar) -> `surface-container` (sidebar/panel) -> `surface` (calm inset editor canvas) -> `surface-container-high` (Command Palette/dialogs).
- Avoid decorative clutter, heavy drop shadows, glassmorphism, or excessive rounding.
- Respect `prefers-reduced-motion: reduce` and never animate text layout inside the editor canvas.

---

## 5. Security & Performance Boundaries
- All native filesystem operations go through custom Rust commands guarded by `AuthorizedPaths` (`dunce::canonicalize` + workspace/picked-file allowlist). Never add broad `fs` scopes to Tauri capabilities.
- Directory loading is lazy (`read_dir_lazy`); workspace search (`ignore` + `regex`) excludes `node_modules`, `.git`, `dist`, `build`, `target` by default.
- Never silently discard unsaved changes or mark a document clean before disk write succeeds.
- Handle binary files, non-UTF-8 encodings (`encoding_rs`), large files (> 2 MB graceful degradation), and external `mtime` conflicts safely.

---

## 6. Testing & Verification Expectations
Before declaring work complete, verify:
- `pnpm.cmd run typecheck` (`tsc --noEmit`)
- `pnpm.cmd run lint` (ESLint)
- `pnpm.cmd run test` (Vitest + React Testing Library)
- `cargo test --manifest-path src-tauri/Cargo.toml` (Rust security, FS, search tests)
- `pnpm.cmd run build` & `pnpm.cmd run test:e2e` (Playwright across Light/Dark themes at `1280x800`, `1440x900`, `1920x1080`)
- Native Tauri 2 build and launch check.
