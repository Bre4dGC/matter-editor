import { create } from 'zustand';

import type { DiagnosticItem } from '@/editor/types';
import {
  platform,
  type DirEntryDto,
  type FileSearchResultDto,
  type WorkspaceFileItem,
  type WorkspaceOverviewDto,
} from '@/services/platform';
import { useSettingsStore } from './useSettingsStore';
import { useTaskStore } from './useTaskStore';
import { useUiStore } from './useUiStore';

export type WorkspaceSwitchPhase = 'idle' | 'switching' | 'entering';

export interface WorkspaceSwitchState {
  phase: WorkspaceSwitchPhase;
  targetPath: string | null;
  targetName: string | null;
  previousRoot: string | null;
  generation: number;
  error: string | null;
}

const OVERVIEW_TTL_MS = 60_000;
const overviewCache = new Map<string, { data: WorkspaceOverviewDto; fetchedAt: number; dirty: boolean }>();
let settleTimer: ReturnType<typeof setTimeout> | null = null;

export function invalidateWorkspaceOverviewCache(rootPath?: string | null): void {
  if (!rootPath) {
    for (const entry of overviewCache.values()) entry.dirty = true;
    return;
  }
  const entry = overviewCache.get(rootPath);
  if (entry) entry.dirty = true;
}

export function clearWorkspaceOverviewCacheForTests(): void {
  overviewCache.clear();
  if (settleTimer) {
    clearTimeout(settleTimer);
    settleTimer = null;
  }
}

function freshCachedOverview(root: string): WorkspaceOverviewDto | null {
  const entry = overviewCache.get(root);
  if (!entry || entry.dirty || Date.now() - entry.fetchedAt > OVERVIEW_TTL_MS) return null;
  return entry.data;
}

function basenameOf(path: string): string {
  return path.split(/[/\\]/).filter(Boolean).pop() ?? path;
}

export const IDLE_SWITCH_STATE: WorkspaceSwitchState = {
  phase: 'idle',
  targetPath: null,
  targetName: null,
  previousRoot: null,
  generation: 0,
  error: null,
};

export type RailSection = 'explorer' | 'search' | 'tasks' | 'canvas' | 'settings';
export type BottomPanelTab = 'search' | 'output' | 'problems' | 'terminal';

export interface OutputLogEntry {
  id: number;
  timestamp: string;
  level: 'info' | 'warn' | 'error';
  message: string;
}

export interface SearchOptions {
  caseSensitive: boolean;
  wholeWord: boolean;
  useRegex: boolean;
}

interface WorkspaceState {
  workspaceRoot: string | null;
  recentWorkspaces: string[];
  recentFiles: string[];
  dirCache: Record<string, DirEntryDto[]>;
  expandedDirs: Record<string, boolean>;
  selectedTreePath: string | null;
  workspaceFiles: WorkspaceFileItem[];
  loadingDirs: Record<string, boolean>;

  activeRail: RailSection;
  sidebarOpen: boolean;
  sidebarWidth: number;
  bottomPanelOpen: boolean;
  bottomPanelTab: BottomPanelTab;
  bottomPanelHeight: number;

  searchQuery: string;
  searchOptions: SearchOptions;
  searchResults: FileSearchResultDto[];
  searchTotalMatches: number;
  searchTruncated: boolean;
  searchLoading: boolean;
  searchError: string | null;

  outputLogs: OutputLogEntry[];
  diagnosticsByDoc: Record<string, { name: string; path: string | null; items: DiagnosticItem[] }>;

  switchState: WorkspaceSwitchState;
  workspaceSwitchSeq: number;
  projectOverview: WorkspaceOverviewDto | null;
  projectCardVisible: boolean;

  cancelWorkspaceSwitch: () => void;
  dismissProjectCard: () => void;
  revealProjectCard: () => Promise<void>;

  setActiveRail: (rail: RailSection) => void;
  setSidebarOpen: (open: boolean) => void;
  toggleSidebar: () => void;
  setSidebarWidth: (width: number) => void;
  setBottomPanelOpen: (open: boolean) => void;
  toggleBottomPanel: () => void;
  setBottomPanelTab: (tab: BottomPanelTab) => void;
  setBottomPanelHeight: (height: number) => void;
  setSelectedTreePath: (path: string | null) => void;

  setRecentWorkspaces: (paths: string[]) => void;
  setRecentFiles: (paths: string[]) => void;
  recordRecentFile: (path: string) => void;

  openWorkspace: (rootPath: string, options?: { silent?: boolean }) => Promise<boolean>;
  refreshDirectory: (dirPath: string) => Promise<void>;
  toggleDirExpanded: (dirPath: string) => Promise<void>;
  collapseAllDirs: () => void;
  refreshWorkspaceFiles: () => Promise<void>;

  setSearchQuery: (query: string) => void;
  setSearchOptions: (patch: Partial<SearchOptions>) => void;
  runWorkspaceSearch: (overrideQuery?: string) => Promise<void>;
  clearSearch: () => void;

  appendLog: (level: OutputLogEntry['level'], message: string) => void;
  setDocumentDiagnostics: (
    docId: string,
    info: { name: string; path: string | null; items: DiagnosticItem[] } | null,
  ) => void;
}

let logSeq = 1;

function formatTime(): string {
  const now = new Date();
  return now.toTimeString().slice(0, 8);
}

export const useWorkspaceStore = create<WorkspaceState>((set, get) => ({
  workspaceRoot: null,
  recentWorkspaces: [],
  recentFiles: [],
  dirCache: {},
  expandedDirs: {},
  selectedTreePath: null,
  workspaceFiles: [],
  loadingDirs: {},

  activeRail: 'explorer',
  sidebarOpen: true,
  sidebarWidth: 268,
  bottomPanelOpen: false,
  bottomPanelTab: 'output',
  bottomPanelHeight: 220,

  searchQuery: '',
  searchOptions: {
    caseSensitive: false,
    wholeWord: false,
    useRegex: false,
  },
  searchResults: [],
  searchTotalMatches: 0,
  searchTruncated: false,
  searchLoading: false,
  searchError: null,

  outputLogs: [
    {
      id: 0,
      timestamp: formatTime(),
      level: 'info',
      message: 'Matter editor initialized (CodeMirror 6 engine ready).',
    },
  ],
  diagnosticsByDoc: {},

  switchState: IDLE_SWITCH_STATE,
  workspaceSwitchSeq: 0,
  projectOverview: null,
  projectCardVisible: false,

  cancelWorkspaceSwitch() {
    const s = get().switchState;
    if (s.phase !== 'switching') return;
    // Bump generation so the in-flight load is discarded; keep current workspace intact.
    set({ switchState: { ...IDLE_SWITCH_STATE, generation: s.generation + 1 } });
    get().appendLog('info', `Cancelled switching to ${s.targetName ?? 'workspace'}`);
  },

  dismissProjectCard() {
    set({ projectCardVisible: false });
  },

  async revealProjectCard() {
    const root = get().workspaceRoot;
    if (!root) return;
    const cached = freshCachedOverview(root);
    if (cached) {
      set({ projectOverview: cached, projectCardVisible: true });
      return;
    }
    try {
      const excluded = useSettingsStore.getState().settings.excludedDirs;
      const overview = await platform.inspectWorkspace(root, excluded);
      if (get().workspaceRoot !== root) return;
      overviewCache.set(root, { data: overview, fetchedAt: Date.now(), dirty: false });
      set({ projectOverview: overview, projectCardVisible: true });
    } catch (err) {
      get().appendLog('warn', `Project overview unavailable: ${String(err)}`);
    }
  },

  setActiveRail(rail) {
    set({ activeRail: rail });
  },

  setSidebarOpen(open) {
    set({ sidebarOpen: open });
  },

  toggleSidebar() {
    set((s) => ({ sidebarOpen: !s.sidebarOpen }));
  },

  setSidebarWidth(width) {
    set({ sidebarWidth: Math.max(200, Math.min(480, width)) });
  },

  setBottomPanelOpen(open) {
    set({ bottomPanelOpen: open });
  },

  toggleBottomPanel() {
    set((s) => ({ bottomPanelOpen: !s.bottomPanelOpen }));
  },

  setBottomPanelTab(tab) {
    set({ bottomPanelTab: tab, bottomPanelOpen: true });
  },

  setBottomPanelHeight(height) {
    set({ bottomPanelHeight: Math.max(140, Math.min(560, height)) });
  },

  setSelectedTreePath(path) {
    set({ selectedTreePath: path });
  },

  setRecentWorkspaces(paths) {
    set({ recentWorkspaces: paths });
  },

  setRecentFiles(paths) {
    set({ recentFiles: paths });
  },

  recordRecentFile(path) {
    set((s) => ({
      recentFiles: [path, ...s.recentFiles.filter((p) => p !== path)].slice(0, 20),
    }));
  },

  async openWorkspace(rootPath, options) {
    await useTaskStore.getState().flushPendingSave();
    const { boardController } = await import('@/canvas/boardController');
    await boardController.flushAllPendingSaves();
    if (settleTimer) {
      clearTimeout(settleTimer);
      settleTimer = null;
    }
    const gen = get().switchState.generation + 1;
    const previousRoot = get().workspaceRoot;
    set({
      switchState: {
        phase: 'switching',
        targetPath: rootPath,
        targetName: basenameOf(rootPath),
        previousRoot,
        generation: gen,
        error: null,
      },
      projectCardVisible: false,
    });

    const isCurrent = () => get().switchState.generation === gen;

    try {
      const canonical = await platform.authorizeWorkspace(rootPath);
      if (!isCurrent()) return false;
      const excluded = useSettingsStore.getState().settings.excludedDirs;
      const entries = await platform.readDirLazy(canonical, excluded);
      if (!isCurrent()) return false;

      const recentWorkspaces = [
        canonical,
        ...get().recentWorkspaces.filter((w) => w !== canonical),
      ].slice(0, 10);
      const cached = freshCachedOverview(canonical);
      const name = basenameOf(canonical);

      set({
        workspaceRoot: canonical,
        recentWorkspaces,
        dirCache: { [canonical]: entries },
        expandedDirs: { [canonical]: true },
        selectedTreePath: canonical,
        searchResults: [],
        searchTotalMatches: 0,
        searchTruncated: false,
        searchLoading: false,
        searchError: null,
        projectOverview: cached,
        workspaceSwitchSeq: get().workspaceSwitchSeq + 1,
        switchState: {
          phase: 'entering',
          targetPath: canonical,
          targetName: name,
          previousRoot,
          generation: gen,
          error: null,
        },
      });

      get().appendLog('info', `Opened workspace: ${canonical}`);
      void platform.windowControls.setTitle(`${name} — Matter`).catch(() => {});
      if (previousRoot && previousRoot !== canonical) {
        void platform.unwatchWorkspace().catch(() => {});
      }
      void platform.watchWorkspace(canonical).catch(() => {});
      void get().refreshWorkspaceFiles();
      void useTaskStore.getState().loadForWorkspace(canonical);
      void boardController.refreshWorkspaceBoards(canonical);

      // Prefetch top-level subdirectories in background so expanding a folder has zero disk-IPC delay
      const topSubdirs = entries.filter((e) => e.isDir).slice(0, 12);
      if (topSubdirs.length > 0) {
        void Promise.all(
          topSubdirs.map(async (dir) => {
            try {
              const subEntries = await platform.readDirLazy(dir.path, excluded);
              if (get().workspaceRoot !== canonical) return;
              set((s) => (s.dirCache[dir.path] ? s : { dirCache: { ...s.dirCache, [dir.path]: subEntries } }));
            } catch {
              // Ignore prefetch errors on unreadable dirs
            }
          }),
        );
      }

      const wantsCard = !options?.silent && useSettingsStore.getState().settings.showProjectInfoCard;
      if (cached) {
        if (wantsCard) set({ projectCardVisible: true });
      } else {
        void platform
          .inspectWorkspace(canonical, excluded)
          .then((overview) => {
            overviewCache.set(canonical, { data: overview, fetchedAt: Date.now(), dirty: false });
            if (get().switchState.generation !== gen || get().workspaceRoot !== canonical) return;
            set({ projectOverview: overview, projectCardVisible: wantsCard });
          })
          .catch((err: unknown) => {
            get().appendLog('warn', `Project overview unavailable: ${String(err)}`);
          });
      }

      const settle = () => {
        if (get().switchState.generation === gen && get().switchState.phase === 'entering') {
          set({ switchState: { ...get().switchState, phase: 'idle' } });
        }
      };
      if (useSettingsStore.getState().effectiveMotion === 'off') {
        settle();
      } else {
        settleTimer = setTimeout(settle, 180);
      }
      return true;
    } catch (err) {
      if (!isCurrent()) return false;
      const msg = err instanceof Error ? err.message : String(err);
      set({ switchState: { ...IDLE_SWITCH_STATE, generation: gen, error: msg } });
      get().appendLog('error', `Failed to open workspace ${rootPath}: ${msg}`);
      useUiStore.getState().pushToast({
        variant: 'error',
        title: 'Unable to open workspace',
        description: msg,
      });
      return false;
    }
  },

  async refreshDirectory(dirPath) {
    const excluded = useSettingsStore.getState().settings.excludedDirs;
    set((s) => ({ loadingDirs: { ...s.loadingDirs, [dirPath]: true } }));
    try {
      const entries = await platform.readDirLazy(dirPath, excluded);
      set((s) => ({
        dirCache: { ...s.dirCache, [dirPath]: entries },
        loadingDirs: { ...s.loadingDirs, [dirPath]: false },
      }));
    } catch (err) {
      set((s) => ({ loadingDirs: { ...s.loadingDirs, [dirPath]: false } }));
      get().appendLog('error', `Failed to read directory ${dirPath}: ${String(err)}`);
    }
  },

  async toggleDirExpanded(dirPath) {
    const isExpanded = Boolean(get().expandedDirs[dirPath]);
    if (isExpanded) {
      set((s) => ({ expandedDirs: { ...s.expandedDirs, [dirPath]: false } }));
      return;
    }
    set((s) => ({ expandedDirs: { ...s.expandedDirs, [dirPath]: true } }));
    if (!get().dirCache[dirPath]) {
      await get().refreshDirectory(dirPath);
    }
  },

  collapseAllDirs() {
    const root = get().workspaceRoot;
    set({ expandedDirs: root ? { [root]: true } : {} });
  },

  async refreshWorkspaceFiles() {
    const root = get().workspaceRoot;
    if (!root) {
      set({ workspaceFiles: [] });
      return;
    }
    const excluded = useSettingsStore.getState().settings.excludedDirs;
    try {
      const files = await platform.listWorkspaceFiles(root, excluded);
      if (get().workspaceRoot !== root) return;
      set({ workspaceFiles: files });
    } catch {
      // Non-fatal
    }
  },

  setSearchQuery(query) {
    set({ searchQuery: query });
  },

  setSearchOptions(patch) {
    set((s) => ({ searchOptions: { ...s.searchOptions, ...patch } }));
  },

  async runWorkspaceSearch(overrideQuery) {
    const root = get().workspaceRoot;
    const query = overrideQuery ?? get().searchQuery;
    if (!root || !query.trim()) {
      set({
        searchResults: [],
        searchTotalMatches: 0,
        searchTruncated: false,
        searchLoading: false,
        searchError: null,
      });
      return;
    }

    const { searchOptions } = get();
    const excluded = useSettingsStore.getState().settings.excludedDirs;
    set({ searchLoading: true, searchError: null });
    try {
      const res = await platform.searchWorkspace(root, query, {
        ...searchOptions,
        excludedDirs: excluded,
        maxResults: 500,
      });
      if (get().workspaceRoot !== root) return;
      set({
        searchResults: res.files,
        searchTotalMatches: res.totalMatches,
        searchTruncated: res.truncated,
        searchLoading: false,
      });
    } catch (err) {
      if (get().workspaceRoot !== root) return;
      set({
        searchLoading: false,
        searchError: err instanceof Error ? err.message : String(err),
      });
    }
  },

  clearSearch() {
    set({
      searchQuery: '',
      searchResults: [],
      searchTotalMatches: 0,
      searchTruncated: false,
      searchError: null,
    });
  },

  appendLog(level, message) {
    const entry: OutputLogEntry = {
      id: logSeq++,
      timestamp: formatTime(),
      level,
      message,
    };
    set((s) => ({ outputLogs: [...s.outputLogs.slice(-199), entry] }));
  },

  setDocumentDiagnostics(docId, info) {
    set((s) => {
      const next = { ...s.diagnosticsByDoc };
      if (!info || info.items.length === 0) {
        delete next[docId];
      } else {
        next[docId] = info;
      }
      return { diagnosticsByDoc: next };
    });
  },
}));
