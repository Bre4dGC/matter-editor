---
name: frontend-quality-assurance
description: >-
  Guides Vitest, React Testing Library, Rust unit tests, Playwright E2E, and visual design
  audits for Matter. Use when writing tests, running verification checks, or inspecting UI quality.
---

# Frontend & Desktop Quality Assurance Skill

## Verification Matrix
Every significant change should be verified across:
1. **Static Checks**: `pnpm.cmd run typecheck` (`tsc --noEmit`) and `pnpm.cmd run lint`.
2. **Unit & Component Tests (`pnpm.cmd run test`)**:
   - Test `DocumentRegistry` and `EditorHost` with real CodeMirror 6 instances in jsdom (verify single `EditorView` reuse, multi-tab state isolation, scroll/cursor preservation, undo dirty-flag clearing, Compartment updates, disposal).
   - Test React UI workflows via `@testing-library/react` and `@testing-library/user-event` (Explorer CRUD, dirty tab confirmation, Quick Open, Command Palette, Theme/Settings persistence).
3. **Rust Tests (`cargo test --manifest-path src-tauri/Cargo.toml`)**:
   - Verify `AuthorizedPaths` blocks traversal and unauthorized paths, atomic writes detect `mtime` conflicts, binary detection works, and search excludes `node_modules`/`.git`/`dist`/`build`.
4. **Playwright E2E & Visual Audit (`pnpm.cmd run test:e2e`)**:
   - Capture screenshots in both Light and Dark themes at `1280x800`, `1440x900`, and `1920x1080`.
   - Inspect screenshots directly to verify alignment, contrast, focus states, and zero overlap.
5. **Native Binary Check**: Build and launch the Tauri 2 Windows executable to confirm end-to-end desktop readiness.
