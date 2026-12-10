import { Check, Copy, FolderOpen, Pencil, Plus, RefreshCw, Shapes, Trash2 } from 'lucide-react';
import { AnimatePresence, m } from 'motion/react';
import { useState, useSyncExternalStore } from 'react';

import { executeCommand } from '@/commands/commandRegistry';
import { boardController } from '@/canvas/boardController';
import { CountBadge, EmptyArt, PanelHeader, SpringButton, SpringIconButton } from '@/components/ui/Expressive';
import { useMotionPreferences } from '@/motion';
import { useEditorStore } from '@/store/useEditorStore';
import { useWorkspaceStore } from '@/store/useWorkspaceStore';

export function CanvasSidebar() {
  const workspaceRoot = useWorkspaceStore((s) => s.workspaceRoot);
  const tabs = useEditorStore((s) => s.tabs);
  const activeTabId = useEditorStore((s) => s.activeTabId);

  const { boards, loading } = useSyncExternalStore(
    boardController.registry.subscribeList,
    boardController.registry.getWorkspaceBoardsSnapshot,
    boardController.registry.getWorkspaceBoardsSnapshot,
  );

  const [newTitle, setNewTitle] = useState('');
  const { variants, isFull, isOff, transitions } = useMotionPreferences();
  const [renamingPath, setRenamingPath] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');

  const openBoards = tabs.filter((t) => t.kind === 'board');

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const title = newTitle.trim();
    const createdId = await boardController.createNewBoard(title || undefined);
    if (createdId) setNewTitle('');
  };

  const commitRename = async () => {
    if (!renamingPath) return;
    const target = renamingPath;
    setRenamingPath(null);
    if (renameDraft.trim()) {
      await boardController.renameBoard(target, renameDraft.trim());
    }
  };

  return (
    <div className="flex flex-col h-full">
      <PanelHeader
        title="Canvas"
        badge={boards.length > 0 ? <CountBadge key="board-count">{boards.length}</CountBadge> : undefined}
        trailing={
          <SpringIconButton
            label="Refresh Boards"
            title="Refresh workspace diagrams"
            onClick={() => void boardController.refreshWorkspaceBoards()}
            className="w-7 h-7"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </SpringIconButton>
        }
      />

      {/* Quick Create Board Tonal Capsule */}
      <form
        onSubmit={(e) => void handleCreate(e)}
        className="mx-2.5 mt-2.5 mb-1.5 p-2 rounded-[var(--md-sys-shape-corner-extra-large)] bg-[var(--md-sys-color-surface-container-low)] border border-[var(--md-sys-color-outline-variant)]/60 space-y-1.5 shrink-0"
      >
        <div className="flex items-center gap-1.5">
          <input
            type="text"
            data-testid="board-new-name-input"
            aria-label="New board name"
            placeholder="New board name..."
            value={newTitle}
            onChange={(e) => setNewTitle(e.target.value)}
            className="flex-1 min-w-0 h-8 px-3 rounded-full border border-[var(--md-sys-color-outline-variant)]/70 bg-[var(--md-sys-color-surface)] text-[0.87rem] text-[var(--md-sys-color-on-surface)] placeholder:text-[var(--md-sys-color-on-surface-variant)] focus:border-[var(--md-sys-color-primary)] focus:shadow-[0_0_0_3px_color-mix(in_srgb,var(--md-sys-color-primary)_16%,transparent)] focus:outline-none transition-[border-color,box-shadow] duration-200"
          />
          <SpringButton
            type="submit"
            tone="filled"
            aria-label="New Board"
            title="Create new board"
            className="w-8 h-8 shrink-0"
          >
            <Plus className="w-4 h-4" strokeWidth={2.2} />
          </SpringButton>
        </div>
        <div className="px-1 text-[0.74rem] text-[var(--md-sys-color-on-surface-variant)] truncate">
          {workspaceRoot ? 'Stored in .matter/diagrams/*.matter-board.json' : 'Creates untitled diagram board'}
        </div>
      </form>

      {/* Boards List */}
      <m.div
        initial="initial"
        animate="animate"
        variants={variants.stagger}
        className="flex-1 overflow-y-auto px-2.5 py-1.5 space-y-2"
      >
        {boards.length === 0 && openBoards.length === 0 ? (
          <m.div variants={variants.listItem} className="flex flex-col items-center justify-center text-center py-8 px-4 gap-3.5">
            <EmptyArt icon={Shapes} />
            <div className="space-y-1">
              <div className="m3-emphasized-title text-[0.95rem] text-[var(--md-sys-color-on-surface)]">
                No diagram boards yet
              </div>
              <p className="text-[0.83rem] text-[var(--md-sys-color-on-surface-variant)] leading-relaxed">
                Sketch architecture, flows, and component diagrams directly in Matter.
              </p>
            </div>
            <SpringButton
              tone="filled"
              onClick={() => void boardController.createNewBoard('Architecture')}
              className="px-4 h-8.5 text-[0.86rem] font-semibold"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Create Architecture Board</span>
            </SpringButton>
            {!workspaceRoot && (
              <button
                type="button"
                onClick={() => void executeCommand('workspace.openFolder')}
                className="inline-flex items-center gap-1.5 text-[0.81rem] text-[var(--md-sys-color-on-surface-variant)] hover:text-[var(--md-sys-color-on-surface)] cursor-pointer"
              >
                <FolderOpen className="w-3.5 h-3.5" />
                <span>Or open a project folder</span>
              </button>
            )}
          </m.div>
        ) : (
          <div className="space-y-1">
            <AnimatePresence initial={false}>
            {boards.map((entry) => {
              const normEntry = entry.path.replace(/\\/g, '/');
              const matchingTab = openBoards.find((t) => t.path?.replace(/\\/g, '/') === normEntry);
              const isActive = matchingTab?.id === activeTabId;
              const isRenaming = renamingPath === entry.path;

              return (
                <m.div
                  key={entry.path}
                  layout={isOff ? false : 'position'}
                  variants={variants.listItem}
                  initial="initial"
                  animate="animate"
                  exit="exit"
                  whileHover={isFull ? { x: 2 } : undefined}
                  transition={transitions.listItem}
                  className={`group flex items-center gap-2 px-2.5 py-2 rounded-[var(--md-sys-shape-corner-large)] border transition-colors ${
                    isActive
                      ? 'border-[var(--md-sys-color-outline-variant)]/75 bg-[var(--md-sys-color-secondary-container)] text-[var(--md-sys-color-on-secondary-container)] font-semibold'
                      : 'border-transparent bg-[var(--md-sys-color-surface-container-low)]/55 hover:bg-[var(--md-sys-color-surface-container-high)]/80 hover:border-[var(--md-sys-color-outline-variant)]/60 text-[var(--md-sys-color-on-surface)]'
                  }`}
                >
                  <Shapes className="w-4 h-4 shrink-0 text-[var(--md-sys-color-primary)]" />

                  {isRenaming ? (
                    <div className="flex-1 flex items-center gap-1 min-w-0">
                      <input
                        type="text"
                        aria-label="Rename board"
                        autoFocus
                        value={renameDraft}
                        onChange={(e) => setRenameDraft(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            void commitRename();
                          } else if (e.key === 'Escape') {
                            setRenamingPath(null);
                          }
                        }}
                        className="flex-1 min-w-0 h-6.5 px-1.5 rounded border border-[var(--md-sys-color-primary)] bg-[var(--md-sys-color-surface)] text-[0.83rem] text-[var(--md-sys-color-on-surface)] focus:outline-none"
                      />
                      <button
                        type="button"
                        aria-label="Confirm rename"
                        onClick={() => void commitRename()}
                        className="p-0.5 rounded hover:bg-[var(--md-sys-state-hover)] cursor-pointer"
                      >
                        <Check className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => void boardController.openBoardPath(entry.path)}
                        className="flex-1 min-w-0 text-left cursor-pointer"
                      >
                        <div className="text-[0.86rem] truncate">{entry.title}</div>
                        <div className="text-[0.73rem] opacity-75 font-mono truncate">{entry.name}</div>
                      </button>

                      {matchingTab?.isDirty && (
                        <m.span
                          aria-label="Unsaved board"
                          initial={isFull ? { scale: 0 } : false}
                          animate={{ scale: 1 }}
                          transition={transitions.bounce}
                          className="w-2 h-2 rounded-full bg-[var(--md-sys-color-primary)] shrink-0"
                        />
                      )}

                      <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 focus-within:opacity-100 shrink-0 transition-opacity">
                        <SpringIconButton
                          label={`Rename ${entry.title}`}
                          title="Rename board"
                          onClick={() => {
                            setRenamingPath(entry.path);
                            setRenameDraft(entry.title);
                          }}
                          className="p-1"
                        >
                          <Pencil className="w-3 h-3" />
                        </SpringIconButton>
                        <SpringIconButton
                          label={`Duplicate ${entry.title}`}
                          title="Duplicate board"
                          onClick={() => void boardController.duplicateBoard(entry.path)}
                          className="p-1"
                        >
                          <Copy className="w-3 h-3" />
                        </SpringIconButton>
                        <SpringIconButton
                          label={`Delete ${entry.title}`}
                          title="Delete board"
                          danger
                          onClick={() => void boardController.deleteBoard(entry.path)}
                          className="p-1"
                        >
                          <Trash2 className="w-3 h-3" />
                        </SpringIconButton>
                      </div>
                    </>
                  )}
                </m.div>
              );
            })}
            </AnimatePresence>

            {/* Unsaved / Standalone Open Boards */}
            {openBoards
              .filter(
                (t) =>
                  !t.path ||
                  !boards.some((b) => b.path.replace(/\\/g, '/') === t.path?.replace(/\\/g, '/')),
              )
              .map((tab) => {
                const isActive = tab.id === activeTabId;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => useEditorStore.getState().setActiveTabId(tab.id)}
                    className={`flex items-center gap-2 w-full px-2.5 py-1.5 rounded-[var(--md-sys-shape-corner-medium)] text-left cursor-pointer ${
                      isActive
                        ? 'bg-[var(--md-sys-color-secondary-container)] text-[var(--md-sys-color-on-secondary-container)] font-semibold'
                        : 'hover:bg-[var(--md-sys-state-hover)] text-[var(--md-sys-color-on-surface)]'
                    }`}
                  >
                    <Shapes className="w-4 h-4 shrink-0 text-[var(--md-sys-color-primary)]" />
                    <span className="text-[0.86rem] truncate flex-1">{tab.name}</span>
                  </button>
                );
              })}
          </div>
        )}
      </m.div>
    </div>
  );
}
