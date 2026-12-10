---
name: codemirror6-engineering
description: >-
  Guides CodeMirror 6 DocumentRegistry, single persistent EditorView lifecycle, Compartment
  reconfiguration, scroll/selection preservation, search panels, and language services in Matter.
  Use when modifying src/editor/ or integrating editor features with React.
---

# CodeMirror 6 Engineering Skill

## Architectural Rules
1. **CodeMirror 6 Only**: Use official `@codemirror/*` packages exclusively.
2. **Single Persistent `EditorView` (`src/editor/editorHost.ts`)**:
   - Mount one `EditorView` instance into the editor container.
   - When switching tabs (`switchDocument`), snapshot the outgoing `view.state`, `view.scrollDOM.scrollTop`, and `view.scrollDOM.scrollLeft` into `DocumentRegistry`, call `view.setState(target.state)`, and restore scroll position in `requestAnimationFrame`.
   - Never destroy and recreate `EditorView` on tab switches or React re-renders.
3. **Stable `DocumentRegistry` (`src/editor/documentRegistry.ts`)**:
   - Keyed by `DocumentId`. Stores `EditorState`, `savedText: Text` (for accurate undo-to-clean dirty detection), `scrollTop`, `scrollLeft`, `diskMtimeMs`, `encoding`, `lineEnding`, `isLarge`, `isBinary`.
   - Dispose closed document records cleanly to release memory.
4. **Dynamic `Compartment`s (`src/editor/compartments.ts`)**:
   - Reconfigure theme, highlight style, language, tab size, indentation, word wrap, line numbers, active line, bracket matching, folding, autocomplete, typography, read-only, and linting via `StateEffect` / `Compartment.reconfigure(...)`.
   - When settings change, dispatch reconfigure effects to the active view AND update cached inactive `EditorState`s via `state.update({ effects })`.
5. **Search & Diagnostics**:
   - Current-file Find/Replace uses `@codemirror/search` (`search({ createPanel })`, `SearchQuery`, `setSearchQuery`, `findNext`, `findPrevious`, `replaceNext`, `replaceAll`).
   - Diagnostics use `@codemirror/lint` fed by real providers in `src/editor/languageService.ts` (e.g., JSON syntax parser), never fabricated errors.
