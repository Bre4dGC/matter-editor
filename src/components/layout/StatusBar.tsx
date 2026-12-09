import { Popover } from '@base-ui/react/popover';
import { AlertCircle, CheckCircle2, CircleDot, Sparkles } from 'lucide-react';
import { useState } from 'react';

import { editorController } from '@/editor/editorController';
import { LANGUAGE_DEFINITIONS, getLanguageLabel } from '@/editor/languages';
import { useCursorStore, useEditorStore } from '@/store/useEditorStore';
import { useSettingsStore } from '@/store/useSettingsStore';
import { useWorkspaceStore } from '@/store/useWorkspaceStore';

export function StatusBar() {
  const activeTabId = useEditorStore((s) => s.activeTabId);
  const activeTab = useEditorStore((s) => s.tabs.find((t) => t.id === activeTabId));
  const metrics = useCursorStore((s) => s.metrics);
  const tabSize = useSettingsStore((s) => s.settings.tabSize);
  const insertSpaces = useSettingsStore((s) => s.settings.insertSpaces);
  const diagnosticsByDoc = useWorkspaceStore((s) => s.diagnosticsByDoc);
  const [langMenuOpen, setLangMenuOpen] = useState(false);

  const problemCount = Object.values(diagnosticsByDoc).reduce(
    (sum, doc) => sum + doc.items.length,
    0,
  );

  return (
    <footer
      className="flex items-center justify-between px-3.5 select-none shrink-0 bg-[var(--md-sys-color-surface-container-low)] text-[0.885rem] text-[var(--md-sys-color-on-surface-variant)]"
      style={{ height: 'var(--matter-statusbar-height)' }}
    >
      {/* Left: M3 Expressive Save Status & Problems Pills */}
      <div className="flex items-center gap-2 min-w-0">
        {activeTab ? (
          <span
            className={`inline-flex items-center gap-1.5 h-5.5 px-2.5 rounded-full text-[0.85rem] font-semibold leading-none ${
              activeTab.isDirty
                ? 'bg-[var(--md-sys-color-warning-container)] text-[var(--md-sys-color-on-warning-container)]'
                : 'bg-[var(--md-sys-color-success-container)] text-[var(--md-sys-color-on-success-container)]'
            }`}
          >
            {activeTab.isDirty ? (
              <>
                <CircleDot className="w-[0.88rem] h-[0.88rem]" strokeWidth={2.2} />
                <span>Unsaved</span>
              </>
            ) : (
              <>
                <CheckCircle2 className="w-[0.88rem] h-[0.88rem]" strokeWidth={2.2} />
                <span>Saved</span>
              </>
            )}
          </span>
        ) : (
          <span className="inline-flex items-center gap-1.5 h-5.5 px-2.5 rounded-full bg-[var(--md-sys-color-surface-container)] text-[var(--md-sys-color-on-surface-variant)] text-[0.85rem] font-medium leading-none">
            <Sparkles className="w-[0.85rem] h-[0.85rem]" />
            <span>Ready</span>
          </span>
        )}

        {problemCount > 0 && (
          <button
            type="button"
            onClick={() => useWorkspaceStore.getState().setBottomPanelTab('problems')}
            className="m3-morph-pill inline-flex items-center gap-1 h-5.5 px-2.5 bg-[var(--md-sys-color-error-container)] text-[var(--md-sys-color-on-error-container)] cursor-pointer text-[0.85rem] font-semibold leading-none"
          >
            <AlertCircle className="w-[0.88rem] h-[0.88rem]" strokeWidth={2.2} />
            <span className="tabular-nums">{problemCount} Problems</span>
          </button>
        )}
      </div>

      {/* Right: Expressive Telemetry Chips */}
      {activeTab && !activeTab.isBinary && (
        <div className="flex items-center gap-1.5">
          <span className="px-2.5 h-5.5 inline-flex items-center rounded-full bg-[var(--md-sys-color-surface-container)] text-[var(--md-sys-color-on-surface)] tabular-nums font-medium text-[0.85rem] leading-none">
            Ln {metrics.line}, Col {metrics.column}
            {metrics.selectionCount > 1 ? ` (${metrics.selectionCount} cursors)` : ''}
            {metrics.selectedChars > 0 ? ` (${metrics.selectedChars} sel)` : ''}
          </span>

          {/* Unified 3-part connected capsule: ( Spaces | Encoding | Line Ending ) */}
          <div className="m3-connected-group">
            <button
              type="button"
              onClick={() => {
                const store = useSettingsStore.getState();
                store.updateSettings({ insertSpaces: !insertSpaces });
                editorController.syncEditorSettings();
              }}
              title="Toggle Spaces / Tabs"
              className="m3-connected-btn pl-3 pr-2.5 h-5.5 bg-[var(--md-sys-color-surface-container)] hover:bg-[var(--md-sys-color-surface-container-high)] text-[var(--md-sys-color-on-surface-variant)] hover:text-[var(--md-sys-color-on-surface)] text-[0.85rem] font-medium leading-none cursor-pointer"
            >
              {insertSpaces ? `Spaces: ${tabSize}` : `Tab Size: ${tabSize}`}
            </button>

            <span className="m3-connected-btn px-2.5 h-5.5 bg-[var(--md-sys-color-surface-container)] text-[var(--md-sys-color-on-surface-variant)] text-[0.85rem] font-medium leading-none">
              {activeTab.encoding}
            </span>

            <button
              type="button"
              onClick={() => editorController.toggleLineEnding(activeTab.id)}
              title="Switch Line Endings (LF / CRLF)"
              className="m3-connected-btn pl-2.5 pr-3 h-5.5 bg-[var(--md-sys-color-surface-container)] hover:bg-[var(--md-sys-color-surface-container-high)] text-[var(--md-sys-color-on-surface-variant)] hover:text-[var(--md-sys-color-on-surface)] text-[0.85rem] font-medium leading-none cursor-pointer"
            >
              {activeTab.lineEnding}
            </button>
          </div>

          <Popover.Root open={langMenuOpen} onOpenChange={setLangMenuOpen}>
            <Popover.Trigger
              aria-label="Change Document Language"
              className="m3-morph-pill inline-flex items-center px-3 h-5.5 text-[0.85rem] font-semibold leading-none bg-[var(--md-sys-color-primary-container)] text-[var(--md-sys-color-on-primary-container)] hover:brightness-95 cursor-pointer"
            >
              {getLanguageLabel(activeTab.languageId)}
            </Popover.Trigger>
            <Popover.Portal>
              <Popover.Positioner side="top" align="end" sideOffset={8} className="z-50">
                <Popover.Popup className="matter-animate-pop w-52 max-h-68 overflow-y-auto rounded-[var(--md-sys-shape-corner-extra-large)] border border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface-container-high)] p-2 shadow-[var(--md-sys-elevation-2)] text-[var(--md-sys-color-on-surface)] space-y-0.5">
                  {LANGUAGE_DEFINITIONS.map((lang) => (
                    <button
                      key={lang.id}
                      type="button"
                      onClick={() => {
                        setLangMenuOpen(false);
                        void editorController.changeDocumentLanguage(activeTab.id, lang.id);
                      }}
                      className={`m3-state-layer flex w-full items-center justify-between rounded-[var(--md-sys-shape-corner-large)] px-3 py-1.5 text-left text-[0.925rem] cursor-pointer ${
                        lang.id === activeTab.languageId
                          ? 'bg-[var(--md-sys-color-secondary-container)] text-[var(--md-sys-color-on-secondary-container)] font-semibold'
                          : ''
                      }`}
                    >
                      <span>{lang.label}</span>
                    </button>
                  ))}
                </Popover.Popup>
              </Popover.Positioner>
            </Popover.Portal>
          </Popover.Root>
        </div>
      )}
    </footer>
  );
}
