import { boardController } from '@/canvas/boardController';
import { isBoardFilePath } from '@/canvas/schema';
import { DocumentRegistry } from '@/editor/documentRegistry';
import { EditorHost } from '@/editor/editorHost';
import { getDiagnosticsForDocument } from '@/editor/languageService';
import type { DocumentId, LanguageId, LineEnding } from '@/editor/types';
import { persistence } from '@/services/persistence';
import { platform } from '@/services/platform';
import { useCursorStore, useEditorStore } from '@/store/useEditorStore';
import { useSettingsStore } from '@/store/useSettingsStore';
import { useTaskStore } from '@/store/useTaskStore';
import { useUiStore } from '@/store/useUiStore';
import {
  invalidateWorkspaceOverviewCache,
  useWorkspaceStore,
} from '@/store/useWorkspaceStore';
import { isRecentTaskSelfWrite } from '@/tasks/taskPersistence';

let untitledCounter = 1;
let sessionTimer: ReturnType<typeof setTimeout> | null = null;

function basename(filePath: string): string {
  const parts = filePath.split(/[/\\]/);
  return parts[parts.length - 1] || filePath;
}

function parentDir(filePath: string): string {
  const idx = Math.max(filePath.lastIndexOf('/'), filePath.lastIndexOf('\\'));
  return idx > 0 ? filePath.slice(0, idx) : '';
}

/**
 * Coordinates CodeMirror 6 DocumentRegistry + persistent EditorHost with
 * filesystem operations, session persistence, and Zustand UI metadata stores.
 */
class EditorController {
  readonly registry = new DocumentRegistry();
  readonly host: EditorHost;

  constructor() {
    this.host = new EditorHost(this.registry, {
      onCursorMetrics: (metrics) => {
        useCursorStore.getState().setMetrics(metrics);
      },
      onMetadataChange: (meta) => {
        useEditorStore.getState().updateTabMeta(meta);
        this.refreshDiagnosticsForDoc(meta.id);
      },
    });
  }

  mount(container: HTMLElement): void {
    this.host.mount(container);
    const activeId = useEditorStore.getState().activeTabId;
    if (activeId && this.registry.has(activeId)) {
      this.host.switchDocument(activeId);
    }
  }

  syncEditorSettings(): void {
    const settings = useSettingsStore.getState().settings;
    this.registry.reconfigureAllSettings(
      settings,
      this.host.getView(),
      this.host.getActiveDocId(),
    );
  }

  async createNewUntitledFile(): Promise<DocumentId> {
    const settings = useSettingsStore.getState().settings;
    const id = `untitled-${untitledCounter}`;
    const name = `Untitled-${untitledCounter}`;
    untitledCounter++;

    const rec = await this.registry.createOrGet(
      {
        id,
        path: null,
        name,
        content: '',
        encoding: settings.defaultEncoding,
        lineEnding: settings.defaultLineEnding,
      },
      settings,
      [this.host.createUpdateExtension()],
    );

    useEditorStore.getState().upsertTab({ ...rec.metadata }, true);
    this.host.switchDocument(id);
    this.host.focus();
    this.scheduleSessionSave();
    return id;
  }

  async openFilePath(
    rawPath: string,
    options?: {
      line?: number;
      column?: number;
      authorizeStandalone?: boolean;
      isPinned?: boolean;
      forceCode?: boolean;
    },
  ): Promise<DocumentId | null> {
    if (!options?.forceCode && isBoardFilePath(rawPath)) {
      const id = await boardController.openBoardPath(rawPath, options);
      if (id) this.scheduleSessionSave();
      return id;
    }

    const settings = useSettingsStore.getState().settings;
    const canonical = options?.authorizeStandalone
      ? await platform.authorizeFile(rawPath)
      : rawPath;

    const existing = this.registry.findByPath(canonical);
    if (existing) {
      useEditorStore.getState().setActiveTabId(existing.metadata.id);
      this.host.switchDocument(existing.metadata.id);
      if (options?.line) {
        this.host.goToLineColumn(options.line, options.column ?? 1);
      } else {
        this.host.focus();
      }
      this.scheduleSessionSave();
      return existing.metadata.id;
    }

    try {
      const fileData = await platform.readTextFile(canonical);
      const id = `file:${fileData.path}`;
      const rec = await this.registry.createOrGet(
        {
          id,
          path: fileData.path,
          name: fileData.name,
          content: fileData.content,
          encoding: fileData.encoding,
          lineEnding: fileData.lineEnding,
          sizeBytes: fileData.sizeBytes,
          diskMtimeMs: fileData.mtimeMs,
          isBinary: fileData.isBinary,
          isLarge: fileData.isLarge,
          tooLarge: fileData.tooLarge,
          isPinned: options?.isPinned,
        },
        settings,
        [this.host.createUpdateExtension()],
      );

      useEditorStore.getState().upsertTab({ ...rec.metadata }, true);
      useWorkspaceStore.getState().recordRecentFile(fileData.path);
      this.host.switchDocument(id);
      this.refreshDiagnosticsForDoc(id);
      if (options?.line && !fileData.isBinary && !fileData.tooLarge) {
        this.host.goToLineColumn(options.line, options.column ?? 1);
      } else if (!fileData.isBinary && !fileData.tooLarge) {
        this.host.focus();
      }
      this.scheduleSessionSave();
      return id;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      useWorkspaceStore.getState().appendLog('error', `Failed to open ${rawPath}: ${msg}`);
      useUiStore.getState().pushToast({
        variant: 'error',
        title: 'Unable to open file',
        description: msg,
      });
      return null;
    }
  }

  switchTab(id: DocumentId): void {
    useEditorStore.getState().setActiveTabId(id);
    if (boardController.hasBoard(id)) {
      this.scheduleSessionSave();
      return;
    }
    this.host.switchDocument(id);
    this.refreshDiagnosticsForDoc(id);
    this.scheduleSessionSave();
  }

  async saveDocument(docId?: DocumentId, force = false): Promise<boolean> {
    const targetId = docId ?? useEditorStore.getState().activeTabId;
    if (!targetId) return false;
    if (boardController.hasBoard(targetId)) {
      return boardController.saveBoard(targetId, force);
    }
    const rec = this.registry.get(targetId);
    if (!rec || rec.metadata.isBinary || rec.metadata.tooLarge) return false;

    if (!rec.metadata.path) {
      return this.saveDocumentAs(targetId);
    }

    const content =
      this.host.getActiveDocId() === targetId && this.host.getView()
        ? this.host.getView()!.state.doc.toString()
        : rec.state.doc.toString();

    try {
      const res = await platform.writeTextFile(
        rec.metadata.path,
        content,
        rec.metadata.lineEnding,
        rec.metadata.diskMtimeMs || undefined,
        force,
      );
      const updated = this.registry.markSaved(
        targetId,
        res.path,
        basename(res.path),
        res.mtimeMs,
        res.sizeBytes,
        this.host.getView(),
        this.host.getActiveDocId(),
      );
      if (updated) {
        useEditorStore.getState().updateTabMeta(updated);
      }
      useWorkspaceStore.getState().appendLog('info', `Saved ${res.path}`);
      return true;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.startsWith('CONFLICT:')) {
        const choice = await useUiStore.getState().requestConfirm({
          title: 'External File Conflict',
          message: `"${rec.metadata.name}" was modified externally on disk. Overwrite disk changes or reload from disk?`,
          confirmLabel: 'Overwrite Disk',
          secondaryLabel: 'Reload from Disk',
          cancelLabel: 'Cancel',
          destructive: true,
        });
        if (choice === 'confirm') {
          return this.saveDocument(targetId, true);
        }
        if (choice === 'secondary') {
          await this.reloadFromDisk(targetId);
        }
        return false;
      }

      useWorkspaceStore.getState().appendLog('error', `Save failed (${rec.metadata.name}): ${msg}`);
      useUiStore.getState().pushToast({
        variant: 'error',
        title: `Failed to save ${rec.metadata.name}`,
        description: msg,
      });
      return false;
    }
  }

  async saveDocumentAs(docId?: DocumentId): Promise<boolean> {
    const targetId = docId ?? useEditorStore.getState().activeTabId;
    if (!targetId) return false;
    if (boardController.hasBoard(targetId)) {
      return boardController.saveBoardAs(targetId);
    }
    const rec = this.registry.get(targetId);
    if (!rec) return false;

    const root = useWorkspaceStore.getState().workspaceRoot;
    const defaultPath =
      rec.metadata.path ?? (root ? `${root}/${rec.metadata.name}` : rec.metadata.name);

    const chosen = await platform.pickSaveFileDialog(defaultPath);
    if (!chosen) return false;

    try {
      const authorizedPath = await platform.authorizeFile(chosen);
      const content =
        this.host.getActiveDocId() === targetId && this.host.getView()
          ? this.host.getView()!.state.doc.toString()
          : rec.state.doc.toString();

      const res = await platform.writeTextFile(
        authorizedPath,
        content,
        rec.metadata.lineEnding,
        undefined,
        true,
      );
      const updated = this.registry.markSaved(
        targetId,
        res.path,
        basename(res.path),
        res.mtimeMs,
        res.sizeBytes,
        this.host.getView(),
        this.host.getActiveDocId(),
      );
      if (updated) {
        useEditorStore.getState().updateTabMeta(updated);
      }
      const parent = parentDir(res.path);
      if (parent) {
        void useWorkspaceStore.getState().refreshDirectory(parent);
      }
      void useWorkspaceStore.getState().refreshWorkspaceFiles();
      invalidateWorkspaceOverviewCache(useWorkspaceStore.getState().workspaceRoot);
      useWorkspaceStore.getState().recordRecentFile(res.path);
      useWorkspaceStore.getState().appendLog('info', `Saved As ${res.path}`);
      this.scheduleSessionSave();
      return true;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      useUiStore.getState().pushToast({
        variant: 'error',
        title: 'Save As failed',
        description: msg,
      });
      return false;
    }
  }

  async reloadFromDisk(docId: DocumentId): Promise<void> {
    if (boardController.hasBoard(docId)) {
      await boardController.reloadBoardFromDisk(docId);
      return;
    }
    const rec = this.registry.get(docId);
    if (!rec || !rec.metadata.path) return;
    try {
      const data = await platform.readTextFile(rec.metadata.path);
      const updated = this.registry.replaceContentFromDisk(
        docId,
        data.content,
        data.mtimeMs,
        data.encoding,
        data.lineEnding,
        data.sizeBytes,
        this.host.getView(),
        this.host.getActiveDocId(),
      );
      if (updated) {
        useEditorStore.getState().updateTabMeta(updated);
        this.refreshDiagnosticsForDoc(docId);
      }
      useUiStore.getState().pushToast({
        variant: 'info',
        title: `Reloaded ${data.name}`,
      });
    } catch (err) {
      useUiStore.getState().pushToast({
        variant: 'error',
        title: 'Reload failed',
        description: String(err),
      });
    }
  }

  async closeTab(docId: DocumentId): Promise<boolean> {
    if (boardController.hasBoard(docId)) {
      const closed = await boardController.closeBoardTab(docId);
      if (closed) {
        const nextActive = useEditorStore.getState().activeTabId;
        if (nextActive && !boardController.hasBoard(nextActive)) {
          this.host.switchDocument(nextActive);
        }
        this.scheduleSessionSave();
      }
      return closed;
    }
    const rec = this.registry.get(docId);
    if (!rec) return true;

    if (rec.metadata.isDirty) {
      const choice = await useUiStore.getState().requestConfirm({
        title: 'Unsaved Changes',
        message: `Do you want to save the changes you made to "${rec.metadata.name}"?`,
        confirmLabel: 'Save',
        secondaryLabel: "Don't Save",
        cancelLabel: 'Cancel',
      });
      if (choice === 'cancel') return false;
      if (choice === 'confirm') {
        const saved = await this.saveDocument(docId);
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
    useWorkspaceStore.getState().setDocumentDiagnostics(docId, null);
    useEditorStore.getState().removeTab(docId, nextActive);
    this.host.switchDocument(nextActive);
    this.scheduleSessionSave();
    return true;
  }

  async closeOtherTabs(keepId: DocumentId): Promise<void> {
    const others = useEditorStore
      .getState()
      .tabs.filter((t) => t.id !== keepId && !t.isPinned)
      .map((t) => t.id);
    for (const id of others) {
      const closed = await this.closeTab(id);
      if (!closed) break;
    }
  }

  togglePinTab(docId: DocumentId): void {
    if (boardController.hasBoard(docId)) {
      const existing = boardController.registry.get(docId);
      if (!existing) return;
      const updatedMeta = { ...existing.metadata, isPinned: !existing.metadata.isPinned };
      boardController.registry.patch(docId, (prev) => ({ ...prev, metadata: updatedMeta }));
      useEditorStore.getState().updateTabMeta(updatedMeta);
      this.scheduleSessionSave();
      return;
    }
    const rec = this.registry.get(docId);
    if (!rec) return;
    const updated = this.registry.updateMetadata(docId, { isPinned: !rec.metadata.isPinned });
    if (updated) {
      useEditorStore.getState().updateTabMeta(updated);
      this.scheduleSessionSave();
    }
  }

  async changeDocumentLanguage(docId: DocumentId, languageId: LanguageId): Promise<void> {
    const updated = await this.registry.changeLanguage(
      docId,
      languageId,
      this.host.getView(),
      this.host.getActiveDocId(),
    );
    if (updated) {
      useEditorStore.getState().updateTabMeta(updated);
      this.refreshDiagnosticsForDoc(docId);
    }
  }

  toggleLineEnding(docId: DocumentId): void {
    const rec = this.registry.get(docId);
    if (!rec) return;
    const next: LineEnding = rec.metadata.lineEnding === 'LF' ? 'CRLF' : 'LF';
    const updated = this.registry.updateMetadata(docId, {
      lineEnding: next,
      isDirty: true,
    });
    if (updated) {
      useEditorStore.getState().updateTabMeta(updated);
    }
  }

  handlePathRenamed(oldPath: string, newPath: string): void {
    boardController.handlePathRenamed(oldPath, newPath);
    const normOld = oldPath.replace(/\\/g, '/');
    const normNew = newPath.replace(/\\/g, '/');
    for (const tab of useEditorStore.getState().tabs) {
      if (!tab.path) continue;
      const normTab = tab.path.replace(/\\/g, '/');
      if (normTab === normOld || normTab.startsWith(`${normOld}/`)) {
        const suffix = normTab.slice(normOld.length);
        const updatedPath = `${normNew}${suffix}`;
        const updated = this.registry.updateMetadata(tab.id, {
          path: updatedPath,
          name: basename(updatedPath),
        });
        if (updated) useEditorStore.getState().updateTabMeta(updated);
      }
    }
    this.scheduleSessionSave();
  }

  async handleExternalFsChanges(changedPaths: string[]): Promise<void> {
    const normalizedChanged = new Set(changedPaths.map((p) => p.replace(/\\/g, '/')));
    const root = useWorkspaceStore.getState().workspaceRoot;
    const hasExternalTasksChange = Array.from(normalizedChanged).some(
      (p) => p.endsWith('/.matter/tasks.json') && !isRecentTaskSelfWrite(p),
    );
    if (hasExternalTasksChange) {
      void useTaskStore.getState().handleExternalFileChange();
    }
    void boardController.handleExternalFsChanges(changedPaths);
    if (root) {
      invalidateWorkspaceOverviewCache(root);
      void useWorkspaceStore.getState().refreshDirectory(root);
      void useWorkspaceStore.getState().refreshWorkspaceFiles();
    }

    for (const tab of useEditorStore.getState().tabs) {
      if (!tab.path) continue;
      const norm = tab.path.replace(/\\/g, '/');
      if (!normalizedChanged.has(norm)) continue;
      try {
        const stat = await platform.statFile(tab.path);
        const rec = this.registry.get(tab.id);
        if (!rec) continue;
        if (stat.exists && stat.mtimeMs !== rec.metadata.diskMtimeMs) {
          if (!rec.metadata.isDirty) {
            await this.reloadFromDisk(tab.id);
          } else {
            const updated = this.registry.updateMetadata(tab.id, { externalModified: true });
            if (updated) useEditorStore.getState().updateTabMeta(updated);
          }
        }
      } catch {
        // Ignore transient stat failures
      }
    }
  }

  refreshDiagnosticsForDoc(docId: DocumentId): void {
    const rec = this.registry.get(docId);
    if (!rec) return;
    if (rec.metadata.languageId !== 'json') {
      useWorkspaceStore.getState().setDocumentDiagnostics(docId, null);
      return;
    }
    const text =
      this.host.getActiveDocId() === docId && this.host.getView()
        ? this.host.getView()!.state.doc.toString()
        : rec.state.doc.toString();
    const items = getDiagnosticsForDocument(rec.metadata.languageId, text);
    useWorkspaceStore.getState().setDocumentDiagnostics(docId, {
      name: rec.metadata.name,
      path: rec.metadata.path,
      items,
    });
  }

  scheduleSessionSave(): void {
    if (sessionTimer) clearTimeout(sessionTimer);
    sessionTimer = setTimeout(() => {
      void this.saveSessionNow();
    }, 300);
  }

  async saveSessionNow(): Promise<void> {
    const ws = useWorkspaceStore.getState();
    const ed = useEditorStore.getState();
    const activeTab = ed.tabs.find((t) => t.id === ed.activeTabId);
    await persistence.saveSession({
      lastWorkspace: ws.workspaceRoot,
      recentWorkspaces: ws.recentWorkspaces,
      recentFiles: ws.recentFiles,
      openFilePaths: ed.tabs.map((t) => t.path).filter((p): p is string => Boolean(p)),
      activeFilePath: activeTab?.path ?? null,
      pinnedPaths: ed.tabs
        .filter((t) => t.isPinned && t.path)
        .map((t) => t.path as string),
      sidebarOpen: ws.sidebarOpen,
      sidebarWidth: ws.sidebarWidth,
      bottomPanelOpen: ws.bottomPanelOpen,
      bottomPanelHeight: ws.bottomPanelHeight,
    });
  }

  async restoreSession(): Promise<void> {
    const session = await persistence.loadSession();
    if (!session) return;

    const ws = useWorkspaceStore.getState();
    ws.setRecentWorkspaces(session.recentWorkspaces ?? []);
    ws.setRecentFiles(session.recentFiles ?? []);
    ws.setSidebarOpen(session.sidebarOpen ?? true);
    if (session.sidebarWidth) ws.setSidebarWidth(session.sidebarWidth);
    ws.setBottomPanelOpen(session.bottomPanelOpen ?? false);
    if (session.bottomPanelHeight) ws.setBottomPanelHeight(session.bottomPanelHeight);

    const restoreSessionPref = useSettingsStore.getState().settings.restorePreviousSession;
    if (!restoreSessionPref) return;

    if (session.lastWorkspace) {
      try {
        await ws.openWorkspace(session.lastWorkspace, { silent: true });
      } catch {
        // Workspace may have moved
      }
    }

    const pinnedSet = new Set(session.pinnedPaths ?? []);
    for (const filePath of session.openFilePaths ?? []) {
      await this.openFilePath(filePath, {
        authorizeStandalone: true,
        isPinned: pinnedSet.has(filePath),
      });
    }

    if (session.activeFilePath) {
      const target = this.registry.findByPath(session.activeFilePath);
      if (target) {
        this.switchTab(target.metadata.id);
      }
    }
  }

  resetForTests(): void {
    this.registry.clear();
    boardController.resetForTests();
    this.host.dispose();
    untitledCounter = 1;
    useEditorStore.getState().setTabs([], null);
    useEditorStore.getState().setViewMode('editor');
  }
}

export const editorController = new EditorController();
