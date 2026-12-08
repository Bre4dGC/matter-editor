import { ContextMenu } from '@base-ui/react/context-menu';
import { ChevronRight, FilePlus2, FolderPlus, Pencil, RefreshCw, Trash2 } from 'lucide-react';
import React, { useState } from 'react';

import { FileIcon } from '@/components/icons/FileIcon';
import { editorController } from '@/editor/editorController';
import type { DirEntryDto } from '@/services/platform';
import { useEditorStore } from '@/store/useEditorStore';
import { useWorkspaceStore } from '@/store/useWorkspaceStore';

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
        paddingLeft: `${10 + depth * 14}px`,
      }}
    >
      <FileIcon name={val || placeholder} isDir={isDir} size={14} />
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
        className="w-full h-6.5 px-2.5 rounded-full border border-[var(--md-sys-color-primary)] bg-[var(--md-sys-color-surface)] text-[12.5px] text-[var(--md-sys-color-on-surface)] outline-none"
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

  return (
    <div>
      <ContextMenu.Root>
        <ContextMenu.Trigger
          render={
            <button
              type="button"
              onClick={handleRowClick}
              data-tree-path={entry.path}
              className={`m3-state-layer flex items-center gap-1.5 w-full pr-2.5 text-left text-[12.5px] rounded-full cursor-pointer select-none ${
                isActiveFile
                  ? 'bg-[var(--md-sys-color-secondary-container)] text-[var(--md-sys-color-on-secondary-container)] font-semibold'
                  : isSelected
                    ? 'bg-[var(--md-sys-color-surface-container-high)] text-[var(--md-sys-color-on-surface)] font-medium'
                    : 'text-[var(--md-sys-color-on-surface)]'
              }`}
              style={{
                height: 'var(--matter-tree-row-height)',
                paddingLeft: `${10 + depth * 14}px`,
              }}
            >
              {entry.isDir ? (
                <span className="flex items-center justify-center w-4 h-4 shrink-0 text-[var(--md-sys-color-on-surface-variant)]">
                  <ChevronRight
                    size={13}
                    className={`transition-transform duration-150 ${isExpanded ? 'rotate-90' : ''}`}
                  />
                </span>
              ) : (
                <span className="w-4 shrink-0" />
              )}
              <FileIcon name={entry.name} isDir={entry.isDir} isOpen={isExpanded} size={14} />
              <span className="truncate">{entry.name}</span>
            </button>
          }
        />
        <ContextMenu.Portal>
          <ContextMenu.Positioner className="z-50">
            <ContextMenu.Popup className="matter-animate-pop w-52 rounded-[var(--md-sys-shape-corner-extra-large)] border border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface-container-high)] p-2 shadow-[var(--md-sys-elevation-2)] text-[12.5px] text-[var(--md-sys-color-on-surface)] space-y-0.5">
              {entry.isDir && (
                <>
                  <ContextMenu.Item
                    onClick={() => actions.onStartCreate(entry.path, false)}
                    className="m3-state-layer flex items-center gap-2.5 rounded-[var(--md-sys-shape-corner-large)] px-3 py-2 cursor-pointer outline-none"
                  >
                    <FilePlus2 size={14} />
                    <span>New File</span>
                  </ContextMenu.Item>
                  <ContextMenu.Item
                    onClick={() => actions.onStartCreate(entry.path, true)}
                    className="m3-state-layer flex items-center gap-2.5 rounded-[var(--md-sys-shape-corner-large)] px-3 py-2 cursor-pointer outline-none"
                  >
                    <FolderPlus size={14} />
                    <span>New Folder</span>
                  </ContextMenu.Item>
                  <ContextMenu.Item
                    onClick={() => void useWorkspaceStore.getState().refreshDirectory(entry.path)}
                    className="m3-state-layer flex items-center gap-2.5 rounded-[var(--md-sys-shape-corner-large)] px-3 py-2 cursor-pointer outline-none"
                  >
                    <RefreshCw size={14} />
                    <span>Refresh Folder</span>
                  </ContextMenu.Item>
                  <div className="my-1 border-t border-[var(--md-sys-color-outline-variant)]" />
                </>
              )}
              <ContextMenu.Item
                onClick={() => actions.onStartRename(entry)}
                className="m3-state-layer flex items-center gap-2.5 rounded-[var(--md-sys-shape-corner-large)] px-3 py-2 cursor-pointer outline-none"
              >
                <Pencil size={14} />
                <span>Rename</span>
              </ContextMenu.Item>
              <ContextMenu.Item
                onClick={() => actions.onRequestDelete(entry)}
                className="m3-state-layer flex items-center gap-2.5 rounded-[var(--md-sys-shape-corner-large)] px-3 py-2 text-[var(--md-sys-color-error)] cursor-pointer outline-none"
              >
                <Trash2 size={14} />
                <span>Delete</span>
              </ContextMenu.Item>
            </ContextMenu.Popup>
          </ContextMenu.Positioner>
        </ContextMenu.Portal>
      </ContextMenu.Root>

      {entry.isDir && isExpanded && (
        <div className="space-y-0.5 mt-0.5">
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
          {children?.map((child) => (
            <FileTreeNode
              key={child.path}
              entry={child}
              depth={depth + 1}
              actions={actions}
            />
          ))}
        </div>
      )}
    </div>
  );
});
