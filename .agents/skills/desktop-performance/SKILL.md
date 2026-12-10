---
name: desktop-performance
description: >-
  Guides performance engineering for Matter across CodeMirror 6, React 19, Zustand selectors,
  lazy directory loading, and large file handling. Use when optimizing rendering, state flow,
  or filesystem/search responsiveness.
---

# Desktop Performance Skill

## Hot-Path Discipline
1. **Keep React Out of Typing**: Never copy document text into Zustand or React state on edits. Only emit throttled (`requestAnimationFrame`) cursor/selection metrics to `useCursorStore` and boolean `isDirty` transitions to `useEditorStore`.
2. **Zustand Selectors**: Always subscribe to narrow slices (`useStore((s) => s.field)`), never entire store objects in layout components.
3. **Memoized Tree Rows**: Explorer rows (`FileTreeNode`) receive primitive props + stable callbacks and load child directories lazily on expand.
4. **Large File Graceful Degradation**:
   - Files `> 2 MB` automatically disable expensive extensions (fold gutter, autocomplete, bracket-match highlighting, `highlightSelectionMatches`) via Compartments and show a clear informational banner.
   - Binary files render a clean non-editable binary notice card instead of loading raw bytes into CodeMirror.
5. **Debounced Background Work**:
   - Workspace search is debounced (`200ms`) and executed asynchronously in Rust (`ignore` + `regex`) with a capped result limit.
   - Persistence writes (`plugin-store`) are debounced (`300ms`) so rapid UI adjustments never stall disk I/O.
6. **Code Splitting**: Lazy-load CodeMirror language packages on demand so unused grammars do not bloat initial startup.
