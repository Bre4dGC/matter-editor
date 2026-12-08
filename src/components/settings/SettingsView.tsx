import { Switch } from '@base-ui/react/switch';
import { ArrowLeft, Check, Monitor, Moon, RotateCcw, Sun } from 'lucide-react';
import { m } from 'motion/react';

import { editorController } from '@/editor/editorController';
import type { DocumentEncoding, LineEnding } from '@/editor/types';
import { M3_SPRING } from '@/motion/springs';
import { useEditorStore } from '@/store/useEditorStore';
import {
  useSettingsStore,
  type AccentPalette,
  type AutosaveMode,
  type MatterSettings,
  type ThemeMode,
  type UiDensity,
} from '@/store/useSettingsStore';
import { useWorkspaceStore } from '@/store/useWorkspaceStore';

const ACCENTS: Array<{
  id: AccentPalette;
  label: string;
  primarySwatch: string;
  secondarySwatch: string;
  tertiarySwatch: string;
}> = [
  {
    id: 'monochrome',
    label: 'Monochrome',
    primarySwatch: 'var(--matter-swatch-monochrome)',
    secondarySwatch: 'var(--matter-swatch-monochrome-soft)',
    tertiarySwatch: 'var(--matter-swatch-monochrome-ter)',
  },
  {
    id: 'cobalt',
    label: 'Cobalt',
    primarySwatch: 'var(--matter-swatch-cobalt)',
    secondarySwatch: 'var(--matter-swatch-cobalt-soft)',
    tertiarySwatch: 'var(--matter-swatch-cobalt-ter)',
  },
  {
    id: 'sage',
    label: 'Sage',
    primarySwatch: 'var(--matter-swatch-sage)',
    secondarySwatch: 'var(--matter-swatch-sage-soft)',
    tertiarySwatch: 'var(--matter-swatch-sage-ter)',
  },
  {
    id: 'terracotta',
    label: 'Terracotta',
    primarySwatch: 'var(--matter-swatch-terracotta)',
    secondarySwatch: 'var(--matter-swatch-terracotta-soft)',
    tertiarySwatch: 'var(--matter-swatch-terracotta-ter)',
  },
  {
    id: 'plum',
    label: 'Plum',
    primarySwatch: 'var(--matter-swatch-plum)',
    secondarySwatch: 'var(--matter-swatch-plum-soft)',
    tertiarySwatch: 'var(--matter-swatch-plum-ter)',
  },
  {
    id: 'teal',
    label: 'Teal',
    primarySwatch: 'var(--matter-swatch-teal)',
    secondarySwatch: 'var(--matter-swatch-teal-soft)',
    tertiarySwatch: 'var(--matter-swatch-teal-ter)',
  },
  {
    id: 'amber',
    label: 'Amber',
    primarySwatch: 'var(--matter-swatch-amber)',
    secondarySwatch: 'var(--matter-swatch-amber-soft)',
    tertiarySwatch: 'var(--matter-swatch-amber-ter)',
  },
];

const FONT_FAMILIES = [
  {
    label: 'JetBrains Mono',
    value: "'JetBrains Mono Variable', 'Cascadia Code', ui-monospace, monospace",
  },
  {
    label: 'Cascadia Code / Consolas',
    value: "'Cascadia Code', Consolas, ui-monospace, monospace",
  },
  {
    label: 'System Monospace',
    value: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
  },
];

export function SettingsView() {
  const settings = useSettingsStore((s) => s.settings);

  const patch = (next: Partial<MatterSettings>, reconfigureEditor = false) => {
    useSettingsStore.getState().updateSettings(next);
    if (reconfigureEditor) {
      editorController.syncEditorSettings();
    }
  };

  const handleBackToEditor = () => {
    const ws = useWorkspaceStore.getState();
    if (ws.activeRail === 'settings') {
      ws.setActiveRail('explorer');
    }
    useEditorStore.getState().setViewMode('editor');
  };

  return (
    <div className="flex flex-col h-full bg-[var(--md-sys-color-surface)] text-[var(--md-sys-color-on-surface)] overflow-hidden">
      {/* Header */}
      <div className="flex items-center justify-between px-6 h-14 shrink-0 border-b border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface-container-low)]">
        <div className="flex items-center gap-3.5">
          <button
            type="button"
            onClick={handleBackToEditor}
            className="m3-morph-pill inline-flex items-center gap-1.5 px-3.5 h-8 bg-[var(--md-sys-color-secondary-container)] text-[var(--md-sys-color-on-secondary-container)] text-[12.5px] font-semibold cursor-pointer"
          >
            <ArrowLeft size={14} />
            <span>Back to Editor</span>
          </button>
          <h1 className="m3-emphasized-headline text-[18px] tracking-tight">Settings</h1>
        </div>

        <button
          type="button"
          onClick={() => {
            useSettingsStore.getState().resetSettings();
            editorController.syncEditorSettings();
          }}
          className="m3-morph-pill inline-flex items-center gap-1.5 px-3.5 h-8 bg-[var(--md-sys-color-surface-container)] hover:bg-[var(--md-sys-color-surface-container-high)] text-[12px] font-medium text-[var(--md-sys-color-on-surface-variant)] cursor-pointer"
        >
          <RotateCcw size={13.5} />
          <span>Reset Defaults</span>
        </button>
      </div>

      {/* Scrollable Sections */}
      <div className="flex-1 overflow-y-auto px-6 py-6">
        <div className="max-w-3xl mx-auto space-y-6">
          {/* APPEARANCE */}
          <SettingsCard title="Appearance" description="Monochrome or dynamic color seed, theme polarity, and expressive density.">
            <SettingRow label="Color Theme" description="Choose Light, Dark, or follow your OS theme.">
              <div className="inline-flex p-1 rounded-full bg-[var(--md-sys-color-surface-container)] border border-[var(--md-sys-color-outline-variant)] gap-0.5">
                {(
                  [
                    { id: 'light', label: 'Light', icon: <Sun size={13.5} /> },
                    { id: 'dark', label: 'Dark', icon: <Moon size={13.5} /> },
                    { id: 'system', label: 'System', icon: <Monitor size={13.5} /> },
                  ] as Array<{ id: ThemeMode; label: string; icon: React.ReactNode }>
                ).map((item) => {
                  const active = settings.theme === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => patch({ theme: item.id })}
                      className={`relative inline-flex items-center gap-1.5 px-3.5 h-7 rounded-full text-[12px] font-medium transition-colors cursor-pointer ${
                        active
                          ? 'text-[var(--md-sys-color-on-secondary-container)] font-semibold'
                          : 'text-[var(--md-sys-color-on-surface-variant)] hover:text-[var(--md-sys-color-on-surface)]'
                      }`}
                    >
                      {active && (
                        <m.span
                          layoutId="m3-settings-theme-pill"
                          transition={M3_SPRING.expressiveFastSpatial}
                          className="absolute inset-0 rounded-full bg-[var(--md-sys-color-secondary-container)]"
                        />
                      )}
                      <span className="relative z-10 flex items-center gap-1.5">
                        {item.icon}
                        <span>{item.label}</span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </SettingRow>

            <SettingRow label="Theme Palette" description="Choose architectural Monochrome or dynamic M3 Expressive color seeds.">
              <div className="flex items-center gap-2 flex-wrap">
                {ACCENTS.map((acc) => {
                  const selected = settings.accent === acc.id;
                  return (
                    <button
                      key={acc.id}
                      type="button"
                      aria-label={`Accent ${acc.label}`}
                      aria-pressed={selected}
                      onClick={() => patch({ accent: acc.id })}
                      className={`m3-morph-pill inline-flex items-center gap-2 pl-1.5 pr-3 h-8 border text-[12px] cursor-pointer ${
                        selected
                          ? 'border-[var(--md-sys-color-primary)] bg-[var(--md-sys-color-primary-container)] text-[var(--md-sys-color-on-primary-container)] font-semibold'
                          : 'border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface)] text-[var(--md-sys-color-on-surface)] font-medium hover:bg-[var(--md-sys-state-hover)]'
                      }`}
                    >
                      <span className="relative flex items-center justify-center w-5 h-5 rounded-full overflow-hidden shrink-0 border border-[var(--md-sys-color-outline-variant)]">
                        <span
                          className="w-1/2 h-full"
                          style={{ backgroundColor: acc.primarySwatch }}
                        />
                        <span className="w-1/2 h-full flex flex-col">
                          <span className="w-full h-1/2" style={{ backgroundColor: acc.secondarySwatch }} />
                          <span className="w-full h-1/2" style={{ backgroundColor: acc.tertiarySwatch }} />
                        </span>
                      </span>
                      <span>{acc.label}</span>
                      {selected && <Check size={12.5} strokeWidth={2.75} className="shrink-0" />}
                    </button>
                  );
                })}
              </div>
            </SettingRow>

            <SettingRow label="Interface Density" description="Compact tunes bar heights and tree density for maximum code space.">
              <div className="inline-flex p-1 rounded-full bg-[var(--md-sys-color-surface-container)] border border-[var(--md-sys-color-outline-variant)] gap-0.5">
                {(['comfortable', 'compact'] as UiDensity[]).map((d) => {
                  const active = settings.density === d;
                  return (
                    <button
                      key={d}
                      type="button"
                      aria-pressed={active}
                      onClick={() => patch({ density: d })}
                      className={`relative px-3.5 h-7 rounded-full text-[12px] font-medium capitalize cursor-pointer ${
                        active
                          ? 'text-[var(--md-sys-color-on-secondary-container)] font-semibold'
                          : 'text-[var(--md-sys-color-on-surface-variant)]'
                      }`}
                    >
                      {active && (
                        <m.span
                          layoutId="m3-settings-density-pill"
                          transition={M3_SPRING.expressiveFastSpatial}
                          className="absolute inset-0 rounded-full bg-[var(--md-sys-color-secondary-container)]"
                        />
                      )}
                      <span className="relative z-10">{d}</span>
                    </button>
                  );
                })}
              </div>
            </SettingRow>

            <SettingRow label="Interface Font Size" description="Adjust base UI chrome typography (12px–15px).">
              <div className="flex items-center gap-3">
                <input
                  type="range"
                  min={12}
                  max={15}
                  step={0.5}
                  aria-label="Interface font size"
                  value={settings.uiFontSize}
                  onChange={(e) => patch({ uiFontSize: Number(e.target.value) })}
                  className="w-28 accent-[var(--md-sys-color-primary)] cursor-pointer"
                />
                <span className="w-12 text-right text-[12px] tabular-nums font-medium">{settings.uiFontSize}px</span>
              </div>
            </SettingRow>
          </SettingsCard>

          {/* EDITOR */}
          <SettingsCard title="Editor" description="CodeMirror 6 typography, indentation, and editing helpers (live via Compartments).">
            <SettingRow label="Font Family" description="Monospace typeface used inside CodeMirror.">
              <select
                aria-label="Editor font family"
                value={settings.fontFamily}
                onChange={(e) => patch({ fontFamily: e.target.value }, true)}
                className="h-8.5 px-3 rounded-full border border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface)] text-[12.5px] text-[var(--md-sys-color-on-surface)]"
              >
                {FONT_FAMILIES.map((f) => (
                  <option key={f.label} value={f.value}>
                    {f.label}
                  </option>
                ))}
              </select>
            </SettingRow>

            <SettingRow label="Editor Font Size" description="Code font size in pixels (11px–22px).">
              <div className="flex items-center gap-3">
                <input
                  type="range"
                  min={11}
                  max={22}
                  step={0.5}
                  aria-label="Editor font size"
                  value={settings.fontSize}
                  onChange={(e) => patch({ fontSize: Number(e.target.value) }, true)}
                  className="w-28 accent-[var(--md-sys-color-primary)] cursor-pointer"
                />
                <span className="w-12 text-right text-[12px] tabular-nums font-medium">{settings.fontSize}px</span>
              </div>
            </SettingRow>

            <SettingRow label="Line Height" description="Vertical line spacing multiplier (1.2–2.0).">
              <div className="flex items-center gap-3">
                <input
                  type="range"
                  min={1.2}
                  max={2.0}
                  step={0.04}
                  aria-label="Editor line height"
                  value={settings.lineHeight}
                  onChange={(e) => patch({ lineHeight: Number(e.target.value) }, true)}
                  className="w-28 accent-[var(--md-sys-color-primary)] cursor-pointer"
                />
                <span className="w-12 text-right text-[12px] tabular-nums font-medium">{settings.lineHeight.toFixed(2)}</span>
              </div>
            </SettingRow>

            <SettingRow label="Tab Size" description="Number of spaces per indentation level.">
              <select
                aria-label="Tab size"
                value={settings.tabSize}
                onChange={(e) => patch({ tabSize: Number(e.target.value) }, true)}
                className="h-8.5 px-3 rounded-full border border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface)] text-[12.5px]"
              >
                {[2, 4, 8].map((n) => (
                  <option key={n} value={n}>
                    {n} spaces
                  </option>
                ))}
              </select>
            </SettingRow>

            <ToggleRow
              label="Insert Spaces"
              description="Insert spaces instead of literal tab characters."
              checked={settings.insertSpaces}
              onChange={(v) => patch({ insertSpaces: v }, true)}
            />
            <ToggleRow
              label="Word Wrap"
              description="Wrap long lines at the viewport boundary."
              checked={settings.wordWrap}
              onChange={(v) => patch({ wordWrap: v }, true)}
            />
            <ToggleRow
              label="Line Numbers"
              description="Show line number gutter in the editor."
              checked={settings.lineNumbers}
              onChange={(v) => patch({ lineNumbers: v }, true)}
            />
            <ToggleRow
              label="Highlight Active Line"
              description="Subtle tonal highlight on the line containing the caret."
              checked={settings.highlightActiveLine}
              onChange={(v) => patch({ highlightActiveLine: v }, true)}
            />
            <ToggleRow
              label="Bracket Matching & Auto-Close"
              description="Highlight matching brackets and insert closing pairs."
              checked={settings.bracketMatching}
              onChange={(v) => patch({ bracketMatching: v }, true)}
            />
            <ToggleRow
              label="Code Folding"
              description="Enable collapsible syntax regions in the gutter."
              checked={settings.codeFolding}
              onChange={(v) => patch({ codeFolding: v }, true)}
            />
            <ToggleRow
              label="Autocomplete"
              description="Show CodeMirror language and word completion suggestions."
              checked={settings.autocomplete}
              onChange={(v) => patch({ autocomplete: v }, true)}
            />
          </SettingsCard>

          {/* FILES */}
          <SettingsCard title="Files & Persistence" description="Saving, line endings, workspace exclusions, and session restore.">
            <SettingRow label="Autosave" description="Automatically save dirty files that already exist on disk.">
              <select
                aria-label="Autosave mode"
                value={settings.autosave}
                onChange={(e) => patch({ autosave: e.target.value as AutosaveMode })}
                className="h-8.5 px-3 rounded-full border border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface)] text-[12.5px]"
              >
                <option value="off">Off</option>
                <option value="afterDelay">After Delay ({settings.autosaveDelayMs}ms)</option>
              </select>
            </SettingRow>

            <SettingRow label="Default Encoding" description="Encoding label for newly created files.">
              <select
                aria-label="Default encoding"
                value={settings.defaultEncoding}
                onChange={(e) => patch({ defaultEncoding: e.target.value as DocumentEncoding })}
                className="h-8.5 px-3 rounded-full border border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface)] text-[12.5px]"
              >
                <option value="UTF-8">UTF-8</option>
                <option value="UTF-8 BOM">UTF-8 BOM</option>
              </select>
            </SettingRow>

            <SettingRow label="Default Line Endings" description="End-of-line sequence for newly created files.">
              <select
                aria-label="Default line endings"
                value={settings.defaultLineEnding}
                onChange={(e) => patch({ defaultLineEnding: e.target.value as LineEnding })}
                className="h-8.5 px-3 rounded-full border border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface)] text-[12.5px]"
              >
                <option value="LF">LF (\n)</option>
                <option value="CRLF">CRLF (\r\n)</option>
              </select>
            </SettingRow>

            <SettingRow label="Excluded Directories" description="Comma-separated directory names hidden from Explorer and Search.">
              <input
                type="text"
                aria-label="Excluded directories"
                value={settings.excludedDirs.join(', ')}
                onChange={(e) =>
                  patch({
                    excludedDirs: e.target.value
                      .split(',')
                      .map((s) => s.trim())
                      .filter(Boolean),
                  })
                }
                className="w-64 h-8.5 px-3.5 rounded-full border border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface)] text-[12.5px] outline-none focus:border-[var(--md-sys-color-primary)]"
              />
            </SettingRow>

            <ToggleRow
              label="Restore Previous Session"
              description="Reopen the last workspace and open tabs when Matter launches."
              checked={settings.restorePreviousSession}
              onChange={(v) => patch({ restorePreviousSession: v })}
            />
          </SettingsCard>
        </div>
      </div>
    </div>
  );
}

function SettingsCard({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-[var(--md-sys-shape-corner-extra-large)] border border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface-container-low)] overflow-hidden">
      <div className="px-6 py-4 border-b border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface-container)]">
        <h2 className="m3-emphasized-title text-[14.5px]">{title}</h2>
        <p className="text-[12px] text-[var(--md-sys-color-on-surface-variant)] mt-0.5">
          {description}
        </p>
      </div>
      <div className="divide-y divide-[var(--md-sys-color-outline-variant)] px-6">
        {children}
      </div>
    </section>
  );
}

function SettingRow({
  label,
  description,
  children,
}: {
  label: string;
  description: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex items-center justify-between gap-4 py-4 flex-wrap">
      <div className="space-y-0.5 min-w-[200px]">
        <div className="text-[13px] font-semibold">{label}</div>
        <div className="text-[11.5px] text-[var(--md-sys-color-on-surface-variant)]">
          {description}
        </div>
      </div>
      <div>{children}</div>
    </div>
  );
}

function ToggleRow({
  label,
  description,
  checked,
  onChange,
}: {
  label: string;
  description: string;
  checked: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <SettingRow label={label} description={description}>
      <Switch.Root
        aria-label={label}
        checked={checked}
        onCheckedChange={onChange}
        className={`relative inline-flex items-center w-12 h-7 rounded-full border-2 transition-colors duration-200 cursor-pointer ${
          checked
            ? 'bg-[var(--md-sys-color-primary)] border-[var(--md-sys-color-primary)]'
            : 'bg-[var(--md-sys-color-surface-container-highest)] border-[var(--md-sys-color-outline)]'
        }`}
      >
        <Switch.Thumb
          className={`flex items-center justify-center rounded-full transition-all duration-200 ${
            checked
              ? 'w-5 h-5 translate-x-6 bg-[var(--md-sys-color-on-primary)] text-[var(--md-sys-color-primary)]'
              : 'w-4 h-4 translate-x-1 bg-[var(--md-sys-color-outline)] text-transparent'
          }`}
        >
          {checked && <Check size={12} strokeWidth={3} />}
        </Switch.Thumb>
      </Switch.Root>
    </SettingRow>
  );
}
