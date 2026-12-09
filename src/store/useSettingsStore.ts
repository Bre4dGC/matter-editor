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
export type MotionPreference = 'full' | 'reduced' | 'off';
export type EffectiveMotionLevel = 'full' | 'reduced' | 'off';
export type ProjectTransitionStyle = 'expressive' | 'subtle';

export interface MatterSettings extends EditorSettingsSnapshot {
  theme: ThemeMode;
  accent: AccentPalette;
  density: UiDensity;
  uiFontSize: number;
  motionPreference: MotionPreference;
  showProjectInfoCard: boolean;
  projectTransitionStyle: ProjectTransitionStyle;
  autosave: AutosaveMode;
  autosaveDelayMs: number;
  defaultEncoding: DocumentEncoding;
  defaultLineEnding: LineEnding;
  excludedDirs: string[];
  restorePreviousSession: boolean;
}

export const DEFAULT_SETTINGS: MatterSettings = {
  theme: 'dark',
  accent: 'monochrome',
  density: 'comfortable',
  uiFontSize: 13,
  motionPreference: 'full',
  showProjectInfoCard: true,
  projectTransitionStyle: 'expressive',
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
  effectiveMotion: EffectiveMotionLevel;
  hydrate: () => Promise<void>;
  updateSettings: (patch: Partial<MatterSettings>) => void;
  resetSettings: () => void;
  syncSystemTheme: () => void;
  syncSystemPreferences: () => void;
}

let saveTimer: ReturnType<typeof setTimeout> | null = null;

export function resolveThemeMode(mode: ThemeMode): 'light' | 'dark' {
  if (mode !== 'system') return mode;
  if (typeof window !== 'undefined' && window.matchMedia) {
    return window.matchMedia('(prefers-color-scheme: dark)')?.matches ? 'dark' : 'light';
  }
  return 'dark';
}

export function resolveEffectiveMotion(pref: MotionPreference): EffectiveMotionLevel {
  if (pref === 'off') return 'off';
  if (pref === 'reduced') return 'reduced';
  if (typeof window !== 'undefined' && window.matchMedia) {
    return window.matchMedia('(prefers-reduced-motion: reduce)')?.matches ? 'reduced' : 'full';
  }
  return 'full';
}

export function applySettingsToDom(settings: MatterSettings): {
  resolvedTheme: 'light' | 'dark';
  effectiveMotion: EffectiveMotionLevel;
} {
  const resolvedTheme = resolveThemeMode(settings.theme);
  const effectiveMotion = resolveEffectiveMotion(settings.motionPreference);
  if (typeof document !== 'undefined') {
    const root = document.documentElement;
    root.setAttribute('data-theme', resolvedTheme);
    root.setAttribute('data-accent', settings.accent);
    root.setAttribute('data-density', settings.density);
    root.setAttribute('data-motion', effectiveMotion);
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
        motionPreference: settings.motionPreference,
      }),
    );
  } catch {
    // Ignore storage error
  }
  return { resolvedTheme, effectiveMotion };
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
  effectiveMotion: resolveEffectiveMotion(DEFAULT_SETTINGS.motionPreference),

  async hydrate() {
    const stored = await persistence.loadSettings<Partial<MatterSettings>>();
    const merged: MatterSettings = {
      ...DEFAULT_SETTINGS,
      ...(stored ?? {}),
      excludedDirs: Array.isArray(stored?.excludedDirs)
        ? stored.excludedDirs
        : DEFAULT_SETTINGS.excludedDirs,
    };
    const { resolvedTheme, effectiveMotion } = applySettingsToDom(merged);
    set({ settings: merged, resolvedTheme, effectiveMotion, hydrated: true });
  },

  updateSettings(patch) {
    const next: MatterSettings = { ...get().settings, ...patch };
    const { resolvedTheme, effectiveMotion } = applySettingsToDom(next);
    set({ settings: next, resolvedTheme, effectiveMotion });
    schedulePersist(next);
  },

  resetSettings() {
    const { resolvedTheme, effectiveMotion } = applySettingsToDom(DEFAULT_SETTINGS);
    set({ settings: DEFAULT_SETTINGS, resolvedTheme, effectiveMotion });
    void persistence.saveSettings(DEFAULT_SETTINGS);
  },

  syncSystemTheme() {
    get().syncSystemPreferences();
  },

  syncSystemPreferences() {
    const { settings } = get();
    const { resolvedTheme, effectiveMotion } = applySettingsToDom(settings);
    set({ resolvedTheme, effectiveMotion });
  },
}));
