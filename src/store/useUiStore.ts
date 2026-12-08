import { create } from 'zustand';

export interface ToastMessage {
  id: string;
  variant: 'info' | 'success' | 'warning' | 'error';
  title: string;
  description?: string;
}

export interface ConfirmDialogRequest {
  title: string;
  message: string;
  confirmLabel: string;
  secondaryLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
  resolve: (choice: 'confirm' | 'secondary' | 'cancel') => void;
}

interface UiState {
  commandPaletteOpen: boolean;
  quickOpenOpen: boolean;
  confirmDialog: ConfirmDialogRequest | null;
  toasts: ToastMessage[];
  openCommandPalette: () => void;
  closeCommandPalette: () => void;
  openQuickOpen: () => void;
  closeQuickOpen: () => void;
  requestConfirm: (
    opts: Omit<ConfirmDialogRequest, 'resolve'>,
  ) => Promise<'confirm' | 'secondary' | 'cancel'>;
  resolveConfirm: (choice: 'confirm' | 'secondary' | 'cancel') => void;
  pushToast: (toast: Omit<ToastMessage, 'id'>) => void;
  dismissToast: (id: string) => void;
}

let toastSeq = 1;

export const useUiStore = create<UiState>((set, get) => ({
  commandPaletteOpen: false,
  quickOpenOpen: false,
  confirmDialog: null,
  toasts: [],

  openCommandPalette() {
    set({ commandPaletteOpen: true, quickOpenOpen: false });
  },
  closeCommandPalette() {
    set({ commandPaletteOpen: false });
  },
  openQuickOpen() {
    set({ quickOpenOpen: true, commandPaletteOpen: false });
  },
  closeQuickOpen() {
    set({ quickOpenOpen: false });
  },

  requestConfirm(opts) {
    return new Promise((resolve) => {
      set({
        confirmDialog: {
          ...opts,
          resolve,
        },
      });
    });
  },

  resolveConfirm(choice) {
    const req = get().confirmDialog;
    set({ confirmDialog: null });
    req?.resolve(choice);
  },

  pushToast(toast) {
    const id = `toast-${toastSeq++}`;
    set((s) => ({ toasts: [...s.toasts.slice(-3), { ...toast, id }] }));
    setTimeout(() => {
      get().dismissToast(id);
    }, 3800);
  },

  dismissToast(id) {
    set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }));
  },
}));
