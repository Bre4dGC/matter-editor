import { create } from 'zustand';

import { platform } from '@/services/platform';
import { useUiStore } from '@/store/useUiStore';
import {
  createTaskId,
  sanitizeDueDate,
  sanitizeRelativeLinkedFile,
  sanitizeTags,
  type ProjectTask,
  type TaskPriority,
  type TaskStatus,
} from '@/tasks/schema';
import {
  getTasksFilePath,
  isReadOnlyError,
  loadWorkspaceTasks,
  resolveLinkedFileAbsolute,
  saveWorkspaceTasks,
} from '@/tasks/taskPersistence';

export type TaskSortBy = 'default' | 'priority' | 'dueDate' | 'updated';

export interface CreateTaskInput {
  title: string;
  description?: string;
  status?: TaskStatus;
  priority?: TaskPriority;
  tags?: string[];
  dueDate?: string;
  linkedFile?: string;
  linkedLine?: number;
}

export interface UpdateTaskPatch {
  title?: string;
  description?: string;
  status?: TaskStatus;
  priority?: TaskPriority;
  tags?: string[];
  dueDate?: string | null;
  linkedFile?: string | null;
  linkedLine?: number | null;
}

interface TaskStoreState {
  workspaceRoot: string | null;
  loadGeneration: number;
  loading: boolean;
  tasks: ProjectTask[];
  selectedTaskId: string | null;

  diskMtimeMs: number;
  fileExists: boolean;
  dirty: boolean;
  saving: boolean;
  readOnly: boolean;
  saveError: string | null;
  conflictDetected: boolean;
  corruptError: string | null;
  migrationNotice: string | null;
  lastDeleted: { task: ProjectTask; index: number } | null;

  searchQuery: string;
  statusFilter: 'all' | TaskStatus;
  priorityFilter: 'all' | TaskPriority;
  tagFilter: string | null;
  sortBy: TaskSortBy;

  loadForWorkspace: (rootPath: string | null) => Promise<void>;
  handleExternalFileChange: () => Promise<void>;
  flushPendingSave: () => Promise<boolean>;
  saveNow: (options?: { force?: boolean }) => Promise<boolean>;

  createTask: (input: CreateTaskInput) => ProjectTask | null;
  updateTask: (id: string, patch: UpdateTaskPatch) => void;
  cycleTaskStatus: (id: string) => void;
  deleteTask: (id: string) => void;
  undoDelete: () => void;
  dismissUndo: () => void;

  setSelectedTaskId: (id: string | null) => void;
  setSearchQuery: (query: string) => void;
  setStatusFilter: (filter: 'all' | TaskStatus) => void;
  setPriorityFilter: (filter: 'all' | TaskPriority) => void;
  setTagFilter: (tag: string | null) => void;
  setSortBy: (sort: TaskSortBy) => void;
  clearFilters: () => void;
  dismissMigrationNotice: () => void;
  startFreshAfterCorrupt: () => Promise<void>;
  openTasksFileInEditor: () => Promise<void>;
  openLinkedFile: (task: ProjectTask) => Promise<void>;
  resetForTests: () => void;
}

const SAVE_DEBOUNCE_MS = 450;
let saveDebounceTimer: ReturnType<typeof setTimeout> | null = null;
let scheduledSaveRoot: string | null = null;

function clearScheduledSave(): void {
  if (saveDebounceTimer) {
    clearTimeout(saveDebounceTimer);
    saveDebounceTimer = null;
  }
  scheduledSaveRoot = null;
}

function scheduleDebouncedSave(rootPath: string | null, trigger: () => Promise<boolean>): void {
  clearScheduledSave();
  if (!rootPath) return;
  scheduledSaveRoot = rootPath;
  saveDebounceTimer = setTimeout(() => {
    const targetRoot = scheduledSaveRoot;
    saveDebounceTimer = null;
    scheduledSaveRoot = null;
    if (targetRoot) {
      void trigger();
    }
  }, SAVE_DEBOUNCE_MS);
}

const NEXT_STATUS: Record<TaskStatus, TaskStatus> = {
  todo: 'inProgress',
  inProgress: 'done',
  done: 'todo',
};

export const useTaskStore = create<TaskStoreState>((set, get) => ({
  workspaceRoot: null,
  loadGeneration: 0,
  loading: false,
  tasks: [],
  selectedTaskId: null,

  diskMtimeMs: 0,
  fileExists: false,
  dirty: false,
  saving: false,
  readOnly: false,
  saveError: null,
  conflictDetected: false,
  corruptError: null,
  migrationNotice: null,
  lastDeleted: null,

  searchQuery: '',
  statusFilter: 'all',
  priorityFilter: 'all',
  tagFilter: null,
  sortBy: 'default',

  async loadForWorkspace(rootPath) {
    const prevRoot = get().workspaceRoot;
    if (prevRoot && prevRoot !== rootPath && get().dirty) {
      await get().flushPendingSave();
    } else if (prevRoot !== rootPath) {
      clearScheduledSave();
    }

    const gen = get().loadGeneration + 1;
    set({
      workspaceRoot: rootPath,
      loadGeneration: gen,
      loading: Boolean(rootPath),
      selectedTaskId: null,
      lastDeleted: null,
      saveError: null,
      conflictDetected: false,
      readOnly: false,
      corruptError: null,
      migrationNotice: null,
      tagFilter: null,
    });

    if (!rootPath) {
      set({
        loading: false,
        tasks: [],
        diskMtimeMs: 0,
        fileExists: false,
        dirty: false,
      });
      return;
    }

    try {
      const result = await loadWorkspaceTasks(rootPath);
      if (get().loadGeneration !== gen || get().workspaceRoot !== rootPath) return;

      const notice =
        result.migratedFromVersion !== null
          ? `Loaded legacy tasks (v${result.migratedFromVersion}); save or edit to update to v1 format.`
          : result.warnings[0] ?? null;

      set({
        loading: false,
        tasks: result.tasks,
        diskMtimeMs: result.mtimeMs,
        fileExists: result.exists,
        dirty: result.migratedFromVersion !== null,
        corruptError: result.corruptError,
        migrationNotice: notice,
      });
    } catch (err) {
      if (get().loadGeneration !== gen || get().workspaceRoot !== rootPath) return;
      const msg = err instanceof Error ? err.message : String(err);
      set({
        loading: false,
        tasks: [],
        diskMtimeMs: 0,
        fileExists: false,
        dirty: false,
        saveError: `Could not read .matter/tasks.json: ${msg}`,
      });
    }
  },

  async handleExternalFileChange() {
    const root = get().workspaceRoot;
    if (!root) return;
    if (get().dirty) {
      set({ conflictDetected: true });
      return;
    }
    await get().loadForWorkspace(root);
  },

  async flushPendingSave() {
    clearScheduledSave();
    const s = get();
    if (!s.workspaceRoot || !s.dirty || s.corruptError) return true;
    return get().saveNow();
  },

  async saveNow(options) {
    clearScheduledSave();
    const s = get();
    const root = s.workspaceRoot;
    if (!root) return false;
    if (s.corruptError && !options?.force) return false;

    set({ saving: true, saveError: null });
    try {
      const saved = await saveWorkspaceTasks(root, get().tasks, {
        expectedMtimeMs: s.fileExists ? s.diskMtimeMs : undefined,
        force: options?.force ?? false,
      });
      // Confirm workspace did not switch while save was in flight
      if (get().workspaceRoot !== root) return false;
      set({
        saving: false,
        dirty: false,
        fileExists: true,
        diskMtimeMs: saved.mtimeMs,
        readOnly: false,
        saveError: null,
        conflictDetected: false,
        corruptError: null,
      });
      return true;
    } catch (err) {
      if (get().workspaceRoot !== root) return false;
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.startsWith('CONFLICT:')) {
        set({
          saving: false,
          conflictDetected: true,
          saveError: 'Tasks file was modified on disk externally.',
        });
        return false;
      }
      if (isReadOnlyError(msg)) {
        set({
          saving: false,
          readOnly: true,
          saveError: 'Workspace is read-only; task changes cannot be written to disk.',
        });
        useUiStore.getState().pushToast({
          title: 'Tasks are read-only',
          description: 'Changes remain in memory only because .matter/tasks.json could not be written.',
          variant: 'error',
        });
        return false;
      }
      set({
        saving: false,
        saveError: `Failed to save tasks: ${msg}`,
      });
      useUiStore.getState().pushToast({
        title: 'Task save failed',
        description: msg,
        variant: 'error',
      });
      return false;
    }
  },

  createTask(input) {
    const title = input.title.trim();
    if (!title) return null;
    const now = new Date().toISOString();
    const tags = sanitizeTags(input.tags);
    const dueDate = sanitizeDueDate(input.dueDate);
    const linkedFile = sanitizeRelativeLinkedFile(input.linkedFile);
    const linkedLine =
      linkedFile && input.linkedLine && input.linkedLine >= 1
        ? Math.floor(input.linkedLine)
        : undefined;

    const newTask: ProjectTask = {
      id: createTaskId(),
      title,
      ...(input.description?.trim() ? { description: input.description.trim() } : {}),
      status: input.status ?? 'todo',
      priority: input.priority ?? 'medium',
      ...(tags ? { tags } : {}),
      ...(dueDate ? { dueDate } : {}),
      ...(linkedFile ? { linkedFile } : {}),
      ...(linkedLine !== undefined ? { linkedLine } : {}),
      createdAt: now,
      updatedAt: now,
    };

    const root = get().workspaceRoot;
    set((state) => ({
      tasks: [newTask, ...state.tasks],
      dirty: true,
      lastDeleted: null,
      saveError: state.readOnly ? state.saveError : null,
    }));
    scheduleDebouncedSave(root, () => get().saveNow());
    return newTask;
  },

  updateTask(id, patch) {
    const existing = get().tasks.find((t) => t.id === id);
    if (!existing) return;

    const now = new Date().toISOString();
    const nextTitle =
      patch.title !== undefined ? patch.title.trim() || existing.title : existing.title;
    const nextDescription =
      patch.description !== undefined
        ? patch.description.trim() || undefined
        : existing.description;
    const nextTags =
      patch.tags !== undefined ? sanitizeTags(patch.tags) : existing.tags;
    const nextDueDate =
      patch.dueDate === null
        ? undefined
        : patch.dueDate !== undefined
          ? sanitizeDueDate(patch.dueDate)
          : existing.dueDate;
    const nextLinkedFile =
      patch.linkedFile === null
        ? undefined
        : patch.linkedFile !== undefined
          ? sanitizeRelativeLinkedFile(patch.linkedFile)
          : existing.linkedFile;
    const nextLinkedLine =
      !nextLinkedFile || patch.linkedLine === null
        ? undefined
        : patch.linkedLine !== undefined
          ? patch.linkedLine >= 1
            ? Math.floor(patch.linkedLine)
            : undefined
          : existing.linkedLine;

    const updated: ProjectTask = {
      id: existing.id,
      title: nextTitle,
      ...(nextDescription ? { description: nextDescription } : {}),
      status: patch.status ?? existing.status,
      priority: patch.priority ?? existing.priority,
      ...(nextTags ? { tags: nextTags } : {}),
      ...(nextDueDate ? { dueDate: nextDueDate } : {}),
      ...(nextLinkedFile ? { linkedFile: nextLinkedFile } : {}),
      ...(nextLinkedLine !== undefined ? { linkedLine: nextLinkedLine } : {}),
      createdAt: existing.createdAt,
      updatedAt: now,
    };

    const root = get().workspaceRoot;
    set((state) => ({
      tasks: state.tasks.map((t) => (t.id === id ? updated : t)),
      dirty: true,
    }));
    scheduleDebouncedSave(root, () => get().saveNow());
  },

  cycleTaskStatus(id) {
    const task = get().tasks.find((t) => t.id === id);
    if (!task) return;
    get().updateTask(id, { status: NEXT_STATUS[task.status] });
  },

  deleteTask(id) {
    const tasks = get().tasks;
    const idx = tasks.findIndex((t) => t.id === id);
    if (idx < 0) return;
    const removed = tasks[idx]!;
    const root = get().workspaceRoot;

    set((state) => ({
      tasks: state.tasks.filter((t) => t.id !== id),
      selectedTaskId: state.selectedTaskId === id ? null : state.selectedTaskId,
      lastDeleted: { task: removed, index: idx },
      dirty: true,
    }));
    scheduleDebouncedSave(root, () => get().saveNow());
  },

  undoDelete() {
    const del = get().lastDeleted;
    if (!del) return;
    const root = get().workspaceRoot;
    set((state) => {
      if (state.tasks.some((t) => t.id === del.task.id)) {
        return { lastDeleted: null };
      }
      const next = [...state.tasks];
      next.splice(Math.min(del.index, next.length), 0, del.task);
      return {
        tasks: next,
        lastDeleted: null,
        dirty: true,
      };
    });
    scheduleDebouncedSave(root, () => get().saveNow());
  },

  dismissUndo() {
    set({ lastDeleted: null });
  },

  setSelectedTaskId(id) {
    set({ selectedTaskId: id });
  },

  setSearchQuery(query) {
    set({ searchQuery: query });
  },

  setStatusFilter(filter) {
    set({ statusFilter: filter });
  },

  setPriorityFilter(filter) {
    set({ priorityFilter: filter });
  },

  setTagFilter(tag) {
    set({ tagFilter: tag });
  },

  setSortBy(sort) {
    set({ sortBy: sort });
  },

  clearFilters() {
    set({
      searchQuery: '',
      statusFilter: 'all',
      priorityFilter: 'all',
      tagFilter: null,
      sortBy: 'default',
    });
  },

  dismissMigrationNotice() {
    set({ migrationNotice: null });
  },

  async startFreshAfterCorrupt() {
    set({
      tasks: [],
      corruptError: null,
      dirty: true,
      saveError: null,
      conflictDetected: false,
      selectedTaskId: null,
    });
    await get().saveNow({ force: true });
  },

  async openTasksFileInEditor() {
    const root = get().workspaceRoot;
    if (!root) return;
    const tasksPath = getTasksFilePath(root);
    const stat = await platform.statFile(tasksPath);
    if (!stat.exists) return;
    const { editorController } = await import('@/editor/editorController');
    await editorController.openFilePath(tasksPath);
  },

  async openLinkedFile(task) {
    const root = get().workspaceRoot;
    if (!root || !task.linkedFile) return;
    const absPath = resolveLinkedFileAbsolute(root, task.linkedFile);
    if (!absPath) {
      useUiStore.getState().pushToast({
        title: 'Invalid linked path',
        description: task.linkedFile,
        variant: 'error',
      });
      return;
    }
    try {
      const stat = await platform.statFile(absPath);
      if (!stat.exists || stat.isDir) {
        useUiStore.getState().pushToast({
          title: 'Linked file not found',
          description: task.linkedFile,
          variant: 'error',
        });
        return;
      }
      const { editorController } = await import('@/editor/editorController');
      await editorController.openFilePath(absPath, {
        line: task.linkedLine,
      });
    } catch (err) {
      useUiStore.getState().pushToast({
        title: 'Unable to open linked file',
        description: err instanceof Error ? err.message : String(err),
        variant: 'error',
      });
    }
  },

  resetForTests() {
    clearScheduledSave();
    set({
      workspaceRoot: null,
      loadGeneration: 0,
      loading: false,
      tasks: [],
      selectedTaskId: null,
      diskMtimeMs: 0,
      fileExists: false,
      dirty: false,
      saving: false,
      readOnly: false,
      saveError: null,
      conflictDetected: false,
      corruptError: null,
      migrationNotice: null,
      lastDeleted: null,
      searchQuery: '',
      statusFilter: 'all',
      priorityFilter: 'all',
      tagFilter: null,
      sortBy: 'default',
    });
  },
}));
