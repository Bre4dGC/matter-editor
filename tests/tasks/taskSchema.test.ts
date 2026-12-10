import { describe, expect, it } from 'vitest';

import {
  CURRENT_TASKS_SCHEMA_VERSION,
  parseTasksDocument,
  sanitizeDueDate,
  sanitizeRelativeLinkedFile,
  sanitizeTags,
  serializeTasksDocument,
} from '@/tasks/schema';

describe('Task schema validation & legacy migration', () => {
  it('round-trips canonical v1 task documents', () => {
    const raw = serializeTasksDocument([
      {
        id: 'task-1',
        title: 'Wire atomic save',
        description: 'Preserve sibling files inside .matter',
        status: 'inProgress',
        priority: 'high',
        tags: ['storage', 'rust'],
        dueDate: '2026-12-20',
        linkedFile: 'src/main.ts',
        linkedLine: 4,
        createdAt: '2026-12-10T00:00:00.000Z',
        updatedAt: '2026-12-10T01:00:00.000Z',
      },
    ]);

    const parsed = parseTasksDocument(raw);
    expect(parsed.corruptError).toBeNull();
    expect(parsed.migratedFromVersion).toBeNull();
    expect(parsed.warnings).toEqual([]);
    expect(parsed.tasks).toHaveLength(1);
    expect(parsed.tasks[0]).toMatchObject({
      id: 'task-1',
      title: 'Wire atomic save',
      status: 'inProgress',
      priority: 'high',
      tags: ['storage', 'rust'],
      dueDate: '2026-12-20',
      linkedFile: 'src/main.ts',
      linkedLine: 4,
    });
    expect(CURRENT_TASKS_SCHEMA_VERSION).toBe(1);
  });

  it('migrates legacy v0 bare-array and snake_case task documents safely', () => {
    const legacyJson = JSON.stringify([
      {
        id: 'legacy-1',
        title: 'Migrate from v0',
        notes: 'Legacy notes field',
        status: 'in_progress',
        priority: 'normal',
        tags: ['legacy', 'LEGACY', ''],
        dueDate: '2026-12-15',
        linkedFile: { relativePath: './src\\utils\\format.ts', line: 12.8 },
      },
      {
        title: 'Completed item',
        completed: true,
        priority: 'urgent',
      },
      {
        title: '   ',
      },
    ]);

    const parsed = parseTasksDocument(legacyJson);
    expect(parsed.corruptError).toBeNull();
    expect(parsed.migratedFromVersion).toBe(0);
    expect(parsed.warnings).toHaveLength(1);
    expect(parsed.tasks).toHaveLength(2);
    expect(parsed.tasks[0]).toMatchObject({
      id: 'legacy-1',
      title: 'Migrate from v0',
      description: 'Legacy notes field',
      status: 'inProgress',
      priority: 'medium',
      tags: ['legacy'],
      dueDate: '2026-12-15',
      linkedFile: 'src/utils/format.ts',
      linkedLine: 12,
    });
    expect(parsed.tasks[1]).toMatchObject({
      title: 'Completed item',
      status: 'done',
      priority: 'high',
    });
  });

  it('rejects malformed JSON cleanly without throwing', () => {
    const bad = parseTasksDocument('{ "schemaVersion": 1, "tasks": [ broken');
    expect(bad.tasks).toEqual([]);
    expect(bad.corruptError).toMatch(/Invalid JSON/);

    const wrongShape = parseTasksDocument('{"schemaVersion": 1, "tasks": "nope"}');
    expect(wrongShape.tasks).toEqual([]);
    expect(wrongShape.corruptError).toMatch(/Malformed \.matter\/tasks\.json/);
  });

  it('sanitizes relative paths, due dates, and tags strictly', () => {
    expect(sanitizeRelativeLinkedFile('..\\secret.txt')).toBeUndefined();
    expect(sanitizeRelativeLinkedFile('C:\\Windows\\win.ini')).toBeUndefined();
    expect(sanitizeRelativeLinkedFile('./src\\App.tsx')).toBe('src/App.tsx');
    expect(sanitizeDueDate('2026-02-30')).toBeUndefined();
    expect(sanitizeDueDate('2026-12-31')).toBe('2026-12-31');
    expect(sanitizeTags([' api ', 'API', 'ui', ''])).toEqual(['api', 'ui']);
  });
});
