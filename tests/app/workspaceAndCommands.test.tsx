import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { App } from '@/App';
import { executeCommand } from '@/commands/commandRegistry';
import { editorController } from '@/editor/editorController';
import { getVirtualDemoRoot, platform, resetVirtualFsForTests } from '@/services/platform';
import { DEFAULT_SETTINGS, useSettingsStore } from '@/store/useSettingsStore';
import { useWorkspaceStore } from '@/store/useWorkspaceStore';

describe('Matter Desktop Application Integration', () => {
  beforeEach(() => {
    localStorage.clear();
    resetVirtualFsForTests();
    editorController.resetForTests();
    useSettingsStore.setState({
      settings: DEFAULT_SETTINGS,
      hydrated: false,
      resolvedTheme: 'dark',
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

    // Open Settings view & switch to Monochrome, then verify persistence
    await executeCommand('view.openSettings');
    const monoBtn = await screen.findByRole('button', { name: 'Accent Monochrome' });
    await user.click(monoBtn);
    expect(document.documentElement.getAttribute('data-accent')).toBe('monochrome');

    // Flush debounced persistence and verify re-hydration
    await new Promise((r) => setTimeout(r, 320));
    await useSettingsStore.getState().hydrate();
    expect(useSettingsStore.getState().settings.theme).toBe('light');
    expect(useSettingsStore.getState().settings.accent).toBe('monochrome');
  });
});
