import {
  ArrowLeft,
  ArrowUp,
  Calendar,
  CheckCircle2,
  Circle,
  Clock,
  ExternalLink,
  FileCode2,
  Minus,
  ArrowDown,
  Tag,
  Trash2,
  Unlink,
  X,
} from 'lucide-react';
import { AnimatePresence, m } from 'motion/react';
import { useEffect, useState } from 'react';

import {
  PRIORITY_META,
  STATUS_META,
  isTaskOverdue,
} from '@/components/tasks/taskPresentation';
import { Collapse, SegmentedControl, SpringButton } from '@/components/ui/Expressive';
import { useMotionPreferences } from '@/motion';
import { useCursorStore, useEditorStore } from '@/store/useEditorStore';
import { useTaskStore } from '@/store/useTaskStore';
import { useWorkspaceStore } from '@/store/useWorkspaceStore';
import type { ProjectTask, TaskPriority, TaskStatus } from '@/tasks/schema';
import { toWorkspaceRelativePath } from '@/tasks/taskPersistence';

function PriorityGlyph({ priority }: { priority: TaskPriority }) {
  if (priority === 'high') return <ArrowUp className="w-3.5 h-3.5 shrink-0" strokeWidth={2.2} />;
  if (priority === 'low') return <ArrowDown className="w-3.5 h-3.5 shrink-0" strokeWidth={2} />;
  return <Minus className="w-3.5 h-3.5 shrink-0" strokeWidth={2} />;
}

function StatusGlyph({ status }: { status: TaskStatus }) {
  if (status === 'done') return <CheckCircle2 className="w-3.5 h-3.5 shrink-0" strokeWidth={2} />;
  if (status === 'inProgress') return <Clock className="w-3.5 h-3.5 shrink-0" strokeWidth={2} />;
  return <Circle className="w-3.5 h-3.5 shrink-0" strokeWidth={1.9} />;
}

export function TaskDetailPanel({ task }: { task: ProjectTask }) {
  const workspaceRoot = useWorkspaceStore((s) => s.workspaceRoot);
  const workspaceFiles = useWorkspaceStore((s) => s.workspaceFiles);
  const activeTabId = useEditorStore((s) => s.activeTabId);
  const activeTab = useEditorStore((s) => s.tabs.find((t) => t.id === activeTabId));

  const updateTask = useTaskStore((s) => s.updateTask);
  const deleteTask = useTaskStore((s) => s.deleteTask);
  const setSelectedTaskId = useTaskStore((s) => s.setSelectedTaskId);
  const openLinkedFile = useTaskStore((s) => s.openLinkedFile);

  const [titleDraft, setTitleDraft] = useState(task.title);
  const [descDraft, setDescDraft] = useState(task.description ?? '');
  const [tagDraft, setTagDraft] = useState('');
  const [lineDraft, setLineDraft] = useState(task.linkedLine ? String(task.linkedLine) : '');
  const { isFull, isOff, transitions } = useMotionPreferences();

  useEffect(() => {
    setTitleDraft(task.title);
    setDescDraft(task.description ?? '');
    setLineDraft(task.linkedLine ? String(task.linkedLine) : '');
  }, [task.id, task.title, task.description, task.linkedLine]);

  const activeRelativePath =
    workspaceRoot && activeTab?.path
      ? toWorkspaceRelativePath(workspaceRoot, activeTab.path)
      : null;

  const overdue = isTaskOverdue(task);

  const commitTitle = () => {
    const trimmed = titleDraft.trim();
    if (!trimmed) {
      setTitleDraft(task.title);
      return;
    }
    if (trimmed !== task.title) {
      updateTask(task.id, { title: trimmed });
    }
  };

  const commitDescription = () => {
    const trimmed = descDraft.trim();
    if (trimmed !== (task.description ?? '')) {
      updateTask(task.id, { description: trimmed });
    }
  };

  const addTag = () => {
    const clean = tagDraft.replace(/,/g, '').trim();
    if (!clean) {
      setTagDraft('');
      return;
    }
    const existing = task.tags ?? [];
    if (!existing.some((t) => t.toLowerCase() === clean.toLowerCase())) {
      updateTask(task.id, { tags: [...existing, clean] });
    }
    setTagDraft('');
  };

  const removeTag = (tagToRemove: string) => {
    const next = (task.tags ?? []).filter((t) => t !== tagToRemove);
    updateTask(task.id, { tags: next });
  };

  const linkActiveEditorFile = () => {
    if (!activeRelativePath) return;
    const cursorLine = useCursorStore.getState().metrics.line;
    updateTask(task.id, {
      linkedFile: activeRelativePath,
      linkedLine: cursorLine > 0 ? cursorLine : undefined,
    });
  };

  const commitLineDraft = () => {
    if (!task.linkedFile) return;
    const trimmed = lineDraft.trim();
    if (!trimmed) {
      updateTask(task.id, { linkedLine: null });
      return;
    }
    const parsed = Number.parseInt(trimmed, 10);
    if (Number.isFinite(parsed) && parsed >= 1) {
      updateTask(task.id, { linkedLine: parsed });
    } else {
      setLineDraft(task.linkedLine ? String(task.linkedLine) : '');
    }
  };

  return (
    <div
      data-testid="task-detail-panel"
      className="flex flex-col flex-1 min-h-0 overflow-hidden"
    >
      {/* Detail Sub-header */}
      <div className="flex items-center justify-between gap-2 px-3 pt-2.5 pb-2 mx-1 border-b border-[var(--md-sys-color-outline-variant)]/60 shrink-0">
        <SpringButton
          tone="ghost"
          onClick={() => {
            commitTitle();
            commitDescription();
            setSelectedTaskId(null);
          }}
          className="px-2.5 h-7 text-[0.885rem] font-medium"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>All Tasks</span>
        </SpringButton>

        <SpringButton
          tone="ghost"
          aria-label="Delete Task"
          onClick={() => deleteTask(task.id)}
          className="px-2.5 h-7 text-[0.85rem] font-medium hover:!text-[var(--md-sys-color-error)]"
        >
          <Trash2 className="w-3.5 h-3.5" />
          <span>Delete</span>
        </SpringButton>
      </div>

      {/* Scrollable Editor Body */}
      <div className="flex-1 overflow-y-auto px-3 py-3 space-y-3.5 text-[0.885rem]">
        {/* Title */}
        <div className="space-y-1">
          <label
            htmlFor="task-detail-title"
            className="block text-[0.79rem] font-semibold uppercase tracking-wider text-[var(--md-sys-color-on-surface-variant)]"
          >
            Title
          </label>
          <input
            id="task-detail-title"
            type="text"
            value={titleDraft}
            onChange={(e) => {
              const v = e.target.value;
              setTitleDraft(v);
              if (v.trim()) updateTask(task.id, { title: v });
            }}
            onBlur={commitTitle}
            className="w-full h-9 px-3 rounded-[var(--md-sys-shape-corner-large)] border border-[var(--md-sys-color-outline-variant)]/70 bg-[var(--md-sys-color-surface-container-low)] text-[0.94rem] font-medium text-[var(--md-sys-color-on-surface)] focus:bg-[var(--md-sys-color-surface)] focus:border-[var(--md-sys-color-primary)] focus:outline-none transition-colors"
          />
        </div>

        {/* Description */}
        <div className="space-y-1">
          <label
            htmlFor="task-detail-description"
            className="block text-[0.79rem] font-semibold uppercase tracking-wider text-[var(--md-sys-color-on-surface-variant)]"
          >
            Notes
          </label>
          <textarea
            id="task-detail-description"
            rows={3}
            placeholder="Implementation notes, context, or links..."
            value={descDraft}
            onChange={(e) => {
              const v = e.target.value;
              setDescDraft(v);
              updateTask(task.id, { description: v });
            }}
            onBlur={commitDescription}
            className="w-full px-3 py-2.5 rounded-[var(--md-sys-shape-corner-large)] border border-[var(--md-sys-color-outline-variant)]/70 bg-[var(--md-sys-color-surface-container-low)] text-[0.885rem] text-[var(--md-sys-color-on-surface)] placeholder:text-[var(--md-sys-color-on-surface-variant)] resize-y focus:bg-[var(--md-sys-color-surface)] focus:border-[var(--md-sys-color-primary)] focus:outline-none transition-colors"
          />
        </div>

        {/* Status */}
        <div className="space-y-1.5">
          <div className="text-[0.79rem] font-semibold uppercase tracking-wider text-[var(--md-sys-color-on-surface-variant)]">
            Status
          </div>
          <SegmentedControl<TaskStatus>
            ariaLabel="Task Status"
            value={task.status}
            onChange={(st) => updateTask(task.id, { status: st })}
            buttonClassName="h-7 px-1.5 text-[0.81rem]"
            options={(['todo', 'inProgress', 'done'] as TaskStatus[]).map((st) => ({
              id: st,
              label: STATUS_META[st].shortLabel,
              icon: <StatusGlyph status={st} />,
            }))}
          />
        </div>

        {/* Priority */}
        <div className="space-y-1.5">
          <div className="text-[0.79rem] font-semibold uppercase tracking-wider text-[var(--md-sys-color-on-surface-variant)]">
            Priority
          </div>
          <SegmentedControl<TaskPriority>
            ariaLabel="Task Priority"
            value={task.priority}
            onChange={(pr) => updateTask(task.id, { priority: pr })}
            buttonClassName="h-7 px-1.5 text-[0.81rem]"
            options={(['low', 'medium', 'high'] as TaskPriority[]).map((pr) => ({
              id: pr,
              label: PRIORITY_META[pr].label,
              icon: <PriorityGlyph priority={pr} />,
            }))}
          />
        </div>

        {/* Due Date */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <label
              htmlFor="task-detail-due-date"
              className="inline-flex items-center gap-1 text-[0.79rem] font-semibold uppercase tracking-wider text-[var(--md-sys-color-on-surface-variant)]"
            >
              <Calendar className="w-3.5 h-3.5" />
              <span>Due Date</span>
            </label>
            {overdue && (
              <span className="text-[0.78rem] font-semibold text-[var(--md-sys-color-error)]">
                Overdue
              </span>
            )}
          </div>
          <div className="flex items-center gap-1.5">
            <input
              id="task-detail-due-date"
              type="date"
              value={task.dueDate ?? ''}
              onChange={(e) =>
                updateTask(task.id, { dueDate: e.target.value ? e.target.value : null })
              }
              className="flex-1 h-8 px-3 rounded-full border border-[var(--md-sys-color-outline-variant)]/70 bg-[var(--md-sys-color-surface-container-low)] text-[0.85rem] text-[var(--md-sys-color-on-surface)] focus:bg-[var(--md-sys-color-surface)] focus:border-[var(--md-sys-color-primary)] focus:outline-none"
            />
            {task.dueDate && (
              <button
                type="button"
                aria-label="Clear Due Date"
                onClick={() => updateTask(task.id, { dueDate: null })}
                className="m3-morph-pill px-2.5 h-8 text-[0.81rem] font-medium text-[var(--md-sys-color-on-surface-variant)] hover:bg-[var(--md-sys-state-hover)] cursor-pointer"
              >
                Clear
              </button>
            )}
          </div>
        </div>

        {/* Tags */}
        <div className="space-y-1.5">
          <label
            htmlFor="task-detail-tag-input"
            className="inline-flex items-center gap-1 text-[0.79rem] font-semibold uppercase tracking-wider text-[var(--md-sys-color-on-surface-variant)]"
          >
            <Tag className="w-3.5 h-3.5" />
            <span>Tags</span>
          </label>
          <Collapse open={Boolean(task.tags && task.tags.length > 0)}>
            <div className="flex flex-wrap gap-1.5">
              <AnimatePresence initial={false}>
                {(task.tags ?? []).map((tag) => (
                  <m.span
                    key={tag}
                    layout={isOff ? false : 'position'}
                    initial={isFull ? { opacity: 0, scale: 0.72 } : false}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={isFull ? { opacity: 0, scale: 0.72 } : { opacity: 0 }}
                    transition={transitions.bounce}
                    className="inline-flex items-center gap-1 pl-2 pr-1 h-6 rounded-full bg-[var(--md-sys-color-surface-container-high)] border border-[var(--md-sys-color-outline-variant)] text-[0.81rem] text-[var(--md-sys-color-on-surface)]"
                  >
                    <span>{tag}</span>
                    <button
                      type="button"
                      aria-label={`Remove tag ${tag}`}
                      onClick={() => removeTag(tag)}
                      className="inline-flex items-center justify-center w-4 h-4 rounded-full hover:bg-[var(--md-sys-state-hover)] cursor-pointer"
                    >
                      <X className="w-2.5 h-2.5" />
                    </button>
                  </m.span>
                ))}
              </AnimatePresence>
            </div>
          </Collapse>
          <div className="flex items-center gap-1.5">
            <input
              id="task-detail-tag-input"
              type="text"
              placeholder="Add tag..."
              value={tagDraft}
              onChange={(e) => setTagDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ',') {
                  e.preventDefault();
                  addTag();
                }
              }}
              className="flex-1 h-8 px-3 rounded-full border border-[var(--md-sys-color-outline-variant)]/70 bg-[var(--md-sys-color-surface-container-low)] text-[0.85rem] text-[var(--md-sys-color-on-surface)] placeholder:text-[var(--md-sys-color-on-surface-variant)] focus:bg-[var(--md-sys-color-surface)] focus:border-[var(--md-sys-color-primary)] focus:outline-none"
            />
            <button
              type="button"
              onClick={addTag}
              className="m3-morph-pill px-2.5 h-8 text-[0.81rem] font-medium border border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface-container-low)] hover:bg-[var(--md-sys-state-hover)] cursor-pointer"
            >
              Add Tag
            </button>
          </div>
        </div>

        {/* Linked File */}
        <div className="space-y-2 pt-1 border-t border-[var(--md-sys-color-outline-variant)]">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1 text-[0.79rem] font-semibold uppercase tracking-wider text-[var(--md-sys-color-on-surface-variant)]">
              <FileCode2 className="w-3.5 h-3.5" />
              <span>Linked File</span>
            </span>
            {activeRelativePath && (
              <button
                type="button"
                onClick={linkActiveEditorFile}
                className="text-[0.81rem] font-medium text-[var(--md-sys-color-primary)] hover:underline cursor-pointer"
              >
                Link Active File
              </button>
            )}
          </div>

          <Collapse open={Boolean(task.linkedFile)}>
            {task.linkedFile && (
              <div className="flex items-center justify-between gap-2 p-2.5 rounded-[var(--md-sys-shape-corner-large)] bg-[var(--md-sys-color-surface-container-low)] border border-[var(--md-sys-color-outline-variant)]/70">
                <button
                  type="button"
                  onClick={() => void openLinkedFile(task)}
                  className="inline-flex items-center gap-1.5 min-w-0 font-mono text-[0.81rem] text-[var(--md-sys-color-on-surface)] hover:text-[var(--md-sys-color-primary)] cursor-pointer text-left"
                >
                  <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">
                    {task.linkedFile}
                    {task.linkedLine ? `:${task.linkedLine}` : ''}
                  </span>
                </button>
                <button
                  type="button"
                  aria-label="Unlink File"
                  onClick={() => updateTask(task.id, { linkedFile: null, linkedLine: null })}
                  className="inline-flex items-center justify-center w-6 h-6 rounded-full text-[var(--md-sys-color-on-surface-variant)] hover:bg-[var(--md-sys-state-hover)] cursor-pointer shrink-0"
                >
                  <Unlink className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </Collapse>

          <div className="grid grid-cols-[1fr_4.75rem] gap-1.5">
            <select
              aria-label="Linked project file"
              value={task.linkedFile ?? ''}
              onChange={(e) => {
                const val = e.target.value;
                updateTask(task.id, {
                  linkedFile: val ? val : null,
                  linkedLine: val ? task.linkedLine ?? null : null,
                });
              }}
              className="min-w-0 h-8 px-2.5 rounded-full border border-[var(--md-sys-color-outline-variant)]/70 bg-[var(--md-sys-color-surface-container-low)] text-[0.83rem] text-[var(--md-sys-color-on-surface)] focus:border-[var(--md-sys-color-primary)] focus:outline-none"
            >
              <option value="">No file linked</option>
              {task.linkedFile &&
                !workspaceFiles.some((f) => f.relativePath === task.linkedFile) && (
                  <option value={task.linkedFile}>{task.linkedFile}</option>
                )}
              {workspaceFiles.map((f) => (
                <option key={f.path} value={f.relativePath}>
                  {f.relativePath}
                </option>
              ))}
            </select>

            <input
              type="number"
              min={1}
              aria-label="Linked line number"
              placeholder="Line"
              disabled={!task.linkedFile}
              value={lineDraft}
              onChange={(e) => setLineDraft(e.target.value)}
              onBlur={commitLineDraft}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  commitLineDraft();
                }
              }}
              className="h-8 px-2.5 rounded-full border border-[var(--md-sys-color-outline-variant)]/70 bg-[var(--md-sys-color-surface-container-low)] text-[0.83rem] tabular-nums text-[var(--md-sys-color-on-surface)] disabled:opacity-50 focus:border-[var(--md-sys-color-primary)] focus:outline-none"
            />
          </div>
        </div>
      </div>
    </div>
  );
}
