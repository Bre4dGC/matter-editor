import {
  AlertTriangle,
  Command,
  FileCode2,
  FilePlus2,
  FolderOpen,
  HardDrive,
  RefreshCw,
  Search,
  Sparkles,
} from 'lucide-react';
import { m } from 'motion/react';
import { Suspense, lazy, useEffect, useRef } from 'react';

import { executeCommand, formatShortcut } from '@/commands/commandRegistry';
import { MatterLogo } from '@/components/icons/MatterLogo';
import { ProjectInfoCard } from '@/components/overlays/ProjectInfoCard';
import { SettingsView } from '@/components/settings/SettingsView';
import { editorController } from '@/editor/editorController';
import { useMotionPreferences } from '@/motion';
import { useEditorStore } from '@/store/useEditorStore';
import { useWorkspaceStore } from '@/store/useWorkspaceStore';
import { Breadcrumbs } from './Breadcrumbs';
import { TabBar } from './TabBar';

const BoardWorkspaceView = lazy(() =>
  import('@/components/canvas/BoardWorkspaceView').then((mod) => ({
    default: mod.BoardWorkspaceView,
  })),
);

export function EditorWorkspace() {
  const tabs = useEditorStore((s) => s.tabs);
  const activeTabId = useEditorStore((s) => s.activeTabId);
  const viewMode = useEditorStore((s) => s.viewMode);
  const isSwitching = useWorkspaceStore((s) => s.switchState.phase === 'switching');
  const activeTab = tabs.find((t) => t.id === activeTabId);
  const cmContainerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = cmContainerRef.current;
    if (!el) return;
    editorController.mount(el);
  }, []);

  useEffect(() => {
    if (
      viewMode === 'editor' &&
      activeTabId &&
      activeTab &&
      activeTab.kind !== 'board' &&
      !activeTab.isBinary &&
      !activeTab.tooLarge
    ) {
      editorController.host.switchDocument(activeTabId);
    }
  }, [viewMode, activeTabId, activeTab]);

  const showBoardWorkspace = viewMode === 'editor' && activeTab?.kind === 'board';
  const showEditorCanvas =
    viewMode === 'editor' &&
    Boolean(activeTab) &&
    activeTab?.kind !== 'board' &&
    !activeTab?.isBinary &&
    !activeTab?.tooLarge;

  return (
    <section
      aria-label={viewMode === 'settings' ? 'Settings' : 'Editor Workspace'}
      className="relative flex-1 flex flex-col min-w-0 min-h-0 bg-[var(--md-sys-color-surface)] rounded-[var(--md-sys-shape-corner-extra-large)] border border-[var(--md-sys-color-outline-variant)] overflow-hidden"
    >
      {isSwitching && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute top-0 left-6 right-6 z-40 matter-switch-bar rounded-full"
        />
      )}
      {viewMode === 'editor' && <ProjectInfoCard />}
      {viewMode === 'settings' && <SettingsView />}
      {viewMode === 'editor' && tabs.length > 0 && <TabBar />}
      {viewMode === 'editor' && activeTab && <Breadcrumbs />}

      {/* Contextual Banners: External Change / Large File */}
      {viewMode === 'editor' && activeTab?.externalModified && (
        <div className="flex items-center justify-between gap-3 px-4 py-2.5 bg-[var(--md-sys-color-warning-container)] text-[var(--md-sys-color-on-warning-container)] text-[0.96rem] border-b border-[var(--md-sys-color-outline-variant)]">
          <span className="flex items-center gap-2 font-medium">
            <AlertTriangle size="1.155rem" />
            <span>"{activeTab.name}" was changed on disk while you have unsaved edits.</span>
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void editorController.reloadFromDisk(activeTab.id)}
              className="m3-morph-pill px-3.5 h-7 bg-[var(--md-sys-color-surface)] text-[var(--md-sys-color-on-surface)] font-medium cursor-pointer"
            >
              Reload from Disk
            </button>
            <button
              type="button"
              onClick={() => void editorController.saveDocument(activeTab.id, true)}
              className="m3-morph-pill px-3.5 h-7 bg-[var(--md-sys-color-primary)] text-[var(--md-sys-color-on-primary)] font-semibold cursor-pointer"
            >
              Overwrite Disk
            </button>
          </div>
        </div>
      )}

      {viewMode === 'editor' && activeTab?.isLarge && !activeTab.tooLarge && (
        <div className="flex items-center gap-2 px-4 py-2 bg-[var(--md-sys-color-secondary-container)] text-[var(--md-sys-color-on-secondary-container)] text-[0.925rem] border-b border-[var(--md-sys-color-outline-variant)]">
          <HardDrive size="1.08rem" className="shrink-0" />
          <span className="font-medium">
            Large file mode ({(activeTab.sizeBytes / (1024 * 1024)).toFixed(2)} MB) — folding and autocomplete paused for smooth typing.
          </span>
        </div>
      )}

      {/* Persistent CodeMirror 6 Mount Host (never unmounted so EditorView persists across Settings/Board/Welcome) */}
      <div
        ref={cmContainerRef}
        data-testid="codemirror-host"
        className={`matter-cm-host flex-1 min-h-0 ${showEditorCanvas ? 'flex flex-col' : 'hidden'}`}
      />

      {/* Lazy-Loaded Vector Diagram Board Workspace */}
      {showBoardWorkspace && activeTab && (
        <Suspense
          fallback={
            <div className="flex-1 flex items-center justify-center text-[0.9rem] text-[var(--md-sys-color-on-surface-variant)]">
              Loading diagram board...
            </div>
          }
        >
          <BoardWorkspaceView docId={activeTab.id} />
        </Suspense>
      )}

      {/* Binary / Oversized Guard State */}
      {viewMode === 'editor' && activeTab && activeTab.kind !== 'board' && (activeTab.isBinary || activeTab.tooLarge) && (
        <div className="flex-1 flex flex-col items-center justify-center p-8 text-center gap-4">
          <div className="flex items-center justify-center w-14 h-14 rounded-[var(--md-sys-shape-corner-large-increased)] bg-[var(--md-sys-color-tertiary-container)] text-[var(--md-sys-color-on-tertiary-container)]">
            <FileCode2 size="1.85rem" />
          </div>
          <h2 className="m3-emphasized-headline text-[1.385rem] text-[var(--md-sys-color-on-surface)]">
            {activeTab.isBinary ? 'Binary File Cannot Be Displayed' : 'File Exceeds 20 MB Safety Limit'}
          </h2>
          <p className="max-w-md text-[1rem] text-[var(--md-sys-color-on-surface-variant)] leading-relaxed">
            {activeTab.isBinary
              ? `"${activeTab.name}" appears to contain binary data (${activeTab.sizeBytes.toLocaleString()} bytes) and cannot be opened in the text editor.`
              : `"${activeTab.name}" is ${(activeTab.sizeBytes / (1024 * 1024)).toFixed(1)} MB. Matter prevents loading files larger than 20 MB into the editor to keep the workspace responsive.`}
          </p>
          <button
            type="button"
            onClick={() => void editorController.closeTab(activeTab.id)}
            className="m3-morph-pill mt-1 px-5 h-9 bg-[var(--md-sys-color-secondary-container)] text-[var(--md-sys-color-on-secondary-container)] text-[1rem] font-semibold cursor-pointer"
          >
            Close Tab
          </button>
        </div>
      )}

      {/* Welcome Empty State */}
      {viewMode === 'editor' && !activeTab && <WelcomeState />}
    </section>
  );
}

/** M3 Expressive organic 8-lobe clover/cookie silhouette framing the brand mark. */
function ExpressiveShapeBadge({ children }: { children: React.ReactNode }) {
  const { isFull } = useMotionPreferences();
  return (
    <div className="relative flex items-center justify-center w-16 h-16 shrink-0">
      <m.svg
        viewBox="0 0 100 100"
        aria-hidden="true"
        animate={isFull ? { rotate: [0, 8, -6, 0], scale: [1, 1.04, 0.98, 1] } : undefined}
        transition={isFull ? { duration: 10, repeat: Infinity, ease: 'easeInOut' } : undefined}
        className="w-full h-full text-[var(--md-sys-color-primary-container)]"
      >
        <path
          fill="currentColor"
          d="M50 3 C59 3, 64 10, 72 12 C80 14, 88 18, 91 26 C94 34, 89 42, 92 50 C95 58, 97 67, 91 74 C85 81, 76 79, 69 85 C62 91, 58 97, 50 97 C42 97, 38 91, 31 85 C24 79, 15 81, 9 74 C3 67, 5 58, 8 50 C11 42, 6 34, 9 26 C12 18, 20 14, 28 12 C36 10, 41 3, 50 3 Z"
        />
      </m.svg>
      <span className="absolute inset-0 flex items-center justify-center">{children}</span>
    </div>
  );
}

function WelcomeState() {
  const recentWorkspaces = useWorkspaceStore((s) => s.recentWorkspaces);
  const recentFiles = useWorkspaceStore((s) => s.recentFiles);
  const { variants } = useMotionPreferences();

  return (
    <div className="flex-1 flex items-center justify-center p-8 overflow-y-auto">
      <m.div
        initial="initial"
        animate="animate"
        variants={variants.stagger}
        className="w-full max-w-2xl space-y-8"
      >
        <m.div variants={variants.listItem} className="flex items-center justify-between gap-4 flex-wrap">
          <div className="flex items-center gap-4">
            <ExpressiveShapeBadge>
              <MatterLogo size={30} />
            </ExpressiveShapeBadge>
            <div className="space-y-1">
              <div className="flex items-center gap-2.5">
                <h1 className="m3-emphasized-display text-[2.15rem] leading-none text-[var(--md-sys-color-on-surface)]">
                  Matter
                </h1>
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[var(--md-sys-color-tertiary-container)] text-[var(--md-sys-color-on-tertiary-container)] text-[0.85rem] font-semibold">
                  <Sparkles size="0.85rem" />
                  <span>M3 Expressive</span>
                </span>
              </div>
              <p className="text-[1.04rem] text-[var(--md-sys-color-on-surface-variant)]">
                Calm, expressive desktop code editing powered by CodeMirror 6.
              </p>
            </div>
          </div>
        </m.div>

        {/* Expressive Quick Action Cards */}
        <m.div variants={variants.listItem} className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <QuickActionTile
            icon={<FilePlus2 size="1.385rem" strokeWidth={1.9} />}
            label="New File"
            shortcut={formatShortcut('Ctrl+N')}
            badgeTone="bg-[var(--md-sys-color-primary-container)] text-[var(--md-sys-color-on-primary-container)]"
            onClick={() => void executeCommand('file.new')}
          />
          <QuickActionTile
            icon={<FolderOpen size="1.385rem" strokeWidth={1.9} />}
            label="Open Folder"
            shortcut={formatShortcut('Ctrl+K O')}
            badgeTone="bg-[var(--md-sys-color-secondary-container)] text-[var(--md-sys-color-on-secondary-container)]"
            onClick={() => void executeCommand('workspace.openFolder')}
          />
          <QuickActionTile
            icon={<Search size="1.385rem" strokeWidth={1.9} />}
            label="Quick Open"
            shortcut={formatShortcut('Ctrl+P')}
            badgeTone="bg-[var(--md-sys-color-tertiary-container)] text-[var(--md-sys-color-on-tertiary-container)]"
            onClick={() => void executeCommand('view.quickOpen')}
          />
          <QuickActionTile
            icon={<Command size="1.385rem" strokeWidth={1.9} />}
            label="Commands"
            shortcut={formatShortcut('Ctrl+Shift+P')}
            badgeTone="bg-[var(--md-sys-color-surface-container-highest)] text-[var(--md-sys-color-on-surface)]"
            onClick={() => void executeCommand('view.commandPalette')}
          />
        </m.div>

        {(recentWorkspaces.length > 0 || recentFiles.length > 0) && (
          <m.div variants={variants.listItem} className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
            {recentWorkspaces.length > 0 && (
              <div className="rounded-[var(--md-sys-shape-corner-extra-large)] bg-[var(--md-sys-color-surface-container-low)] p-4 space-y-2.5">
                <h2 className="m3-emphasized-label px-2 text-[0.85rem] uppercase tracking-wider text-[var(--md-sys-color-on-surface-variant)]">
                  Recent Workspaces
                </h2>
                <div className="space-y-1">
                  {recentWorkspaces.slice(0, 5).map((wsPath) => (
                    <button
                      key={wsPath}
                      type="button"
                      onClick={() => void useWorkspaceStore.getState().openWorkspace(wsPath)}
                      className="m3-state-layer flex flex-col w-full rounded-[var(--md-sys-shape-corner-large)] px-3 py-2 text-left cursor-pointer"
                    >
                      <span className="text-[1rem] font-medium text-[var(--md-sys-color-on-surface)] truncate">
                        {wsPath.split(/[/\\]/).filter(Boolean).pop() ?? wsPath}
                      </span>
                      <span className="text-[0.85rem] text-[var(--md-sys-color-on-surface-variant)] truncate">
                        {wsPath}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {recentFiles.length > 0 && (
              <div className="rounded-[var(--md-sys-shape-corner-extra-large)] bg-[var(--md-sys-color-surface-container-low)] p-4 space-y-2.5">
                <h2 className="m3-emphasized-label px-2 text-[0.85rem] uppercase tracking-wider text-[var(--md-sys-color-on-surface-variant)]">
                  Recent Files
                </h2>
                <div className="space-y-1">
                  {recentFiles.slice(0, 5).map((filePath) => (
                    <button
                      key={filePath}
                      type="button"
                      onClick={() =>
                        void editorController.openFilePath(filePath, { authorizeStandalone: true })
                      }
                      className="m3-state-layer flex flex-col w-full rounded-[var(--md-sys-shape-corner-large)] px-3 py-2 text-left cursor-pointer"
                    >
                      <span className="text-[1rem] font-medium text-[var(--md-sys-color-on-surface)] truncate">
                        {filePath.split(/[/\\]/).filter(Boolean).pop() ?? filePath}
                      </span>
                      <span className="text-[0.85rem] text-[var(--md-sys-color-on-surface-variant)] truncate">
                        {filePath}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </m.div>
        )}

        <m.div variants={variants.listItem} className="inline-flex items-center gap-2 px-3.5 py-2 rounded-full bg-[var(--md-sys-color-surface-container-low)] text-[0.925rem] text-[var(--md-sys-color-on-surface-variant)]">
          <RefreshCw size="0.96rem" className="text-[var(--md-sys-color-primary)]" />
          <span>Press {formatShortcut('Ctrl+Shift+P')} anytime to access all Matter commands.</span>
        </m.div>
      </m.div>
    </div>
  );
}

function QuickActionTile({
  icon,
  label,
  shortcut,
  badgeTone,
  onClick,
}: {
  icon: React.ReactNode;
  label: string;
  shortcut: string;
  badgeTone: string;
  onClick: () => void;
}) {
  const { isFull, transitions } = useMotionPreferences();
  return (
    <m.button
      type="button"
      onClick={onClick}
      whileHover={isFull ? { y: -2 } : undefined}
      whileTap={isFull ? { scale: 0.96, borderRadius: '16px' } : undefined}
      transition={transitions.micro}
      className="flex flex-col items-start justify-between gap-4 p-4 rounded-[var(--md-sys-shape-corner-extra-large)] bg-[var(--md-sys-color-surface-container-low)] hover:bg-[var(--md-sys-color-surface-container)] text-left cursor-pointer transition-colors"
    >
      <span className={`flex items-center justify-center w-10 h-10 rounded-[var(--md-sys-shape-corner-large)] ${badgeTone}`}>
        {icon}
      </span>
      <div className="space-y-1">
        <div className="m3-emphasized-title text-[1.04rem] text-[var(--md-sys-color-on-surface)]">
          {label}
        </div>
        <div className="text-[0.85rem] font-mono text-[var(--md-sys-color-on-surface-variant)]">
          {shortcut}
        </div>
      </div>
    </m.button>
  );
}
