import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { App } from '@/App';
import {
  COMMAND_REGISTRY,
  handleGlobalKeyDown,
  resetShortcutChords,
} from '@/commands/commandRegistry';
import { editorController } from '@/editor/editorController';
import {
  __setVirtualTerminalFailNextSpawn,
  platform,
  resetVirtualFsForTests,
} from '@/services/platform';
import { useSettingsStore } from '@/store/useSettingsStore';
import { useTerminalStore } from '@/store/useTerminalStore';
import { useWorkspaceStore } from '@/store/useWorkspaceStore';
import { terminalManager } from '@/terminal/terminalManager';

describe('Phase 2: Integrated Interactive Terminal', () => {
  beforeEach(async () => {
    localStorage.clear();
    resetShortcutChords();
    __setVirtualTerminalFailNextSpawn(null);
    await terminalManager.disposeAll();
    resetVirtualFsForTests();
    editorController.resetForTests();

    useWorkspaceStore.setState({
      workspaceRoot: null,
      recentWorkspaces: [],
      recentFiles: [],
      dirCache: {},
      expandedDirs: {},
      selectedTreePath: null,
      workspaceFiles: [],
      bottomPanelOpen: false,
      bottomPanelTab: 'output',
      sidebarOpen: true,
      activeRail: 'explorer',
    });
  });

  afterEach(async () => {
    await terminalManager.disposeAll();
    cleanup();
    vi.restoreAllMocks();
  });

  it('does not auto-spawn on workspace open; spawns in workspace root, runs normal & interactive commands, handles Ctrl+C and clear', async () => {
    const user = userEvent.setup();
    render(<App />);

    // Open demo workspace -> Terminal must NOT auto-spawn
    await user.click(screen.getByRole('button', { name: 'Open Folder' }));
    await screen.findByText('README.md');
    expect(useTerminalStore.getState().sessions).toHaveLength(0);

    // Open Bottom Panel -> switch to Terminal tab -> Empty State shown
    useWorkspaceStore.getState().setBottomPanelTab('terminal');
    expect(await screen.findByText('Interactive Terminal')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /New Terminal/i })).toBeInTheDocument();

    // Launch first terminal session explicitly
    await user.click(screen.getByRole('button', { name: /New Terminal/i }));

    await waitFor(() => {
      expect(useTerminalStore.getState().sessions).toHaveLength(1);
    });
    const session = useTerminalStore.getState().sessions[0]!;
    expect(session.cwd).toBe('/workspace/matter-demo');
    expect(session.status).toBe('active');
    expect(screen.getByRole('tab', { name: new RegExp(session.title) })).toBeInTheDocument();

    // Wait for initial prompt in xterm buffer
    await waitFor(() => {
      expect(terminalManager.getBufferTextForTests(session.id)).toContain('PS /workspace/matter-demo>');
    });

    // Normal command execution
    await terminalManager.sendInput(session.id, 'echo hello-matter\r');
    await waitFor(() => {
      expect(terminalManager.getBufferTextForTests(session.id)).toContain('hello-matter');
    });

    // Interactive command awaiting input (`Read-Host`)
    await terminalManager.sendInput(session.id, 'read-host Token\r');
    await waitFor(() => {
      expect(terminalManager.getBufferTextForTests(session.id)).toContain('Token:');
    });
    await terminalManager.sendInput(session.id, 'm3-expressive\r');
    await waitFor(() => {
      expect(terminalManager.getBufferTextForTests(session.id)).toContain('Got: m3-expressive');
    });

    // Interrupted command via Ctrl+C (\x03) returns cleanly to prompt without killing session
    await terminalManager.sendInput(session.id, 'sleep 10\r');
    await waitFor(() => {
      expect(terminalManager.getBufferTextForTests(session.id)).toContain('Waiting');
    });
    await terminalManager.sendInput(session.id, '\x03');
    await waitFor(() => {
      expect(terminalManager.getBufferTextForTests(session.id)).toContain('^C');
    });
    expect(useTerminalStore.getState().sessions[0]?.status).toBe('active');

    // Clear terminal
    await user.click(screen.getByRole('button', { name: 'Clear Terminal' }));
    await waitFor(() => {
      expect(terminalManager.getBufferTextForTests(session.id)).not.toContain('hello-matter');
    });
  });

  it('supports multiple independent sessions, switching, resizing height, and closing individual sessions cleanly', async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.click(screen.getByRole('button', { name: 'Open Folder' }));
    await screen.findByText('README.md');
    useWorkspaceStore.getState().setBottomPanelTab('terminal');

    await user.click(await screen.findByRole('button', { name: /New Terminal/i }));
    await waitFor(() => expect(useTerminalStore.getState().sessions).toHaveLength(1));
    const s1 = useTerminalStore.getState().sessions[0]!;

    // Create second terminal session via toolbar "+" button
    await user.click(screen.getByRole('button', { name: 'New Terminal Session' }));
    await waitFor(() => expect(useTerminalStore.getState().sessions).toHaveLength(2));
    const s2 = useTerminalStore.getState().sessions[1]!;
    expect(useTerminalStore.getState().activeSessionId).toBe(s2.id);

    // Send distinct commands to each session and confirm buffer isolation
    await terminalManager.sendInput(s1.id, 'echo first-session\r');
    await terminalManager.sendInput(s2.id, 'echo second-session\r');

    await waitFor(() => {
      expect(terminalManager.getBufferTextForTests(s1.id)).toContain('first-session');
      expect(terminalManager.getBufferTextForTests(s2.id)).toContain('second-session');
    });
    expect(terminalManager.getBufferTextForTests(s1.id)).not.toContain('second-session');
    expect(terminalManager.getBufferTextForTests(s2.id)).not.toContain('first-session');

    // Switch back to session 1
    await user.click(screen.getByRole('tab', { name: new RegExp(s1.title) }));
    expect(useTerminalStore.getState().activeSessionId).toBe(s1.id);

    // Resize panel height cleanly within allowed range
    useWorkspaceStore.getState().setBottomPanelHeight(320);
    expect(useWorkspaceStore.getState().bottomPanelHeight).toBe(320);

    // Close session 1 -> session 2 stays active cleanly
    await user.click(screen.getByRole('button', { name: `Close ${s1.title}` }));
    await waitFor(() => {
      expect(useTerminalStore.getState().sessions).toHaveLength(1);
    });
    expect(useTerminalStore.getState().activeSessionId).toBe(s2.id);
  });

  it('distinguishes exited sessions from active ones and handles failed shell launches cleanly', async () => {
    const user = userEvent.setup();
    render(<App />);

    useWorkspaceStore.getState().setBottomPanelTab('terminal');

    // Inject shell launch failure on next spawn
    __setVirtualTerminalFailNextSpawn('PowerShell executable unavailable in test environment');
    await user.click(await screen.findByRole('button', { name: /New Terminal/i }));

    expect(await screen.findByText('Unable to start terminal session')).toBeInTheDocument();
    expect(
      screen.getByText('PowerShell executable unavailable in test environment'),
    ).toBeInTheDocument();
    expect(useTerminalStore.getState().sessions).toHaveLength(0);

    // Retry succeeds cleanly
    await user.click(screen.getByRole('button', { name: 'Retry' }));
    await waitFor(() => expect(useTerminalStore.getState().sessions).toHaveLength(1));
    const s = useTerminalStore.getState().sessions[0]!;

    // Exit shell process -> UI shows distinct terminated status + Restart / Close controls
    await terminalManager.sendInput(s.id, 'exit 7\r');
    await waitFor(() => {
      expect(useTerminalStore.getState().sessions[0]?.status).toBe('exited');
    });
    expect(useTerminalStore.getState().sessions[0]?.exitCode).toBe(7);
    expect(screen.getByText('Shell process exited with code 7.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Restart' })).toBeInTheDocument();

    // Restart replaces exited session cleanly with a new active session
    await user.click(screen.getByRole('button', { name: 'Restart' }));
    await waitFor(() => {
      const curr = useTerminalStore.getState().sessions;
      expect(curr).toHaveLength(1);
      expect(curr[0]?.status).toBe('active');
      expect(curr[0]?.id).not.toBe(s.id);
    });
  });

  it('arbitrates capture-phase shortcuts so terminal keys pass to PTY while global shell keys work', async () => {
    const toggleSpy = vi
      .spyOn(COMMAND_REGISTRY.find((c) => c.id === 'view.toggleBottomPanel')!, 'run')
      .mockImplementation(() => {});
    const closeTabSpy = vi
      .spyOn(COMMAND_REGISTRY.find((c) => c.id === 'file.closeTab')!, 'run')
      .mockImplementation(() => {});

    const host = document.createElement('div');
    host.className = 'matter-terminal-host';
    const input = document.createElement('textarea');
    host.appendChild(input);
    document.body.appendChild(host);

    try {
      // Ctrl+C and Ctrl+W focused inside terminal must NOT be intercepted by Matter
      const ctrlC = new KeyboardEvent('keydown', { key: 'c', code: 'KeyC', ctrlKey: true, cancelable: true });
      Object.defineProperty(ctrlC, 'target', { value: input });
      expect(handleGlobalKeyDown(ctrlC)).toBe(false);

      const ctrlW = new KeyboardEvent('keydown', { key: 'w', code: 'KeyW', ctrlKey: true, cancelable: true });
      Object.defineProperty(ctrlW, 'target', { value: input });
      expect(handleGlobalKeyDown(ctrlW)).toBe(false);
      expect(closeTabSpy).not.toHaveBeenCalled();

      // Ctrl+J focused inside terminal still toggles Bottom Panel globally
      const ctrlJ = new KeyboardEvent('keydown', { key: 'j', code: 'KeyJ', ctrlKey: true, cancelable: true });
      Object.defineProperty(ctrlJ, 'target', { value: input });
      expect(handleGlobalKeyDown(ctrlJ)).toBe(true);
      await waitFor(() => expect(toggleSpy).toHaveBeenCalledTimes(1));

      // Outside terminal, Ctrl+W closes active editor tab normally
      const outerInput = document.createElement('div');
      document.body.appendChild(outerInput);
      const outerCtrlW = new KeyboardEvent('keydown', {
        key: 'w',
        code: 'KeyW',
        ctrlKey: true,
        cancelable: true,
      });
      Object.defineProperty(outerCtrlW, 'target', { value: outerInput });
      expect(handleGlobalKeyDown(outerCtrlW)).toBe(true);
      await waitFor(() => expect(closeTabSpy).toHaveBeenCalledTimes(1));
      outerInput.remove();
    } finally {
      host.remove();
      void useSettingsStore.getState();
      void platform.terminal.listShells();
    }
  });
});
