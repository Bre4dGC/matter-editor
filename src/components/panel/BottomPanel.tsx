import { AlertCircle, Search, Terminal, X } from 'lucide-react';
import { AnimatePresence, m } from 'motion/react';
import { useRef } from 'react';

import { HighlightedSnippet } from '@/components/search/WorkspaceSearchPanel';
import { editorController } from '@/editor/editorController';
import { M3_SPRING } from '@/motion/springs';
import { useWorkspaceStore, type BottomPanelTab } from '@/store/useWorkspaceStore';

export function BottomPanel() {
  const bottomPanelOpen = useWorkspaceStore((s) => s.bottomPanelOpen);
  const bottomPanelTab = useWorkspaceStore((s) => s.bottomPanelTab);
  const bottomPanelHeight = useWorkspaceStore((s) => s.bottomPanelHeight);
  const searchResults = useWorkspaceStore((s) => s.searchResults);
  const searchTotalMatches = useWorkspaceStore((s) => s.searchTotalMatches);
  const outputLogs = useWorkspaceStore((s) => s.outputLogs);
  const diagnosticsByDoc = useWorkspaceStore((s) => s.diagnosticsByDoc);

  const draggingRef = useRef(false);

  const diagnosticEntries = Object.entries(diagnosticsByDoc);
  const totalProblems = diagnosticEntries.reduce((sum, [, d]) => sum + d.items.length, 0);

  const startResize = (e: React.MouseEvent) => {
    e.preventDefault();
    draggingRef.current = true;
    const startY = e.clientY;
    const startHeight = bottomPanelHeight;

    const onMove = (ev: MouseEvent) => {
      if (!draggingRef.current) return;
      const delta = startY - ev.clientY;
      useWorkspaceStore.getState().setBottomPanelHeight(startHeight + delta);
    };
    const onUp = () => {
      draggingRef.current = false;
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      editorController.scheduleSessionSave();
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  return (
    <AnimatePresence initial={false}>
      {bottomPanelOpen && (
        <m.section
          key="m3-bottom-sheet"
          aria-label="Bottom Panel"
          initial={{ height: 0, opacity: 0 }}
          animate={{ height: bottomPanelHeight, opacity: 1 }}
          exit={{ height: 0, opacity: 0 }}
          transition={M3_SPRING.expressiveDefaultSpatial}
          className="flex flex-col shrink-0 rounded-[var(--md-sys-shape-corner-extra-large)] border border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface-container)] overflow-hidden"
        >
          {/* M3 Bottom Sheet Tactile Drag Handle */}
          <div
            role="separator"
            aria-orientation="horizontal"
            aria-label="Resize Bottom Panel"
            onMouseDown={startResize}
            className="group flex items-center justify-center h-2.5 w-full cursor-row-resize shrink-0"
          >
            <span className="w-10 h-1 rounded-full bg-[var(--md-sys-color-outline-variant)] group-hover:bg-[var(--md-sys-color-primary)] group-hover:w-14 transition-all duration-150" />
          </div>

          {/* Panel Tabs */}
          <div
            className="flex items-center justify-between px-3.5 border-b border-[var(--md-sys-color-outline-variant)] shrink-0 select-none"
            style={{ height: 'var(--matter-panel-header-height)' }}
          >
            <div className="flex items-center gap-1.5">
              <PanelTabButton
                tab="search"
                active={bottomPanelTab === 'search'}
                icon={<Search size={13.5} />}
                label="Search Results"
                badge={searchTotalMatches > 0 ? searchTotalMatches : undefined}
              />
              <PanelTabButton
                tab="output"
                active={bottomPanelTab === 'output'}
                icon={<Terminal size={13.5} />}
                label="Output"
              />
              <PanelTabButton
                tab="problems"
                active={bottomPanelTab === 'problems'}
                icon={<AlertCircle size={13.5} />}
                label="Problems"
                badge={totalProblems > 0 ? totalProblems : undefined}
              />
            </div>

            <button
              type="button"
              aria-label="Close Bottom Panel"
              onClick={() => useWorkspaceStore.getState().setBottomPanelOpen(false)}
              className="m3-morph-pill flex items-center justify-center w-7 h-7 text-[var(--md-sys-color-on-surface-variant)] hover:bg-[var(--md-sys-state-hover)] cursor-pointer"
            >
              <X size={15} />
            </button>
          </div>

          {/* Panel Content */}
          <div className="flex-1 overflow-y-auto p-3.5 text-[12px]">
            {bottomPanelTab === 'search' && (
              <div className="space-y-2.5">
                {searchResults.length === 0 ? (
                  <p className="text-[var(--md-sys-color-on-surface-variant)]">
                    No active workspace search results. Use the Search sidebar to query across files.
                  </p>
                ) : (
                  searchResults.map((file) => (
                    <div
                      key={file.path}
                      className="rounded-[var(--md-sys-shape-corner-large)] bg-[var(--md-sys-color-surface-container-low)] p-2 space-y-1"
                    >
                      <div className="font-semibold text-[var(--md-sys-color-on-surface)] px-1.5">
                        {file.relativePath}{' '}
                        <span className="text-[11px] text-[var(--md-sys-color-on-surface-variant)]">
                          ({file.matches.length})
                        </span>
                      </div>
                      <div className="pl-2 space-y-0.5">
                        {file.matches.map((match, idx) => (
                          <button
                            key={`${file.path}-${match.lineNumber}-${idx}`}
                            type="button"
                            onClick={() =>
                              void editorController.openFilePath(file.path, {
                                line: match.lineNumber,
                                column: match.column,
                              })
                            }
                            className="m3-state-layer flex items-center gap-2 w-full px-2 py-1 rounded-[var(--md-sys-shape-corner-medium)] text-left cursor-pointer"
                          >
                            <span className="tabular-nums text-[var(--md-sys-color-on-surface-variant)] w-9 text-right">
                              {match.lineNumber}:{match.column}
                            </span>
                            <HighlightedSnippet
                              text={match.lineText}
                              col={match.column}
                              length={match.matchLength}
                            />
                          </button>
                        ))}
                      </div>
                    </div>
                  ))
                )}
              </div>
            )}

            {bottomPanelTab === 'output' && (
              <div className="font-mono text-[11.5px] space-y-1.5">
                {outputLogs.map((log) => (
                  <div key={log.id} className="flex items-start gap-2.5">
                    <span className="shrink-0 text-[var(--md-sys-color-on-surface-variant)] tabular-nums">
                      [{log.timestamp}]
                    </span>
                    <span
                      className={
                        log.level === 'error'
                          ? 'text-[var(--md-sys-color-error)]'
                          : log.level === 'warn'
                            ? 'text-[var(--md-sys-color-warning)]'
                            : 'text-[var(--md-sys-color-on-surface)]'
                      }
                    >
                      {log.message}
                    </span>
                  </div>
                ))}
              </div>
            )}

            {bottomPanelTab === 'problems' && (
              <div className="space-y-2.5">
                {diagnosticEntries.length === 0 ? (
                  <p className="text-[var(--md-sys-color-on-surface-variant)]">
                    No diagnostics reported for open documents.
                  </p>
                ) : (
                  diagnosticEntries.map(([docId, doc]) => (
                    <div key={docId} className="space-y-1">
                      <div className="font-semibold text-[var(--md-sys-color-on-surface)]">
                        {doc.name}
                      </div>
                      {doc.items.map((item, idx) => (
                        <button
                          key={`${docId}-diag-${idx}`}
                          type="button"
                          onClick={() => {
                            editorController.switchTab(docId);
                            const view = editorController.host.getView();
                            if (view) {
                              const line = view.state.doc.lineAt(
                                Math.min(item.from, view.state.doc.length),
                              );
                              editorController.host.goToLineColumn(
                                line.number,
                                item.from - line.from + 1,
                              );
                            }
                          }}
                          className="m3-state-layer flex items-center gap-2 w-full px-3 py-1.5 rounded-[var(--md-sys-shape-corner-large)] text-left cursor-pointer"
                        >
                          <AlertCircle size={13.5} className="shrink-0 text-[var(--md-sys-color-error)]" />
                          <span className="flex-1 text-[var(--md-sys-color-on-surface)]">
                            {item.message}
                          </span>
                          <span className="text-[11px] text-[var(--md-sys-color-on-surface-variant)]">
                            {item.source}
                          </span>
                        </button>
                      ))}
                    </div>
                  ))
                )}
              </div>
            )}
          </div>
        </m.section>
      )}
    </AnimatePresence>
  );
}

function PanelTabButton({
  tab,
  active,
  icon,
  label,
  badge,
}: {
  tab: BottomPanelTab;
  active: boolean;
  icon: React.ReactNode;
  label: string;
  badge?: number;
}) {
  return (
    <button
      type="button"
      onClick={() => useWorkspaceStore.getState().setBottomPanelTab(tab)}
      className={`relative inline-flex items-center gap-1.5 px-3 h-7 rounded-full text-[12px] cursor-pointer transition-colors ${
        active
          ? 'text-[var(--md-sys-color-on-secondary-container)] font-semibold'
          : 'text-[var(--md-sys-color-on-surface-variant)] hover:bg-[var(--md-sys-state-hover)] font-medium'
      }`}
    >
      {active && (
        <m.span
          layoutId="m3-panel-tab"
          transition={M3_SPRING.expressiveFastSpatial}
          aria-hidden="true"
          className="absolute inset-0 rounded-full bg-[var(--md-sys-color-secondary-container)]"
        />
      )}
      <span className="relative z-10 flex items-center gap-1.5">
        {icon}
        <span>{label}</span>
        {badge !== undefined && (
          <span className="px-1.5 rounded-full text-[10.5px] tabular-nums bg-[var(--md-sys-color-tertiary-container)] text-[var(--md-sys-color-on-tertiary-container)]">
            {badge}
          </span>
        )}
      </span>
    </button>
  );
}
