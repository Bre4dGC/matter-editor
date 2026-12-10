import { create } from 'zustand';

export type TerminalStatus = 'starting' | 'active' | 'exited' | 'error';

export interface TerminalSessionMeta {
  id: string;
  index: number;
  title: string;
  shellName: string;
  cwd: string;
  status: TerminalStatus;
  exitCode: number | null;
  errorMessage: string | null;
  cols: number;
  rows: number;
}

interface TerminalState {
  sessions: TerminalSessionMeta[];
  activeSessionId: string | null;
  pendingLaunchError: string | null;
  isCreating: boolean;

  addSession: (meta: TerminalSessionMeta, activate?: boolean) => void;
  setActiveSession: (id: string | null) => void;
  updateSession: (id: string, patch: Partial<TerminalSessionMeta>) => void;
  removeSession: (id: string) => void;
  setPendingLaunchError: (message: string | null) => void;
  setIsCreating: (creating: boolean) => void;
  resetForTests: () => void;
}

export const useTerminalStore = create<TerminalState>((set) => ({
  sessions: [],
  activeSessionId: null,
  pendingLaunchError: null,
  isCreating: false,

  addSession(meta, activate = true) {
    set((state) => ({
      sessions: [...state.sessions, meta],
      activeSessionId: activate ? meta.id : state.activeSessionId,
      pendingLaunchError: null,
    }));
  },

  setActiveSession(id) {
    set({ activeSessionId: id });
  },

  updateSession(id, patch) {
    set((state) => ({
      sessions: state.sessions.map((s) => (s.id === id ? { ...s, ...patch } : s)),
    }));
  },

  removeSession(id) {
    set((state) => {
      const idx = state.sessions.findIndex((s) => s.id === id);
      if (idx < 0) return state;
      const nextSessions = state.sessions.filter((s) => s.id !== id);
      let nextActive = state.activeSessionId;
      if (state.activeSessionId === id) {
        const replacement = nextSessions[Math.min(idx, nextSessions.length - 1)] ?? null;
        nextActive = replacement ? replacement.id : null;
      }
      return {
        sessions: nextSessions,
        activeSessionId: nextActive,
      };
    });
  },

  setPendingLaunchError(message) {
    set({ pendingLaunchError: message });
  },

  setIsCreating(creating) {
    set({ isCreating: creating });
  },

  resetForTests() {
    set({
      sessions: [],
      activeSessionId: null,
      pendingLaunchError: null,
      isCreating: false,
    });
  },
}));
