import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { App } from '@/App';
import { resetShortcutChords } from '@/commands/commandRegistry';
import { editorController } from '@/editor/editorController';
import {
  __setVirtualReadOnlyPrefix,
  getVirtualDemoRoot,
  injectVirtualFileForTests,
  platform,
  resetVirtualFsForTests,
} from '@/services/platform';
import { DEFAULT_SETTINGS, useSettingsStore } from '@/store/useSettingsStore';
import { useTaskStore } from '@/store/useTaskStore';
import { useUiStore } from '@/store/useUiStore';
import {
  IDLE_SWITCH_STATE,
  clearWorkspaceOverviewCacheForTests,
  useWorkspaceStore,
} from '@/store/useWorkspaceStore';

describe('Phase 3: Project Task Manager', () => {
  beforeEach(() => {
    localStorage.clear();
    resetShortcutChords();
    clearWorkspaceOverviewCacheForTests();
    resetVirtualFsForTests();
    editorController.resetForTests();
    useTaskStore.getState().resetForTests();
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
      bottomPanelTab: 'output',
      switchState: IDLE_SWITCH_STATE,
      projectOverview: null,
      projectCardVisible: false,
    });
  });

  afterEach(() => {
    __setVirtualReadOnlyPrefix(null);
    useTaskStore.getState().resetForTests();
    cleanup();
  });

  it('creates tasks via quick-add without eagerly creating .matter, supports full editing & linked file opening, preserves siblings, and supports undo delete', async () => {
    const user = userEvent.setup();
    const demoRoot = getVirtualDemoRoot();
    // Pre-existing sibling inside .matter must never be overwritten
    injectVirtualFileForTests(`${demoRoot}/.matter/notes.txt`, 'keep-sibling');

    render(<App />);

    await user.click(screen.getByRole('button', { name: 'Open Folder' }));
    await screen.findByText('README.md');

    // Opening workspace alone must NOT create .matter/tasks.json
    const preStat = await platform.statFile(`${demoRoot}/.ma/tasks.json`);
    expect(preStat.exists).toBe(false);

    // Navigate to Tasks in NavigationRail
    await user.click(screen.getByRole('button', { name: 'Tasks' }));
    expect(await screen.findByText('No project tasks yet')).toBeInTheDocument();

    // Quick-add task with priority toggle
    await user.click(screen.getByRole('button', { name: /Quick-add priority/i }));
    const quickInput = screen.getByTestId('task-quick-add-input');
    await user.type(quickInput, 'Refactor greetEditor signature{Enter}');

    expect(await screen.findByText('Refactor greetEditor signature')).toBeInTheDocument();

    // Flush debounced save and verify .matter/tasks.json exists while .matter/notes.txt is intact
    await useTaskStore.getState().flushPendingSave();
    const savedTasksFile = await platform.readTextFile(`${demoRoot}/.matter/tasks.json`);
    expect(savedTasksFile.content).toContain('"schemaVersion": 1');
    expect(savedTasksFile.content).toContain('Refactor greetEditor signature');
    const siblingFile = await platform.readTextFile(`${demoRoot}/.matter/notes.txt`);
    expect(siblingFile.content).toBe('keep-sibling');

    // Open Task Detail Panel and edit description, status, due date, tags, and linked file
    await user.click(screen.getByText('Refactor greetEditor signature'));
    const detail = await screen.findByTestId('task-detail-panel');

    await user.type(within(detail).getByLabelText('Notes'), 'Ensure type-safe options');
    await user.click(within(detail).getByRole('button', { name: 'Active' }));

    const dueInput = within(detail).getByLabelText('Due Date');
    fireEvent.change(dueInput, { target: { value: '2026-12-25' } });

    await user.type(within(detail).getByPlaceholderText('Add tag...'), 'refactor{Enter}');
    expect(within(detail).getByText('refactor')).toBeInTheDocument();

    // Link src/main.ts at line 6
    await waitFor(() => {
      expect(within(detail).getByRole('option', { name: 'src/main.ts' })).toBeInTheDocument();
    });
    await user.selectOptions(within(detail).getByLabelText('Linked project file'), 'src/main.ts');
    const lineInput = within(detail).getByLabelText('Linked line number');
    fireEvent.change(lineInput, { target: { value: '6' } });
    fireEvent.blur(lineInput);

    // Clear and re-set due date to verify clearing works
    await user.click(within(detail).getByRole('button', { name: 'Clear Due Date' }));
    expect((within(detail).getByLabelText('Due Date') as HTMLInputElement).value).toBe('');

    // Open linked file in CodeMirror directly from detail card
    await user.click(within(detail).getByRole('button', { name: /src\/main\.ts:6/i }));
    await waitFor(() => {
      expect(document.querySelector('.cm-content')?.textContent).toContain('greetEditor');
    });

    // Return to task list -> verify persistence & reload cleanly
    await user.click(within(detail).getByRole('button', { name: 'All Tasks' }));
    await useTaskStore.getState().flushPendingSave();
    await useTaskStore.getState().loadForWorkspace(demoRoot);
    expect(await screen.findByText('Refactor greetEditor signature')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '#refactor' })).toBeInTheDocument();

    // Delete & Undo restore
    await user.click(
      screen.getByRole('button', { name: 'Delete "Refactor greetEditor signature"' }),
    );
    expect(screen.queryByText('Refactor greetEditor signature')).not.toBeInTheDocument();
    expect(await screen.findByRole('button', { name: 'Undo' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Undo' }));
    expect(await screen.findByText('Refactor greetEditor signature')).toBeInTheDocument();
  });

  it('filters and sorts tasks by query, status, priority, and tag', async () => {
    const user = userEvent.setup();
    const demoRoot = getVirtualDemoRoot();
    injectVirtualFileForTests(
      `${demoRoot}/.matter/tasks.json`,
      JSON.stringify({
        schemaVersion: 1,
        tasks: [
          {
            id: 't-1',
            title: 'Audit keyboard shortcuts',
            status: 'inProgress',
            priority: 'high',
            tags: ['ux'],
            createdAt: '2026-12-09T10:00:00.000Z',
            updatedAt: '2026-12-09T10:00:00.000Z',
          },
          {
            id: 't-2',
            title: 'Write parser benchmarks',
            status: 'todo',
            priority: 'low',
            tags: ['perf'],
            createdAt: '2026-12-09T11:00:00.000Z',
            updatedAt: '2026-12-09T11:00:00.000Z',
          },
          {
            id: 't-3',
            title: 'Document release steps',
            status: 'done',
            priority: 'medium',
            tags: ['docs', 'ux'],
            createdAt: '2026-12-09T12:00:00.000Z',
            updatedAt: '2026-12-09T12:00:00.000Z',
          },
        ],
      }),
    );

    render(<App />);
    await user.click(screen.getByRole('button', { name: 'Open Folder' }));
    await screen.findByText('README.md');
    await user.click(screen.getByRole('button', { name: 'Tasks' }));

    await screen.findByText('Audit keyboard shortcuts');
    expect(screen.getByText('Write parser benchmarks')).toBeInTheDocument();
    expect(screen.getByText('Document release steps')).toBeInTheDocument();

    // Filter by tag #ux
    await user.click(screen.getByRole('button', { name: '#ux' }));
    expect(screen.getByText('Audit keyboard shortcuts')).toBeInTheDocument();
    expect(screen.getByText('Document release steps')).toBeInTheDocument();
    expect(screen.queryByText('Write parser benchmarks')).not.toBeInTheDocument();

    // Combine with status Done
    await user.click(within(screen.getByRole('group', { name: 'Status Filter' })).getByRole('button', { name: 'Done' }));
    expect(screen.queryByText('Audit keyboard shortcuts')).not.toBeInTheDocument();
    expect(screen.getByText('Document release steps')).toBeInTheDocument();

    // Filter by query with no matches -> Clear Filters recovers
    await user.type(screen.getByLabelText('Search tasks'), 'nonexistent');
    expect(await screen.findByText('No matching tasks')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Clear Filters' }));
    expect(await screen.findByText('Write parser benchmarks')).toBeInTheDocument();
  });

  it('handles malformed tasks.json safely, migrates legacy v0 files, and handles read-only workspaces gracefully', async () => {
    const user = userEvent.setup();
    const demoRoot = getVirtualDemoRoot();

    // 1. Corrupt tasks.json -> shows alert, does not crash or clobber disk
    injectVirtualFileForTests(`${demoRoot}/.matter/tasks.json`, '{ invalid json ');
    render(<App />);
    await user.click(screen.getByRole('button', { name: 'Open Folder' }));
    await screen.findByText('README.md');
    await user.click(screen.getByRole('button', { name: 'Tasks' }));

    expect(await screen.findByText(/Invalid JSON in \.matter\/tasks\.json/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Start Fresh' })).toBeInTheDocument();

    // 2. Legacy v0 migration
    injectVirtualFileForTests(
      `${demoRoot}/.matter/tasks.json`,
      JSON.stringify([
        { id: 'old-1', title: 'Legacy v0 item', status: 'in_progress', priority: 'normal' },
      ]),
    );
    await useTaskStore.getState().loadForWorkspace(demoRoot);
    expect(await screen.findByText('Legacy v0 item')).toBeInTheDocument();
    expect(screen.getByText(/Loaded legacy tasks \(v0\)/)).toBeInTheDocument();

    // 3. Read-only workspace handling: edits stay in memory with visible error
    __setVirtualReadOnlyPrefix(demoRoot);
    await user.type(screen.getByTestId('task-quick-add-input'), 'Unsaved in readonly{Enter}');
    expect(await screen.findByText('Unsaved in readonly')).toBeInTheDocument();
    await useTaskStore.getState().saveNow();
    expect(await screen.findByText(/Workspace is read-only/i)).toBeInTheDocument();
    expect(useTaskStore.getState().readOnly).toBe(true);
    expect(screen.getByText('Unsaved in readonly')).toBeInTheDocument();
  });
});
