export const CURRENT_TASKS_SCHEMA_VERSION = 1;

export type TaskStatus = 'todo' | 'inProgress' | 'done';
export type TaskPriority = 'low' | 'medium' | 'high';

export interface ProjectTask {
  id: string;
  title: string;
  description?: string;
  status: TaskStatus;
  priority: TaskPriority;
  tags?: string[];
  dueDate?: string;
  linkedFile?: string;
  linkedLine?: number;
  createdAt: string;
  updatedAt: string;
}

export interface TasksDocumentV1 {
  schemaVersion: 1;
  tasks: ProjectTask[];
}

export interface ParseTasksResult {
  tasks: ProjectTask[];
  migratedFromVersion: number | null;
  warnings: string[];
  corruptError: string | null;
}

export function createTaskId(): string {
  const ts = Date.now().toString(36);
  const rand = Math.random().toString(36).slice(2, 8);
  return `task-${ts}-${rand}`;
}

export function sanitizeRelativeLinkedFile(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  let cleaned = raw.trim().replace(/\\/g, '/');
  cleaned = cleaned.replace(/^\.\/+/, '').replace(/^\/+/, '');
  if (!cleaned) return undefined;
  if (/^[a-zA-Z]:/.test(cleaned)) return undefined;
  if (/[\r\n\0]/.test(cleaned)) return undefined;
  const parts = cleaned.split('/').filter(Boolean);
  if (parts.length === 0) return undefined;
  if (parts.some((seg) => seg === '..' || seg === '.')) return undefined;
  return parts.join('/');
}

export function sanitizeDueDate(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return undefined;
  const parsed = new Date(`${trimmed}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return undefined;
  return parsed.toISOString().slice(0, 10) === trimmed ? trimmed : undefined;
}

export function sanitizeTags(raw: unknown): string[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const seen = new Set<string>();
  const tags: string[] = [];
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const tag = item.trim().slice(0, 32);
    if (!tag) continue;
    const key = tag.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    tags.push(tag);
    if (tags.length >= 12) break;
  }
  return tags.length > 0 ? tags : undefined;
}

function normalizeStatus(raw: unknown, completedFlag?: unknown): TaskStatus {
  if (raw === 'todo' || raw === 'inProgress' || raw === 'done') return raw;
  if (typeof raw === 'string') {
    const lower = raw.trim().toLowerCase();
    if (lower === 'in_progress' || lower === 'in-progress' || lower === 'doing' || lower === 'active') {
      return 'inProgress';
    }
    if (lower === 'done' || lower === 'completed' || lower === 'complete' || lower === 'closed') {
      return 'done';
    }
    if (lower === 'todo' || lower === 'open' || lower === 'backlog') {
      return 'todo';
    }
  }
  if (completedFlag === true) return 'done';
  return 'todo';
}

function normalizePriority(raw: unknown): TaskPriority {
  if (raw === 'low' || raw === 'medium' || raw === 'high') return raw;
  if (typeof raw === 'string') {
    const lower = raw.trim().toLowerCase();
    if (lower === 'low') return 'low';
    if (lower === 'normal' || lower === 'med' || lower === 'medium') return 'medium';
    if (lower === 'high' || lower === 'urgent') return 'high';
  }
  return 'medium';
}

function normalizeIsoTimestamp(raw: unknown, fallbackIso: string): string {
  if (typeof raw === 'string') {
    const t = raw.trim();
    if (t && !Number.isNaN(Date.parse(t))) {
      return new Date(t).toISOString();
    }
  }
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) {
    return new Date(raw).toISOString();
  }
  return fallbackIso;
}

function normalizeTaskRecord(
  entry: unknown,
  idx: number,
  seenIds: Set<string>,
  warnings: string[],
  nowIso: string,
): ProjectTask | null {
  if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
    warnings.push(`Skipped invalid task entry at index ${idx}.`);
    return null;
  }

  const obj = entry as Record<string, unknown>;
  const rawTitle = typeof obj.title === 'string' ? obj.title.trim() : '';
  if (!rawTitle) {
    warnings.push(`Skipped task at index ${idx} with missing title.`);
    return null;
  }

  let id =
    typeof obj.id === 'string' && obj.id.trim().length > 0
      ? obj.id.trim().slice(0, 80)
      : createTaskId();
  while (seenIds.has(id)) {
    id = createTaskId();
  }
  seenIds.add(id);

  const rawDesc =
    typeof obj.description === 'string'
      ? obj.description
      : typeof obj.notes === 'string'
        ? obj.notes
        : undefined;
  const description = rawDesc && rawDesc.trim().length > 0 ? rawDesc : undefined;

  let linkedFile: string | undefined;
  let linkedLine: number | undefined;
  if (obj.linkedFile && typeof obj.linkedFile === 'object' && !Array.isArray(obj.linkedFile)) {
    const legacyLink = obj.linkedFile as Record<string, unknown>;
    linkedFile = sanitizeRelativeLinkedFile(legacyLink.relativePath ?? legacyLink.path);
    if (typeof legacyLink.line === 'number' && Number.isFinite(legacyLink.line) && legacyLink.line >= 1) {
      linkedLine = Math.floor(legacyLink.line);
    }
  } else {
    linkedFile = sanitizeRelativeLinkedFile(obj.linkedFile);
  }

  if (
    linkedLine === undefined &&
    typeof obj.linkedLine === 'number' &&
    Number.isFinite(obj.linkedLine) &&
    obj.linkedLine >= 1
  ) {
    linkedLine = Math.floor(obj.linkedLine);
  }
  if (!linkedFile) {
    linkedLine = undefined;
  }

  const tags = sanitizeTags(obj.tags);
  const dueDate = sanitizeDueDate(obj.dueDate);
  const createdAt = normalizeIsoTimestamp(obj.createdAt, nowIso);
  const updatedAt = normalizeIsoTimestamp(obj.updatedAt, createdAt);

  return {
    id,
    title: rawTitle,
    ...(description ? { description } : {}),
    status: normalizeStatus(obj.status, obj.completed),
    priority: normalizePriority(obj.priority),
    ...(tags ? { tags } : {}),
    ...(dueDate ? { dueDate } : {}),
    ...(linkedFile ? { linkedFile } : {}),
    ...(linkedLine !== undefined ? { linkedLine } : {}),
    createdAt,
    updatedAt,
  };
}

export function parseTasksDocument(rawText: string): ParseTasksResult {
  const trimmed = rawText.trim();
  if (!trimmed) {
    return {
      tasks: [],
      migratedFromVersion: null,
      warnings: [],
      corruptError: null,
    };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err);
    return {
      tasks: [],
      migratedFromVersion: null,
      warnings: [],
      corruptError: `Invalid JSON in .matter/tasks.json: ${detail}`,
    };
  }

  const warnings: string[] = [];
  let migratedFromVersion: number | null = null;
  let rawList: unknown;

  if (Array.isArray(parsed)) {
    migratedFromVersion = 0;
    rawList = parsed;
  } else if (parsed && typeof parsed === 'object') {
    const doc = parsed as Record<string, unknown>;
    const ver =
      typeof doc.schemaVersion === 'number' && Number.isFinite(doc.schemaVersion)
        ? doc.schemaVersion
        : typeof doc.version === 'number' && Number.isFinite(doc.version)
          ? doc.version
          : 0;

    if (ver > CURRENT_TASKS_SCHEMA_VERSION) {
      warnings.push(
        `Loaded tasks file with newer schemaVersion ${ver}; attempting safe forward-compatible read.`,
      );
    } else if (ver < CURRENT_TASKS_SCHEMA_VERSION) {
      migratedFromVersion = ver;
    }

    if (!Array.isArray(doc.tasks)) {
      return {
        tasks: [],
        migratedFromVersion: null,
        warnings: [],
        corruptError: 'Malformed .matter/tasks.json: expected a "tasks" array.',
      };
    }
    rawList = doc.tasks;
  } else {
    return {
      tasks: [],
      migratedFromVersion: null,
      warnings: [],
      corruptError: 'Malformed .matter/tasks.json: expected a JSON object or task array.',
    };
  }

  const seenIds = new Set<string>();
  const nowIso = new Date().toISOString();
  const tasks: ProjectTask[] = [];
  const items = rawList as unknown[];

  for (let i = 0; i < items.length; i++) {
    const normalized = normalizeTaskRecord(items[i], i, seenIds, warnings, nowIso);
    if (normalized) {
      tasks.push(normalized);
    }
  }

  return {
    tasks,
    migratedFromVersion,
    warnings,
    corruptError: null,
  };
}

export function serializeTasksDocument(tasks: ProjectTask[]): string {
  const payload: TasksDocumentV1 = {
    schemaVersion: CURRENT_TASKS_SCHEMA_VERSION,
    tasks,
  };
  return `${JSON.stringify(payload, null, 2)}\n`;
}
