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
      useWorkspaceStore.getState().toggleSidebar();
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
      useEditorStore.getState().setViewMode('settings');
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

/**
 * Global keyboard shortcut handler coordinated cleanly with CodeMirror 6.
 * Leaves native editing shortcuts inside CodeMirror untouched.
 */
export function handleGlobalKeyDown(event: KeyboardEvent): boolean {
  const mod = isMacPlatform() ? event.metaKey : event.ctrlKey;
  const key = event.key.toLowerCase();

  if (mod && event.shiftKey && key === 'p') {
    event.preventDefault();
    void executeCommand('view.commandPalette');
    return true;
  }
  if (mod && !event.shiftKey && key === 'p') {
    event.preventDefault();
    void executeCommand('view.quickOpen');
    return true;
  }
  if (mod && !event.shiftKey && key === 's') {
    event.preventDefault();
    void executeCommand('file.save');
    return true;
  }
  if (mod && event.shiftKey && key === 's') {
    event.preventDefault();
    void executeCommand('file.saveAs');
    return true;
  }
  if (mod && !event.shiftKey && key === 'n') {
    event.preventDefault();
    void executeCommand('file.new');
    return true;
  }
  if (mod && !event.shiftKey && key === 'o') {
    event.preventDefault();
    void executeCommand('file.open');
    return true;
  }
  if (mod && !event.shiftKey && key === 'b') {
    event.preventDefault();
    void executeCommand('view.toggleSidebar');
    return true;
  }
  if (mod && !event.shiftKey && key === 'j') {
    event.preventDefault();
    void executeCommand('view.toggleBottomPanel');
    return true;
  }
  if (mod && !event.shiftKey && key === 'w') {
    event.preventDefault();
    void executeCommand('file.closeTab');
    return true;
  }
  if (mod && event.shiftKey && key === 'f') {
    event.preventDefault();
    void executeCommand('search.workspace');
    return true;
  }
  if (mod && !event.shiftKey && key === ',') {
    event.preventDefault();
    void executeCommand('view.openSettings');
    return true;
  }
  if (event.altKey && !mod && key === 'z') {
    event.preventDefault();
    void executeCommand('editor.toggleWordWrap');
    return true;
  }
  if (event.ctrlKey && event.key === 'Tab') {
    event.preventDefault();
    void executeCommand(event.shiftKey ? 'editor.prevTab' : 'editor.nextTab');
    return true;
  }
  if (mod && !event.shiftKey && key === 'f') {
    // Allow CodeMirror's own Ctrl+F when editor is focused; open it when focus is elsewhere
    const target = event.target as HTMLElement | null;
    if (!target?.closest('.cm-editor')) {
      event.preventDefault();
      void executeCommand('editor.find');
      return true;
    }
  }
  if (mod && !event.shiftKey && key === 'h') {
    const target = event.target as HTMLElement | null;
    if (!target?.closest('.cm-editor')) {
      event.preventDefault();
      void executeCommand('editor.replace');
      return true;
    }
  }
  return false;
}
