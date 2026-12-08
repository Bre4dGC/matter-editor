import { AnimatePresence, LayoutGroup, LazyMotion, MotionConfig, domMax, m } from 'motion/react';
import { useEffect, useRef } from 'react';

import { handleGlobalKeyDown } from '@/commands/commandRegistry';
import { EditorWorkspace } from '@/components/editor/EditorWorkspace';
import { ExplorerSidebar } from '@/components/explorer/ExplorerSidebar';
import { NavigationRail } from '@/components/layout/NavigationRail';
import { StatusBar } from '@/components/layout/StatusBar';
import { TitleBar } from '@/components/layout/TitleBar';
import { CommandPalette } from '@/components/overlays/CommandPalette';
import { ConfirmDialog } from '@/components/overlays/ConfirmDialog';
import { QuickOpen } from '@/components/overlays/QuickOpen';
import { ToastHost } from '@/components/overlays/ToastHost';
import { BottomPanel } from '@/components/panel/BottomPanel';
import { WorkspaceSearchPanel } from '@/components/search/WorkspaceSearchPanel';
import { editorController } from '@/editor/editorController';
import { M3_SPRING } from '@/motion/springs';
import { platform } from '@/services/platform';
import { useEditorStore } from '@/store/useEditorStore';
import { useSettingsStore } from '@/store/useSettingsStore';
import { useWorkspaceStore } from '@/store/useWorkspaceStore';

export function App() {
  const sidebarOpen = useWorkspaceStore((s) => s.sidebarOpen);
  const sidebarWidth = useWorkspaceStore((s) => s.sidebarWidth);
  const activeRail = useWorkspaceStore((s) => s.activeRail);
  const viewMode = useEditorStore((s) => s.viewMode);
  const autosave = useSettingsStore((s) => s.settings.autosave);
  const autosaveDelayMs = useSettingsStore((s) => s.settings.autosaveDelayMs);
  const dirtyTabsKey = useEditorStore((s) =>
    s.tabs
      .filter((t) => t.isDirty && t.path)
      .map((t) => t.id)
      .join('|'),
  );

  const resizingRef = useRef(false);

  // Hydrate persisted settings & session once on startup
  useEffect(() => {
    let unsubFs: (() => void) | null = null;
    void (async () => {
      await useSettingsStore.getState().hydrate();
      editorController.syncEditorSettings();
      await editorController.restoreSession();
      unsubFs = await platform.subscribeFsChanges((paths) => {
        void editorController.handleExternalFsChanges(paths);
      });
    })();

    const media = window.matchMedia?.('(prefers-color-scheme: dark)');
    const onSystemThemeChange = () => useSettingsStore.getState().syncSystemTheme();
    media?.addEventListener('change', onSystemThemeChange);

    const onKeyDown = (e: KeyboardEvent) => {
      handleGlobalKeyDown(e);
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      media?.removeEventListener('change', onSystemThemeChange);
      window.removeEventListener('keydown', onKeyDown);
      unsubFs?.();
    };
  }, []);

  // Optional autosave after delay for files backed on disk
  useEffect(() => {
    if (autosave !== 'afterDelay' || !dirtyTabsKey) return;
    const timer = setTimeout(() => {
      const dirtyIds = dirtyTabsKey.split('|').filter(Boolean);
      for (const id of dirtyIds) {
        void editorController.saveDocument(id);
      }
    }, autosaveDelayMs);
    return () => clearTimeout(timer);
  }, [autosave, autosaveDelayMs, dirtyTabsKey]);

  const startSidebarResize = (e: React.MouseEvent) => {
    e.preventDefault();
    resizingRef.current = true;
    const startX = e.clientX;
    const startW = sidebarWidth;

    const onMove = (ev: MouseEvent) => {
      if (!resizingRef.current) return;
      useWorkspaceStore.getState().setSidebarWidth(startW + (ev.clientX - startX));
    };
    const onUp = () => {
      resizingRef.current = false;
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      editorController.scheduleSessionSave();
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const showSidebar = sidebarOpen && viewMode === 'editor' && activeRail !== 'settings';

  return (
    <MotionConfig reducedMotion="user">
      <LazyMotion features={domMax}>
        <LayoutGroup>
          <div className="flex flex-col h-screen w-screen overflow-hidden bg-[var(--md-sys-color-surface-container-low)] text-[var(--md-sys-color-on-surface)]">
            <TitleBar />

            <div className="flex flex-1 min-h-0 overflow-hidden pr-2.5 pb-1">
              <NavigationRail />

              <AnimatePresence initial={false}>
                {showSidebar && (
                  <m.div
                    key="m3-side-sheet-group"
                    initial={{ width: 0, opacity: 0 }}
                    animate={{ width: sidebarWidth + 10, opacity: 1 }}
                    exit={{ width: 0, opacity: 0 }}
                    transition={M3_SPRING.expressiveDefaultSpatial}
                    className="flex shrink-0 h-full overflow-hidden"
                  >
                    <aside
                      aria-label={activeRail === 'search' ? 'Workspace Search' : 'File Explorer'}
                      className="shrink-0 h-full overflow-hidden bg-[var(--md-sys-color-surface-container)] rounded-[var(--md-sys-shape-corner-extra-large)] border border-[var(--md-sys-color-outline-variant)]"
                      style={{ width: `${sidebarWidth}px` }}
                    >
                      <AnimatePresence mode="wait" initial={false}>
                        {activeRail === 'search' ? (
                          <m.div
                            key="search-pane"
                            initial={{ opacity: 0, x: -6 }}
                            animate={{ opacity: 1, x: 0 }}
                            exit={{ opacity: 0, x: 6 }}
                            transition={M3_SPRING.expressiveFastEffects}
                            className="h-full"
                          >
                            <WorkspaceSearchPanel />
                          </m.div>
                        ) : (
                          <m.div
                            key="explorer-pane"
                            initial={{ opacity: 0, x: -6 }}
                            animate={{ opacity: 1, x: 0 }}
                            exit={{ opacity: 0, x: 6 }}
                            transition={M3_SPRING.expressiveFastEffects}
                            className="h-full"
                          >
                            <ExplorerSidebar />
                          </m.div>
                        )}
                      </AnimatePresence>
                    </aside>

                    <div
                      role="separator"
                      aria-orientation="vertical"
                      aria-label="Resize Sidebar"
                      onMouseDown={startSidebarResize}
                      className="m3-drag-handle-v w-2.5 shrink-0 cursor-col-resize"
                    />
                  </m.div>
                )}
              </AnimatePresence>

              <main className="flex-1 flex flex-col gap-2 min-w-0 min-h-0 overflow-hidden">
                <EditorWorkspace />
                <BottomPanel />
              </main>
            </div>

            <StatusBar />

            <CommandPalette />
            <QuickOpen />
            <ConfirmDialog />
            <ToastHost />
          </div>
        </LayoutGroup>
      </LazyMotion>
    </MotionConfig>
  );
}
