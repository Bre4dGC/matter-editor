import { Popover } from '@base-ui/react/popover';
import { Tooltip } from '@base-ui/react/tooltip';
import {
  ChevronDown,
  FolderOpen,
  Info,
  Minus,
  Moon,
  PanelBottom,
  PanelLeft,
  Search,
  Square,
  Sun,
  X,
} from 'lucide-react';
import { AnimatePresence, m } from 'motion/react';
import { useState } from 'react';

import { executeCommand, formatShortcut } from '@/commands/commandRegistry';
import { MatterLogo } from '@/components/icons/MatterLogo';
import { editorController } from '@/editor/editorController';
import { useMotionPreferences } from '@/motion';
import { isTauriRuntime, platform } from '@/services/platform';
import { useEditorStore } from '@/store/useEditorStore';
import { useSettingsStore } from '@/store/useSettingsStore';
import { useWorkspaceStore } from '@/store/useWorkspaceStore';

function workspaceLabel(path: string | null): string {
  if (!path) return 'No Folder Open';
  const parts = path.split(/[/\\]/).filter(Boolean);
  return parts[parts.length - 1] ?? path;
}

export function TitleBar() {
  const workspaceRoot = useWorkspaceStore((s) => s.workspaceRoot);
  const switchState = useWorkspaceStore((s) => s.switchState);
  const recentWorkspaces = useWorkspaceStore((s) => s.recentWorkspaces);
  const sidebarOpen = useWorkspaceStore((s) => s.sidebarOpen);
  const bottomPanelOpen = useWorkspaceStore((s) => s.bottomPanelOpen);
  const resolvedTheme = useSettingsStore((s) => s.resolvedTheme);
  const activeTabId = useEditorStore((s) => s.activeTabId);
  const activeTab = useEditorStore((s) => s.tabs.find((t) => t.id === activeTabId));
  const [wsOpen, setWsOpen] = useState(false);
  const { isFull, isOff, transitions, variants } = useMotionPreferences();

  const isSwitching = switchState.phase === 'switching';
  const chipKey = isSwitching ? `switching:${switchState.targetPath ?? ''}` : (workspaceRoot ?? 'none');

  return (
    <header
      data-tauri-drag-region
      className="flex items-center justify-between px-3.5 select-none shrink-0 bg-[var(--md-sys-color-surface-container-low)]"
      style={{ height: 'var(--matter-titlebar-height)' }}
    >
      {/* Left: Expressive Matter Brand + Tonal Workspace Switcher */}
      <div className="flex items-center gap-2.5 min-w-0" data-tauri-drag-region>
        <div className="flex items-center gap-2 pr-0.5" data-tauri-drag-region>
          <m.span
            whileHover={isFull ? { scale: 1.07, rotate: -4 } : undefined}
            whileTap={isFull ? { scale: 0.93 } : undefined}
            transition={transitions.bounce}
            className="flex items-center justify-center w-8 h-8 rounded-[var(--md-sys-shape-corner-medium)] bg-[var(--md-sys-color-primary-container)] text-[var(--md-sys-color-on-primary-container)]"
          >
            <MatterLogo size={18} />
          </m.span>
          <span className="m3-emphasized-title text-[1.155rem] text-[var(--md-sys-color-on-surface)]">
            Matter
          </span>
        </div>

        <Popover.Root open={wsOpen} onOpenChange={setWsOpen}>
          <Popover.Trigger
            aria-label="Switch workspace"
            className="m3-morph-pill flex items-center gap-1.5 h-8 px-3 text-[0.96rem] font-medium text-[var(--md-sys-color-on-secondary-container)] bg-[var(--md-sys-color-surface-container-high)] hover:bg-[var(--md-sys-color-surface-container-highest)] cursor-pointer max-w-[16rem] transition-colors overflow-hidden"
          >
            {isSwitching ? (
              <span className="w-2 h-2 rounded-full bg-[var(--md-sys-color-primary)] animate-pulse shrink-0" />
            ) : (
              <FolderOpen size="1.08rem" strokeWidth={1.9} className="shrink-0 text-[var(--md-sys-color-primary)]" />
            )}
            <AnimatePresence mode="wait" initial={false}>
              <m.span
                key={chipKey}
                initial="initial"
                animate="animate"
                exit="exit"
                variants={variants.pane}
                className="truncate"
              >
                {isSwitching
                  ? `Switching to ${switchState.targetName ?? 'workspace'}...`
                  : workspaceLabel(workspaceRoot)}
              </m.span>
            </AnimatePresence>
            <ChevronDown
              size="1rem"
              strokeWidth={1.9}
              className={`shrink-0 opacity-75 transition-transform duration-300 ease-[cubic-bezier(0.34,1.56,0.64,1)] ${wsOpen ? 'rotate-180' : ''}`}
            />
          </Popover.Trigger>
          <Popover.Portal>
            <Popover.Positioner sideOffset={8} align="start" className="z-50">
              <Popover.Popup className="matter-animate-pop w-76 rounded-[var(--md-sys-shape-corner-extra-large)] border border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface-container-high)] p-2.5 shadow-[var(--md-sys-elevation-2)] text-[var(--md-sys-color-on-surface)]">
                <button
                  type="button"
                  onClick={() => {
                    setWsOpen(false);
                    void executeCommand('workspace.openFolder');
                  }}
                  className="m3-state-layer flex w-full items-center gap-2.5 rounded-[var(--md-sys-shape-corner-large)] px-3.5 py-2.5 text-left text-[1rem] font-medium bg-[var(--md-sys-color-primary-container)] text-[var(--md-sys-color-on-primary-container)] cursor-pointer"
                >
                  <FolderOpen size="1.155rem" strokeWidth={1.9} />
                  <span>Open Folder...</span>
                </button>
                {workspaceRoot && (
                  <button
                    type="button"
                    onClick={() => {
                      setWsOpen(false);
                      void useWorkspaceStore.getState().revealProjectCard();
                    }}
                    className="m3-state-layer mt-1 flex w-full items-center gap-2.5 rounded-[var(--md-sys-shape-corner-large)] px-3.5 py-2 text-left text-[0.925rem] font-medium text-[var(--md-sys-color-on-surface-variant)] hover:text-[var(--md-sys-color-on-surface)] cursor-pointer"
                  >
                    <Info size="1.04rem" strokeWidth={1.85} />
                    <span>Project Overview</span>
                  </button>
                )}
                {recentWorkspaces.length > 0 && (
                  <>
                    <div className="my-2 border-t border-[var(--md-sys-color-outline-variant)]" />
                    <div className="px-3 py-1 text-[0.85rem] font-semibold uppercase tracking-wider text-[var(--md-sys-color-on-surface-variant)]">
                      Recent Workspaces
                    </div>
                    <div className="max-h-48 overflow-y-auto space-y-0.5">
                      {recentWorkspaces.map((wsPath) => (
                        <button
                          key={wsPath}
                          type="button"
                          onClick={() => {
                            setWsOpen(false);
                            void useWorkspaceStore.getState().openWorkspace(wsPath).then(() => {
                              editorController.scheduleSessionSave();
                            });
                          }}
                          className="m3-state-layer flex w-full flex-col rounded-[var(--md-sys-shape-corner-large)] px-3 py-2 text-left cursor-pointer"
                        >
                          <span className="text-[0.96rem] font-medium truncate">
                            {workspaceLabel(wsPath)}
                          </span>
                          <span className="text-[0.85rem] text-[var(--md-sys-color-on-surface-variant)] truncate">
                            {wsPath}
                          </span>
                        </button>
                      ))}
                    </div>
                  </>
                )}
              </Popover.Popup>
            </Popover.Positioner>
          </Popover.Portal>
        </Popover.Root>
      </div>

      {/* Center: M3 Expressive Elevated Search & Command Bar */}
      <div className="flex-1 flex justify-center px-4 max-w-[44rem]" data-tauri-drag-region>
        <m.button
          type="button"
          onClick={() => void executeCommand('view.quickOpen')}
          aria-label="Open Quick Open and Command Center"
          whileTap={isFull ? { scale: 0.992 } : undefined}
          transition={{ duration: 0.22, ease: [0.2, 0, 0, 1] }}
          className="flex items-center justify-between w-full max-w-[40rem] h-8.5 px-3.5 rounded-full bg-[var(--md-sys-color-surface-container)]/85 hover:bg-[var(--md-sys-color-surface-container-high)] border border-[var(--md-sys-color-outline-variant)]/55 hover:border-[var(--md-sys-color-outline-variant)] text-[0.94rem] text-[var(--md-sys-color-on-surface-variant)] cursor-pointer transition-colors duration-200"
        >
          <span className="flex items-center gap-2.5 min-w-0 flex-1 overflow-hidden">
            <Search size="1.05rem" strokeWidth={1.85} className="shrink-0 text-[var(--md-sys-color-primary)] opacity-85" />
            <AnimatePresence mode="wait" initial={false}>
              <m.span
                key={activeTab ? `${activeTab.id}:${activeTab.name}` : (workspaceRoot ?? 'empty')}
                initial={isOff ? false : { opacity: 0, y: 3 }}
                animate={{ opacity: 1, y: 0 }}
                exit={isOff ? undefined : { opacity: 0, y: -3 }}
                transition={isOff ? { duration: 0 } : { duration: 0.2, ease: [0.2, 0, 0, 1] }}
                className="truncate font-medium text-[var(--md-sys-color-on-surface)]"
              >
                {activeTab
                  ? activeTab.name
                  : workspaceRoot
                    ? `${workspaceLabel(workspaceRoot)} — Search files`
                    : 'Quick Open or Command...'}
              </m.span>
            </AnimatePresence>
          </span>
          <kbd className="ml-3 shrink-0 rounded-full px-2 py-0.5 text-[0.82rem] font-semibold bg-[var(--md-sys-color-surface-container-low)]/90 border border-[var(--md-sys-color-outline-variant)]/45 text-[var(--md-sys-color-on-surface-variant)]">
            {formatShortcut('Ctrl+P')}
          </kbd>
        </m.button>
      </div>

      {/* Right: M3 Expressive Connected Button Group + Window Controls */}
      <div className="flex items-center gap-2">
        <Tooltip.Provider delay={400}>
          <div
            role="group"
            aria-label="Workspace View Controls"
            className="m3-connected-group p-0.5 rounded-full bg-[var(--md-sys-color-surface-container)]"
          >
            <ConnectedHeaderButton
              label={`Toggle Explorer (${formatShortcut('Ctrl+B')})`}
              active={sidebarOpen}
              onClick={() => void executeCommand('view.toggleSidebar')}
            >
              <PanelLeft size="1.155rem" strokeWidth={1.85} />
            </ConnectedHeaderButton>

            <ConnectedHeaderButton
              label={`Toggle Bottom Panel (${formatShortcut('Ctrl+J')})`}
              active={bottomPanelOpen}
              onClick={() => void executeCommand('view.toggleBottomPanel')}
            >
              <PanelBottom size="1.155rem" strokeWidth={1.85} />
            </ConnectedHeaderButton>

            <ConnectedHeaderButton
              label={`Switch to ${resolvedTheme === 'dark' ? 'Light' : 'Dark'} Theme`}
              onClick={() => void executeCommand('theme.toggleLightDark')}
            >
              <AnimatePresence mode="wait" initial={false}>
                <m.span
                  key={resolvedTheme}
                  initial={isFull ? { opacity: 0, rotate: -45, scale: 0.7 } : false}
                  animate={{ opacity: 1, rotate: 0, scale: 1 }}
                  exit={isFull ? { opacity: 0, rotate: 45, scale: 0.7 } : { opacity: 0 }}
                  transition={transitions.bounce}
                  className="flex items-center justify-center"
                >
                  {resolvedTheme === 'dark' ? (
                    <Sun size="1.155rem" strokeWidth={1.85} />
                  ) : (
                    <Moon size="1.155rem" strokeWidth={1.85} />
                  )}
                </m.span>
              </AnimatePresence>
            </ConnectedHeaderButton>
          </div>
        </Tooltip.Provider>

        {isTauriRuntime() && (
          <div className="flex items-center gap-1 ml-1 pl-2 border-l border-[var(--md-sys-color-outline-variant)]">
            <button
              type="button"
              aria-label="Minimize window"
              onClick={() => void platform.windowControls.minimize()}
              className="m3-morph-pill flex items-center justify-center w-8 h-8 text-[var(--md-sys-color-on-surface-variant)] hover:bg-[var(--md-sys-state-hover)] cursor-pointer"
            >
              <Minus size={14} strokeWidth={1.85} />
            </button>
            <button
              type="button"
              aria-label="Maximize or restore window"
              onClick={() => void platform.windowControls.toggleMaximize()}
              className="m3-morph-pill flex items-center justify-center w-8 h-8 text-[var(--md-sys-color-on-surface-variant)] hover:bg-[var(--md-sys-state-hover)] cursor-pointer"
            >
              <Square size={11} strokeWidth={1.85} />
            </button>
            <button
              type="button"
              aria-label="Close window"
              onClick={() => void platform.windowControls.close()}
              className="m3-morph-pill flex items-center justify-center w-8 h-8 text-[var(--md-sys-color-on-surface-variant)] hover:bg-[var(--md-sys-color-error)] hover:text-[var(--md-sys-color-on-error)] transition-colors cursor-pointer"
            >
              <X size={14} strokeWidth={1.85} />
            </button>
          </div>
        )}
      </div>
    </header>
  );
}

function ConnectedHeaderButton({
  label,
  active = false,
  onClick,
  children,
}: {
  label: string;
  active?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <Tooltip.Root>
      <Tooltip.Trigger
        type="button"
        aria-label={label}
        aria-pressed={active}
        data-active={active ? 'true' : 'false'}
        onClick={onClick}
        className={`m3-connected-btn flex items-center justify-center w-8 h-7 cursor-pointer ${
          active
            ? 'bg-[var(--md-sys-color-secondary-container)] text-[var(--md-sys-color-on-secondary-container)]'
            : 'text-[var(--md-sys-color-on-surface-variant)] hover:bg-[var(--md-sys-state-hover)]'
        }`}
      >
        {children}
      </Tooltip.Trigger>
      <Tooltip.Portal>
        <Tooltip.Positioner sideOffset={8} className="z-50">
          <Tooltip.Popup className="rounded-[var(--md-sys-shape-corner-medium)] bg-[var(--md-sys-color-inverse-surface)] px-3 py-1.5 text-[0.885rem] font-medium text-[var(--md-sys-color-inverse-on-surface)] shadow-[var(--md-sys-elevation-2)]">
            {label}
          </Tooltip.Popup>
        </Tooltip.Positioner>
      </Tooltip.Portal>
    </Tooltip.Root>
  );
}
