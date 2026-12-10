import { BoardRegistry, type BoardRecord, type WorkspaceBoardEntry } from '@/canvas/boardRegistry';
import { renderBoardToPngBytes, renderBoardToSvgString } from '@/canvas/exportService';
import {
  getSceneBounds,
  reorderStack,
  translateObject,
  type StackOrderOp,
} from '@/canvas/geometry';
import { BoardHistory } from '@/canvas/history';
import {
  BOARDS_REL_DIR,
  BOARD_FILE_SUFFIX,
  createBoardId,
  createBoardObjectId,
  createEmptyBoardDocument,
  isBoardFilePath,
  parseBoardDocument,
  serializeBoardDocument,
  type BoardDocumentV1,
  type BoardObject,
  type BoardSettings,
  type BoardTool,
} from '@/canvas/schema';
import type { DocumentId, DocumentMetadata } from '@/editor/types';
import { platform } from '@/services/platform';
import { useEditorStore } from '@/store/useEditorStore';
import { useSettingsStore } from '@/store/useSettingsStore';
import { useUiStore } from '@/store/useUiStore';
import { useWorkspaceStore } from '@/store/useWorkspaceStore';
import { isReadOnlyError } from '@/tasks/taskPersistence';

const AUTOSAVE_DEBOUNCE_MS = 850;
const SELF_WRITE_WINDOW_MS = 2000;

let untitledBoardSeq = 1;
const autosaveTimers = new Map<DocumentId, ReturnType<typeof setTimeout>>();
const recentSelfWrites = new Map<string, number>();

function normalizePath(p: string): string {
  return p.replace(/\\/g, '/').replace(/\/+$/, '');
}

function basename(p: string): string {
  return p.split(/[/\\]/).filter(Boolean).pop() ?? p;
}

function joinFsPath(root: string, ...segments: string[]): string {
  const sep = root.includes('\\') && !root.includes('/') ? '\\' : '/';
  const base = root.replace(/[/\\]+$/, '');
  return [base, ...segments].join(sep);
}

export function boardSlugFromTitle(title: string): string {
  const cleaned = title
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return cleaned || 'untitled-board';
}

function titleFromBoardFilename(filename: string): string {
  const lower = filename.toLowerCase();
  const base = lower.endsWith(BOARD_FILE_SUFFIX)
    ? filename.slice(0, -BOARD_FILE_SUFFIX.length)
    : filename;
  return base.replace(/[-_]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()) || 'Board';
}

export function isRecentBoardSelfWrite(filePath: string): boolean {
  const key = normalizePath(filePath);
  const ts = recentSelfWrites.get(key);
  if (!ts) return false;
  if (Date.now() - ts <= SELF_WRITE_WINDOW_MS) return true;
  recentSelfWrites.delete(key);
  return false;
}

function recordSelfWrite(filePath: string): void {
  recentSelfWrites.set(normalizePath(filePath), Date.now());
}

function makeBoardMetadata(params: {
  id: DocumentId;
  path: string | null;
  name: string;
  isDirty?: boolean;
  isPinned?: boolean;
  readOnly?: boolean;
  sizeBytes?: number;
  diskMtimeMs?: number;
  externalModified?: boolean;
}): DocumentMetadata {
  return {
    id: params.id,
    kind: 'board',
    path: params.path,
    name: params.name,
    languageId: 'json',
    isDirty: params.isDirty ?? false,
    isPinned: params.isPinned ?? false,
    isBinary: false,
    isLarge: false,
    tooLarge: false,
    externalModified: params.externalModified ?? false,
    readOnly: params.readOnly ?? false,
    encoding: 'UTF-8',
    lineEnding: 'LF',
    sizeBytes: params.sizeBytes ?? 0,
    diskMtimeMs: params.diskMtimeMs ?? 0,
    savedVersion: 1,
  };
}

class BoardController {
  readonly registry = new BoardRegistry();

  hasBoard(id: DocumentId): boolean {
    return this.registry.has(id);
  }

  private clearAutosaveTimer(docId: DocumentId): void {
    const t = autosaveTimers.get(docId);
    if (t) {
      clearTimeout(t);
      autosaveTimers.delete(docId);
    }
  }

  private scheduleAutosave(docId: DocumentId): void {
    this.clearAutosaveTimer(docId);
    const rec = this.registry.get(docId);
    if (!rec || !rec.metadata.path || !rec.doc || rec.corruptError || rec.versionError) {
      return;
    }
    const timer = setTimeout(() => {
      autosaveTimers.delete(docId);
      const latest = this.registry.get(docId);
      if (latest?.metadata.isDirty && latest.metadata.path && !latest.readOnly) {
        void this.saveBoard(docId);
      }
    }, AUTOSAVE_DEBOUNCE_MS);
    autosaveTimers.set(docId, timer);
  }

  async flushAllPendingSaves(): Promise<void> {
    const pendingIds = Array.from(autosaveTimers.keys());
    for (const id of pendingIds) {
      this.clearAutosaveTimer(id);
      const rec = this.registry.get(id);
      if (rec?.metadata.isDirty && rec.metadata.path && !rec.readOnly) {
        await this.saveBoard(id);
      }
    }
  }

  async refreshWorkspaceBoards(workspaceRoot?: string | null): Promise<WorkspaceBoardEntry[]> {
    const root = workspaceRoot !== undefined ? workspaceRoot : useWorkspaceStore.getState().workspaceRoot;
    if (!root) {
      this.registry.setWorkspaceBoards([], false);
      return [];
    }
    const diagramsDir = joinFsPath(root, ...BOARDS_REL_DIR.split('/'));
    try {
      const stat = await platform.statFile(diagramsDir);
      if (!stat.exists || !stat.isDir) {
        this.registry.setWorkspaceBoards([], false);
        return [];
      }
      this.registry.setLoadingWorkspaceBoards(true);
      const entries = await platform.readDirLazy(diagramsDir, []);
      if (useWorkspaceStore.getState().workspaceRoot !== root) {
        return [];
      }
      const boards: WorkspaceBoardEntry[] = entries
        .filter((e) => !e.isDir && isBoardFilePath(e.name))
        .map((e) => {
          const openRec = this.registry.findByPath(e.path);
          return {
            name: e.name,
            path: e.path,
            title: openRec?.doc?.title ?? titleFromBoardFilename(e.name),
            mtimeMs: e.mtimeMs,
          };
        })
        .sort((a, b) => a.title.localeCompare(b.title));
      this.registry.setWorkspaceBoards(boards, false);
      return boards;
    } catch {
      this.registry.setWorkspaceBoards([], false);
      return [];
    }
  }

  async createNewBoard(rawTitle?: string): Promise<DocumentId | null> {
    const title = rawTitle?.trim() || `Diagram ${untitledBoardSeq++}`;
    const workspaceRoot = useWorkspaceStore.getState().workspaceRoot;
    const doc = createEmptyBoardDocument(title);

    if (!workspaceRoot) {
      const id = `board-untitled-${doc.id}`;
      const name = `${boardSlugFromTitle(title)}${BOARD_FILE_SUFFIX}`;
      const history = new BoardHistory(doc.objects);
      const record: BoardRecord = {
        metadata: makeBoardMetadata({ id, path: null, name, isDirty: false }),
        doc,
        history,
        selectedIds: [],
        activeTool: 'select',
        corruptError: null,
        versionError: null,
        readOnly: false,
        saving: false,
        saveError: null,
        revision: 1,
      };
      this.registry.set(id, record);
      useEditorStore.getState().setViewMode('editor');
      useEditorStore.getState().upsertTab(record.metadata, true);
      return id;
    }

    const slug = boardSlugFromTitle(title);
    const fileName = `${slug}${BOARD_FILE_SUFFIX}`;
    const targetPath = joinFsPath(workspaceRoot, ...BOARDS_REL_DIR.split('/'), fileName);

    // Do not overwrite an existing board without explicit confirmation
    try {
      const existingStat = await platform.statFile(targetPath);
      if (existingStat.exists) {
        const choice = await useUiStore.getState().requestConfirm({
          title: 'Board Already Exists',
          message: `A board named "${fileName}" already exists. Open the existing board instead of overwriting it?`,
          confirmLabel: 'Open Existing',
          secondaryLabel: 'Overwrite',
          cancelLabel: 'Cancel',
        });
        if (choice === 'cancel') return null;
        if (choice === 'confirm') {
          return this.openBoardPath(targetPath);
        }
      }
    } catch {
      // Proceed to write attempt
    }

    const serialized = serializeBoardDocument(doc);
    try {
      recordSelfWrite(targetPath);
      const written = await platform.writeTextFile(targetPath, serialized, 'LF', undefined, true);
      recordSelfWrite(written.path);
      const id = `board:${written.path}`;
      const history = new BoardHistory(doc.objects);
      const metadata = makeBoardMetadata({
        id,
        path: written.path,
        name: basename(written.path),
        sizeBytes: written.sizeBytes,
        diskMtimeMs: written.mtimeMs,
      });
      const record: BoardRecord = {
        metadata,
        doc,
        history,
        selectedIds: [],
        activeTool: 'select',
        corruptError: null,
        versionError: null,
        readOnly: false,
        saving: false,
        saveError: null,
        revision: 1,
      };
      this.registry.set(id, record);
      useEditorStore.getState().setViewMode('editor');
      useEditorStore.getState().upsertTab(metadata, true);
      void this.refreshWorkspaceBoards(workspaceRoot);
      void useWorkspaceStore.getState().refreshWorkspaceFiles();
      return id;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (isReadOnlyError(msg)) {
        const id = `board:${targetPath}`;
        const history = new BoardHistory(doc.objects);
        const metadata = makeBoardMetadata({
          id,
          path: targetPath,
          name: fileName,
          isDirty: true,
          readOnly: true,
        });
        this.registry.set(id, {
          metadata,
          doc,
          history,
          selectedIds: [],
          activeTool: 'select',
          corruptError: null,
          versionError: null,
          readOnly: true,
          saving: false,
          saveError: 'Workspace is read-only; board kept in memory.',
          revision: 1,
        });
        useEditorStore.getState().setViewMode('editor');
        useEditorStore.getState().upsertTab(metadata, true);
        useUiStore.getState().pushToast({
          variant: 'error',
          title: 'Workspace is read-only',
          description: 'Created board in memory; choose Save As to export or save elsewhere.',
        });
        return id;
      }
      useUiStore.getState().pushToast({
        variant: 'error',
        title: 'Unable to create board',
        description: msg,
      });
      return null;
    }
  }

  async openBoardPath(
    rawPath: string,
    options?: { authorizeStandalone?: boolean; isPinned?: boolean },
  ): Promise<DocumentId | null> {
    const canonical = options?.authorizeStandalone
      ? await platform.authorizeFile(rawPath)
      : rawPath;

    const existing = this.registry.findByPath(canonical);
    if (existing) {
      useEditorStore.getState().setViewMode('editor');
      useEditorStore.getState().upsertTab(existing.metadata, true);
      return existing.metadata.id;
    }

    try {
      const file = await platform.readTextFile(canonical);
      const id = `board:${file.path}`;
      const parsed = parseBoardDocument(file.content, titleFromBoardFilename(file.name));
      const doc = parsed.doc;
      const history = new BoardHistory(doc?.objects ?? []);
      const metadata = makeBoardMetadata({
        id,
        path: file.path,
        name: file.name,
        sizeBytes: file.sizeBytes,
        diskMtimeMs: file.mtimeMs,
        isPinned: options?.isPinned,
      });

      const record: BoardRecord = {
        metadata,
        doc,
        history,
        selectedIds: [],
        activeTool: 'select',
        corruptError: parsed.corruptError,
        versionError: parsed.versionError,
        readOnly: false,
        saving: false,
        saveError: null,
        revision: 1,
      };
      this.registry.set(id, record);
      useEditorStore.getState().setViewMode('editor');
      useEditorStore.getState().upsertTab(metadata, true);
      useWorkspaceStore.getState().recordRecentFile(file.path);
      return id;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      useUiStore.getState().pushToast({
        variant: 'error',
        title: 'Unable to open board',
        description: msg,
      });
      return null;
    }
  }

  async saveBoard(docId: DocumentId, force = false): Promise<boolean> {
    this.clearAutosaveTimer(docId);
    const rec = this.registry.get(docId);
    if (!rec || !rec.doc || rec.corruptError || rec.versionError) return false;
    if (!rec.metadata.path) {
      return this.saveBoardAs(docId);
    }

    this.registry.patch(docId, (prev) => ({
      ...prev,
      saving: true,
      saveError: null,
    }));

    const targetPath = rec.metadata.path;
    const serialized = serializeBoardDocument(rec.doc);
    try {
      recordSelfWrite(targetPath);
      const res = await platform.writeTextFile(
        targetPath,
        serialized,
        'LF',
        rec.metadata.diskMtimeMs || undefined,
        force,
      );
      recordSelfWrite(res.path);

      const latest = this.registry.get(docId);
      if (latest?.doc) {
        latest.history.markSaved(latest.doc.objects);
        const stillDirty = latest.history.isDirty(latest.doc.objects);
        const updatedMeta: DocumentMetadata = {
          ...latest.metadata,
          path: res.path,
          name: basename(res.path),
          sizeBytes: res.sizeBytes,
          diskMtimeMs: res.mtimeMs,
          isDirty: stillDirty,
          externalModified: false,
          readOnly: false,
          savedVersion: latest.metadata.savedVersion + 1,
        };
        this.registry.patch(docId, (prev) => ({
          ...prev,
          metadata: updatedMeta,
          readOnly: false,
          saving: false,
          saveError: null,
        }));
        useEditorStore.getState().updateTabMeta(updatedMeta);
      }
      return true;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.startsWith('CONFLICT:')) {
        this.registry.patch(docId, (prev) => ({
          ...prev,
          saving: false,
          metadata: { ...prev.metadata, externalModified: true },
        }));
        const latestMeta = this.registry.get(docId)?.metadata;
        if (latestMeta) useEditorStore.getState().updateTabMeta(latestMeta);

        const choice = await useUiStore.getState().requestConfirm({
          title: 'External Board Conflict',
          message: `"${rec.metadata.name}" was changed on disk while you have unsaved edits. Overwrite disk or reload?`,
          confirmLabel: 'Overwrite Disk',
          secondaryLabel: 'Reload from Disk',
          cancelLabel: 'Cancel',
          destructive: true,
        });
        if (choice === 'confirm') return this.saveBoard(docId, true);
        if (choice === 'secondary') await this.reloadBoardFromDisk(docId);
        return false;
      }

      const ro = isReadOnlyError(msg);
      this.registry.patch(docId, (prev) => ({
        ...prev,
        saving: false,
        readOnly: ro,
        saveError: ro ? 'Workspace is read-only; edits kept in memory.' : `Save failed: ${msg}`,
        metadata: { ...prev.metadata, readOnly: ro },
      }));
      const latestMeta = this.registry.get(docId)?.metadata;
      if (latestMeta) useEditorStore.getState().updateTabMeta(latestMeta);
      useUiStore.getState().pushToast({
        variant: 'error',
        title: ro ? 'Board is read-only' : 'Failed to save board',
        description: msg,
      });
      return false;
    }
  }

  async saveBoardAs(docId: DocumentId): Promise<boolean> {
    const rec = this.registry.get(docId);
    if (!rec || !rec.doc) return false;

    const root = useWorkspaceStore.getState().workspaceRoot;
    const defaultPath =
      rec.metadata.path ??
      (root
        ? joinFsPath(root, ...BOARDS_REL_DIR.split('/'), rec.metadata.name)
        : rec.metadata.name);

    const chosen = await platform.pickSaveFileDialog(defaultPath);
    if (!chosen) return false;
    const finalPath = isBoardFilePath(chosen) ? chosen : `${chosen}${BOARD_FILE_SUFFIX}`;

    try {
      const authorized = await platform.authorizeFile(finalPath);
      recordSelfWrite(authorized);
      const res = await platform.writeTextFile(
        authorized,
        serializeBoardDocument(rec.doc),
        'LF',
        undefined,
        true,
      );
      recordSelfWrite(res.path);
      rec.history.markSaved(rec.doc.objects);
      const updatedMeta: DocumentMetadata = {
        ...rec.metadata,
        path: res.path,
        name: basename(res.path),
        diskMtimeMs: res.mtimeMs,
        sizeBytes: res.sizeBytes,
        isDirty: false,
        externalModified: false,
        readOnly: false,
        savedVersion: rec.metadata.savedVersion + 1,
      };
      this.registry.patch(docId, (prev) => ({
        ...prev,
        metadata: updatedMeta,
        readOnly: false,
        saving: false,
        saveError: null,
      }));
      useEditorStore.getState().updateTabMeta(updatedMeta);
      void this.refreshWorkspaceBoards();
      return true;
    } catch (err) {
      useUiStore.getState().pushToast({
        variant: 'error',
        title: 'Save As failed',
        description: err instanceof Error ? err.message : String(err),
      });
      return false;
    }
  }

  async reloadBoardFromDisk(docId: DocumentId): Promise<void> {
    const rec = this.registry.get(docId);
    if (!rec?.metadata.path) return;
    try {
      const file = await platform.readTextFile(rec.metadata.path);
      const parsed = parseBoardDocument(file.content, titleFromBoardFilename(file.name));
      const updatedMeta: DocumentMetadata = {
        ...rec.metadata,
        name: file.name,
        sizeBytes: file.sizeBytes,
        diskMtimeMs: file.mtimeMs,
        isDirty: false,
        externalModified: false,
      };
      rec.history.reset(parsed.doc?.objects ?? []);
      this.registry.patch(docId, (prev) => ({
        ...prev,
        metadata: updatedMeta,
        doc: parsed.doc,
        corruptError: parsed.corruptError,
        versionError: parsed.versionError,
        selectedIds: [],
        saveError: null,
      }));
      useEditorStore.getState().updateTabMeta(updatedMeta);
    } catch (err) {
      useUiStore.getState().pushToast({
        variant: 'error',
        title: 'Reload failed',
        description: String(err),
      });
    }
  }

  async closeBoardTab(docId: DocumentId): Promise<boolean> {
    this.clearAutosaveTimer(docId);
    const rec = this.registry.get(docId);
    if (!rec) return true;

    if (rec.metadata.isDirty) {
      const choice = await useUiStore.getState().requestConfirm({
        title: 'Unsaved Diagram Changes',
        message: `Do you want to save changes made to "${rec.metadata.name}"?`,
        confirmLabel: 'Save',
        secondaryLabel: "Don't Save",
        cancelLabel: 'Cancel',
      });
      if (choice === 'cancel') return false;
      if (choice === 'confirm') {
        const saved = await this.saveBoard(docId);
        if (!saved) return false;
      }
    }

    const { tabs, activeTabId } = useEditorStore.getState();
    const idx = tabs.findIndex((t) => t.id === docId);
    let nextActive: DocumentId | null = activeTabId;
    if (activeTabId === docId) {
      const remaining = tabs.filter((t) => t.id !== docId);
      const candidate = remaining[Math.min(idx, remaining.length - 1)] ?? null;
      nextActive = candidate?.id ?? null;
    }

    this.registry.delete(docId);
    useEditorStore.getState().removeTab(docId, nextActive);
    return true;
  }

  async renameBoard(oldPath: string, rawNewTitle: string): Promise<boolean> {
    const newTitle = rawNewTitle.trim();
    if (!newTitle) return false;
    const newFileName = `${boardSlugFromTitle(newTitle)}${BOARD_FILE_SUFFIX}`;
    const parent = oldPath.slice(0, Math.max(oldPath.lastIndexOf('/'), oldPath.lastIndexOf('\\')));
    const targetPath = joinFsPath(parent, newFileName);

    if (normalizePath(targetPath) !== normalizePath(oldPath)) {
      const collision = await platform.statFile(targetPath).catch(() => ({ exists: false }));
      if (collision.exists) {
        useUiStore.getState().pushToast({
          variant: 'error',
          title: 'Board already exists',
          description: `"${newFileName}" already exists.`,
        });
        return false;
      }
    }

    try {
      let nextPath = oldPath;
      if (normalizePath(targetPath) !== normalizePath(oldPath)) {
        nextPath = await platform.renameEntry(oldPath, newFileName);
      }

      const openRec = this.registry.findByPath(oldPath);
      if (openRec?.doc) {
        const nextDoc: BoardDocumentV1 = {
          ...openRec.doc,
          title: newTitle,
          updatedAt: new Date().toISOString(),
        };
        const updatedMeta: DocumentMetadata = {
          ...openRec.metadata,
          path: nextPath,
          name: basename(nextPath),
        };
        this.registry.patch(openRec.metadata.id, (prev) => ({
          ...prev,
          metadata: updatedMeta,
          doc: nextDoc,
        }));
        useEditorStore.getState().updateTabMeta(updatedMeta);
        void this.saveBoard(openRec.metadata.id, true);
      } else {
        const file = await platform.readTextFile(nextPath);
        const parsed = parseBoardDocument(file.content, newTitle);
        if (parsed.doc) {
          parsed.doc.title = newTitle;
          parsed.doc.updatedAt = new Date().toISOString();
          recordSelfWrite(nextPath);
          await platform.writeTextFile(
            nextPath,
            serializeBoardDocument(parsed.doc),
            'LF',
            undefined,
            true,
          );
        }
      }
      await this.refreshWorkspaceBoards();
      return true;
    } catch (err) {
      useUiStore.getState().pushToast({
        variant: 'error',
        title: 'Rename failed',
        description: err instanceof Error ? err.message : String(err),
      });
      return false;
    }
  }

  async duplicateBoard(sourcePath: string): Promise<DocumentId | null> {
    try {
      const openRec = this.registry.findByPath(sourcePath);
      const sourceDoc = openRec?.doc
        ? openRec.doc
        : parseBoardDocument((await platform.readTextFile(sourcePath)).content).doc;
      if (!sourceDoc) return null;

      const parent = sourcePath.slice(
        0,
        Math.max(sourcePath.lastIndexOf('/'), sourcePath.lastIndexOf('\\')),
      );
      const baseSlug = boardSlugFromTitle(`${sourceDoc.title} copy`);
      let candidatePath = joinFsPath(parent, `${baseSlug}${BOARD_FILE_SUFFIX}`);
      let counter = 2;
      while ((await platform.statFile(candidatePath)).exists && counter < 25) {
        candidatePath = joinFsPath(parent, `${baseSlug}-${counter}${BOARD_FILE_SUFFIX}`);
        counter++;
      }

      const cloned: BoardDocumentV1 = {
        ...JSON.parse(JSON.stringify(sourceDoc)),
        id: createBoardId(),
        title: `${sourceDoc.title} Copy`,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      recordSelfWrite(candidatePath);
      const written = await platform.writeTextFile(
        candidatePath,
        serializeBoardDocument(cloned),
        'LF',
        undefined,
        true,
      );
      recordSelfWrite(written.path);
      await this.refreshWorkspaceBoards();
      return this.openBoardPath(written.path);
    } catch (err) {
      useUiStore.getState().pushToast({
        variant: 'error',
        title: 'Duplicate failed',
        description: err instanceof Error ? err.message : String(err),
      });
      return null;
    }
  }

  async deleteBoard(boardPath: string): Promise<boolean> {
    const label = basename(boardPath);
    const choice = await useUiStore.getState().requestConfirm({
      title: 'Delete Diagram Board',
      message: `Delete "${label}" permanently from disk?`,
      confirmLabel: 'Delete',
      cancelLabel: 'Cancel',
      destructive: true,
    });
    if (choice !== 'confirm') return false;

    try {
      const openRec = this.registry.findByPath(boardPath);
      if (openRec) {
        this.clearAutosaveTimer(openRec.metadata.id);
        this.registry.patch(openRec.metadata.id, (prev) => ({
          ...prev,
          metadata: { ...prev.metadata, isDirty: false },
        }));
        await this.closeBoardTab(openRec.metadata.id);
      }
      await platform.deleteEntry(boardPath);
      await this.refreshWorkspaceBoards();
      return true;
    } catch (err) {
      useUiStore.getState().pushToast({
        variant: 'error',
        title: 'Delete failed',
        description: err instanceof Error ? err.message : String(err),
      });
      return false;
    }
  }

  // ---------------------------------------------------------------------------
  // Document & Scene Editing Operations
  // ---------------------------------------------------------------------------

  setTool(docId: DocumentId, tool: BoardTool): void {
    this.registry.patch(docId, (prev) => ({ ...prev, activeTool: tool }));
  }

  setSelection(docId: DocumentId, selectedIds: string[]): void {
    this.registry.patch(docId, (prev) => ({ ...prev, selectedIds }));
  }

  commitObjects(
    docId: DocumentId,
    nextObjects: BoardObject[],
    options?: { nextSelectedIds?: string[]; recordHistory?: boolean },
  ): void {
    const rec = this.registry.get(docId);
    if (!rec?.doc) return;
    if (options?.recordHistory !== false) {
      rec.history.commit(rec.doc.objects);
    }
    const nextDoc: BoardDocumentV1 = {
      ...rec.doc,
      updatedAt: new Date().toISOString(),
      objects: nextObjects,
    };
    const isDirty = rec.history.isDirty(nextObjects);
    const updatedMeta = { ...rec.metadata, isDirty };
    this.registry.patch(docId, (prev) => ({
      ...prev,
      doc: nextDoc,
      metadata: updatedMeta,
      selectedIds: options?.nextSelectedIds ?? prev.selectedIds,
    }));
    useEditorStore.getState().updateTabMeta(updatedMeta);
    this.scheduleAutosave(docId);
  }

  updateSettings(docId: DocumentId, patch: Partial<BoardSettings>): void {
    const rec = this.registry.get(docId);
    if (!rec?.doc) return;
    const nextDoc: BoardDocumentV1 = {
      ...rec.doc,
      settings: {
        ...rec.doc.settings,
        ...patch,
        viewport: patch.viewport
          ? { ...rec.doc.settings.viewport, ...patch.viewport }
          : rec.doc.settings.viewport,
      },
    };
    const updatedMeta = { ...rec.metadata, isDirty: true };
    this.registry.patch(docId, (prev) => ({
      ...prev,
      doc: nextDoc,
      metadata: updatedMeta,
    }));
    useEditorStore.getState().updateTabMeta(updatedMeta);
    this.scheduleAutosave(docId);
  }

  undo(docId: DocumentId): boolean {
    const rec = this.registry.get(docId);
    if (!rec?.doc) return false;
    const prevObjects = rec.history.undo(rec.doc.objects);
    if (!prevObjects) return false;
    const existingIds = new Set(prevObjects.map((o) => o.id));
    const nextDoc: BoardDocumentV1 = {
      ...rec.doc,
      updatedAt: new Date().toISOString(),
      objects: prevObjects,
    };
    const isDirty = rec.history.isDirty(prevObjects);
    const updatedMeta = { ...rec.metadata, isDirty };
    this.registry.patch(docId, (prev) => ({
      ...prev,
      doc: nextDoc,
      metadata: updatedMeta,
      selectedIds: prev.selectedIds.filter((id) => existingIds.has(id)),
    }));
    useEditorStore.getState().updateTabMeta(updatedMeta);
    this.scheduleAutosave(docId);
    return true;
  }

  redo(docId: DocumentId): boolean {
    const rec = this.registry.get(docId);
    if (!rec?.doc) return false;
    const nextObjects = rec.history.redo(rec.doc.objects);
    if (!nextObjects) return false;
    const existingIds = new Set(nextObjects.map((o) => o.id));
    const nextDoc: BoardDocumentV1 = {
      ...rec.doc,
      updatedAt: new Date().toISOString(),
      objects: nextObjects,
    };
    const isDirty = rec.history.isDirty(nextObjects);
    const updatedMeta = { ...rec.metadata, isDirty };
    this.registry.patch(docId, (prev) => ({
      ...prev,
      doc: nextDoc,
      metadata: updatedMeta,
      selectedIds: prev.selectedIds.filter((id) => existingIds.has(id)),
    }));
    useEditorStore.getState().updateTabMeta(updatedMeta);
    this.scheduleAutosave(docId);
    return true;
  }

  deleteSelected(docId: DocumentId): void {
    const rec = this.registry.get(docId);
    if (!rec?.doc || rec.selectedIds.length === 0) return;
    const removed = new Set(rec.selectedIds);
    const next = rec.doc.objects
      .filter((o) => !removed.has(o.id))
      .map((o) => {
        if (o.type === 'line' || o.type === 'arrow') {
          const fromAnchor =
            o.fromAnchor && !removed.has(o.fromAnchor.objectId) ? o.fromAnchor : undefined;
          const toAnchor =
            o.toAnchor && !removed.has(o.toAnchor.objectId) ? o.toAnchor : undefined;
          return { ...o, fromAnchor, toAnchor };
        }
        return o;
      });
    this.commitObjects(docId, next, { nextSelectedIds: [] });
  }

  duplicateSelected(docId: DocumentId): void {
    const rec = this.registry.get(docId);
    if (!rec?.doc || rec.selectedIds.length === 0) return;
    const selected = new Set(rec.selectedIds);
    const clones: BoardObject[] = [];
    const cloneIds: string[] = [];
    for (const obj of rec.doc.objects) {
      if (!selected.has(obj.id)) continue;
      const moved = translateObject(obj, 24, 24);
      const cloned: BoardObject = { ...moved, id: createBoardObjectId() };
      clones.push(cloned);
      cloneIds.push(cloned.id);
    }
    if (clones.length === 0) return;
    this.commitObjects(docId, [...rec.doc.objects, ...clones], { nextSelectedIds: cloneIds });
  }

  reorderSelected(docId: DocumentId, op: StackOrderOp): void {
    const rec = this.registry.get(docId);
    if (!rec?.doc || rec.selectedIds.length === 0) return;
    const next = reorderStack(rec.doc.objects, rec.selectedIds, op);
    if (next !== rec.doc.objects) {
      this.commitObjects(docId, next);
    }
  }

  fitToView(docId: DocumentId, viewportWidth = 820, viewportHeight = 520): void {
    const rec = this.registry.get(docId);
    if (!rec?.doc) return;
    const bounds = getSceneBounds(rec.doc.objects);
    if (!bounds) {
      this.updateSettings(docId, { viewport: { panX: 0, panY: 0, zoom: 1 } });
      return;
    }
    const pad = 48;
    const zoom = Math.max(
      0.3,
      Math.min(
        2,
        Math.min(
          (viewportWidth - pad * 2) / Math.max(120, bounds.width),
          (viewportHeight - pad * 2) / Math.max(80, bounds.height),
        ),
      ),
    );
    const roundedZoom = Math.round(zoom * 100) / 100;
    const panX = Math.round(viewportWidth / 2 - (bounds.x + bounds.width / 2) * roundedZoom);
    const panY = Math.round(viewportHeight / 2 - (bounds.y + bounds.height / 2) * roundedZoom);
    this.updateSettings(docId, { viewport: { panX, panY, zoom: roundedZoom } });
  }

  async exportBoardSvg(docId: DocumentId, background: 'transparent' | 'solid'): Promise<string | null> {
    const rec = this.registry.get(docId);
    if (!rec?.doc) return null;
    const baseStem = rec.metadata.name.replace(/\.matter-board\.json$/i, '');
    const dir = rec.metadata.path
      ? rec.metadata.path.slice(
          0,
          Math.max(rec.metadata.path.lastIndexOf('/'), rec.metadata.path.lastIndexOf('\\')),
        )
      : useWorkspaceStore.getState().workspaceRoot ?? '';
    const defaultTarget = dir ? joinFsPath(dir, `${baseStem}.svg`) : `${baseStem}.svg`;
    const chosen = await platform.pickSaveFileDialog(defaultTarget);
    if (!chosen) return null;

    const targetPath = chosen.toLowerCase().endsWith('.svg') ? chosen : `${chosen}.svg`;
    try {
      const authorized = await platform.authorizeFile(targetPath);
      const theme = useSettingsStore.getState().resolvedTheme;
      const svg = renderBoardToSvgString(rec.doc, { theme, background });
      const res = await platform.writeTextFile(authorized, svg, 'LF', undefined, true);
      useUiStore.getState().pushToast({
        variant: 'success',
        title: 'Exported SVG',
        description: res.path,
      });
      void useWorkspaceStore.getState().refreshWorkspaceFiles();
      return res.path;
    } catch (err) {
      useUiStore.getState().pushToast({
        variant: 'error',
        title: 'SVG export failed',
        description: err instanceof Error ? err.message : String(err),
      });
      return null;
    }
  }

  async exportBoardPng(docId: DocumentId, background: 'transparent' | 'solid'): Promise<string | null> {
    const rec = this.registry.get(docId);
    if (!rec?.doc) return null;
    const baseStem = rec.metadata.name.replace(/\.matter-board\.json$/i, '');
    const dir = rec.metadata.path
      ? rec.metadata.path.slice(
          0,
          Math.max(rec.metadata.path.lastIndexOf('/'), rec.metadata.path.lastIndexOf('\\')),
        )
      : useWorkspaceStore.getState().workspaceRoot ?? '';
    const defaultTarget = dir ? joinFsPath(dir, `${baseStem}.png`) : `${baseStem}.png`;
    const chosen = await platform.pickSaveFileDialog(defaultTarget);
    if (!chosen) return null;

    const targetPath = chosen.toLowerCase().endsWith('.png') ? chosen : `${chosen}.png`;
    try {
      const authorized = await platform.authorizeFile(targetPath);
      const theme = useSettingsStore.getState().resolvedTheme;
      const bytes = await renderBoardToPngBytes(rec.doc, { theme, background, scale: 2 });
      const res = await platform.writeBinaryFile(authorized, bytes);
      useUiStore.getState().pushToast({
        variant: 'success',
        title: 'Exported PNG',
        description: res.path,
      });
      void useWorkspaceStore.getState().refreshWorkspaceFiles();
      return res.path;
    } catch (err) {
      useUiStore.getState().pushToast({
        variant: 'error',
        title: 'PNG export failed',
        description: err instanceof Error ? err.message : String(err),
      });
      return null;
    }
  }

  handlePathRenamed(oldPath: string, newPath: string): void {
    const normOld = normalizePath(oldPath);
    const normNew = normalizePath(newPath);
    for (const rec of this.registry.getAll()) {
      if (!rec.metadata.path) continue;
      const normTab = normalizePath(rec.metadata.path);
      if (normTab === normOld || normTab.startsWith(`${normOld}/`)) {
        const updatedPath = `${normNew}${normTab.slice(normOld.length)}`;
        const updatedMeta: DocumentMetadata = {
          ...rec.metadata,
          path: updatedPath,
          name: basename(updatedPath),
        };
        this.registry.patch(rec.metadata.id, (prev) => ({
          ...prev,
          metadata: updatedMeta,
        }));
        useEditorStore.getState().updateTabMeta(updatedMeta);
      }
    }
    void this.refreshWorkspaceBoards();
  }

  async handleExternalFsChanges(changedPaths: string[]): Promise<void> {
    const boardChanged = changedPaths.some(
      (p) => isBoardFilePath(p) && !isRecentBoardSelfWrite(p),
    );
    if (!boardChanged) return;
    void this.refreshWorkspaceBoards();

    for (const p of changedPaths) {
      if (!isBoardFilePath(p) || isRecentBoardSelfWrite(p)) continue;
      const rec = this.registry.findByPath(p);
      if (!rec) continue;
      try {
        const stat = await platform.statFile(p);
        if (stat.exists && stat.mtimeMs !== rec.metadata.diskMtimeMs) {
          if (!rec.metadata.isDirty) {
            await this.reloadBoardFromDisk(rec.metadata.id);
          } else {
            const updatedMeta = { ...rec.metadata, externalModified: true };
            this.registry.patch(rec.metadata.id, (prev) => ({
              ...prev,
              metadata: updatedMeta,
            }));
            useEditorStore.getState().updateTabMeta(updatedMeta);
          }
        }
      } catch {
        // Ignore transient stat failure
      }
    }
  }

  resetForTests(): void {
    for (const t of autosaveTimers.values()) clearTimeout(t);
    autosaveTimers.clear();
    recentSelfWrites.clear();
    untitledBoardSeq = 1;
    this.registry.clear();
  }
}

export const boardController = new BoardController();
