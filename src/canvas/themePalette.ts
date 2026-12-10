import type { FillTone, StrokeTone } from '@/canvas/schema';

export interface BoardResolvedPalette {
  background: string;
  foreground: string;
  strokes: Record<StrokeTone, string>;
  fills: Record<FillTone, string>;
  gridDot: string;
  selection: string;
}

function readToken(styles: CSSStyleDeclaration | null, token: string, fallback: string): string {
  if (!styles) return fallback;
  const val = styles.getPropertyValue(token).trim();
  return val || fallback;
}

/**
 * Resolves semantic monochrome + status tones to concrete colors suitable for
 * interactive SVG rendering and standalone PNG/SVG export in Light and Dark themes.
 */
export function resolveBoardPalette(theme: 'light' | 'dark'): BoardResolvedPalette {
  const styles =
    typeof window !== 'undefined' && typeof document !== 'undefined'
      ? window.getComputedStyle(document.documentElement)
      : null;

  const isDark = theme === 'dark';
  const background = readToken(styles, '--md-sys-color-surface', isDark ? '#141417' : '#ffffff');
  const surfaceLow = readToken(
    styles,
    '--md-sys-color-surface-container-low',
    isDark ? '#18181c' : '#f4f4f6',
  );
  const surfaceHigh = readToken(
    styles,
    '--md-sys-color-surface-container-high',
    isDark ? '#27272e' : '#e4e4e8',
  );
  const surfaceContainer = readToken(
    styles,
    '--md-sys-color-surface-container',
    isDark ? '#1f1f24' : '#ececef',
  );
  const foreground = readToken(styles, '--md-sys-color-on-surface', isDark ? '#ededf2' : '#141418');
  const muted = readToken(
    styles,
    '--md-sys-color-on-surface-variant',
    isDark ? '#9e9ea9' : '#54545e',
  );
  const primary = readToken(styles, '--md-sys-color-primary', isDark ? '#d8dae6' : '#202026');
  const primaryContainer = readToken(
    styles,
    '--md-sys-color-primary-container',
    isDark ? '#32333d' : '#e2e2ea',
  );
  const secondaryContainer = readToken(
    styles,
    '--md-sys-color-secondary-container',
    isDark ? '#2d2e36' : '#e3e3e9',
  );
  const success = readToken(styles, '--md-sys-color-success', isDark ? '#82d997' : '#1e6b3a');
  const warning = readToken(styles, '--md-sys-color-warning', isDark ? '#f5b96b' : '#8a5300');
  const warningContainer = readToken(
    styles,
    '--md-sys-color-warning-container',
    isDark ? '#633b00' : '#ffdcbe',
  );
  const error = readToken(styles, '--md-sys-color-error', isDark ? '#ffb4ab' : '#b3261e');
  const outlineVariant = readToken(
    styles,
    '--md-sys-color-outline-variant',
    isDark ? '#313139' : '#c8c8d0',
  );

  return {
    background,
    foreground,
    strokes: {
      primary: foreground,
      muted,
      accent: primary,
      success,
      warning,
      error,
    },
    fills: {
      none: 'none',
      surface: surfaceLow,
      subtle: surfaceContainer,
      emphasis: surfaceHigh,
      accent: primaryContainer,
      warning: warningContainer || secondaryContainer,
    },
    gridDot: outlineVariant,
    selection: primary,
  };
}
