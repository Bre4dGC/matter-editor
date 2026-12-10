import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { App } from '@/App';
import { editorController } from '@/editor/editorController';
import {
  getVirtualDemoRoot,
  getVirtualNotesRoot,
  getVirtualRustRoot,
  injectVirtualFileForTests,
  platform,
  resetVirtualFsForTests,
} from '@/services/platform';
import {
  DEFAULT_SETTINGS,
  applySettingsToDom,
  resolveEffectiveMotion,
  useSettingsStore,
} from '@/store/useSettingsStore';
import { useUiStore } from '@/store/useUiStore';
import {
  IDLE_SWITCH_STATE,
  clearWorkspaceOverviewCacheForTests,
  useWorkspaceStore,
} from '@/store/useWorkspaceStore';

describe('Phase 1: Living Motion System, Project Switching & Overview Card', () => {
  beforeEach(() => {
    localStorage.clear();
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
    applySettingsToDom(DEFAULT_SETTINGS);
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

  it('switches between workspaces with overview detection (languages, frameworks, git branch) and caches metadata', async () => {
    const inspectSpy = vi.spyOn(platform, 'inspectWorkspace');
    try {
      render(<App />);

      // Open JS/TS workspace
      await useWorkspaceStore.getState().openWorkspace(getVirtualDemoRoot());
      const card = await screen.findByRole('status', { name: 'Project Overview' });
      expect(within(card).getByText('matter-demo')).toBeInTheDocument();
      expect(within(card).getByText('main')).toBeInTheDocument();
      expect(within(card).getByText('TypeScript')).toBeInTheDocument();
      expect(within(card).getByText('React')).toBeInTheDocument();

      // Switch to Rust workspace
      await useWorkspaceStore.getState().openWorkspace(getVirtualRustRoot());
      expect(await screen.findByText('Cargo.toml')).toBeInTheDocument();
      await waitFor(() => {
        const rustCard = screen.getByRole('status', { name: 'Project Overview' });
        expect(within(rustCard).getByText('ferrum-engine')).toBeInTheDocument();
        expect(within(rustCard).getByText('feat/runtime')).toBeInTheDocument();
        expect(within(rustCard).getByText('Rust')).toBeInTheDocument();
        expect(within(rustCard).getByText('100%')).toBeInTheDocument();
        expect(within(rustCard).getByText('Axum')).toBeInTheDocument();
        expect(within(rustCard).getByText('Tokio')).toBeInTheDocument();
      });

      // Switch back to demo workspace -> served from cache without another inspectWorkspace call
      const callsBeforeReturn = inspectSpy.mock.calls.length;
      await useWorkspaceStore.getState().openWorkspace(getVirtualDemoRoot());
      expect(await screen.findByText('package.json')).toBeInTheDocument();
      await waitFor(() => {
        const card = screen.getByRole('status', { name: 'Project Overview' });
        expect(within(card).getByText('matter-demo')).toBeInTheDocument();
        expect(card.parentElement?.className).toContain('justify-center');
      });
      expect(inspectSpy.mock.calls.length).toBe(callsBeforeReturn);

      // Centered ProjectInfoCard auto-dismisses after ~2.6s
      await waitFor(
        () => {
          expect(screen.queryByRole('status', { name: 'Project Overview' })).not.toBeInTheDocument();
        },
        { timeout: 4000 },
      );
    } finally {
      inspectSpy.mockRestore();
    }
  });

  it('handles docs-only workspaces and small samples without misleading percentages', async () => {
    render(<App />);

    // 1. Docs-only workspace: zero languages, zero percentages, no crash
    await useWorkspaceStore.getState().openWorkspace(getVirtualNotesRoot());
    const notesCard = await screen.findByRole('status', { name: 'Project Overview' });
    expect(within(notesCard).getByText('plain-notes')).toBeInTheDocument();
    expect(within(notesCard).getByText('/workspace/plain-notes')).toBeInTheDocument();
    expect(within(notesCard).queryByText(/%/)).not.toBeInTheDocument();

    // 2. Tiny 1-file code workspace (< 1024 bytes & < 3 files): shows language name without %
    injectVirtualFileForTests('/workspace/tiny-script/index.ts', 'export const tiny = 42;\n');
    await useWorkspaceStore.getState().openWorkspace('/workspace/tiny-script');
    await waitFor(() => {
      const card = screen.getByRole('status', { name: 'Project Overview' });
      expect(within(card).getByText('tiny-script')).toBeInTheDocument();
      expect(within(card).getByText('TypeScript')).toBeInTheDocument();
      expect(within(card).queryByText(/%/)).not.toBeInTheDocument();
    });
    expect(useWorkspaceStore.getState().projectOverview?.hasReliableLanguageStats).toBe(false);
  });

  it('recovers cleanly on failed workspace loads and cancels superseded concurrent switches', async () => {
    render(<App />);
    const demo = getVirtualDemoRoot();
    await useWorkspaceStore.getState().openWorkspace(demo);
    expect(await screen.findByText('README.md')).toBeInTheDocument();

    // Attempt to open a non-existent folder -> returns false, restores idle state, preserves Demo workspace
    const failed = await useWorkspaceStore.getState().openWorkspace('/workspace/does-not-exist');
    expect(failed).toBe(false);
    expect(useWorkspaceStore.getState().workspaceRoot).toBe(demo);
    expect(useWorkspaceStore.getState().switchState.phase).toBe('idle');
    expect(screen.getByText('README.md')).toBeInTheDocument();
    expect(await screen.findByText('Unable to open workspace')).toBeInTheDocument();

    // Concurrent race: slow first switch is superseded by second switch
    let resolveSlow!: (v: string) => void;
    const authSpy = vi.spyOn(platform, 'authorizeWorkspace').mockImplementationOnce(
      () =>
        new Promise<string>((resolve) => {
          resolveSlow = resolve;
        }),
    );

    const slowPromise = useWorkspaceStore.getState().openWorkspace(getVirtualNotesRoot());
    const fastPromise = useWorkspaceStore.getState().openWorkspace(getVirtualRustRoot());

    expect(await fastPromise).toBe(true);
    resolveSlow(getVirtualNotesRoot());
    expect(await slowPromise).toBe(false);
    expect(useWorkspaceStore.getState().workspaceRoot).toBe(getVirtualRustRoot());
    authSpy.mockRestore();
  });

  it('persists motion settings, respects OS prefers-reduced-motion, and disables card when toggled off', async () => {
    const user = userEvent.setup();
    render(<App />);

    // Open Settings -> Motion & Workspace controls
    await user.click(screen.getByRole('button', { name: 'Settings' }));
    const offBtn = await screen.findByRole('button', { name: 'Motion Off' });
    await user.click(offBtn);
    expect(document.documentElement.getAttribute('data-motion')).toBe('off');
    expect(useSettingsStore.getState().settings.motionPreference).toBe('off');
    expect(useSettingsStore.getState().effectiveMotion).toBe('off');

    const subtleBtn = screen.getByRole('button', { name: 'Project Transition Subtle' });
    await user.click(subtleBtn);

    const infoCardToggle = screen.getByRole('switch', { name: 'Show Project Information Card' });
    await user.click(infoCardToggle);
    expect(useSettingsStore.getState().settings.showProjectInfoCard).toBe(false);

    // Wait for debounced persistence and re-hydrate
    await new Promise((r) => setTimeout(r, 320));
    await useSettingsStore.getState().hydrate();
    expect(useSettingsStore.getState().settings.motionPreference).toBe('off');
    expect(useSettingsStore.getState().settings.projectTransitionStyle).toBe('subtle');
    expect(useSettingsStore.getState().settings.showProjectInfoCard).toBe(false);

    // Switching workspace with card disabled keeps card hidden
    await useWorkspaceStore.getState().openWorkspace(getVirtualRustRoot());
    await waitFor(() => {
      expect(useWorkspaceStore.getState().workspaceRoot).toBe(getVirtualRustRoot());
    });
    expect(screen.queryByRole('status', { name: 'Project Overview' })).not.toBeInTheDocument();

    // OS prefers-reduced-motion: reduce downgrades 'full' -> 'reduced'
    const originalMatchMedia = window.matchMedia;
    window.matchMedia = vi.fn().mockImplementation((q: string) => ({
      matches: q.includes('prefers-reduced-motion'),
      media: q,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }));
    expect(resolveEffectiveMotion('full')).toBe('reduced');
    expect(resolveEffectiveMotion('off')).toBe('off');
    window.matchMedia = originalMatchMedia;
  });
});
