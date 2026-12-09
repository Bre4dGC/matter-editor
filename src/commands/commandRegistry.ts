import { editorController } from '@/editor/editorController';
import { platform } from '@/services/platform';
import { useEditorStore } from '@/store/useEditorStore';
import { useSettingsStore } from '@/store/useSettingsStore';
import { useUiStore } from '@/store/useUiStore';
import { useWorkspaceStore } from '@/store/useWorkspaceStore';

export type CommandCategory = 'File' | 'Editor' | 'View' | 'Search' | 'Workspace' | 'Theme';

export interface MatterCommand {
  id: string;
  title: string;
  category: CommandCategory;
  shortcut?: string;
  run: () => void | Promise<void>;
}

const recentCommandIds: string[] = [];

export function getRecentCommandIds(): string[] {
  return [...recentCommandIds];
}

export function isMacPlatform(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /mac/i.test(navigator.platform);
}

export function formatShortcut(shortcut?: string): string {
  if (!shortcut) return '';
  if (isMacPlatform()) {
    return shortcut.replace(/Ctrl/g, '⌘').replace(/Alt/g, '⌥').replace(/Shift/g, '⇧');
  }
  return shortcut;
}

export const COMMAND_REGISTRY: MatterCommand[] = [
  {
    id: 'file.new',
    title: 'New File',
    category: 'File',
    shortcut: 'Ctrl+N',
    run: async () => {
      await editorController.createNewUntitledFile();
    },
  },
  {
    id: 'file.open',
    title: 'Open File...',
    category: 'File',
    shortcut: 'Ctrl+O',
    run: async () => {
      const picked = await platform.pickOpenFileDialog();
      if (picked) {
        await editorController.openFilePath(picked, { authorizeStandalone: true });
      }
    },
  },
  {
    id: 'workspace.openFolder',
    title: 'Open Folder...',
    category: 'Workspace',
    shortcut: 'Ctrl+K Ctrl+O',
    run: async () => {
      const picked = await platform.pickFolderDialog();
      if (picked) {
        await useWorkspaceStore.getState().openWorkspace(picked);
        editorController.scheduleSessionSave();
      }
    },
  },
  {
    id: 'file.save',
    title: 'Save File',
    category: 'File',
    shortcut: 'Ctrl+S',
    run: async () => {
      await editorController.saveDocument();
    },
  },
  {
    id: 'file.saveAs',
    title: 'Save File As...',
    category: 'File',
    shortcut: 'Ctrl+Shift+S',
    run: async () => {
      await editorController.saveDocumentAs();
    },
  },
  {
    id: 'file.closeTab',
    title: 'Close Active Tab',
    category: 'File',
    shortcut: 'Ctrl+W',
    run: async () => {
      const activeId = useEditorStore.getState().activeTabId;
      if (activeId) {
        await editorController.closeTab(activeId);
      }
    },
  },
  {
    id: 'editor.find',
    title: 'Find in Current File',
    category: 'Search',
    shortcut: 'Ctrl+F',
    run: () => {
      if (!useEditorStore.getState().activeTabId) return;
      useEditorStore.getState().setViewMode('editor');
      editorController.host.openFind();
    },
  },
  {
    id: 'editor.replace',
    title: 'Replace in Current File',
    category: 'Search',
    shortcut: 'Ctrl+H',
    run: () => {
      if (!useEditorStore.getState().activeTabId) return;
      useEditorStore.getState().setViewMode('editor');
      editorController.host.openReplace();
    },
  },
  {
    id: 'search.workspace',
    title: 'Search in Workspace',
    category: 'Search',
    shortcut: 'Ctrl+Shift+F',
    run: () => {
      const ws = useWorkspaceStore.getState();
      useEditorStore.getState().setViewMode('editor');
      ws.setActiveRail('search');
      ws.setSidebarOpen(true);
    },
  },
  {
    id: 'view.quickOpen',
    title: 'Quick Open File',
    category: 'View',
    shortcut: 'Ctrl+P',
    run: () => {
      useUiStore.getState().openQuickOpen();
    },
  },
  {
    id: 'view.commandPalette',
    title: 'Command Palette',
    category: 'View',
    shortcut: 'Ctrl+Shift+P',
    run: () => {
      useUiStore.getState().openCommandPalette();
    },
  },
  {
    id: 'view.toggleSidebar',
    title: 'Toggle Explorer Sidebar',
    category: 'View',
    shortcut: 'Ctrl+B',
    run: () => {
      const ed = useEditorStore.getState();
      const ws = useWorkspaceStore.getState();
      if (ed.viewMode === 'settings') {
        ed.setViewMode('editor');
        if (ws.activeRail === 'settings') {
          ws.setActiveRail('explorer');
        }
        ws.setSidebarOpen(true);
      } else {
        ws.toggleSidebar();
      }
      editorController.scheduleSessionSave();
    },
  },
  {
    id: 'view.toggleBottomPanel',
    title: 'Toggle Bottom Panel',
    category: 'View',
    shortcut: 'Ctrl+J',
    run: () => {
      useWorkspaceStore.getState().toggleBottomPanel();
      editorController.scheduleSessionSave();
    },
  },
  {
    id: 'view.openSettings',
    title: 'Open Settings',
    category: 'View',
    shortcut: 'Ctrl+,',
    run: () => {
      const ed = useEditorStore.getState();
      const ws = useWorkspaceStore.getState();
      if (ed.viewMode === 'settings') {
        if (ws.activeRail === 'settings') {
          ws.setActiveRail('explorer');
        }
        ed.setViewMode('editor');
      } else {
        ed.setViewMode('settings');
      }
    },
  },
  {
    id: 'editor.toggleWordWrap',
    title: 'Toggle Word Wrap',
    category: 'Editor',
    shortcut: 'Alt+Z',
    run: () => {
      const s = useSettingsStore.getState();
      s.updateSettings({ wordWrap: !s.settings.wordWrap });
      editorController.syncEditorSettings();
    },
  },
  {
    id: 'editor.nextTab',
    title: 'Switch to Next Tab',
    category: 'Editor',
    shortcut: 'Ctrl+Tab',
    run: () => {
      const { tabs, activeTabId } = useEditorStore.getState();
      if (tabs.length < 2) return;
      const idx = tabs.findIndex((t) => t.id === activeTabId);
      const next = tabs[(idx + 1) % tabs.length];
      if (next) editorController.switchTab(next.id);
    },
  },
  {
    id: 'editor.prevTab',
    title: 'Switch to Previous Tab',
    category: 'Editor',
    shortcut: 'Ctrl+Shift+Tab',
    run: () => {
      const { tabs, activeTabId } = useEditorStore.getState();
      if (tabs.length < 2) return;
      const idx = tabs.findIndex((t) => t.id === activeTabId);
      const prev = tabs[(idx - 1 + tabs.length) % tabs.length];
      if (prev) editorController.switchTab(prev.id);
    },
  },
  {
    id: 'theme.toggleLightDark',
    title: 'Toggle Light / Dark Theme',
    category: 'Theme',
    run: () => {
      const store = useSettingsStore.getState();
      const next = store.resolvedTheme === 'dark' ? 'light' : 'dark';
      store.updateSettings({ theme: next });
    },
  },
  {
    id: 'theme.toggleMonochrome',
    title: 'Toggle Monochrome Accent',
    category: 'Theme',
    run: () => {
      const store = useSettingsStore.getState();
      const next = store.settings.accent === 'monochrome' ? 'cobalt' : 'monochrome';
      store.updateSettings({ accent: next });
    },
  },
  {
    id: 'workspace.refreshExplorer',
    title: 'Refresh File Explorer',
    category: 'Workspace',
    run: async () => {
      const ws = useWorkspaceStore.getState();
      if (ws.workspaceRoot) {
        await ws.refreshDirectory(ws.workspaceRoot);
        await ws.refreshWorkspaceFiles();
      }
    },
  },
  {
    id: 'workspace.collapseExplorer',
    title: 'Collapse All Folders in Explorer',
    category: 'Workspace',
    run: () => {
      useWorkspaceStore.getState().collapseAllDirs();
    },
  },
  {
    id: 'workspace.showOverview',
    title: 'Show Project Overview Card',
    category: 'Workspace',
    run: async () => {
      await useWorkspaceStore.getState().revealProjectCard();
    },
  },
];

export async function executeCommand(id: string): Promise<void> {
  const cmd = COMMAND_REGISTRY.find((c) => c.id === id);
  if (!cmd) return;
  const idx = recentCommandIds.indexOf(id);
  if (idx >= 0) recentCommandIds.splice(idx, 1);
  recentCommandIds.unshift(id);
  if (recentCommandIds.length > 8) recentCommandIds.pop();
  await cmd.run();
}

let pendingChordKUntil = 0;

export function resetShortcutChords(): void {
  pendingChordKUntil = 0;
}

function isModifierOnlyKey(key: string): boolean {
  return key === 'Control' || key === 'Shift' || key === 'Alt' || key === 'Meta';
}

function matchesKey(event: KeyboardEvent, keyChar: string, code: string): boolean {
  return event.code === code || event.key.toLowerCase() === keyChar;
}

function consumeShortcut(event: KeyboardEvent): void {
  event.preventDefault();
  event.stopPropagation();
}

/**
 * Global keyboard shortcut handler coordinated cleanly with CodeMirror 6 and WebView2.
 * Uses physical key codes (`event.code`) alongside `event.key` so shortcuts work
 * across non-Latin keyboard layouts (e.g. Russian ЙЦУКЕН) and intercepts before
 * browser defaults while leaving native editing shortcuts inside CodeMirror untouched.
 */
export function handleGlobalKeyDown(event: KeyboardEvent): boolean {
  if (isModifierOnlyKey(event.key)) {
    return false;
  }

  if (
    event.key === 'Escape' &&
    useWorkspaceStore.getState().switchState.phase === 'switching'
  ) {
    consumeShortcut(event);
    useWorkspaceStore.getState().cancelWorkspaceSwitch();
    return true;
  }

  const mod = isMacPlatform() ? event.metaKey : event.ctrlKey;
  const now = Date.now();

  // Two-step chord: Ctrl+K followed by Ctrl+O (or O) -> Open Folder
  if (pendingChordKUntil > 0) {
    const chordActive = now <= pendingChordKUntil;
    pendingChordKUntil = 0;
    if (chordActive && !event.shiftKey && !event.altKey && matchesKey(event, 'o', 'KeyO')) {
      consumeShortcut(event);
      void executeCommand('workspace.openFolder');
      return true;
    }
  }

  if (mod && !event.altKey && !event.shiftKey && matchesKey(event, 'k', 'KeyK')) {
    consumeShortcut(event);
    pendingChordKUntil = now + 1500;
    return true;
  }

  if (mod && !event.altKey && event.shiftKey && matchesKey(event, 'p', 'KeyP')) {
    consumeShortcut(event);
    const ui = useUiStore.getState();
    if (ui.commandPaletteOpen) {
      ui.closeCommandPalette();
    } else {
      void executeCommand('view.commandPalette');
    }
    return true;
  }

  if (mod && !event.altKey && !event.shiftKey && matchesKey(event, 'p', 'KeyP')) {
    consumeShortcut(event);
    const ui = useUiStore.getState();
    if (ui.quickOpenOpen) {
      ui.closeQuickOpen();
    } else {
      void executeCommand('view.quickOpen');
    }
    return true;
  }

  if (mod && !event.altKey && !event.shiftKey && matchesKey(event, 's', 'KeyS')) {
    consumeShortcut(event);
    void executeCommand('file.save');
    return true;
  }

  if (mod && !event.altKey && event.shiftKey && matchesKey(event, 's', 'KeyS')) {
    consumeShortcut(event);
    void executeCommand('file.saveAs');
    return true;
  }

  if (mod && !event.altKey && !event.shiftKey && matchesKey(event, 'n', 'KeyN')) {
    consumeShortcut(event);
    void executeCommand('file.new');
    return true;
  }

  if (mod && !event.altKey && !event.shiftKey && matchesKey(event, 'o', 'KeyO')) {
    consumeShortcut(event);
    void executeCommand('file.open');
    return true;
  }

  if (mod && !event.altKey && !event.shiftKey && matchesKey(event, 'b', 'KeyB')) {
    consumeShortcut(event);
    void executeCommand('view.toggleSidebar');
    return true;
  }

  if (mod && !event.altKey && !event.shiftKey && matchesKey(event, 'j', 'KeyJ')) {
    consumeShortcut(event);
    void executeCommand('view.toggleBottomPanel');
    return true;
  }

  if (mod && !event.altKey && !event.shiftKey && matchesKey(event, 'w', 'KeyW')) {
    consumeShortcut(event);
    void executeCommand('file.closeTab');
    return true;
  }

  if (mod && !event.altKey && event.shiftKey && matchesKey(event, 'f', 'KeyF')) {
    consumeShortcut(event);
    void executeCommand('search.workspace');
    return true;
  }

  if (mod && !event.altKey && !event.shiftKey && matchesKey(event, ',', 'Comma')) {
    consumeShortcut(event);
    void executeCommand('view.openSettings');
    return true;
  }

  if (event.altKey && !mod && !event.shiftKey && matchesKey(event, 'z', 'KeyZ')) {
    consumeShortcut(event);
    void executeCommand('editor.toggleWordWrap');
    return true;
  }

  if (event.ctrlKey && !event.altKey && (event.key === 'Tab' || event.code === 'Tab')) {
    consumeShortcut(event);
    void executeCommand(event.shiftKey ? 'editor.prevTab' : 'editor.nextTab');
    return true;
  }

  if (mod && !event.altKey && !event.shiftKey && matchesKey(event, 'f', 'KeyF')) {
    consumeShortcut(event);
    void executeCommand('editor.find');
    return true;
  }

  if (mod && !event.altKey && !event.shiftKey && matchesKey(event, 'h', 'KeyH')) {
    consumeShortcut(event);
    void executeCommand('editor.replace');
    return true;
  }

  // Block accidental WebView reload shortcuts from discarding unsaved desktop state
  if (
    event.key === 'F5' ||
    (mod && !event.altKey && matchesKey(event, 'r', 'KeyR'))
  ) {
    event.preventDefault();
    return true;
  }

  return false;
}
