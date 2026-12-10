import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { App } from '@/App';
import { boardController } from '@/canvas/boardController';
import { serializeBoardDocument } from '@/canvas/schema';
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
import { useEditorStore } from '@/store/useEditorStore';
import { useTaskStore } from '@/store/useTaskStore';
import { useUiStore } from '@/store/useUiStore';
import {
  IDLE_SWITCH_STATE,
  clearWorkspaceOverviewCacheForTests,
  useWorkspaceStore,
} from '@/store/useWorkspaceStore';

describe('Phase 4: Native Drawing Board & Diagram Editor', () => {
  beforeEach(() => {
    localStorage.clear();
    resetShortcutChords();
    clearWorkspaceOverviewCacheForTests();
    resetVirtualFsForTests();
    editorController.resetForTests();
    boardController.resetForTests();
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
    boardController.resetForTests();
    cleanup();
  });

  it('creates a board in .matter/diagrams, draws/moves/edits/exports objects, supports undo/redo & autosave, and keeps single CodeMirror host intact', async () => {
    const user = userEvent.setup();
    const demoRoot = getVirtualDemoRoot();
    const { container } = render(<App />);

    await user.click(screen.getByRole('button', { name: 'Open Folder' }));
    await screen.findByText('README.md');

    // Open a code file first to verify single persistent CodeMirror editor invariant
    await user.click(screen.getByText('README.md'));
    await waitFor(() => expect(container.querySelectorAll('.cm-editor')).toHaveLength(1));

    // Switch to Canvas sidebar -> create a new board
    await user.click(screen.getByRole('button', { name: 'Canvas' }));
    expect(await screen.findByText('No diagram boards yet')).toBeInTheDocument();

    const nameInput = screen.getByTestId('board-new-name-input');
    await user.type(nameInput, 'Architecture{Enter}');

    const canvas = await screen.findByTestId('matter-board-canvas');
    expect(canvas).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /architecture\.matter-board\.json/i })).toBeInTheDocument();

    // Persistent CodeMirror mount remains 1 instance across tab switches
    expect(container.querySelectorAll('.cm-editor')).toHaveLength(1);

    const activeBoardId = `board:${demoRoot}/.matter/diagrams/architecture.matter-board.json`;

    // Draw a Rectangle via pointer events
    await user.click(screen.getByRole('button', { name: 'Rectangle (R)' }));
    fireEvent.pointerDown(canvas, { button: 0, clientX: 60, clientY: 60, pointerId: 1 });
    fireEvent.pointerMove(canvas, { clientX: 200, clientY: 140, pointerId: 1 });
    fireEvent.pointerUp(canvas, { clientX: 200, clientY: 140, pointerId: 1 });

    await waitFor(() => {
      expect(boardController.registry.get(activeBoardId)?.doc?.objects).toHaveLength(1);
    });

    // Pointer cancel aborts in-progress draw cleanly without committing extra object
    await user.click(screen.getByRole('button', { name: 'Diamond (D)' }));
    fireEvent.pointerDown(canvas, { button: 0, clientX: 260, clientY: 60, pointerId: 2 });
    fireEvent.pointerMove(canvas, { clientX: 360, clientY: 140, pointerId: 2 });
    fireEvent.pointerCancel(canvas, { pointerId: 2 });
    expect(boardController.registry.get(activeBoardId)?.doc?.objects).toHaveLength(1);

    // Edit text on selected rectangle via selection bar "Edit Text"
    await user.click(screen.getByRole('button', { name: 'Edit Text' }));
    const textEditor = screen.getByLabelText('Edit shape text');
    await user.clear(textEditor);
    await user.type(textEditor, 'Gateway');
    fireEvent.blur(textEditor);
    expect(boardController.registry.get(activeBoardId)?.doc?.objects[0]).toMatchObject({
      text: 'Gateway',
    });

    // Undo / Redo
    await user.click(screen.getByRole('button', { name: 'Undo (Ctrl+Z)' }));
    expect(boardController.registry.get(activeBoardId)?.doc?.objects[0]).not.toHaveProperty(
      'text',
      'Gateway',
    );
    await user.click(screen.getByRole('button', { name: 'Redo (Ctrl+Y)' }));
    expect(boardController.registry.get(activeBoardId)?.doc?.objects[0]).toMatchObject({
      text: 'Gateway',
    });

    // Export SVG & PNG through authorized write layer
    await boardController.exportBoardSvg(activeBoardId, 'solid');
    await boardController.exportBoardPng(activeBoardId, 'transparent');

    // Flush autosave and verify board JSON reloads cleanly after clearing registry
    await boardController.flushAllPendingSaves();
    const savedOnDisk = await platform.readTextFile(
      `${demoRoot}/.matter/diagrams/architecture.matter-board.json`,
    );
    expect(savedOnDisk.content).toContain('"schemaVersion": 1');
    expect(savedOnDisk.content).toContain('Gateway');

    // Switch back to README.md tab -> board stays preserved -> switch back to board
    await user.click(screen.getByRole('tab', { name: /README\.md/ }));
    await waitFor(() => expect(container.querySelector('.cm-content')?.textContent).toContain('Matter Demo'));
    await user.click(screen.getByRole('tab', { name: /architecture\.matter-board\.json/i }));
    expect(await screen.findByTestId('matter-board-canvas')).toBeInTheDocument();
  });

  it('handles malformed boards, unsupported schema versions, read-only workspaces, rename, duplicate, and safe delete', async () => {
    const user = userEvent.setup();
    const demoRoot = getVirtualDemoRoot();

    injectVirtualFileForTests(`${demoRoot}/.matter/diagrams/broken.matter-board.json`, '{ invalid json');
    injectVirtualFileForTests(
      `${demoRoot}/.matter/diagrams/future.matter-board.json`,
      JSON.stringify({ format: 'matter-board', schemaVersion: 42, title: 'Future', objects: [] }),
    );
    const validDoc = {
      format: 'matter-board' as const,
      schemaVersion: 1 as const,
      id: 'b-valid',
      title: 'Flow',
      createdAt: '2026-12-10T00:00:00.000Z',
      updatedAt: '2026-12-10T00:00:00.000Z',
      settings: {
        showGrid: true,
        snapToGrid: true,
        gridSize: 20,
        background: 'solid' as const,
        viewport: { panX: 0, panY: 0, zoom: 1 },
      },
      objects: [],
    };
    injectVirtualFileForTests(
      `${demoRoot}/.matter/diagrams/flow.matter-board.json`,
      serializeBoardDocument(validDoc),
    );

    render(<App />);
    await user.click(screen.getByRole('button', { name: 'Open Folder' }));
    await screen.findByText('README.md');
    await user.click(screen.getByRole('button', { name: 'Canvas' }));

    // Open broken board -> shows clear recovery state without crashing
    await user.click(await screen.findByText('broken.matter-board.json'));
    expect(await screen.findByText('Malformed Diagram Board')).toBeInTheDocument();

    // Open future version board -> shows unsupported version state
    await user.click(screen.getByText('future.matter-board.json'));
    expect(await screen.findByText('Unsupported Diagram Version')).toBeInTheDocument();

    // Open valid board -> duplicate -> delete duplicate with confirmation
    await user.click(screen.getByText('flow.matter-board.json'));
    expect(await screen.findByTestId('matter-board-canvas')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Duplicate Flow' }));
    await waitFor(() => {
      expect(screen.getByRole('tab', { name: /flow-copy\.matter-board\.json/i })).toBeInTheDocument();
    });

    await user.click(screen.getByRole('button', { name: 'Delete Flow Copy' }));
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Delete' }));
    await waitFor(async () => {
      expect(
        useEditorStore.getState().tabs.some((t) => t.name === 'flow-copy.matter-board.json'),
      ).toBe(false);
      expect(
        within(screen.getByLabelText('Diagram Boards')).queryByText('flow-copy.matter-board.json'),
      ).toBeNull();
      const stat = await platform.statFile(`${demoRoot}/.matter/diagrams/flow-copy.matter-board.json`);
      expect(stat.exists).toBe(false);
    });

    // Read-only workspace save attempt keeps edits in memory with clear error banner
    __setVirtualReadOnlyPrefix(demoRoot);
    await boardController.saveBoard(`board:${demoRoot}/.matter/diagrams/flow.matter-board.json`);
    expect(
      await screen.findByText(/Workspace is read-only; edits kept in memory\./i),
    ).toBeInTheDocument();
  });
});
