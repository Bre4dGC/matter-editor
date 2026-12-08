import { create } from 'zustand';

import type { DiagnosticItem } from '@/editor/types';
import {
  platform,
  type DirEntryDto,
  type FileSearchResultDto,
  type WorkspaceFileItem,
} from '@/services/platform';
import { useSettingsStore } from './useSettingsStore';

export type RailSection = 'explorer' | 'search' | 'settings';
export type BottomPanelTab = 'search' | 'output' | 'problems';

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

  openWorkspace: (rootPath: string) => Promise<void>;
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
    set({ bottomPanelHeight: Math.max(140, Math.min(460, height)) });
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

  async openWorkspace(rootPath) {
    const canonical = await platform.authorizeWorkspace(rootPath);
    const excluded = useSettingsStore.getState().settings.excludedDirs;
    const entries = await platform.readDirLazy(canonical, excluded);
    const recentWorkspaces = [
      canonical,
      ...get().recentWorkspaces.filter((w) => w !== canonical),
    ].slice(0, 10);

    set({
      workspaceRoot: canonical,
      recentWorkspaces,
      dirCache: { [canonical]: entries },
      expandedDirs: { [canonical]: true },
      selectedTreePath: canonical,
      searchResults: [],
      searchTotalMatches: 0,
      searchTruncated: false,
      searchError: null,
    });

    get().appendLog('info', `Opened workspace: ${canonical}`);
    void platform.watchWorkspace(canonical).catch(() => {});
    void get().refreshWorkspaceFiles();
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
      set({
        searchResults: res.files,
        searchTotalMatches: res.totalMatches,
        searchTruncated: res.truncated,
        searchLoading: false,
      });
    } catch (err) {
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
