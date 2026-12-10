import type { TaskPriority, TaskStatus } from '@/tasks/schema';
import type { ProjectTask } from '@/tasks/schema';
import type { TaskSortBy } from '@/store/useTaskStore';

export const STATUS_META: Record<
  TaskStatus,
  { label: string; shortLabel: string; groupLabel: string; nextActionLabel: string }
> = {
  inProgress: {
    label: 'In Progress',
    shortLabel: 'Active',
    groupLabel: 'In Progress',
    nextActionLabel: 'done',
  },
  todo: {
    label: 'To Do',
    shortLabel: 'To Do',
    groupLabel: 'To Do',
    nextActionLabel: 'in progress',
  },
  done: {
    label: 'Done',
    shortLabel: 'Done',
    groupLabel: 'Completed',
    nextActionLabel: 'to do',
  },
};

export const PRIORITY_META: Record<
  TaskPriority,
  { label: string; shortLabel: string; weight: number }
> = {
  high: { label: 'High', shortLabel: 'High', weight: 3 },
  medium: { label: 'Medium', shortLabel: 'Med', weight: 2 },
  low: { label: 'Low', shortLabel: 'Low', weight: 1 },
};

export const NEXT_PRIORITY: Record<TaskPriority, TaskPriority> = {
  medium: 'high',
  high: 'low',
  low: 'medium',
};

export function isTaskOverdue(task: ProjectTask, todayYmd?: string): boolean {
  if (!task.dueDate || task.status === 'done') return false;
  const today = todayYmd ?? new Date().toISOString().slice(0, 10);
  return task.dueDate < today;
}

export interface TaskFilterCriteria {
  searchQuery: string;
  statusFilter: 'all' | TaskStatus;
  priorityFilter: 'all' | TaskPriority;
  tagFilter: string | null;
  sortBy: TaskSortBy;
}

export function filterAndSortTasks(
  tasks: ProjectTask[],
  criteria: TaskFilterCriteria,
): ProjectTask[] {
  const q = criteria.searchQuery.trim().toLowerCase();

  const filtered = tasks.filter((task) => {
    if (criteria.statusFilter !== 'all' && task.status !== criteria.statusFilter) {
      return false;
    }
    if (criteria.priorityFilter !== 'all' && task.priority !== criteria.priorityFilter) {
      return false;
    }
    if (criteria.tagFilter) {
      const targetTag = criteria.tagFilter.toLowerCase();
      if (!task.tags?.some((tag) => tag.toLowerCase() === targetTag)) {
        return false;
      }
    }
    if (q) {
      const hay = [
        task.title,
        task.description ?? '',
        task.linkedFile ?? '',
        ...(task.tags ?? []),
      ]
        .join(' ')
        .toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  if (criteria.sortBy === 'default') {
    return filtered;
  }

  return [...filtered].sort((a, b) => {
    if (criteria.sortBy === 'priority') {
      const diff = PRIORITY_META[b.priority].weight - PRIORITY_META[a.priority].weight;
      if (diff !== 0) return diff;
    } else if (criteria.sortBy === 'dueDate') {
      if (a.dueDate && b.dueDate) {
        const cmp = a.dueDate.localeCompare(b.dueDate);
        if (cmp !== 0) return cmp;
      } else if (a.dueDate) {
        return -1;
      } else if (b.dueDate) {
        return 1;
      }
    }
    return b.updatedAt.localeCompare(a.updatedAt);
  });
}

export function collectAllTaskTags(tasks: ProjectTask[]): string[] {
  const seen = new Map<string, string>();
  for (const task of tasks) {
    for (const tag of task.tags ?? []) {
      const key = tag.toLowerCase();
      if (!seen.has(key)) seen.set(key, tag);
    }
  }
  return Array.from(seen.values()).sort((a, b) => a.localeCompare(b));
}
