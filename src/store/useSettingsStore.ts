import { create } from 'zustand';

import type { DocumentEncoding, EditorSettingsSnapshot, LineEnding } from '@/editor/types';
import { persistence } from '@/services/persistence';

export type ThemeMode = 'light' | 'dark' | 'system';
export type AccentPalette =
  | 'monochrome'
  | 'cobalt'
  | 'sage'
  | 'terracotta'
  | 'plum'
  | 'teal'
  | 'amber';
export type UiDensity = 'comfortable' | 'compact';
export type AutosaveMode = 'off' | 'afterDelay';

export interface MatterSettings extends EditorSettingsSnapshot {
  theme: ThemeMode;
  accent: AccentPalette;
  density: UiDensity;
  uiFontSize: number;
  autosave: AutosaveMode;
  autosaveDelayMs: number;
  defaultEncoding: DocumentEncoding;
  defaultLineEnding: LineEnding;
  excludedDirs: string[];
  restorePreviousSession: boolean;
}

export const DEFAULT_SETTINGS: MatterSettings = {
  theme: 'dark',
  accent: 'cobalt',
  density: 'comfortable',
  uiFontSize: 13,
  fontFamily: "'JetBrains Mono Variable', 'Cascadia Code', ui-monospace, monospace",
  fontSize: 13.5,
  lineHeight: 1.58,
  tabSize: 2,
  insertSpaces: true,
  wordWrap: false,
  lineNumbers: true,
  highlightActiveLine: true,
  bracketMatching: true,
  codeFolding: true,
  autocomplete: true,
  autosave: 'off',
  autosaveDelayMs: 1200,
  defaultEncoding: 'UTF-8',
  defaultLineEnding: 'LF',
  excludedDirs: ['node_modules', '.git', 'dist', 'build', 'target', '.next'],
  restorePreviousSession: true,
};

interface SettingsState {
  settings: MatterSettings;
  hydrated: boolean;
  resolvedTheme: 'light' | 'dark';
  hydrate: () => Promise<void>;
  updateSettings: (patch: Partial<MatterSettings>) => void;
  resetSettings: () => void;
  syncSystemTheme: () => void;
}

let saveTimer: ReturnType<typeof setTimeout> | null = null;

export function resolveThemeMode(mode: ThemeMode): 'light' | 'dark' {
  if (mode !== 'system') return mode;
  if (typeof window !== 'undefined' && window.matchMedia) {
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  return 'dark';
}

export function applySettingsToDom(settings: MatterSettings): 'light' | 'dark' {
  const resolved = resolveThemeMode(settings.theme);
  if (typeof document !== 'undefined') {
    const root = document.documentElement;
    root.setAttribute('data-theme', resolved);
    root.setAttribute('data-accent', settings.accent);
    root.setAttribute('data-density', settings.density);
    root.style.setProperty('--matter-ui-font-size', `${settings.uiFontSize}px`);
    root.style.setProperty('--matter-editor-font-family', settings.fontFamily);
    root.style.setProperty('--matter-editor-font-size', `${settings.fontSize}px`);
    root.style.setProperty('--matter-editor-line-height', String(settings.lineHeight));
  }
  try {
    localStorage.setItem(
      'matter-boot-theme',
      JSON.stringify({
        theme: settings.theme,
        accent: settings.accent,
        density: settings.density,
      }),
    );
  } catch {
    // Ignore storage error
  }
  return resolved;
}

function schedulePersist(settings: MatterSettings): void {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    void persistence.saveSettings(settings);
  }, 250);
}

export const useSettingsStore = create<SettingsState>((set, get) => ({
  settings: DEFAULT_SETTINGS,
  hydrated: false,
  resolvedTheme: resolveThemeMode(DEFAULT_SETTINGS.theme),

  async hydrate() {
    const stored = await persistence.loadSettings<Partial<MatterSettings>>();
    const merged: MatterSettings = {
      ...DEFAULT_SETTINGS,
      ...(stored ?? {}),
      excludedDirs: Array.isArray(stored?.excludedDirs)
        ? stored.excludedDirs
        : DEFAULT_SETTINGS.excludedDirs,
    };
    const resolvedTheme = applySettingsToDom(merged);
    set({ settings: merged, resolvedTheme, hydrated: true });
  },

  updateSettings(patch) {
    const next: MatterSettings = { ...get().settings, ...patch };
    const resolvedTheme = applySettingsToDom(next);
    set({ settings: next, resolvedTheme });
    schedulePersist(next);
  },

  resetSettings() {
    const resolvedTheme = applySettingsToDom(DEFAULT_SETTINGS);
    set({ settings: DEFAULT_SETTINGS, resolvedTheme });
    void persistence.saveSettings(DEFAULT_SETTINGS);
  },

  syncSystemTheme() {
    const { settings } = get();
    if (settings.theme === 'system') {
      const resolvedTheme = applySettingsToDom(settings);
      set({ resolvedTheme });
    }
  },
}));
