import { ContextMenu } from '@base-ui/react/context-menu';
import { ChevronRight, FilePlus2, FolderPlus, Pencil, RefreshCw, Trash2 } from 'lucide-react';
import { AnimatePresence, m } from 'motion/react';
import React, { useState } from 'react';

import { FileIcon } from '@/components/icons/FileIcon';
import { editorController } from '@/editor/editorController';
import { useMotionPreferences } from '@/motion';
import type { DirEntryDto } from '@/services/platform';
import { useEditorStore } from '@/store/useEditorStore';
import { useWorkspaceStore } from '@/store/useWorkspaceStore';

function rowPaddingLeft(depth: number): string {
  return `calc(0.65rem + ${depth} * 1.08rem)`;
}

function guideLineLeft(depth: number): string {
  return `calc(0.65rem + ${depth} * 1.08rem + 0.5rem)`;
}

interface InlineDraftProps {
  depth: number;
  initialValue: string;
  placeholder: string;
  isDir?: boolean;
  onCommit: (value: string) => void;
  onCancel: () => void;
}

export function InlineTreeInput({
  depth,
  initialValue,
  placeholder,
  isDir = false,
  onCommit,
  onCancel,
}: InlineDraftProps) {
  const [val, setVal] = useState(initialValue);

  return (
    <div
      className="flex items-center gap-1.5 pr-2"
      style={{
        height: 'var(--matter-tree-row-height)',
        paddingLeft: rowPaddingLeft(depth),
      }}
    >
      <FileIcon name={val || placeholder} isDir={isDir} />
      <input
        autoFocus
        type="text"
        value={val}
        placeholder={placeholder}
        aria-label={placeholder}
        onChange={(e) => setVal(e.target.value)}
        onBlur={() => {
          if (val.trim()) onCommit(val.trim());
          else onCancel();
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            if (val.trim()) onCommit(val.trim());
            else onCancel();
          } else if (e.key === 'Escape') {
            e.preventDefault();
            onCancel();
          }
        }}
        className="w-full h-6.5 px-2.5 rounded-full border border-[var(--md-sys-color-primary)] bg-[var(--md-sys-color-surface)] text-[0.96rem] text-[var(--md-sys-color-on-surface)] outline-none"
      />
    </div>
  );
}

export interface TreeActions {
  onStartCreate: (parentPath: string, isDir: boolean) => void;
  onStartRename: (entry: DirEntryDto) => void;
  onRequestDelete: (entry: DirEntryDto) => void;
  renamingPath: string | null;
  onCommitRename: (entry: DirEntryDto, newName: string) => void;
  onCancelInline: () => void;
  creatingInParent: { parentPath: string; isDir: boolean } | null;
  onCommitCreate: (parentPath: string, name: string, isDir: boolean) => void;
}

interface FileTreeNodeProps {
  entry: DirEntryDto;
  depth: number;
  actions: TreeActions;
}

export const FileTreeNode = React.memo(function FileTreeNode({
  entry,
  depth,
  actions,
}: FileTreeNodeProps) {
  const isExpanded = useWorkspaceStore((s) => Boolean(s.expandedDirs[entry.path]));
  const children = useWorkspaceStore((s) => s.dirCache[entry.path]);
  const isSelected = useWorkspaceStore((s) => s.selectedTreePath === entry.path);
  const activeTabPath = useEditorStore((s) => {
    const active = s.tabs.find((t) => t.id === s.activeTabId);
    return active?.path ?? null;
  });

  const isActiveFile = !entry.isDir && activeTabPath === entry.path;
  const isRenaming = actions.renamingPath === entry.path;
  const { isFull, transitions } = useMotionPreferences();

  if (isRenaming) {
    return (
      <InlineTreeInput
        depth={depth}
        initialValue={entry.name}
        placeholder="Rename..."
        isDir={entry.isDir}
        onCommit={(newName) => actions.onCommitRename(entry, newName)}
        onCancel={actions.onCancelInline}
      />
    );
  }

  const handleRowClick = () => {
    useWorkspaceStore.getState().setSelectedTreePath(entry.path);
    if (entry.isDir) {
      void useWorkspaceStore.getState().toggleDirExpanded(entry.path);
    } else {
      void editorController.openFilePath(entry.path);
    }
  };

  // Warm the directory cache as soon as the pointer reaches a folder row so that the
  // expand animation never waits on disk I/O (removes the first-open delay).
  const prefetchChildren = () => {
    if (!entry.isDir) return;
    const ws = useWorkspaceStore.getState();
    if (!ws.dirCache[entry.path] && !ws.loadingDirs[entry.path]) {
      void ws.refreshDirectory(entry.path);
    }
  };

  return (
    <div className={entry.isDir ? 'group/folder' : undefined}>
      <ContextMenu.Root>
        <ContextMenu.Trigger
          render={
            <button
              type="button"
              role="treeitem"
              onClick={handleRowClick}
              onPointerEnter={prefetchChildren}
              onFocus={prefetchChildren}
              data-tree-path={entry.path}
              aria-expanded={entry.isDir ? isExpanded : undefined}
              className={`m3-state-layer relative flex items-center gap-1.5 w-full pr-2.5 text-left text-[0.96rem] rounded-full cursor-pointer select-none ${
                isActiveFile
                  ? 'text-[var(--md-sys-color-on-secondary-container)] font-semibold'
                  : isSelected
                    ? 'bg-[var(--md-sys-color-surface-container-high)] text-[var(--md-sys-color-on-surface)] font-medium'
                    : 'text-[var(--md-sys-color-on-surface)]'
              }`}
              style={{
                height: 'var(--matter-tree-row-height)',
                paddingLeft: rowPaddingLeft(depth),
              }}
            >
              {isActiveFile && (
                isFull ? (
                  <m.span
                    initial={{ opacity: 0, scale: 0.92 }}
                    animate={{ opacity: 1, scale: 1 }}
                    transition={transitions.bounce}
                    aria-hidden="true"
                    className="absolute inset-0 rounded-full bg-[var(--md-sys-color-secondary-container)]"
                  />
                ) : (
                  <span
                    aria-hidden="true"
                    className="absolute inset-0 rounded-full bg-[var(--md-sys-color-secondary-container)]"
                  />
                )
              )}
              <span className="relative z-10 flex items-center gap-1.5 min-w-0 w-full">
                {entry.isDir ? (
                  <span className="flex items-center justify-center w-4 h-4 shrink-0 text-[var(--md-sys-color-on-surface-variant)]">
                    <ChevronRight
                      className={`w-[1rem] h-[1rem] transition-transform duration-300 ease-[cubic-bezier(0.34,1.56,0.64,1)] ${isExpanded ? 'rotate-90' : ''}`}
                    />
                  </span>
                ) : (
                  <span className="w-4 shrink-0" />
                )}
                <FileIcon name={entry.name} isDir={entry.isDir} isOpen={isExpanded} />
                <span className="truncate">{entry.name}</span>
              </span>
            </button>
          }
        />
        <ContextMenu.Portal>
          <ContextMenu.Positioner className="z-50">
            <ContextMenu.Popup className="matter-animate-pop w-52 rounded-[var(--md-sys-shape-corner-extra-large)] border border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface-container-high)] p-2 shadow-[var(--md-sys-elevation-2)] text-[0.96rem] text-[var(--md-sys-color-on-surface)] space-y-0.5">
              {entry.isDir && (
                <>
                  <ContextMenu.Item
                    onClick={() => actions.onStartCreate(entry.path, false)}
                    className="m3-state-layer flex items-center gap-2.5 rounded-[var(--md-sys-shape-corner-large)] px-3 py-2 cursor-pointer outline-none"
                  >
                    <FilePlus2 className="w-[1.08rem] h-[1.08rem]" />
                    <span>New File</span>
                  </ContextMenu.Item>
                  <ContextMenu.Item
                    onClick={() => actions.onStartCreate(entry.path, true)}
                    className="m3-state-layer flex items-center gap-2.5 rounded-[var(--md-sys-shape-corner-large)] px-3 py-2 cursor-pointer outline-none"
                  >
                    <FolderPlus className="w-[1.08rem] h-[1.08rem]" />
                    <span>New Folder</span>
                  </ContextMenu.Item>
                  <ContextMenu.Item
                    onClick={() => void useWorkspaceStore.getState().refreshDirectory(entry.path)}
                    className="m3-state-layer flex items-center gap-2.5 rounded-[var(--md-sys-shape-corner-large)] px-3 py-2 cursor-pointer outline-none"
                  >
                    <RefreshCw className="w-[1.08rem] h-[1.08rem]" />
                    <span>Refresh Folder</span>
                  </ContextMenu.Item>
                  <div className="my-1 border-t border-[var(--md-sys-color-outline-variant)]" />
                </>
              )}
              <ContextMenu.Item
                onClick={() => actions.onStartRename(entry)}
                className="m3-state-layer flex items-center gap-2.5 rounded-[var(--md-sys-shape-corner-large)] px-3 py-2 cursor-pointer outline-none"
              >
                <Pencil className="w-[1.08rem] h-[1.08rem]" />
                <span>Rename</span>
              </ContextMenu.Item>
              <ContextMenu.Item
                onClick={() => actions.onRequestDelete(entry)}
                className="m3-state-layer flex items-center gap-2.5 rounded-[var(--md-sys-shape-corner-large)] px-3 py-2 text-[var(--md-sys-color-error)] cursor-pointer outline-none"
              >
                <Trash2 className="w-[1.08rem] h-[1.08rem]" />
                <span>Delete</span>
              </ContextMenu.Item>
            </ContextMenu.Popup>
          </ContextMenu.Positioner>
        </ContextMenu.Portal>
      </ContextMenu.Root>

      <AnimatePresence initial={false}>
        {entry.isDir &&
          isExpanded &&
          (children !== undefined || actions.creatingInParent?.parentPath === entry.path) && (
          <m.div
            key={`${entry.path}-children`}
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={transitions.disclosure}
            className="relative overflow-hidden"
          >
            {/* Vertical indentation scope line marking start and end of directory contents */}
            <span
              aria-hidden="true"
              className="pointer-events-none absolute top-1 bottom-1.5 w-[1.5px] rounded-full bg-[var(--md-sys-color-outline-variant)] transition-colors duration-150 group-hover/folder:bg-[var(--md-sys-color-outline)]"
              style={{
                left: guideLineLeft(depth),
              }}
            />
            <div role="group" className="space-y-0.5 pt-0.5">
              {actions.creatingInParent?.parentPath === entry.path && (
                <InlineTreeInput
                  depth={depth + 1}
                  initialValue=""
                  placeholder={actions.creatingInParent.isDir ? 'folder-name' : 'file-name.ts'}
                  isDir={actions.creatingInParent.isDir}
                  onCommit={(name) =>
                    actions.onCommitCreate(entry.path, name, actions.creatingInParent!.isDir)
                  }
                  onCancel={actions.onCancelInline}
                />
              )}
              {children?.map((child, index) => (
                <m.div
                  key={child.path}
                  initial={isFull && index < 14 ? { opacity: 0, x: -8 } : false}
                  animate={{ opacity: 1, x: 0 }}
                  transition={
                    isFull ? { ...transitions.listItem, delay: Math.min(index, 13) * 0.018 } : undefined
                  }
                >
                  <FileTreeNode entry={child} depth={depth + 1} actions={actions} />
                </m.div>
              ))}
            </div>
          </m.div>
        )}
      </AnimatePresence>
    </div>
  );
});
