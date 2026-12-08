import { Tooltip } from '@base-ui/react/tooltip';
import { ChevronsDownUp, FilePlus2, FolderOpen, FolderPlus, RefreshCw } from 'lucide-react';
import { m } from 'motion/react';
import { useCallback, useMemo, useState } from 'react';

import { executeCommand } from '@/commands/commandRegistry';
import { editorController } from '@/editor/editorController';
import { M3_SPRING } from '@/motion/springs';
import { platform, type DirEntryDto } from '@/services/platform';
import { useEditorStore } from '@/store/useEditorStore';
import { useUiStore } from '@/store/useUiStore';
import { useWorkspaceStore } from '@/store/useWorkspaceStore';
import { FileTreeNode, InlineTreeInput, type TreeActions } from './FileTreeNode';

export function ExplorerSidebar() {
  const workspaceRoot = useWorkspaceStore((s) => s.workspaceRoot);
  const rootEntries = useWorkspaceStore((s) =>
    s.workspaceRoot ? s.dirCache[s.workspaceRoot] : undefined,
  );
  const selectedTreePath = useWorkspaceStore((s) => s.selectedTreePath);
  const dirCache = useWorkspaceStore((s) => s.dirCache);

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
      {/* Sidebar Header */}
      <div className="flex items-center justify-between px-4 h-11 shrink-0 border-b border-[var(--md-sys-color-outline-variant)]">
        <span className="m3-emphasized-label text-[12px] uppercase tracking-wider text-[var(--md-sys-color-on-surface-variant)] truncate">
          {rootName ? rootName : 'Explorer'}
        </span>

        {workspaceRoot && (
          <Tooltip.Provider delay={400}>
            <div className="m3-connected-group p-0.5 rounded-full bg-[var(--md-sys-color-surface-container-low)]">
              <ActionBtn
                label="New File"
                onClick={() => {
                  const target = resolveTargetParent();
                  if (target) void handleStartCreate(target, false);
                }}
              >
                <FilePlus2 size={13.5} strokeWidth={1.85} />
              </ActionBtn>
              <ActionBtn
                label="New Folder"
                onClick={() => {
                  const target = resolveTargetParent();
                  if (target) void handleStartCreate(target, true);
                }}
              >
                <FolderPlus size={13.5} strokeWidth={1.85} />
              </ActionBtn>
              <ActionBtn
                label="Refresh Explorer"
                onClick={() => void executeCommand('workspace.refreshExplorer')}
              >
                <RefreshCw size={13} strokeWidth={1.85} />
              </ActionBtn>
              <ActionBtn
                label="Collapse All Folders"
                onClick={() => void executeCommand('workspace.collapseExplorer')}
              >
                <ChevronsDownUp size={13.5} strokeWidth={1.85} />
              </ActionBtn>
            </div>
          </Tooltip.Provider>
        )}
      </div>

      {/* Tree or M3 Expressive Empty State */}
      {!workspaceRoot ? (
        <div className="flex flex-col items-center justify-center flex-1 px-6 text-center gap-4">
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
              size={22}
              strokeWidth={1.85}
              className="absolute text-[var(--md-sys-color-on-tertiary-container)]"
            />
          </div>
          <div className="space-y-1.5">
            <p className="m3-emphasized-title text-[14px] text-[var(--md-sys-color-on-surface)]">
              No Folder Open
            </p>
            <p className="text-[12px] text-[var(--md-sys-color-on-surface-variant)] leading-relaxed">
              Open a project directory to browse files and search across your codebase.
            </p>
          </div>
          <m.button
            type="button"
            whileHover={{ scale: 1.03 }}
            whileTap={{ scale: 0.95, borderRadius: '14px' }}
            transition={M3_SPRING.expressiveFastSpatial}
            onClick={() => void executeCommand('workspace.openFolder')}
            className="mt-1 px-5 h-9 rounded-full bg-[var(--md-sys-color-primary)] text-[var(--md-sys-color-on-primary)] text-[12.5px] font-semibold cursor-pointer shadow-[var(--md-sys-elevation-1)]"
          >
            Open Folder
          </m.button>
        </div>
      ) : (
        <div className="flex-1 overflow-y-auto px-2 py-2 space-y-0.5">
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
        </div>
      )}
    </div>
  );
}

function ActionBtn({
  label,
  onClick,
  children,
}: {
  label: string;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <Tooltip.Root>
      <Tooltip.Trigger
        type="button"
        aria-label={label}
        onClick={onClick}
        className="m3-connected-btn flex items-center justify-center w-6.5 h-6 text-[var(--md-sys-color-on-surface-variant)] hover:bg-[var(--md-sys-state-hover)] hover:text-[var(--md-sys-color-on-surface)] cursor-pointer"
      >
        {children}
      </Tooltip.Trigger>
      <Tooltip.Portal>
        <Tooltip.Positioner sideOffset={8} className="z-50">
          <Tooltip.Popup className="rounded-[var(--md-sys-shape-corner-medium)] bg-[var(--md-sys-color-inverse-surface)] px-2.5 py-1 text-[11px] font-medium text-[var(--md-sys-color-inverse-on-surface)] shadow-[var(--md-sys-elevation-2)]">
            {label}
          </Tooltip.Popup>
        </Tooltip.Positioner>
      </Tooltip.Portal>
    </Tooltip.Root>
  );
}
