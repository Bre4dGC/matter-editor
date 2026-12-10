import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Calendar,
  CheckCircle2,
  Circle,
  Clock,
  FileCode2,
  FolderOpen,
  Link2,
  ListChecks,
  Minus,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  Undo2,
  X,
} from 'lucide-react';
import { AnimatePresence, m } from 'motion/react';
import { useMemo, useState } from 'react';

import { executeCommand } from '@/commands/commandRegistry';
import { TaskDetailPanel } from '@/components/tasks/TaskDetailPanel';
import { Collapse, CountBadge, EmptyArt, PanelHeader, SegmentedControl, SpringButton, SpringIconButton } from '@/components/ui/Expressive';
import {
  NEXT_PRIORITY,
  PRIORITY_META,
  STATUS_META,
  collectAllTaskTags,
  filterAndSortTasks,
  isTaskOverdue,
} from '@/components/tasks/taskPresentation';
import { useMotionPreferences } from '@/motion';
import { useCursorStore, useEditorStore } from '@/store/useEditorStore';
import { useTaskStore, type TaskSortBy } from '@/store/useTaskStore';
import { useWorkspaceStore } from '@/store/useWorkspaceStore';
import type { ProjectTask, TaskPriority, TaskStatus } from '@/tasks/schema';
import { toWorkspaceRelativePath } from '@/tasks/taskPersistence';

function StatusIcon({ status }: { status: TaskStatus }) {
  if (status === 'done') {
    return <CheckCircle2 className="w-4 h-4 text-[var(--md-sys-color-primary)]" strokeWidth={2} />;
  }
  if (status === 'inProgress') {
    return <Clock className="w-4 h-4 text-[var(--md-sys-color-on-surface)]" strokeWidth={2} />;
  }
  return <Circle className="w-4 h-4 text-[var(--md-sys-color-on-surface-variant)]" strokeWidth={1.85} />;
}

function PriorityChip({ priority }: { priority: TaskPriority }) {
  return (
    <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full bg-[var(--md-sys-color-surface-container)] border border-[var(--md-sys-color-outline-variant)]/65 text-[0.73rem] font-medium text-[var(--md-sys-color-on-surface-variant)] shrink-0">
      {priority === 'high' ? (
        <ArrowUp className="w-2.5 h-2.5 text-[var(--md-sys-color-on-surface)]" strokeWidth={2.3} />
      ) : priority === 'low' ? (
        <ArrowDown className="w-2.5 h-2.5" strokeWidth={2} />
      ) : (
        <Minus className="w-2.5 h-2.5" strokeWidth={2} />
      )}
      <span>{PRIORITY_META[priority].shortLabel}</span>
    </span>
  );
}

export function TasksSidebar() {
  const workspaceRoot = useWorkspaceStore((s) => s.workspaceRoot);
  const activeTabId = useEditorStore((s) => s.activeTabId);
  const activeTab = useEditorStore((s) => s.tabs.find((t) => t.id === activeTabId));

  const tasks = useTaskStore((s) => s.tasks);
  const selectedTaskId = useTaskStore((s) => s.selectedTaskId);
  const loading = useTaskStore((s) => s.loading);
  const dirty = useTaskStore((s) => s.dirty);
  const saving = useTaskStore((s) => s.saving);
  const readOnly = useTaskStore((s) => s.readOnly);
  const saveError = useTaskStore((s) => s.saveError);
  const conflictDetected = useTaskStore((s) => s.conflictDetected);
  const corruptError = useTaskStore((s) => s.corruptError);
  const migrationNotice = useTaskStore((s) => s.migrationNotice);
  const lastDeleted = useTaskStore((s) => s.lastDeleted);

  const searchQuery = useTaskStore((s) => s.searchQuery);
  const statusFilter = useTaskStore((s) => s.statusFilter);
  const priorityFilter = useTaskStore((s) => s.priorityFilter);
  const tagFilter = useTaskStore((s) => s.tagFilter);
  const sortBy = useTaskStore((s) => s.sortBy);

  const { variants, isFull, transitions } = useMotionPreferences();

  const [quickTitle, setQuickTitle] = useState('');
  const [quickPriority, setQuickPriority] = useState<TaskPriority>('medium');
  const [linkActiveOnAdd, setLinkActiveOnAdd] = useState(false);

  const selectedTask = useMemo(
    () => tasks.find((t) => t.id === selectedTaskId) ?? null,
    [tasks, selectedTaskId],
  );
  const allTags = useMemo(() => collectAllTaskTags(tasks), [tasks]);
  const visibleTasks = useMemo(
    () =>
      filterAndSortTasks(tasks, {
        searchQuery,
        statusFilter,
        priorityFilter,
        tagFilter,
        sortBy,
      }),
    [tasks, searchQuery, statusFilter, priorityFilter, tagFilter, sortBy],
  );

  const activeRelativePath =
    workspaceRoot && activeTab?.path
      ? toWorkspaceRelativePath(workspaceRoot, activeTab.path)
      : null;

  const openCount = tasks.filter((t) => t.status !== 'done').length;

  const handleQuickAdd = (e: React.FormEvent) => {
    e.preventDefault();
    const title = quickTitle.trim();
    if (!title) return;
    const cursorLine = useCursorStore.getState().metrics.line;
    const created = useTaskStore.getState().createTask({
      title,
      priority: quickPriority,
      ...(linkActiveOnAdd && activeRelativePath
        ? { linkedFile: activeRelativePath, linkedLine: cursorLine > 0 ? cursorLine : undefined }
        : {}),
    });
    if (created) {
      setQuickTitle('');
      setLinkActiveOnAdd(false);
    }
  };

  if (!workspaceRoot) {
    return (
      <div className="flex flex-col h-full">
        <PanelHeader title="Tasks" />
        <div className="flex-1 flex flex-col items-center justify-center px-6 text-center gap-4">
          <EmptyArt icon={ListChecks} />
          <div className="space-y-1">
            <div className="m3-emphasized-title text-[1rem] text-[var(--md-sys-color-on-surface)]">
              No Workspace Open
            </div>
            <p className="text-[0.885rem] text-[var(--md-sys-color-on-surface-variant)] leading-relaxed">
              Open a project folder to capture and store project-local tasks in <code className="font-mono">.matter/tasks.json</code>.
            </p>
          </div>
          <SpringButton
            tone="filled"
            onClick={() => void executeCommand('workspace.openFolder')}
            className="px-4 h-9 text-[0.92rem] font-semibold"
          >
            <FolderOpen className="w-4 h-4" strokeWidth={1.9} />
            <span>Open Folder</span>
          </SpringButton>
        </div>
      </div>
    );
  }

  const groupedSections: Array<{ status: TaskStatus; items: ProjectTask[] }> =
    sortBy === 'default'
      ? (['inProgress', 'todo', 'done'] as TaskStatus[])
          .map((st) => ({ status: st, items: visibleTasks.filter((t) => t.status === st) }))
          .filter((sec) => sec.items.length > 0)
      : [];

  return (
    <div className="flex flex-col h-full">
      <PanelHeader
        title="Tasks"
        badge={tasks.length > 0 ? <CountBadge key="open-count">{openCount} open</CountBadge> : undefined}
        trailing={
          <>
            <span className="text-[0.76rem] font-medium text-[var(--md-sys-color-on-surface-variant)] opacity-85">
              {saving
                ? 'Saving...'
                : readOnly
                  ? 'Read-only'
                  : dirty
                    ? 'Unsaved'
                    : 'Saved'}
            </span>
            <SpringIconButton
              label="Reload Tasks"
              title="Reload .matter/tasks.json"
              onClick={() => void useTaskStore.getState().loadForWorkspace(workspaceRoot)}
              className="w-7 h-7"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            </SpringIconButton>
          </>
        }
      />

      {/* Banners */}
      <Collapse open={Boolean(corruptError)}>
        {corruptError && (
          <div
            role="alert"
            className="px-3 py-2 border-b border-[var(--md-sys-color-error)]/40 bg-[var(--md-sys-color-error-container)]/30 text-[0.81rem] space-y-1.5 shrink-0"
          >
            <div className="flex items-start gap-1.5 text-[var(--md-sys-color-on-surface)]">
              <AlertTriangle className="w-3.5 h-3.5 text-[var(--md-sys-color-error)] shrink-0 mt-0.5" />
              <span className="break-words">{corruptError}</span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void useTaskStore.getState().openTasksFileInEditor()}
                className="px-2 py-0.5 rounded-full text-[0.78rem] font-medium bg-[var(--md-sys-color-surface-container-high)] hover:bg-[var(--md-sys-state-hover)] cursor-pointer"
              >
                Open File
              </button>
              <button
                type="button"
                onClick={() => void useTaskStore.getState().startFreshAfterCorrupt()}
                className="px-2 py-0.5 rounded-full text-[0.78rem] font-medium text-[var(--md-sys-color-error)] hover:bg-[var(--md-sys-state-hover)] cursor-pointer"
              >
                Start Fresh
              </button>
            </div>
          </div>
        )}
      </Collapse>

      <Collapse open={Boolean(saveError && !corruptError)}>
        {saveError && !corruptError && (
          <div
            role="alert"
            className="flex items-center justify-between gap-2 px-3 py-1.5 border-b border-[var(--md-sys-color-error)]/40 bg-[var(--md-sys-color-error-container)]/25 text-[0.81rem] shrink-0"
          >
            <span className="text-[var(--md-sys-color-on-surface)] truncate" title={saveError}>
              {saveError}
            </span>
            <button
              type="button"
              onClick={() => void useTaskStore.getState().saveNow({ force: conflictDetected })}
              className="px-2 py-0.5 rounded-full text-[0.78rem] font-semibold bg-[var(--md-sys-color-surface-container-high)] cursor-pointer shrink-0"
            >
              {conflictDetected ? 'Overwrite' : 'Retry'}
            </button>
          </div>
        )}
      </Collapse>

      <Collapse open={Boolean(conflictDetected && !saveError)}>
        {conflictDetected && !saveError && (
          <div
            role="alert"
            className="flex items-center justify-between gap-2 px-3 py-1.5 border-b border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface-container-high)] text-[0.81rem] shrink-0"
          >
            <span className="truncate">.matter/tasks.json changed on disk.</span>
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => void useTaskStore.getState().loadForWorkspace(workspaceRoot)}
                className="px-2 py-0.5 rounded-full text-[0.78rem] font-medium hover:bg-[var(--md-sys-state-hover)] cursor-pointer"
              >
                Reload
              </button>
              <button
                type="button"
                onClick={() => void useTaskStore.getState().saveNow({ force: true })}
                className="px-2 py-0.5 rounded-full text-[0.78rem] font-semibold bg-[var(--md-sys-color-secondary-container)] cursor-pointer"
              >
                Overwrite
              </button>
            </div>
          </div>
        )}
      </Collapse>

      <Collapse open={Boolean(migrationNotice)}>
        {migrationNotice && (
          <div className="flex items-center justify-between gap-2 px-3 py-1.5 border-b border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface-container-low)] text-[0.79rem] text-[var(--md-sys-color-on-surface-variant)] shrink-0">
            <span className="truncate" title={migrationNotice}>
              {migrationNotice}
            </span>
            <div className="flex items-center gap-1 shrink-0">
              {dirty && (
                <button
                  type="button"
                  onClick={() => void useTaskStore.getState().saveNow()}
                  className="px-2 py-0.5 rounded-full font-medium text-[var(--md-sys-color-primary)] hover:bg-[var(--md-sys-state-hover)] cursor-pointer"
                >
                  Save v1
                </button>
              )}
              <button
                type="button"
                aria-label="Dismiss migration notice"
                onClick={() => useTaskStore.getState().dismissMigrationNotice()}
                className="p-0.5 rounded-full hover:bg-[var(--md-sys-state-hover)] cursor-pointer"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
          </div>
        )}
      </Collapse>

      <Collapse open={Boolean(lastDeleted)}>
        {lastDeleted && (
          <div
            role="status"
            className="flex items-center justify-between gap-2 px-3 py-1.5 border-b border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface-container-high)] text-[0.81rem] shrink-0"
          >
            <span className="truncate">Deleted &ldquo;{lastDeleted.task.title}&rdquo;</span>
            <div className="flex items-center gap-1 shrink-0">
              <SpringButton
                tone="tonal"
                onClick={() => useTaskStore.getState().undoDelete()}
                className="px-2 py-0.5 font-semibold"
              >
                <Undo2 className="w-3 h-3" />
                <span>Undo</span>
              </SpringButton>
              <button
                type="button"
                aria-label="Dismiss undo notice"
                onClick={() => useTaskStore.getState().dismissUndo()}
                className="p-0.5 rounded-full hover:bg-[var(--md-sys-state-hover)] cursor-pointer"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
          </div>
        )}
      </Collapse>

      {/* Detail vs List Mode */}
      <AnimatePresence mode="wait" initial={false}>
        {selectedTask ? (
          <m.div
            key={`task-detail-${selectedTask.id}`}
            initial="initial"
            animate="animate"
            exit="exit"
            variants={variants.pane}
            className="flex flex-col flex-1 min-h-0"
          >
            <TaskDetailPanel task={selectedTask} />
          </m.div>
        ) : (
          <m.div
            key="task-list-view"
            initial="initial"
            animate="animate"
            exit="exit"
            variants={variants.pane}
            className="flex flex-col flex-1 min-h-0"
          >
            {/* Quick Add Tonal Capsule */}
            <form
              onSubmit={handleQuickAdd}
              className="mx-2.5 mt-2.5 mb-1.5 p-2 rounded-[var(--md-sys-shape-corner-extra-large)] bg-[var(--md-sys-color-surface-container-low)] border border-[var(--md-sys-color-outline-variant)]/60 space-y-2 shrink-0"
            >
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  data-testid="task-quick-add-input"
                  aria-label="New task title"
                  placeholder="Quick add task (Enter)..."
                  value={quickTitle}
                  onChange={(e) => setQuickTitle(e.target.value)}
                  className="flex-1 min-w-0 h-8 px-3 rounded-full border border-[var(--md-sys-color-outline-variant)]/70 bg-[var(--md-sys-color-surface)] text-[0.87rem] text-[var(--md-sys-color-on-surface)] placeholder:text-[var(--md-sys-color-on-surface-variant)] focus:border-[var(--md-sys-color-primary)] focus:shadow-[0_0_0_3px_color-mix(in_srgb,var(--md-sys-color-primary)_16%,transparent)] focus:outline-none transition-[border-color,box-shadow] duration-200"
                />
                <SpringButton
                  type="submit"
                  tone="filled"
                  aria-label="Add Task"
                  disabled={!quickTitle.trim()}
                  className="w-8 h-8 shrink-0"
                >
                  <Plus className="w-4 h-4" strokeWidth={2.2} />
                </SpringButton>
              </div>
              <div className="flex items-center justify-between gap-1.5 px-0.5 text-[0.76rem]">
                <SpringButton
                  tone="outline"
                  aria-label={`Quick-add priority: ${PRIORITY_META[quickPriority].label}`}
                  onClick={() => setQuickPriority(NEXT_PRIORITY[quickPriority])}
                  className="px-2.5 py-0.5"
                >
                  <span>Priority: {PRIORITY_META[quickPriority].label}</span>
                </SpringButton>
                {activeRelativePath && (
                  <button
                    type="button"
                    aria-pressed={linkActiveOnAdd}
                    onClick={() => setLinkActiveOnAdd((v) => !v)}
                    title={`Link ${activeRelativePath}`}
                    className={`m3-morph-pill inline-flex items-center gap-1 px-2.5 py-0.5 border cursor-pointer truncate max-w-[10rem] transition-colors ${
                      linkActiveOnAdd
                        ? 'border-[var(--md-sys-color-primary)] bg-[var(--md-sys-color-secondary-container)] text-[var(--md-sys-color-on-secondary-container)] font-semibold'
                        : 'border-[var(--md-sys-color-outline-variant)]/70 bg-[var(--md-sys-color-surface)] text-[var(--md-sys-color-on-surface-variant)] hover:text-[var(--md-sys-color-on-surface)]'
                    }`}
                  >
                    <Link2 className="w-3 h-3 shrink-0" />
                    <span className="truncate">{activeTab?.name}</span>
                  </button>
                )}
              </div>
            </form>

            {/* Search & Filters (shown when tasks exist or filter is active) */}
            {(tasks.length > 0 || searchQuery || statusFilter !== 'all' || priorityFilter !== 'all' || tagFilter) && (
              <div className="mx-2.5 px-1 pb-2 border-b border-[var(--md-sys-color-outline-variant)]/55 space-y-2 shrink-0">
                <div className="relative flex items-center">
                  <Search className="w-3.5 h-3.5 absolute left-3 text-[var(--md-sys-color-on-surface-variant)] pointer-events-none" />
                  <input
                    type="text"
                    aria-label="Search tasks"
                    placeholder="Filter tasks..."
                    value={searchQuery}
                    onChange={(e) => useTaskStore.getState().setSearchQuery(e.target.value)}
                    className="w-full h-7.5 pl-8 pr-7 rounded-full border border-transparent bg-[var(--md-sys-color-surface-container-high)]/70 text-[0.83rem] text-[var(--md-sys-color-on-surface)] placeholder:text-[var(--md-sys-color-on-surface-variant)] focus:border-[var(--md-sys-color-primary)] focus:bg-[var(--md-sys-color-surface)] focus:shadow-[0_0_0_3px_color-mix(in_srgb,var(--md-sys-color-primary)_16%,transparent)] focus:outline-none transition-[border-color,background-color,box-shadow] duration-200"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      aria-label="Clear task search"
                      onClick={() => useTaskStore.getState().setSearchQuery('')}
                      className="absolute right-2 p-0.5 rounded-full text-[var(--md-sys-color-on-surface-variant)] hover:bg-[var(--md-sys-state-hover)] cursor-pointer"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  )}
                </div>

                {/* Connected Status Filter Track */}
                <SegmentedControl<'all' | TaskStatus>
                  ariaLabel="Status Filter"
                  value={statusFilter}
                  onChange={(next) => useTaskStore.getState().setStatusFilter(next)}
                  options={[
                    { id: 'all', label: 'All' },
                    { id: 'inProgress', label: 'Active' },
                    { id: 'todo', label: 'To Do' },
                    { id: 'done', label: 'Done' },
                  ]}
                />

                {/* Priority Filter & Sort */}
                <div className="grid grid-cols-2 gap-1.5">
                  <select
                    aria-label="Priority Filter"
                    value={priorityFilter}
                    onChange={(e) =>
                      useTaskStore.getState().setPriorityFilter(e.target.value as 'all' | TaskPriority)
                    }
                    className="h-7 px-2.5 rounded-full border border-[var(--md-sys-color-outline-variant)]/65 bg-[var(--md-sys-color-surface-container-high)]/70 text-[0.77rem] text-[var(--md-sys-color-on-surface)] focus:border-[var(--md-sys-color-primary)] focus:outline-none"
                  >
                    <option value="all">All priorities</option>
                    <option value="high">High priority</option>
                    <option value="medium">Medium priority</option>
                    <option value="low">Low priority</option>
                  </select>

                  <select
                    aria-label="Sort Tasks"
                    value={sortBy}
                    onChange={(e) =>
                      useTaskStore.getState().setSortBy(e.target.value as TaskSortBy)
                    }
                    className="h-7 px-2.5 rounded-full border border-[var(--md-sys-color-outline-variant)]/65 bg-[var(--md-sys-color-surface-container-high)]/70 text-[0.77rem] text-[var(--md-sys-color-on-surface)] focus:border-[var(--md-sys-color-primary)] focus:outline-none"
                  >
                    <option value="default">Grouped status</option>
                    <option value="priority">Sort: Priority</option>
                    <option value="dueDate">Sort: Due date</option>
                    <option value="updated">Sort: Updated</option>
                  </select>
                </div>

                {/* Dynamic Tag Filter Chips */}
                {allTags.length > 0 && (
                  <div className="flex items-center gap-1 flex-wrap" role="group" aria-label="Tag Filter">
                    {allTags.map((tag) => {
                      const active = tagFilter?.toLowerCase() === tag.toLowerCase();
                      return (
                        <m.button
                          key={tag}
                          type="button"
                          aria-pressed={active}
                          whileHover={isFull ? { scale: 1.06 } : undefined}
                          whileTap={isFull ? { scale: 0.92 } : undefined}
                          transition={transitions.micro}
                          onClick={() =>
                            useTaskStore.getState().setTagFilter(active ? null : tag)
                          }
                          className={`px-2 py-0.5 rounded-full text-[0.74rem] border cursor-pointer transition-colors ${
                            active
                              ? 'border-[var(--md-sys-color-primary)] bg-[var(--md-sys-color-secondary-container)] text-[var(--md-sys-color-on-secondary-container)] font-semibold'
                              : 'border-[var(--md-sys-color-outline-variant)] text-[var(--md-sys-color-on-surface-variant)] hover:bg-[var(--md-sys-state-hover)]'
                          }`}
                        >
                          #{tag}
                        </m.button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* Task List Body */}
            <m.div
              initial="initial"
              animate="animate"
              variants={variants.stagger}
              className="flex-1 overflow-y-auto px-2 py-2 space-y-3"
            >
              {tasks.length === 0 ? (
                <m.div variants={variants.listItem} className="flex flex-col items-center justify-center text-center py-8 px-4 gap-3">
                  <EmptyArt icon={ListChecks} />
                  <div className="space-y-1">
                    <div className="m3-emphasized-title text-[0.95rem] text-[var(--md-sys-color-on-surface)]">
                      No project tasks yet
                    </div>
                    <p className="text-[0.83rem] text-[var(--md-sys-color-on-surface-variant)] leading-relaxed">
                      Type a task above and press Enter. Tasks stay portable in <code className="font-mono">.matter/tasks.json</code>.
                    </p>
                  </div>
                </m.div>
              ) : visibleTasks.length === 0 ? (
                <m.div variants={variants.listItem} className="flex flex-col items-center justify-center text-center py-8 px-4 gap-2">
                  <div className="text-[0.885rem] font-medium text-[var(--md-sys-color-on-surface)]">
                    No matching tasks
                  </div>
                  <SpringButton
                    tone="tonal"
                    onClick={() => useTaskStore.getState().clearFilters()}
                    className="px-3 h-7 text-[0.81rem] font-medium"
                  >
                    Clear Filters
                  </SpringButton>
                </m.div>
              ) : sortBy === 'default' ? (
                groupedSections.map((section) => (
                  <m.div key={section.status} variants={variants.listItem} className="space-y-1">
                    <div className="flex items-center justify-between px-1.5 text-[0.75rem] font-semibold uppercase tracking-wider text-[var(--md-sys-color-on-surface-variant)]">
                      <span>{STATUS_META[section.status].groupLabel}</span>
                      <span className="tabular-nums">{section.items.length}</span>
                    </div>
                    <div className="space-y-1">
                      <AnimatePresence initial={false}>
                        {section.items.map((task) => (
                          <TaskRow key={task.id} task={task} />
                        ))}
                      </AnimatePresence>
                    </div>
                  </m.div>
                ))
              ) : (
                <div className="space-y-1">
                  <AnimatePresence initial={false}>
                    {visibleTasks.map((task) => (
                      <TaskRow key={task.id} task={task} />
                    ))}
                  </AnimatePresence>
                </div>
              )}
            </m.div>
          </m.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function TaskRow({ task }: { task: ProjectTask }) {
  const cycleTaskStatus = useTaskStore((s) => s.cycleTaskStatus);
  const setSelectedTaskId = useTaskStore((s) => s.setSelectedTaskId);
  const deleteTask = useTaskStore((s) => s.deleteTask);
  const openLinkedFile = useTaskStore((s) => s.openLinkedFile);
  const overdue = isTaskOverdue(task);
  const { isFull, isOff, variants, transitions } = useMotionPreferences();

  return (
    <m.div
      layout={isOff ? false : 'position'}
      variants={variants.listItem}
      initial="initial"
      animate="animate"
      exit="exit"
      whileHover={isFull ? { y: -1 } : undefined}
      transition={transitions.listItem}
      data-testid={`task-row-${task.id}`}
      className="group flex items-start gap-2 px-2.5 py-2 rounded-[var(--md-sys-shape-corner-large)] bg-[var(--md-sys-color-surface-container-low)]/65 hover:bg-[var(--md-sys-color-surface-container-high)]/85 border border-transparent hover:border-[var(--md-sys-color-outline-variant)]/70 transition-colors"
    >
      <m.button
        type="button"
        aria-label={`Mark "${task.title}" as ${STATUS_META[task.status].nextActionLabel}`}
        title={`Status: ${STATUS_META[task.status].label} (click to cycle)`}
        onClick={() => cycleTaskStatus(task.id)}
        whileTap={isFull ? { scale: 0.8 } : undefined}
        transition={transitions.bounce}
        className="mt-0.5 p-0.5 rounded-full hover:bg-[var(--md-sys-state-hover)] cursor-pointer shrink-0"
      >
        <m.span
          key={task.status}
          initial={isFull ? { scale: 0.4, rotate: -40, opacity: 0 } : false}
          animate={{ scale: 1, rotate: 0, opacity: 1 }}
          transition={transitions.bounce}
          className="flex"
        >
          <StatusIcon status={task.status} />
        </m.span>
      </m.button>

      <div className="flex-1 min-w-0">
        <button
          type="button"
          onClick={() => setSelectedTaskId(task.id)}
          className="w-full text-left cursor-pointer focus-visible:outline-none"
        >
          <div
            className={`text-[0.87rem] leading-snug break-words ${
              task.status === 'done'
                ? 'line-through text-[var(--md-sys-color-on-surface-variant)]'
                : 'text-[var(--md-sys-color-on-surface)] font-medium'
            }`}
          >
            {task.title}
          </div>
        </button>

        {/* Compact Metadata Strip */}
        <div className="flex items-center gap-1 flex-wrap mt-1">
          <PriorityChip priority={task.priority} />

          {task.dueDate && (
            <span
              className={`inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full text-[0.73rem] tabular-nums ${
                overdue
                  ? 'bg-[var(--md-sys-color-error-container)]/55 text-[var(--md-sys-color-error)] font-semibold'
                  : 'bg-[var(--md-sys-color-surface-container)] text-[var(--md-sys-color-on-surface-variant)]'
              }`}
            >
              <Calendar className="w-2.5 h-2.5 shrink-0" />
              <span>{overdue ? `${task.dueDate} · Overdue` : task.dueDate}</span>
            </span>
          )}

          {task.linkedFile && (
            <button
              type="button"
              title={`Open ${task.linkedFile}${task.linkedLine ? `:${task.linkedLine}` : ''}`}
              onClick={() => void openLinkedFile(task)}
              className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full bg-[var(--md-sys-color-surface)] border border-[var(--md-sys-color-outline-variant)]/70 text-[0.73rem] font-mono text-[var(--md-sys-color-on-surface-variant)] hover:text-[var(--md-sys-color-primary)] hover:border-[var(--md-sys-color-primary)] cursor-pointer max-w-[10rem] truncate"
            >
              <FileCode2 className="w-2.5 h-2.5 shrink-0" />
              <span className="truncate">
                {task.linkedFile.split('/').pop()}
                {task.linkedLine ? `:${task.linkedLine}` : ''}
              </span>
            </button>
          )}

          {task.tags?.slice(0, 2).map((tag) => (
            <span
              key={tag}
              className="px-1.5 py-0.5 rounded-full bg-[var(--md-sys-color-surface-container-high)] text-[0.72rem] text-[var(--md-sys-color-on-surface-variant)]"
            >
              #{tag}
            </span>
          ))}
        </div>
      </div>

      <button
        type="button"
        aria-label={`Delete "${task.title}"`}
        title="Delete task"
        onClick={() => deleteTask(task.id)}
        className="opacity-0 group-hover:opacity-100 focus-visible:opacity-100 p-1 rounded-full text-[var(--md-sys-color-on-surface-variant)] hover:bg-[var(--md-sys-state-hover)] hover:text-[var(--md-sys-color-error)] cursor-pointer shrink-0 transition-opacity"
      >
        <Trash2 className="w-3.5 h-3.5" />
      </button>
    </m.div>
  );
}
