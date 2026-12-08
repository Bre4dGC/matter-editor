# Matter

**Matter** is a fast, lightweight desktop code editor built with **Tauri 2**, **React 19**, **TypeScript**, and **CodeMirror 6**, crafted around the visual and motion language of **Google Material 3 Expressive**.

Rather than cloning VS Code's dense border grid, Matter separates a calm, distraction-free code editing canvas from an expressive, responsive tonal shell with dynamic color schemes (including architectural **Monochrome** and 6 color seeds), shape-morphing controls, and spring motion.

---

## Screenshots

### Dark Monochrome
![Matter Dark Monochrome](docs/screenshots/matter-dark-monochrome.png)

### Light Cobalt
![Matter Light Cobalt](docs/screenshots/matter-light-cobalt.png)

### Material 3 Expressive Settings & Theme Palettes
![Matter Settings](docs/screenshots/matter-settings.png)

---

## Key Features

### Editing Core (CodeMirror 6)
- **Single Persistent `EditorView` (`EditorHost`)** paired with a `Map`-backed `DocumentRegistry` — switching tabs swaps `EditorState` via `view.setState(...)` while preserving undo/redo history, selections, folds, and scroll coordinates.
- **Zero Document Text in React/Zustand** — application state stores only lightweight tab metadata and `rAF`-throttled cursor telemetry so typing stays completely off React's render path.
- **Dynamic `Compartment` Reconfiguration** — font family/size, line height, tab size, spaces vs. tabs, word wrap, line numbers, active line highlight, bracket matching, code folding, autocomplete, and linting update live across open buffers without recreating `EditorState`.
- **Lazy Language Grammars** — TypeScript, TSX, JavaScript, JSX, JSON (with live syntax validation diagnostics), HTML, CSS, Python, Markdown, Rust, and Plain Text.
- **Find & Replace (`Ctrl/Cmd + F`, `Ctrl/Cmd + H`)** — custom Material 3 Expressive find bar built on `@codemirror/search` with match case, whole word, regex, and live match count.
- **Large & Binary File Guards** — files over 2 MB gracefully pause heavy extensions (folding, autocomplete, selection match highlight); files over 20 MB and binary files render safe explanatory cards.

### Material 3 Expressive UI & Motion
- **7 Built-in Theme Palettes × Light / Dark / System**:
  - **Monochrome** (architectural paper & carbon tonal hierarchy with restrained slate accent)
  - **Cobalt**, **Sage**, **Terracotta**, **Plum**, **Teal**, **Amber** (seed-tinted surface ladders across containers and syntax highlights)
- **M3 Expressive Motion (`motion/react` `domMax`)** — unified spring presets (`M3_SPRING`), gliding `layoutId` pills on the Navigation Rail, Tab Bar, Bottom Panel, and Settings segmented controls, Connected Button Groups, tactile Drag Handles, and full `prefers-reduced-motion: reduce` compliance.
- **Self-Hosted Variable Fonts** — `Roboto Flex Variable` (UI display/headline emphasis + plain body/labels) and `JetBrains Mono Variable` (code canvas).
- **Accessible Primitives** — built on `@base-ui/react` dialogs, popovers, context menus, switches, and tooltips with keyboard focus indicators and Lucide icons.

### Native Desktop & Security (Tauri 2 Rust Backend)
- **Least-Privilege Capabilities** (`src-tauri/capabilities/default.json`) with path validation via `AuthorizedPaths` (`dunce::canonicalize` + traversal prevention).
- **Lazy Explorer** (`read_dir_lazy`), inline file/folder creation, rename, confirmation-guarded delete, and context menus.
- **Safe Atomic File I/O** — temp-file `sync_all()` writes, encoding detection (`UTF-8`, `UTF-8 BOM`, `UTF-16 LE/BE`, `Windows-1252`), `LF`/`CRLF` preservation, `mtime` conflict prompts, and debounced filesystem watching (`matter://fs-changed`).
- **Fast Workspace Search & Quick Open** — `ignore::WalkBuilder` + `regex` excluding `node_modules`, `.git`, `dist`, `build`, and `target` by default.

---

## Keyboard Shortcuts

| Action | Windows / Linux | macOS |
| :--- | :--- | :--- |
| New File | `Ctrl + N` | `⌘ + N` |
| Open File | `Ctrl + O` | `⌘ + O` |
| Open Folder | `Ctrl + K Ctrl + O` | `⌘ + K ⌘ + O` |
| Save / Save As | `Ctrl + S` / `Ctrl + Shift + S` | `⌘ + S` / `⌘ + Shift + S` |
| Close Tab | `Ctrl + W` | `⌘ + W` |
| Quick Open | `Ctrl + P` | `⌘ + P` |
| Command Palette | `Ctrl + Shift + P` | `⌘ + Shift + P` |
| Find / Replace | `Ctrl + F` / `Ctrl + H` | `⌘ + F` / `⌘ + H` |
| Search in Workspace | `Ctrl + Shift + F` | `⌘ + Shift + F` |
| Toggle Explorer | `Ctrl + B` | `⌘ + B` |
| Toggle Bottom Panel | `Ctrl + J` | `⌘ + J` |
| Open Settings | `Ctrl + ,` | `⌘ + ,` |
| Toggle Word Wrap | `Alt + Z` | `⌥ + Z` |
| Switch Tabs | `Ctrl + Tab` / `Ctrl + Shift + Tab` | `Ctrl + Tab` / `Ctrl + Shift + Tab` |

---

## Project Architecture

```text
src/
├── commands/      Global Command Registry & keyboard shortcuts
├── components/    Material 3 Expressive React 19 + Base UI components
├── editor/        CodeMirror 6 EditorHost, DocumentRegistry, Compartments, Theme, Search
├── motion/        M3 Expressive spring presets (M3_SPRING)
├── services/      Platform abstraction (Tauri IPC / Browser test fallback), persistence, fuzzy search
├── store/         Zustand stores (settings, workspace, cursor telemetry, UI overlays)
└── styles/        MD3 tokens (tokens.css) & Tailwind CSS 4 utilities (index.css)
src-tauri/         Rust backend (AuthorizedPaths, atomic FS, ignore+regex search, file watcher)
tests/             Vitest + React Testing Library integration tests & Playwright E2E suite
```

See [ARCHITECTURE.md](ARCHITECTURE.md) for architectural boundaries and [AGENTS.md](AGENTS.md) for engineering invariants.

---

## Getting Started

### Prerequisites
- **Node.js 22+** and **pnpm**
- **Rust toolchain** (`rustup`, `rustc`, `cargo`)
- On **Windows**: Visual Studio C++ Build Tools + Windows 10/11 SDK + Microsoft Edge WebView2

### Development
```bash
pnpm install
pnpm run dev          # Start Vite web dev server (http://127.0.0.1:1420)
pnpm run tauri:dev    # Launch native Tauri 2 desktop application
```

### Verification & Release Build
```bash
pnpm run typecheck                                # TypeScript strict typecheck
pnpm run lint                                     # ESLint
pnpm run test                                     # Vitest + React Testing Library
cargo test --manifest-path src-tauri/Cargo.toml   # Rust unit & security tests
pnpm run build                                    # Production Vite build
pnpm run test:e2e                                 # Playwright E2E suite
pnpm run tauri:build                              # Build native installer / binary
```
