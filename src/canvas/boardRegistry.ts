import type { BoardHistory } from '@/canvas/history';
import type { BoardDocumentV1, BoardTool } from '@/canvas/schema';
import type { DocumentId, DocumentMetadata } from '@/editor/types';

export interface WorkspaceBoardEntry {
  name: string;
  path: string;
  title: string;
  mtimeMs: number;
}

export interface BoardRecord {
  metadata: DocumentMetadata;
  doc: BoardDocumentV1 | null;
  history: BoardHistory;
  selectedIds: string[];
  activeTool: BoardTool;
  corruptError: string | null;
  versionError: string | null;
  readOnly: boolean;
  saving: boolean;
  saveError: string | null;
  /** Monotonic revision bumped on every visual/record change for useSyncExternalStore */
  revision: number;
}

type Listener = () => void;

export class BoardRegistry {
  private readonly records = new Map<DocumentId, BoardRecord>();
  private readonly docListeners = new Map<DocumentId, Set<Listener>>();
  private readonly listListeners = new Set<Listener>();
  private workspaceBoards: WorkspaceBoardEntry[] = [];
  private loadingBoards = false;
  private listSnapshot: { boards: WorkspaceBoardEntry[]; loading: boolean } = {
    boards: [],
    loading: false,
  };

  has(id: DocumentId): boolean {
    return this.records.has(id);
  }

  get(id: DocumentId): BoardRecord | undefined {
    return this.records.get(id);
  }

  getAll(): BoardRecord[] {
    return Array.from(this.records.values());
  }

  findByPath(path: string): BoardRecord | undefined {
    const norm = path.replace(/\\/g, '/');
    for (const rec of this.records.values()) {
      if (rec.metadata.path?.replace(/\\/g, '/') === norm) {
        return rec;
      }
    }
    return undefined;
  }

  set(id: DocumentId, record: BoardRecord): void {
    this.records.set(id, record);
    this.notifyDoc(id);
  }

  patch(
    id: DocumentId,
    updater: (prev: BoardRecord) => Omit<BoardRecord, 'revision'>,
  ): BoardRecord | null {
    const prev = this.records.get(id);
    if (!prev) return null;
    const nextCore = updater(prev);
    const next: BoardRecord = { ...nextCore, revision: prev.revision + 1 };
    this.records.set(id, next);
    this.notifyDoc(id);
    return next;
  }

  delete(id: DocumentId): void {
    if (!this.records.has(id)) return;
    this.records.delete(id);
    this.notifyDoc(id);
    this.docListeners.delete(id);
  }

  getWorkspaceBoardsSnapshot = (): { boards: WorkspaceBoardEntry[]; loading: boolean } => {
    return this.listSnapshot;
  };

  setWorkspaceBoards(boards: WorkspaceBoardEntry[], loading = false): void {
    this.workspaceBoards = boards;
    this.loadingBoards = loading;
    this.listSnapshot = { boards: this.workspaceBoards, loading: this.loadingBoards };
    this.notifyList();
  }

  setLoadingWorkspaceBoards(loading: boolean): void {
    if (this.loadingBoards === loading) return;
    this.loadingBoards = loading;
    this.listSnapshot = { boards: this.workspaceBoards, loading: this.loadingBoards };
    this.notifyList();
  }

  subscribeDoc(id: DocumentId, listener: Listener): () => void {
    let set = this.docListeners.get(id);
    if (!set) {
      set = new Set();
      this.docListeners.set(id, set);
    }
    set.add(listener);
    return () => {
      const target = this.docListeners.get(id);
      if (target) {
        target.delete(listener);
        if (target.size === 0) this.docListeners.delete(id);
      }
    };
  }

  subscribeList = (listener: Listener): () => void => {
    this.listListeners.add(listener);
    return () => {
      this.listListeners.delete(listener);
    };
  };

  private notifyDoc(id: DocumentId): void {
    const listeners = this.docListeners.get(id);
    if (!listeners) return;
    for (const cb of listeners) cb();
  }

  private notifyList(): void {
    for (const cb of this.listListeners) cb();
  }

  clear(): void {
    const ids = Array.from(this.records.keys());
    this.records.clear();
    for (const id of ids) this.notifyDoc(id);
    this.docListeners.clear();
    this.setWorkspaceBoards([], false);
  }
}
