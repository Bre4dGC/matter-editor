import { Tooltip } from '@base-ui/react/tooltip';
import { FilePlus2, FolderOpen, FolderPlus, ListCollapse, RefreshCw } from 'lucide-react';
import { AnimatePresence, LayoutGroup, m } from 'motion/react';
import { useCallback, useMemo, useState } from 'react';

import { executeCommand } from '@/commands/commandRegistry';
import { editorController } from '@/editor/editorController';
import { useMotionPreferences } from '@/motion';
import { platform, type DirEntryDto } from '@/services/platform';
import { useEditorStore } from '@/store/useEditorStore';
import { useUiStore } from '@/store/useUiStore';
import { invalidateWorkspaceOverviewCache, useWorkspaceStore } from '@/store/useWorkspaceStore';
import { FileTreeNode, InlineTreeInput, type TreeActions } from './FileTreeNode';

export function ExplorerSidebar() {
  const workspaceRoot = useWorkspaceStore((s) => s.workspaceRoot);
  const switchState = useWorkspaceStore((s) => s.switchState);
  const rootEntries = useWorkspaceStore((s) =>
    s.workspaceRoot ? s.dirCache[s.workspaceRoot] : undefined,
  );
  const selectedTreePath = useWorkspaceStore((s) => s.selectedTreePath);
  const dirCache = useWorkspaceStore((s) => s.dirCache);
  const { isFull, isOff, transitions, variants } = useMotionPreferences();
  const isSwitching = switchState.phase === 'switching';

  const [creatingInParent, setCreatingInParent] = useState<{
    parentPath: string;
    isDir: boolean;
  } | null>(null);
  const [renamingPath, setRenamingPath] = useState<string | null>(null);

  const resolveTargetParent = useCallback((): string | null => {
    if (!workspaceRoot) return null;
    if (!selectedTreePath) return workspaceRoot;
    if (dirCache[selectedTreePath]) return selectedTreePath;
    for (const entries of Object.values(dirCache)) {
      const match = entries.find((e) => e.path === selectedTreePath);
      if (match?.isDir) return match.path;
    }
    const idx = Math.max(selectedTreePath.lastIndexOf('/'), selectedTreePath.lastIndexOf('\\'));
    return idx > 0 ? selectedTreePath.slice(0, idx) : workspaceRoot;
  }, [workspaceRoot, selectedTreePath, dirCache]);

  const handleStartCreate = useCallback(async (parentPath: string, isDir: boolean) => {
    setRenamingPath(null);
    const ws = useWorkspaceStore.getState();
    if (!ws.expandedDirs[parentPath]) {
      await ws.toggleDirExpanded(parentPath);
    }
    setCreatingInParent({ parentPath, isDir });
  }, []);

  const handleCommitCreate = useCallback(
    async (parentPath: string, name: string, isDir: boolean) => {
      setCreatingInParent(null);
      try {
        const createdPath = await platform.createEntry(parentPath, name, isDir);
        invalidateWorkspaceOverviewCache(useWorkspaceStore.getState().workspaceRoot);
        await useWorkspaceStore.getState().refreshDirectory(parentPath);
        await useWorkspaceStore.getState().refreshWorkspaceFiles();
        useWorkspaceStore.getState().setSelectedTreePath(createdPath);
        if (!isDir) {
          await editorController.openFilePath(createdPath);
        }
      } catch (err) {
        useUiStore.getState().pushToast({
          variant: 'error',
          title: 'Create failed',
          description: err instanceof Error ? err.message : String(err),
        });
      }
    },
    [],
  );

  const handleCommitRename = useCallback(async (entry: DirEntryDto, newName: string) => {
    setRenamingPath(null);
    if (newName === entry.name) return;
    try {
      const nextPath = await platform.renameEntry(entry.path, newName);
      const idx = Math.max(entry.path.lastIndexOf('/'), entry.path.lastIndexOf('\\'));
      const parent = idx > 0 ? entry.path.slice(0, idx) : useWorkspaceStore.getState().workspaceRoot;
      editorController.handlePathRenamed(entry.path, nextPath);
      invalidateWorkspaceOverviewCache(useWorkspaceStore.getState().workspaceRoot);
      if (parent) {
        await useWorkspaceStore.getState().refreshDirectory(parent);
      }
      await useWorkspaceStore.getState().refreshWorkspaceFiles();
      useWorkspaceStore.getState().setSelectedTreePath(nextPath);
    } catch (err) {
      useUiStore.getState().pushToast({
        variant: 'error',
        title: 'Rename failed',
        description: err instanceof Error ? err.message : String(err),
      });
    }
  }, []);

  const handleRequestDelete = useCallback(async (entry: DirEntryDto) => {
    const choice = await useUiStore.getState().requestConfirm({
      title: `Delete ${entry.isDir ? 'Folder' : 'File'}`,
      message: `Are you sure you want to permanently delete "${entry.name}"?`,
      confirmLabel: 'Delete',
      cancelLabel: 'Cancel',
      destructive: true,
    });
    if (choice !== 'confirm') return;

    try {
      await platform.deleteEntry(entry.path);
      const openTabs = useEditorStore.getState().tabs.filter((t) => {
        if (!t.path) return false;
        const normT = t.path.replace(/\\/g, '/');
        const normE = entry.path.replace(/\\/g, '/');
        return normT === normE || normT.startsWith(`${normE}/`);
      });
      for (const t of openTabs) {
        editorController.registry.updateMetadata(t.id, { isDirty: false });
        await editorController.closeTab(t.id);
      }

      const idx = Math.max(entry.path.lastIndexOf('/'), entry.path.lastIndexOf('\\'));
      const parent = idx > 0 ? entry.path.slice(0, idx) : useWorkspaceStore.getState().workspaceRoot;
      invalidateWorkspaceOverviewCache(useWorkspaceStore.getState().workspaceRoot);
      if (parent) {
        await useWorkspaceStore.getState().refreshDirectory(parent);
      }
      await useWorkspaceStore.getState().refreshWorkspaceFiles();
      useUiStore.getState().pushToast({
        variant: 'info',
        title: `Deleted ${entry.name}`,
      });
    } catch (err) {
      useUiStore.getState().pushToast({
        variant: 'error',
        title: 'Delete failed',
        description: err instanceof Error ? err.message : String(err),
      });
    }
  }, []);

  const treeActions: TreeActions = useMemo(
    () => ({
      onStartCreate: (parentPath, isDir) => {
        void handleStartCreate(parentPath, isDir);
      },
      onStartRename: (entry) => {
        setCreatingInParent(null);
        setRenamingPath(entry.path);
      },
      onRequestDelete: (entry) => {
        void handleRequestDelete(entry);
      },
      renamingPath,
      onCommitRename: (entry, newName) => {
        void handleCommitRename(entry, newName);
      },
      onCancelInline: () => {
        setCreatingInParent(null);
        setRenamingPath(null);
      },
      creatingInParent,
      onCommitCreate: (parentPath, name, isDir) => {
        void handleCommitCreate(parentPath, name, isDir);
      },
    }),
    [
      handleStartCreate,
      handleRequestDelete,
      renamingPath,
      handleCommitRename,
      creatingInParent,
      handleCommitCreate,
    ],
  );

  const rootName = workspaceRoot
    ? workspaceRoot.split(/[/\\]/).filter(Boolean).pop() ?? workspaceRoot
    : null;

  return (
    <div className="flex flex-col h-full select-none">
      {/* Sidebar Header — Cohesive tonal header with airy M3 icon buttons */}
      <div className="flex items-center justify-between gap-2 px-3.5 pt-2.5 pb-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0 pl-1">
          <span className="w-2 h-2 rounded-full bg-[var(--md-sys-color-primary)] shrink-0 opacity-85" />
          <span className="m3-emphasized-title text-[0.95rem] text-[var(--md-sys-color-on-surface)] truncate">
            {rootName ? rootName : 'Explorer'}
          </span>
        </div>

        {workspaceRoot && (
          <Tooltip.Provider delay={350}>
            <div
              role="toolbar"
              aria-label="Explorer Actions"
              className="flex items-center gap-0.5 shrink-0"
            >
              <ExplorerActionBtn
                label="New File"
                onClick={() => {
                  const target = resolveTargetParent();
                  if (target) void handleStartCreate(target, false);
                }}
              >
                <FilePlus2 className="w-[1.08rem] h-[1.08rem]" strokeWidth={1.85} />
              </ExplorerActionBtn>
              <ExplorerActionBtn
                label="New Folder"
                onClick={() => {
                  const target = resolveTargetParent();
                  if (target) void handleStartCreate(target, true);
                }}
              >
                <FolderPlus className="w-[1.08rem] h-[1.08rem]" strokeWidth={1.85} />
              </ExplorerActionBtn>
              <ExplorerActionBtn
                label="Refresh Explorer"
                onClick={() => void executeCommand('workspace.refreshExplorer')}
              >
                <RefreshCw className="w-[1.02rem] h-[1.02rem]" strokeWidth={1.85} />
              </ExplorerActionBtn>
              <ExplorerActionBtn
                label="Collapse All Folders"
                onClick={() => void executeCommand('workspace.collapseExplorer')}
              >
                <ListCollapse className="w-[1.08rem] h-[1.08rem]" strokeWidth={1.85} />
              </ExplorerActionBtn>
            </div>
          </Tooltip.Provider>
        )}
      </div>

      {isSwitching ? (
        <div className="mx-3.5 shrink-0 matter-switch-bar rounded-full" aria-hidden="true" />
      ) : (
        <div className="mx-3.5 border-b border-[var(--md-sys-color-outline-variant)] opacity-60 shrink-0" />
      )}

      {/* Tree or M3 Expressive Empty State */}
      <AnimatePresence mode="wait" initial={false}>
        {!workspaceRoot ? (
          <m.div
            key="explorer-empty"
            initial="initial"
            animate="animate"
            exit="exit"
            variants={variants.workspaceTree}
            className="flex flex-col items-center justify-center flex-1 px-6 text-center gap-4"
          >
            <div className="relative flex items-center justify-center w-14 h-14">
              <svg
                viewBox="0 0 100 100"
                aria-hidden="true"
                className="w-full h-full text-[var(--md-sys-color-tertiary-container)]"
              >
                <path
                  fill="currentColor"
                  d="M50 4 C64 4, 70 12, 82 18 C94 24, 96 36, 92 50 C96 64, 94 76, 82 82 C70 88, 64 96, 50 96 C36 96, 30 88, 18 82 C6 76, 4 64, 8 50 C4 36, 6 24, 18 18 C30 12, 36 4, 50 4 Z"
                />
              </svg>
              <FolderOpen
                className="absolute w-[1.65rem] h-[1.65rem] text-[var(--md-sys-color-on-tertiary-container)]"
                strokeWidth={1.85}
              />
            </div>
            <div className="space-y-1.5">
              <p className="m3-emphasized-title text-[1.08rem] text-[var(--md-sys-color-on-surface)]">
                No Folder Open
              </p>
              <p className="text-[0.925rem] text-[var(--md-sys-color-on-surface-variant)] leading-relaxed">
                Open a project directory to browse files and search across your codebase.
              </p>
            </div>
            <m.button
              type="button"
              whileHover={isFull ? { scale: 1.03 } : undefined}
              whileTap={isFull ? { scale: 0.95, borderRadius: '0.875rem' } : undefined}
              transition={transitions.micro}
              onClick={() => void executeCommand('workspace.openFolder')}
              className="mt-1 px-5 h-9 rounded-full bg-[var(--md-sys-color-primary)] text-[var(--md-sys-color-on-primary)] text-[0.96rem] font-semibold cursor-pointer shadow-[var(--md-sys-elevation-1)]"
            >
              Open Folder
            </m.button>
          </m.div>
        ) : (
          <m.div
            key={workspaceRoot}
            role="tree"
            aria-label="Project Files"
            initial="initial"
            animate={{
              ...variants.workspaceTree.animate,
              opacity: isSwitching ? (isOff ? 1 : 0.45) : 1,
            }}
            exit="exit"
            variants={variants.workspaceTree}
            className="flex-1 overflow-y-auto px-2 py-2 space-y-0.5"
          >
            <LayoutGroup id={`matter-tree-${workspaceRoot}`}>
              {creatingInParent?.parentPath === workspaceRoot && (
                <InlineTreeInput
                  depth={0}
                  initialValue=""
                  placeholder={creatingInParent.isDir ? 'folder-name' : 'file-name.ts'}
                  isDir={creatingInParent.isDir}
                  onCommit={(name) =>
                    void handleCommitCreate(workspaceRoot, name, creatingInParent.isDir)
                  }
                  onCancel={() => setCreatingInParent(null)}
                />
              )}
              {rootEntries?.map((entry) => (
                <FileTreeNode
                  key={entry.path}
                  entry={entry}
                  depth={0}
                  actions={treeActions}
                />
              ))}
            </LayoutGroup>
          </m.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function ExplorerActionBtn({
  label,
  onClick,
  children,
}: {
  label: string;
  onClick: () => void;
  children: React.ReactNode;
}) {
  const { isFull, transitions } = useMotionPreferences();
  return (
    <Tooltip.Root>
      <Tooltip.Trigger
        render={
          <m.button
            type="button"
            aria-label={label}
            onClick={onClick}
            whileHover={isFull ? { borderRadius: '9999px' } : undefined}
            whileTap={isFull ? { scale: 0.9, borderRadius: '0.5rem' } : undefined}
            transition={transitions.micro}
            className="flex items-center justify-center w-7 h-7 rounded-[var(--md-sys-shape-corner-medium)] text-[var(--md-sys-color-on-surface-variant)] hover:bg-[var(--md-sys-color-surface-container-high)] hover:text-[var(--md-sys-color-primary)] transition-colors cursor-pointer"
          >
            {children}
          </m.button>
        }
      />
      <Tooltip.Portal>
        <Tooltip.Positioner sideOffset={8} className="z-50">
          <Tooltip.Popup className="rounded-[var(--md-sys-shape-corner-medium)] bg-[var(--md-sys-color-inverse-surface)] px-2.5 py-1 text-[0.85rem] font-medium text-[var(--md-sys-color-inverse-on-surface)] shadow-[var(--md-sys-elevation-2)]">
            {label}
          </Tooltip.Popup>
        </Tooltip.Positioner>
      </Tooltip.Portal>
    </Tooltip.Root>
  );
}
