import type { ITheme } from '@xterm/xterm';

function readCssToken(styles: CSSStyleDeclaration | null, name: string, fallback: string): string {
  if (!styles) return fallback;
  const val = styles.getPropertyValue(name).trim();
  return val || fallback;
}

/**
 * Builds an xterm.js color theme derived directly from Matter's active CSS tokens
 * (Light/Dark + Monochrome or dynamic accent seed) with calm ANSI contrast.
 */
export function buildMatterTerminalTheme(resolvedTheme: 'light' | 'dark'): ITheme {
  const styles =
    typeof window !== 'undefined' && typeof document !== 'undefined'
      ? window.getComputedStyle(document.documentElement)
      : null;

  const isDark = resolvedTheme === 'dark';
  const background = readCssToken(styles, '--md-sys-color-surface', isDark ? '#141417' : '#ffffff');
  const foreground = readCssToken(styles, '--md-sys-color-on-surface', isDark ? '#ededf2' : '#141418');
  const muted = readCssToken(
    styles,
    '--md-sys-color-on-surface-variant',
    isDark ? '#9e9ea9' : '#54545e',
  );
  const primary = readCssToken(styles, '--md-sys-color-primary', isDark ? '#d8dae6' : '#202026');
  const selection = readCssToken(
    styles,
    '--matter-editor-selection',
    isDark ? 'rgba(216, 218, 230, 0.22)' : 'rgba(32, 32, 38, 0.16)',
  );
  const red = readCssToken(styles, '--md-sys-color-error', isDark ? '#f28b82' : '#b3261e');
  const green = readCssToken(styles, '--matter-syntax-string', isDark ? '#82d997' : '#2c6147');
  const yellow = readCssToken(styles, '--matter-syntax-number', isDark ? '#f5b96b' : '#7c4b27');
  const blue = readCssToken(styles, '--matter-syntax-function', isDark ? '#7dcfff' : '#1e4e79');
  const magenta = readCssToken(styles, '--matter-syntax-type', isDark ? '#d6b4ff' : '#5b3c88');
  const cyan = readCssToken(styles, '--matter-syntax-property', isDark ? '#93c5fd' : '#245d73');

  return {
    background,
    foreground,
    cursor: primary,
    cursorAccent: background,
    selectionBackground: selection,
    selectionForeground: foreground,
    black: isDark ? '#27272e' : '#202026',
    red,
    green,
    yellow,
    blue,
    magenta,
    cyan,
    white: isDark ? '#d8dae6' : '#dcdce2',
    brightBlack: muted,
    brightRed: red,
    brightGreen: green,
    brightYellow: yellow,
    brightBlue: blue,
    brightMagenta: magenta,
    brightCyan: cyan,
    brightWhite: foreground,
  };
}
