import { platform } from '@/services/platform';
import {
  parseTasksDocument,
  sanitizeRelativeLinkedFile,
  serializeTasksDocument,
  type ParseTasksResult,
  type ProjectTask,
} from '@/tasks/schema';

export const TASKS_DIR_NAME = '.matter';
export const TASKS_FILE_NAME = 'tasks.json';
const SELF_WRITE_SUPPRESS_MS = 2000;

const recentSelfWrites = new Map<string, number>();

function normalizePathKey(p: string): string {
  return p.replace(/\\/g, '/').replace(/\/+$/, '');
}

export function getTasksFilePath(workspaceRoot: string): string {
  const sep = workspaceRoot.includes('\\') && !workspaceRoot.includes('/') ? '\\' : '/';
  const cleanRoot = workspaceRoot.replace(/[/\\]+$/, '');
  return `${cleanRoot}${sep}${TASKS_DIR_NAME}${sep}${TASKS_FILE_NAME}`;
}

export function resolveLinkedFileAbsolute(workspaceRoot: string, relativePath: string): string | null {
  const safeRel = sanitizeRelativeLinkedFile(relativePath);
  if (!safeRel) return null;
  const sep = workspaceRoot.includes('\\') && !workspaceRoot.includes('/') ? '\\' : '/';
  const cleanRoot = workspaceRoot.replace(/[/\\]+$/, '');
  const relWithSep = sep === '\\' ? safeRel.replace(/\//g, '\\') : safeRel;
  return `${cleanRoot}${sep}${relWithSep}`;
}

export function toWorkspaceRelativePath(workspaceRoot: string, absolutePath: string): string | null {
  const normRoot = normalizePathKey(workspaceRoot);
  const normFile = normalizePathKey(absolutePath);
  if (!normRoot || !normFile.startsWith(`${normRoot}/`)) return null;
  const rel = normFile.slice(normRoot.length + 1);
  return sanitizeRelativeLinkedFile(rel) ?? null;
}

export function isReadOnlyError(message: string): boolean {
  const lower = message.toLowerCase();
  return (
    lower.includes('eacces') ||
    lower.includes('eperm') ||
    lower.includes('read-only') ||
    lower.includes('readonly') ||
    lower.includes('permission denied') ||
    lower.includes('access is denied') ||
    lower.includes('os error 5')
  );
}

export function recordTaskSelfWrite(tasksFilePath: string): void {
  recentSelfWrites.set(normalizePathKey(tasksFilePath), Date.now());
}

export function isRecentTaskSelfWrite(tasksFilePath: string): boolean {
  const key = normalizePathKey(tasksFilePath);
  const ts = recentSelfWrites.get(key);
  if (!ts) return false;
  if (Date.now() - ts <= SELF_WRITE_SUPPRESS_MS) {
    return true;
  }
  recentSelfWrites.delete(key);
  return false;
}

export interface LoadWorkspaceTasksResult extends ParseTasksResult {
  tasksFilePath: string;
  exists: boolean;
  mtimeMs: number;
}

export async function loadWorkspaceTasks(workspaceRoot: string): Promise<LoadWorkspaceTasksResult> {
  const tasksFilePath = getTasksFilePath(workspaceRoot);
  const stat = await platform.statFile(tasksFilePath);
  if (!stat.exists) {
    return {
      tasksFilePath,
      exists: false,
      mtimeMs: 0,
      tasks: [],
      migratedFromVersion: null,
      warnings: [],
      corruptError: null,
    };
  }

  const read = await platform.readTextFile(tasksFilePath);
  if (read.isBinary) {
    return {
      tasksFilePath,
      exists: true,
      mtimeMs: read.mtimeMs,
      tasks: [],
      migratedFromVersion: null,
      warnings: [],
      corruptError: 'Cannot parse binary content in .matter/tasks.json.',
    };
  }

  const parsed = parseTasksDocument(read.content);
  return {
    tasksFilePath,
    exists: true,
    mtimeMs: read.mtimeMs,
    ...parsed,
  };
}

export async function saveWorkspaceTasks(
  workspaceRoot: string,
  tasks: ProjectTask[],
  options?: { expectedMtimeMs?: number; force?: boolean },
): Promise<{ tasksFilePath: string; mtimeMs: number }> {
  const tasksFilePath = getTasksFilePath(workspaceRoot);
  const serialized = serializeTasksDocument(tasks);
  recordTaskSelfWrite(tasksFilePath);
  const res = await platform.writeTextFile(
    tasksFilePath,
    serialized,
    'LF',
    options?.expectedMtimeMs && options.expectedMtimeMs > 0 ? options.expectedMtimeMs : undefined,
    options?.force ?? false,
  );
  recordTaskSelfWrite(tasksFilePath);
  return {
    tasksFilePath: res.path,
    mtimeMs: res.mtimeMs,
  };
}
