import {
  AlertTriangle,
  Eraser,
  FolderOpen,
  Plus,
  RotateCcw,
  Terminal as TerminalIcon,
  Trash2,
  X,
} from 'lucide-react';
import { m } from 'motion/react';
import { useEffect, useRef } from 'react';

import { formatShortcut } from '@/commands/commandRegistry';
import { useMotionPreferences } from '@/motion';
import { useSettingsStore } from '@/store/useSettingsStore';
import { useTerminalStore, type TerminalSessionMeta } from '@/store/useTerminalStore';
import { useWorkspaceStore } from '@/store/useWorkspaceStore';
import { terminalManager } from '@/terminal/terminalManager';

function compactPath(fullPath: string): string {
  const parts = fullPath.split(/[/\\]/).filter(Boolean);
  if (parts.length <= 2) return fullPath;
  return `…/${parts.slice(-2).join('/')}`;
}

function StatusDot({ session }: { session: TerminalSessionMeta }) {
  if (session.status === 'active') {
    return (
      <span
        aria-label="Active session"
        className="w-2 h-2 rounded-full bg-[var(--md-sys-color-success)] shrink-0"
      />
    );
  }
  if (session.status === 'starting') {
    return (
      <span
        aria-label="Starting session"
        className="w-2 h-2 rounded-full bg-[var(--md-sys-color-primary)] animate-pulse shrink-0"
      />
    );
  }
  if (session.status === 'error') {
    return (
      <span
        aria-label="Terminated with error"
        className="w-2 h-2 rounded-full bg-[var(--md-sys-color-error)] shrink-0"
      />
    );
  }
  return (
    <span
      aria-label="Session exited"
      className="w-2 h-2 rounded-full border border-[var(--md-sys-color-outline)] bg-transparent shrink-0"
    />
  );
}

export function TerminalPanelView() {
  const sessions = useTerminalStore((s) => s.sessions);
  const activeSessionId = useTerminalStore((s) => s.activeSessionId);
  const pendingLaunchError = useTerminalStore((s) => s.pendingLaunchError);
  const isCreating = useTerminalStore((s) => s.isCreating);

  const workspaceRoot = useWorkspaceStore((s) => s.workspaceRoot);
  const bottomPanelHeight = useWorkspaceStore((s) => s.bottomPanelHeight);

  const resolvedTheme = useSettingsStore((s) => s.resolvedTheme);
  const accent = useSettingsStore((s) => s.settings.accent);
  const fontFamily = useSettingsStore((s) => s.settings.fontFamily);
  const fontSize = useSettingsStore((s) => s.settings.fontSize);
  const { effectiveMotion, isOff, transitions } = useMotionPreferences();

  const hostRef = useRef<HTMLDivElement>(null);
  const activeSession = sessions.find((s) => s.id === activeSessionId) ?? null;

  useEffect(() => {
    const el = hostRef.current;
    if (!el || !activeSessionId) {
      if (el) terminalManager.detachHost(el);
      return;
    }
    terminalManager.attachSession(activeSessionId, el);
    return () => {
      terminalManager.detachHost(el);
    };
  }, [activeSessionId]);

  useEffect(() => {
    terminalManager.syncAppearance();
  }, [resolvedTheme, accent, fontFamily, fontSize, effectiveMotion]);

  useEffect(() => {
    if (!activeSessionId) return;
    const raf = requestAnimationFrame(() => {
      terminalManager.fitSession(activeSessionId);
    });
    return () => cancelAnimationFrame(raf);
  }, [activeSessionId, bottomPanelHeight]);

  // Empty state when no terminal sessions exist
  if (sessions.length === 0) {
    return (
      <div className="flex-1 min-h-0 flex flex-col items-center justify-center p-5 text-center select-none bg-[var(--md-sys-color-surface)]">
        {pendingLaunchError ? (
          <div
            role="alert"
            className="max-w-md w-full rounded-[var(--md-sys-shape-corner-extra-large)] border border-[var(--md-sys-color-error)]/40 bg-[var(--md-sys-color-surface-container-low)] p-4 space-y-3 text-left"
          >
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 text-[var(--md-sys-color-error)] shrink-0 mt-0.5" />
              <div className="min-w-0 space-y-1">
                <div className="font-semibold text-[0.96rem] text-[var(--md-sys-color-on-surface)]">
                  Unable to start terminal session
                </div>
                <p className="text-[0.885rem] text-[var(--md-sys-color-on-surface-variant)] break-words">
                  {pendingLaunchError}
                </p>
              </div>
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => useTerminalStore.getState().setPendingLaunchError(null)}
                className="m3-morph-pill px-3 h-8 text-[0.885rem] font-medium text-[var(--md-sys-color-on-surface-variant)] hover:bg-[var(--md-sys-state-hover)] cursor-pointer"
              >
                Dismiss
              </button>
              <button
                type="button"
                disabled={isCreating}
                onClick={() => void terminalManager.createSession()}
                className="m3-morph-pill inline-flex items-center gap-1.5 px-3.5 h-8 text-[0.885rem] font-semibold bg-[var(--md-sys-color-primary-container)] text-[var(--md-sys-color-on-primary-container)] cursor-pointer disabled:opacity-60"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>{isCreating ? 'Starting...' : 'Retry'}</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="max-w-md space-y-3">
            <div className="inline-flex items-center justify-center w-10 h-10 rounded-[var(--md-sys-shape-corner-large)] bg-[var(--md-sys-color-surface-container-high)] text-[var(--md-sys-color-primary)]">
              <TerminalIcon className="w-5 h-5" strokeWidth={1.85} />
            </div>
            <div className="space-y-1">
              <div className="text-[1rem] font-semibold text-[var(--md-sys-color-on-surface)]">
                Interactive Terminal
              </div>
              <p className="text-[0.885rem] text-[var(--md-sys-color-on-surface-variant)] leading-relaxed">
                Starts an interactive Windows PowerShell session in{' '}
                <span className="font-mono text-[var(--md-sys-color-on-surface)]">
                  {workspaceRoot ? compactPath(workspaceRoot) : 'your user directory'}
                </span>
                . Commands run with your Windows user permissions.
              </p>
            </div>
            <div className="flex items-center justify-center gap-2.5 pt-1">
              <button
                type="button"
                disabled={isCreating}
                onClick={() => void terminalManager.createSession()}
                className="m3-morph-pill inline-flex items-center gap-2 px-4 h-8.5 text-[0.925rem] font-semibold bg-[var(--md-sys-color-primary-container)] text-[var(--md-sys-color-on-primary-container)] cursor-pointer disabled:opacity-60"
              >
                <Plus className="w-4 h-4" strokeWidth={2.1} />
                <span>{isCreating ? 'Starting shell...' : 'New Terminal'}</span>
              </button>
              <span className="text-[0.81rem] text-[var(--md-sys-color-on-surface-variant)] font-mono">
                {formatShortcut('Ctrl+Shift+`')}
              </span>
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="flex-1 min-h-0 flex flex-col bg-[var(--md-sys-color-surface)]">
      {/* Compact monochrome session strip & controls */}
      <div className="flex items-center justify-between gap-2 px-3 py-1.5 border-b border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface-container-low)] shrink-0 select-none">
        <div
          role="tablist"
          aria-label="Terminal Sessions"
          className="flex items-center gap-1 overflow-x-auto min-w-0 py-0.5"
        >
          {sessions.map((session) => {
            const active = session.id === activeSessionId;
            return (
              <div
                key={session.id}
                className={`group relative inline-flex items-center rounded-full text-[0.85rem] shrink-0 transition-colors ${
                  active
                    ? 'text-[var(--md-sys-color-on-secondary-container)] font-semibold'
                    : 'text-[var(--md-sys-color-on-surface-variant)] hover:bg-[var(--md-sys-state-hover)] font-medium'
                }`}
              >
                {active && (
                  isOff ? (
                    <span
                      aria-hidden="true"
                      className="absolute inset-0 rounded-full bg-[var(--md-sys-color-secondary-container)]"
                    />
                  ) : (
                    <m.span
                      layoutId="matter-terminal-session-pill"
                      transition={transitions.tabIndicator}
                      aria-hidden="true"
                      className="absolute inset-0 rounded-full bg-[var(--md-sys-color-secondary-container)]"
                    />
                  )
                )}
                <button
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => {
                    useTerminalStore.getState().setActiveSession(session.id);
                    requestAnimationFrame(() => terminalManager.focusSession(session.id));
                  }}
                  className="relative z-10 inline-flex items-center gap-1.5 pl-2.5 pr-1 h-6.5 cursor-pointer"
                >
                  <StatusDot session={session} />
                  <span>{session.title}</span>
                  {(session.status === 'exited' || session.status === 'error') && (
                    <span className="text-[0.75rem] opacity-75">
                      {session.exitCode !== null ? `(exit ${session.exitCode})` : '(ended)'}
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  aria-label={`Close ${session.title}`}
                  onClick={() => void terminalManager.closeSession(session.id)}
                  className="relative z-10 mr-1 inline-flex items-center justify-center w-4.5 h-4.5 rounded-full opacity-70 hover:opacity-100 hover:bg-[var(--md-sys-state-pressed)] cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            );
          })}
        </div>

        {/* Quiet right controls: active cwd + actions */}
        <div className="flex items-center gap-1 shrink-0">
          {activeSession && (
            <span
              title={activeSession.cwd}
              className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[var(--md-sys-color-surface-container)] border border-[var(--md-sys-color-outline-variant)] text-[0.79rem] font-mono text-[var(--md-sys-color-on-surface-variant)] max-w-[15rem] truncate"
            >
              <FolderOpen className="w-3 h-3 shrink-0" />
              <span className="truncate">{compactPath(activeSession.cwd)}</span>
            </span>
          )}

          <button
            type="button"
            aria-label="New Terminal Session"
            title={`New Terminal Session (${formatShortcut('Ctrl+Shift+`')})`}
            disabled={isCreating}
            onClick={() => void terminalManager.createSession()}
            className="m3-morph-pill flex items-center justify-center w-7 h-7 text-[var(--md-sys-color-on-surface-variant)] hover:bg-[var(--md-sys-state-hover)] hover:text-[var(--md-sys-color-on-surface)] cursor-pointer disabled:opacity-50"
          >
            <Plus className="w-3.5 h-3.5" />
          </button>

          {activeSession && (
            <>
              <button
                type="button"
                aria-label="Clear Terminal"
                title="Clear Terminal"
                onClick={() => terminalManager.clearSession(activeSession.id)}
                className="m3-morph-pill flex items-center justify-center w-7 h-7 text-[var(--md-sys-color-on-surface-variant)] hover:bg-[var(--md-sys-state-hover)] hover:text-[var(--md-sys-color-on-surface)] cursor-pointer"
              >
                <Eraser className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                aria-label="Terminate Terminal Session"
                title="Terminate Session"
                onClick={() => void terminalManager.closeSession(activeSession.id)}
                className="m3-morph-pill flex items-center justify-center w-7 h-7 text-[var(--md-sys-color-on-surface-variant)] hover:bg-[var(--md-sys-state-hover)] hover:text-[var(--md-sys-color-error)] cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </>
          )}
        </div>
      </div>

      {/* Inline spawn error banner if one occurs while another session is open */}
      {pendingLaunchError && (
        <div
          role="alert"
          className="flex items-center justify-between gap-3 px-3 py-1.5 border-b border-[var(--md-sys-color-error)]/40 bg-[var(--md-sys-color-error-container)]/35 text-[0.85rem]"
        >
          <span className="truncate text-[var(--md-sys-color-on-surface)]">
            {pendingLaunchError}
          </span>
          <button
            type="button"
            onClick={() => useTerminalStore.getState().setPendingLaunchError(null)}
            className="px-2 py-0.5 rounded-full text-[0.79rem] font-medium hover:bg-[var(--md-sys-state-hover)] cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Exited session notice strip preserving scrollback above */}
      {activeSession && (activeSession.status === 'exited' || activeSession.status === 'error') && (
        <div
          role="status"
          className="flex items-center justify-between gap-3 px-3 py-1.5 border-b border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface-container)] text-[0.85rem]"
        >
          <span className="text-[var(--md-sys-color-on-surface-variant)] truncate">
            {activeSession.errorMessage
              ? `Session terminated: ${activeSession.errorMessage}`
              : `Shell process exited${activeSession.exitCode !== null ? ` with code ${activeSession.exitCode}` : ''}.`}
          </span>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => void terminalManager.restartSession(activeSession.id)}
              className="m3-morph-pill inline-flex items-center gap-1 px-2.5 h-6 text-[0.81rem] font-medium bg-[var(--md-sys-color-secondary-container)] text-[var(--md-sys-color-on-secondary-container)] cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Restart</span>
            </button>
            <button
              type="button"
              onClick={() => void terminalManager.closeSession(activeSession.id)}
              className="m3-morph-pill px-2.5 h-6 text-[0.81rem] font-medium text-[var(--md-sys-color-on-surface-variant)] hover:bg-[var(--md-sys-state-hover)] cursor-pointer"
            >
              Close
            </button>
          </div>
        </div>
      )}

      {/* Interactive xterm.js viewport */}
      <div
        ref={hostRef}
        data-testid="matter-terminal-host"
        onMouseDown={() => {
          if (activeSessionId) terminalManager.focusSession(activeSessionId);
        }}
        className="matter-terminal-host flex-1 min-h-0 px-3 py-2 overflow-hidden"
      />
    </div>
  );
}
