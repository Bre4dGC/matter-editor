import { create } from 'zustand';

import type { CursorMetrics, DocumentId, DocumentMetadata } from '@/editor/types';

export type WorkspaceViewMode = 'editor' | 'settings';

interface EditorStoreState {
  tabs: DocumentMetadata[];
  activeTabId: DocumentId | null;
  viewMode: WorkspaceViewMode;
  setViewMode: (mode: WorkspaceViewMode) => void;
  setTabs: (tabs: DocumentMetadata[], activeTabId: DocumentId | null) => void;
  upsertTab: (meta: DocumentMetadata, activate?: boolean) => void;
  updateTabMeta: (meta: DocumentMetadata) => void;
  removeTab: (id: DocumentId, nextActiveId: DocumentId | null) => void;
  setActiveTabId: (id: DocumentId | null) => void;
  reorderTab: (fromId: DocumentId, toId: DocumentId) => void;
}

/**
 * Holds ONLY tab metadata and active view state.
 * Document text and EditorState live exclusively in DocumentRegistry / CodeMirror 6.
 */
export const useEditorStore = create<EditorStoreState>((set) => ({
  tabs: [],
  activeTabId: null,
  viewMode: 'editor',

  setViewMode(mode) {
    set({ viewMode: mode });
  },

  setTabs(tabs, activeTabId) {
    set({ tabs, activeTabId });
  },

  upsertTab(meta, activate = true) {
    set((state) => {
      const idx = state.tabs.findIndex((t) => t.id === meta.id);
      const tabs =
        idx >= 0
          ? state.tabs.map((t, i) => (i === idx ? meta : t))
          : [...state.tabs, meta];
      return {
        tabs,
        activeTabId: activate ? meta.id : state.activeTabId,
        viewMode: activate ? 'editor' : state.viewMode,
      };
    });
  },

  updateTabMeta(meta) {
    set((state) => ({
      tabs: state.tabs.map((t) => (t.id === meta.id ? meta : t)),
    }));
  },

  removeTab(id, nextActiveId) {
    set((state) => ({
      tabs: state.tabs.filter((t) => t.id !== id),
      activeTabId: state.activeTabId === id ? nextActiveId : state.activeTabId,
    }));
  },

  setActiveTabId(id) {
    set({ activeTabId: id, viewMode: 'editor' });
  },

  reorderTab(fromId, toId) {
    if (fromId === toId) return;
    set((state) => {
      const fromIdx = state.tabs.findIndex((t) => t.id === fromId);
      const toIdx = state.tabs.findIndex((t) => t.id === toId);
      if (fromIdx < 0 || toIdx < 0) return state;
      const next = [...state.tabs];
      const [moved] = next.splice(fromIdx, 1);
      if (!moved) return state;
      next.splice(toIdx, 0, moved);
      return { tabs: next };
    });
  },
}));

interface CursorStoreState {
  metrics: CursorMetrics;
  setMetrics: (metrics: CursorMetrics) => void;
}

/**
 * Isolated store for rAF-throttled cursor & selection indicators in the StatusBar.
 * Separated so cursor movement never re-renders the TabBar, Explorer, or EditorWorkspace.
 */
export const useCursorStore = create<CursorStoreState>((set) => ({
  metrics: {
    line: 1,
    column: 1,
    selectionCount: 1,
    selectedChars: 0,
    totalLines: 1,
  },
  setMetrics(metrics) {
    set({ metrics });
  },
}));
