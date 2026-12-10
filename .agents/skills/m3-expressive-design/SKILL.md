---
name: m3-expressive-design
description: >-
  Guides visual design, CSS token usage, Base UI component styling, Lucide iconography,
  typography, and M3 Expressive motion across Matter. Use when building or styling UI components,
  themes, overlays, or CodeMirror theme mappings.
---

# Material 3 Expressive Design Skill for Matter

## Core Visual Principles
1. **Calm Editor Canvas, Expressive Shell**: Keep the CodeMirror canvas quiet (`--md-sys-color-surface`), framed by tonal surface containers (`surface-container-low` rail/titlebar, `surface-container` explorer/panel, `surface-container-high` floating palettes/dialogs).
2. **No Hardcoded Colors**: Every color must reference `--md-sys-color-*` or `--matter-*` tokens defined in `src/styles/tokens.css`.
3. **Expressive Shape & Selection**:
   - Pill indicators (`rounded-full`) for Navigation Rail active states, Command Center pill, and filter chips.
   - Expressive container corners (`16px` editor frame, `12px` sidebar cards/tabs, `24px` dialogs/palettes).
   - Crisp `1px` `--md-sys-color-outline-variant` hairlines instead of heavy drop shadows.
4. **Typography**:
   - UI: `'Roboto Flex Variable', system-ui, sans-serif` with compact desktop sizing (`11px`–`16px`) and tabular numerals (`tabular-nums`) for line/column/match counters.
   - Code: `'JetBrains Mono Variable', monospace` configured dynamically via editor settings.
5. **Accessible Primitives**: Use `@base-ui/react` (Dialog, Menu, ContextMenu, Popover, Tooltip, Switch, Select, Slider) with visible `--md-sys-color-focus-ring` keyboard outlines and Lucide icons (`strokeWidth={1.75}`).
6. **Spring Motion**: Use `--md-sys-motion-spring-fast` / `motion/react` `LazyMotion` wrapped in `<MotionConfig reducedMotion="user">`. Never animate CodeMirror text lines.

See [tokens.md](./references/tokens.md) for the complete token catalog and surface pairing rules.
