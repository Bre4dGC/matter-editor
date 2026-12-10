import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { App } from '@/App';
import { executeCommand, resetShortcutChords } from '@/commands/commandRegistry';
import { editorController } from '@/editor/editorController';
import { getVirtualDemoRoot, platform, resetVirtualFsForTests } from '@/services/platform';
import { DEFAULT_SETTINGS, useSettingsStore } from '@/store/useSettingsStore';
import { useUiStore } from '@/store/useUiStore';
import {
  IDLE_SWITCH_STATE,
  clearWorkspaceOverviewCacheForTests,
  useWorkspaceStore,
} from '@/store/useWorkspaceStore';

describe('Matter Desktop Application Integration', () => {
  beforeEach(() => {
    localStorage.clear();
    resetShortcutChords();
    clearWorkspaceOverviewCacheForTests();
    resetVirtualFsForTests();
    editorController.resetForTests();
    useUiStore.setState({
      commandPaletteOpen: false,
      quickOpenOpen: false,
      confirmDialog: null,
      toasts: [],
    });
    useSettingsStore.setState({
      settings: DEFAULT_SETTINGS,
      hydrated: false,
      resolvedTheme: 'dark',
      effectiveMotion: 'full',
    });
    useWorkspaceStore.setState({
      workspaceRoot: null,
      recentWorkspaces: [],
      recentFiles: [],
      dirCache: {},
      expandedDirs: {},
      selectedTreePath: null,
      workspaceFiles: [],
      sidebarOpen: true,
      activeRail: 'explorer',
      bottomPanelOpen: false,
      searchQuery: '',
      searchResults: [],
      searchTotalMatches: 0,
      diagnosticsByDoc: {},
      switchState: IDLE_SWITCH_STATE,
      workspaceSwitchSeq: 0,
      projectOverview: null,
      projectCardVisible: false,
    });
  });

  afterEach(() => {
    editorController.resetForTests();
  });

  it('opens a workspace, navigates Explorer, creates/renames/deletes files, and opens documents in CodeMirror', async () => {
    const user = userEvent.setup();
    render(<App />);

    // Open demo workspace
    const root = getVirtualDemoRoot();
    await useWorkspaceStore.getState().openWorkspace(root);

    // Explorer shows root entries lazily
    expect(await screen.findByText('README.md')).toBeInTheDocument();
    expect(screen.getByText('src')).toBeInTheDocument();

    // Expand 'src' folder lazily
    await user.click(screen.getByText('src'));
    expect(await screen.findByText('main.ts')).toBeInTheDocument();

    // Open main.ts in CodeMirror
    await user.click(screen.getByText('main.ts'));
    await waitFor(() => {
      expect(editorController.host.getActiveContent()).toContain('greetEditor');
    });

    // Create a new file via platform & refresh Explorer
    const created = await platform.createEntry(root, 'hello.ts', false);
    await useWorkspaceStore.getState().refreshDirectory(root);
    expect(await screen.findByText('hello.ts')).toBeInTheDocument();

    // Rename file
    const renamed = await platform.renameEntry(created, 'hello-renamed.ts');
    await useWorkspaceStore.getState().refreshDirectory(root);
    expect(await screen.findByText('hello-renamed.ts')).toBeInTheDocument();

    // Delete file
    await platform.deleteEntry(renamed);
    await useWorkspaceStore.getState().refreshDirectory(root);
    expect(screen.queryByText('hello-renamed.ts')).not.toBeInTheDocument();
  });

  it('detects unsaved edits, prompts before closing dirty tabs, and saves cleanly', async () => {
    const user = userEvent.setup();
    render(<App />);
    const root = getVirtualDemoRoot();
    await useWorkspaceStore.getState().openWorkspace(root);
    await editorController.openFilePath(`${root}/README.md`);

    const view = editorController.host.getView()!;
    view.dispatch({ changes: { from: 0, insert: '<!-- edited -->\n' } });

    await waitFor(() => {
      expect(screen.getByText('Unsaved')).toBeInTheDocument();
    });

    // Attempt to close dirty tab -> confirmation dialog appears
    await user.click(screen.getByRole('button', { name: 'Close README.md' }));
    expect(await screen.findByText('Unsaved Changes')).toBeInTheDocument();

    // Cancel keeps tab open
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByText('Unsaved Changes')).not.toBeInTheDocument();
    expect(editorController.host.getActiveContent()).toContain('<!-- edited -->');

    // Explicit save marks clean and writes to storage
    await executeCommand('file.save');
    await waitFor(() => {
      expect(screen.getByText('Saved')).toBeInTheDocument();
    });
    const onDisk = await platform.readTextFile(`${root}/README.md`);
    expect(onDisk.content).toContain('<!-- edited -->');
  });

  it('supports Quick Open, Command Palette, theme switching, and preference persistence', async () => {
    const user = userEvent.setup();
    render(<App />);
    const root = getVirtualDemoRoot();
    await useWorkspaceStore.getState().openWorkspace(root);

    // Quick Open (Ctrl+P)
    await user.keyboard('{Control>}p{/Control}');
    const quickInput = await screen.findByLabelText('Quick Open filename');
    await user.type(quickInput, 'Counter');
    await user.keyboard('{Enter}');
    await waitFor(() => {
      expect(editorController.host.getActiveContent()).toContain('function Counter');
    });

    // Command Palette (Ctrl+Shift+P) -> toggle light/dark theme
    await user.keyboard('{Control>}{Shift>}P{/Shift}{/Control}');
    const cmdInput = await screen.findByLabelText('Search commands');
    await user.type(cmdInput, 'Toggle Light');
    await user.keyboard('{Enter}');
    await waitFor(() => {
      expect(document.documentElement.getAttribute('data-theme')).toBe('light');
    });

    // Open Settings view, toggle Accent Cobalt -> Monochrome, then verify persistence
    await executeCommand('view.openSettings');
    const cobaltBtn = await screen.findByRole('button', { name: 'Accent Cobalt' });
    await user.click(cobaltBtn);
    expect(document.documentElement.getAttribute('data-accent')).toBe('cobalt');
    const monoBtn = await screen.findByRole('button', { name: 'Accent Monochrome' });
    await user.click(monoBtn);
    expect(document.documentElement.getAttribute('data-accent')).toBe('monochrome');

    // Flush debounced persistence and verify re-hydration
    await new Promise((r) => setTimeout(r, 320));
    await useSettingsStore.getState().hydrate();
    expect(useSettingsStore.getState().settings.theme).toBe('light');
    expect(useSettingsStore.getState().settings.accent).toBe('monochrome');
  });

  it('handles hotkeys across non-Latin keyboard layouts, Ctrl+K Ctrl+O chords, and scales UI font size up to 20px', async () => {
    render(<App />);

    // Chord Ctrl+K -> Ctrl+O on Russian layout ('л' / KeyK -> 'щ' / KeyO) opens demo workspace
    const chordK = new KeyboardEvent('keydown', {
      key: 'л',
      code: 'KeyK',
      ctrlKey: true,
      bubbles: true,
      cancelable: true,
    });
    window.dispatchEvent(chordK);
    expect(chordK.defaultPrevented).toBe(true);

    const chordO = new KeyboardEvent('keydown', {
      key: 'щ',
      code: 'KeyO',
      ctrlKey: true,
      bubbles: true,
      cancelable: true,
    });
    window.dispatchEvent(chordO);
    expect(chordO.defaultPrevented).toBe(true);
    expect(await screen.findByText('README.md')).toBeInTheDocument();

    // Ctrl+P on Russian layout ('з' / KeyP) prevents browser Print default and toggles Quick Open
    const ctrlPRussian = new KeyboardEvent('keydown', {
      key: 'з',
      code: 'KeyP',
      ctrlKey: true,
      bubbles: true,
      cancelable: true,
    });
    window.dispatchEvent(ctrlPRussian);
    expect(ctrlPRussian.defaultPrevented).toBe(true);
    expect(await screen.findByLabelText('Quick Open filename')).toBeInTheDocument();

    // Pressing Ctrl+P again closes Quick Open cleanly
    const ctrlPClose = new KeyboardEvent('keydown', {
      key: 'з',
      code: 'KeyP',
      ctrlKey: true,
      bubbles: true,
      cancelable: true,
    });
    window.dispatchEvent(ctrlPClose);
    expect(ctrlPClose.defaultPrevented).toBe(true);
    await waitFor(() => {
      expect(screen.queryByLabelText('Quick Open filename')).not.toBeInTheDocument();
    });

    // Ctrl+, on Russian layout ('б' / Comma) opens Settings and allows UI font size up to 20px
    const ctrlComma = new KeyboardEvent('keydown', {
      key: 'б',
      code: 'Comma',
      ctrlKey: true,
      bubbles: true,
      cancelable: true,
    });
    window.dispatchEvent(ctrlComma);
    expect(ctrlComma.defaultPrevented).toBe(true);

    const uiFontSlider = await screen.findByLabelText('Interface font size');
    expect(uiFontSlider).toHaveAttribute('max', '20');
    fireEvent.change(uiFontSlider, { target: { value: '20' } });
    expect(useSettingsStore.getState().settings.uiFontSize).toBe(20);
    expect(document.documentElement.style.getPropertyValue('--matter-ui-font-size')).toBe('20px');
  });

  it('replaces native browser context menu with custom M3 context menu across editor and shell while preserving Explorer menus', async () => {
    const user = userEvent.setup();
    const { container } = render(<App />);

    await user.click(screen.getByRole('button', { name: 'Open Folder' }));
    const readmeNode = await screen.findByText('README.md');
    await user.click(readmeNode);

    const cmEditor = await waitFor(() => {
      const el = container.querySelector('.cm-editor');
      expect(el).toBeTruthy();
      return el as HTMLElement;
    });

    // Right-click inside CodeMirror editor prevents browser default and shows custom menu
    const cmCtx = new MouseEvent('contextmenu', {
      bubbles: true,
      cancelable: true,
      clientX: 320,
      clientY: 220,
    });
    cmEditor.dispatchEvent(cmCtx);
    expect(cmCtx.defaultPrevented).toBe(true);

    const menu = await screen.findByRole('menu', { name: 'Matter Context Menu' });
    expect(menu).toBeInTheDocument();
    expect(screen.getByRole('menuitem', { name: /Select All/i })).toBeInTheDocument();
    expect(screen.getByRole('menuitem', { name: /Find in File/i })).toBeInTheDocument();

    // Selecting "Select All" selects the active CodeMirror document content
    await user.click(screen.getByRole('menuitem', { name: /Select All/i }));
    await waitFor(() => {
      expect(screen.queryByRole('menu', { name: 'Matter Context Menu' })).not.toBeInTheDocument();
    });
    const view = editorController.host.getView();
    expect(view?.state.selection.main.to).toBe(view?.state.doc.length);

    // Right-click on Explorer tree item does not trigger GlobalContextMenu
    const treeItem = readmeNode.closest('[role="treeitem"]') as HTMLElement;
    fireEvent.contextMenu(treeItem, { clientX: 90, clientY: 160 });
    expect(screen.queryByRole('menu', { name: 'Matter Context Menu' })).not.toBeInTheDocument();

    // Right-click on workspace shell opens shell actions
    const titleHeader = screen.getByLabelText('Open Quick Open and Command Center');
    const shellCtx = new MouseEvent('contextmenu', {
      bubbles: true,
      cancelable: true,
      clientX: 400,
      clientY: 20,
    });
    titleHeader.dispatchEvent(shellCtx);
    expect(shellCtx.defaultPrevented).toBe(true);
    expect(await screen.findByRole('menu', { name: 'Matter Context Menu' })).toBeInTheDocument();
    expect(screen.getByRole('menuitem', { name: /New Diagram Board/i })).toBeInTheDocument();
  });
});
