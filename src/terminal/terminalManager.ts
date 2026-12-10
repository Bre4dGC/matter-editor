import type { FitAddon as FitAddonType } from '@xterm/addon-fit';
import type { IDisposable, Terminal as XTermType } from '@xterm/xterm';

import { handleGlobalKeyDown } from '@/commands/commandRegistry';
import { platform, type TerminalExitEvent, type TerminalOutputEvent, type TerminalShellId } from '@/services/platform';
import { useSettingsStore } from '@/store/useSettingsStore';
import { useTerminalStore } from '@/store/useTerminalStore';
import { useWorkspaceStore } from '@/store/useWorkspaceStore';
import { buildMatterTerminalTheme } from '@/terminal/terminalTheme';

const TERMINAL_SCROLLBACK = 2500;
const DEFAULT_COLS = 80;
const DEFAULT_ROWS = 20;

interface XtermModulePair {
  Terminal: typeof XTermType;
  FitAddon: typeof FitAddonType;
}

interface TerminalRuntimeRecord {
  id: string;
  xterm: XTermType;
  fitAddon: FitAddonType;
  containerEl: HTMLDivElement;
  opened: boolean;
  disposables: IDisposable[];
  lastCols: number;
  lastRows: number;
  status: 'active' | 'exited' | 'closed';
}

let cachedXtermModules: Promise<XtermModulePair> | null = null;

async function loadXtermModules(): Promise<XtermModulePair> {
  if (!cachedXtermModules) {
    cachedXtermModules = Promise.all([
      import('@xterm/xterm'),
      import('@xterm/addon-fit'),
    ]).then(([xtermPkg, fitPkg]) => ({
      Terminal: xtermPkg.Terminal,
      FitAddon: fitPkg.FitAddon,
    }));
  }
  return cachedXtermModules;
}

class TerminalManager {
  private readonly records = new Map<string, TerminalRuntimeRecord>();
  private readonly pendingEarlyOutput = new Map<string, string[]>();
  private readonly closedSessionIds = new Set<string>();
  private activeSpawns = 0;
  private readonly hostObservers = new WeakMap<
    HTMLElement,
    { observer: ResizeObserver; rafId: number | null; sessionId: string }
  >();
  private eventsSubscribed = false;
  private subscribePromise: Promise<void> | null = null;
  private unsubOutput: (() => void) | null = null;
  private unsubExit: (() => void) | null = null;
  private sessionOrdinal = 1;

  private async ensureSubscribed(): Promise<void> {
    if (this.eventsSubscribed) return;
    if (!this.subscribePromise) {
      this.subscribePromise = Promise.all([
        platform.terminal.subscribeOutput((ev) => this.handleOutput(ev)),
        platform.terminal.subscribeExit((ev) => this.handleExit(ev)),
      ]).then(([unsubOut, unsubEx]) => {
        this.unsubOutput = unsubOut;
        this.unsubExit = unsubEx;
        this.eventsSubscribed = true;
      });
    }
    return this.subscribePromise;
  }

  private handleOutput(ev: TerminalOutputEvent): void {
    if (this.closedSessionIds.has(ev.sessionId)) return;
    const rec = this.records.get(ev.sessionId);
    if (!rec) {
      if (this.activeSpawns > 0) {
        const queued = this.pendingEarlyOutput.get(ev.sessionId) ?? [];
        queued.push(ev.data);
        this.pendingEarlyOutput.set(ev.sessionId, queued);
      }
      return;
    }
    if (rec.status === 'closed') return;
    rec.xterm.write(ev.data);
  }

  private handleExit(ev: TerminalExitEvent): void {
    const rec = this.records.get(ev.sessionId);
    if (!rec || rec.status === 'closed') return;
    rec.status = 'exited';
    rec.xterm.options.cursorBlink = false;
    useTerminalStore.getState().updateSession(ev.sessionId, {
      status: ev.error ? 'error' : 'exited',
      exitCode: ev.exitCode,
      errorMessage: ev.error,
    });
  }

  private currentTerminalOptions() {
    const { settings, resolvedTheme, effectiveMotion } = useSettingsStore.getState();
    return {
      fontFamily: settings.fontFamily,
      fontSize: settings.fontSize,
      lineHeight: 1.35,
      theme: buildMatterTerminalTheme(resolvedTheme),
      cursorBlink: effectiveMotion !== 'off',
    };
  }

  private attachKeyHandler(xterm: XTermType, sessionId: string): void {
    xterm.attachCustomKeyEventHandler((ev: KeyboardEvent) => {
      if (ev.type !== 'keydown') return true;
      const ctrlOrMeta = ev.ctrlKey || ev.metaKey;

      // Global shell shortcuts handled by Matter capture listener
      if (
        (ctrlOrMeta && !ev.altKey && ev.shiftKey && ev.code === 'KeyP') ||
        (ctrlOrMeta && !ev.altKey && !ev.shiftKey && ev.code === 'KeyJ') ||
        (ctrlOrMeta && !ev.altKey && !ev.shiftKey && ev.code === 'Backquote') ||
        (ctrlOrMeta && !ev.altKey && ev.shiftKey && ev.code === 'Backquote') ||
        (ctrlOrMeta && !ev.altKey && !ev.shiftKey && ev.code === 'KeyB') ||
        (ctrlOrMeta && !ev.altKey && !ev.shiftKey && ev.code === 'Comma') ||
        (ctrlOrMeta && !ev.altKey && ev.shiftKey && ev.code === 'KeyF') ||
        ev.key === 'F5'
      ) {
        return false;
      }

      // Smart Ctrl+C: copy if text is selected; otherwise forward SIGINT (\x03) to PTY
      if (ctrlOrMeta && !ev.altKey && !ev.shiftKey && (ev.code === 'KeyC' || ev.key.toLowerCase() === 'c')) {
        if (xterm.hasSelection()) {
          const text = xterm.getSelection();
          if (text) {
            void navigator.clipboard?.writeText?.(text).catch(() => {});
          }
          xterm.clearSelection();
          return false;
        }
        return true;
      }

      // Ctrl+Shift+C: explicit copy
      if (ctrlOrMeta && !ev.altKey && ev.shiftKey && (ev.code === 'KeyC' || ev.key.toLowerCase() === 'c')) {
        const text = xterm.getSelection();
        if (text) {
          void navigator.clipboard?.writeText?.(text).catch(() => {});
        }
        return false;
      }

      // Ctrl+V / Ctrl+Shift+V: paste into active PTY session
      if (ctrlOrMeta && !ev.altKey && (ev.code === 'KeyV' || ev.key.toLowerCase() === 'v')) {
        const rec = this.records.get(sessionId);
        if (rec && rec.status === 'active') {
          void navigator.clipboard
            ?.readText?.()
            .then((text) => {
              if (text) xterm.paste(text);
            })
            .catch(() => {});
        }
        return false;
      }

      return true;
    });
  }

  async createSession(options?: { cwd?: string | null; shell?: TerminalShellId }): Promise<string | null> {
    const store = useTerminalStore.getState();
    store.setIsCreating(true);
    store.setPendingLaunchError(null);
    this.activeSpawns += 1;

    try {
      await this.ensureSubscribed();
      const { Terminal, FitAddon } = await loadXtermModules();

      const targetCwd = options?.cwd ?? useWorkspaceStore.getState().workspaceRoot ?? null;
      const spawned = await platform.terminal.spawn({
        cwd: targetCwd,
        cols: DEFAULT_COLS,
        rows: DEFAULT_ROWS,
        shell: options?.shell ?? 'auto',
      });

      const opts = this.currentTerminalOptions();
      const xterm = new Terminal({
        scrollback: TERMINAL_SCROLLBACK,
        cursorStyle: 'bar',
        cursorInactiveStyle: 'outline',
        cursorWidth: 2,
        cursorBlink: opts.cursorBlink,
        fontFamily: opts.fontFamily,
        fontSize: opts.fontSize,
        lineHeight: opts.lineHeight,
        theme: opts.theme,
        convertEol: false,
      });
      const fitAddon = new FitAddon();
      xterm.loadAddon(fitAddon);

      const containerEl = document.createElement('div');
      containerEl.className = 'matter-terminal-instance h-full w-full';

      const disposables: IDisposable[] = [];
      disposables.push(
        xterm.onData((data) => {
          const rec = this.records.get(spawned.sessionId);
          if (!rec || rec.status !== 'active') return;
          void platform.terminal.write(spawned.sessionId, data).catch(() => {});
        }),
      );
      this.attachKeyHandler(xterm, spawned.sessionId);

      const record: TerminalRuntimeRecord = {
        id: spawned.sessionId,
        xterm,
        fitAddon,
        containerEl,
        opened: false,
        disposables,
        lastCols: spawned.cols,
        lastRows: spawned.rows,
        status: 'active',
      };
      this.records.set(spawned.sessionId, record);

      const earlyChunks = this.pendingEarlyOutput.get(spawned.sessionId);
      if (earlyChunks?.length) {
        this.pendingEarlyOutput.delete(spawned.sessionId);
        for (const chunk of earlyChunks) {
          record.xterm.write(chunk);
        }
      }

      const index = this.sessionOrdinal++;
      useTerminalStore.getState().addSession(
        {
          id: spawned.sessionId,
          index,
          title: `${spawned.shellName} ${index}`,
          shellName: spawned.shellName,
          cwd: spawned.cwd,
          status: 'active',
          exitCode: null,
          errorMessage: null,
          cols: spawned.cols,
          rows: spawned.rows,
        },
        true,
      );

      useWorkspaceStore.getState().appendLog(
        'info',
        `Started terminal '${spawned.shellName}' in ${spawned.cwd}`,
      );
      return spawned.sessionId;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      useTerminalStore.getState().setPendingLaunchError(msg);
      useWorkspaceStore.getState().appendLog('error', `Terminal launch failed: ${msg}`);
      return null;
    } finally {
      this.activeSpawns = Math.max(0, this.activeSpawns - 1);
      if (this.activeSpawns === 0) {
        this.pendingEarlyOutput.clear();
      }
      useTerminalStore.getState().setIsCreating(false);
    }
  }

  attachSession(sessionId: string, hostEl: HTMLElement): void {
    this.detachHost(hostEl);
    const rec = this.records.get(sessionId);
    if (!rec || rec.status === 'closed') return;

    if (rec.containerEl.parentElement !== hostEl) {
      hostEl.replaceChildren(rec.containerEl);
    }

    if (!rec.opened) {
      try {
        rec.xterm.open(rec.containerEl);
        rec.opened = true;
      } catch {
        // Non-canvas headless test environments (jsdom) may skip DOM measurement cleanly
      }
    }

    const performFit = () => {
      const current = this.records.get(sessionId);
      if (!current || !current.opened) return;
      try {
        current.fitAddon.fit();
        const cols = current.xterm.cols;
        const rows = current.xterm.rows;
        if (cols > 0 && rows > 0 && (cols !== current.lastCols || rows !== current.lastRows)) {
          current.lastCols = cols;
          current.lastRows = rows;
          useTerminalStore.getState().updateSession(sessionId, { cols, rows });
          if (current.status === 'active') {
            void platform.terminal.resize(sessionId, cols, rows).catch(() => {});
          }
        }
      } catch {
        // Ignore transient zero-dimension containers during mount/unmount animations
      }
    };

    if (typeof ResizeObserver !== 'undefined') {
      const entry = {
        observer: new ResizeObserver(() => {
          const tracked = this.hostObservers.get(hostEl);
          if (!tracked || tracked.rafId !== null) return;
          tracked.rafId = requestAnimationFrame(() => {
            tracked.rafId = null;
            performFit();
          });
        }),
        rafId: null as number | null,
        sessionId,
      };
      this.hostObservers.set(hostEl, entry);
      entry.observer.observe(hostEl);
    }

    requestAnimationFrame(() => {
      performFit();
      rec.xterm.focus();
    });
  }

  detachHost(hostEl: HTMLElement): void {
    const existing = this.hostObservers.get(hostEl);
    if (existing) {
      existing.observer.disconnect();
      if (existing.rafId !== null) {
        cancelAnimationFrame(existing.rafId);
      }
      this.hostObservers.delete(hostEl);
    }
  }

  fitSession(sessionId: string): void {
    const rec = this.records.get(sessionId);
    if (!rec || !rec.opened) return;
    try {
      rec.fitAddon.fit();
      const cols = rec.xterm.cols;
      const rows = rec.xterm.rows;
      if (cols > 0 && rows > 0 && (cols !== rec.lastCols || rows !== rec.lastRows)) {
        rec.lastCols = cols;
        rec.lastRows = rows;
        useTerminalStore.getState().updateSession(sessionId, { cols, rows });
        if (rec.status === 'active') {
          void platform.terminal.resize(sessionId, cols, rows).catch(() => {});
        }
      }
    } catch {
      // Ignore zero-size container errors
    }
  }

  focusSession(sessionId: string): void {
    const rec = this.records.get(sessionId);
    if (rec && rec.opened) {
      rec.xterm.focus();
    }
  }

  clearSession(sessionId: string): void {
    const rec = this.records.get(sessionId);
    if (rec) {
      rec.xterm.clear();
      if (rec.opened) rec.xterm.focus();
    }
  }

  async sendInput(sessionId: string, data: string): Promise<void> {
    const rec = this.records.get(sessionId);
    if (!rec || rec.status !== 'active') return;
    await platform.terminal.write(sessionId, data);
  }

  async restartSession(sessionId: string): Promise<string | null> {
    const meta = useTerminalStore.getState().sessions.find((s) => s.id === sessionId);
    const cwd = meta?.cwd ?? useWorkspaceStore.getState().workspaceRoot ?? null;
    await this.closeSession(sessionId);
    return this.createSession({ cwd });
  }

  async closeSession(sessionId: string): Promise<void> {
    this.closedSessionIds.add(sessionId);
    this.pendingEarlyOutput.delete(sessionId);
    const rec = this.records.get(sessionId);
    if (rec) {
      rec.status = 'closed';
      this.records.delete(sessionId);
      for (const d of rec.disposables) {
        d.dispose();
      }
      try {
        rec.xterm.dispose();
      } catch {
        // Ignore disposal errors when not opened
      }
      rec.containerEl.remove();
    }

    useTerminalStore.getState().removeSession(sessionId);
    try {
      await platform.terminal.kill(sessionId);
    } catch {
      // Session may already have exited
    }
  }

  syncAppearance(): void {
    const opts = this.currentTerminalOptions();
    for (const rec of this.records.values()) {
      rec.xterm.options.fontFamily = opts.fontFamily;
      rec.xterm.options.fontSize = opts.fontSize;
      rec.xterm.options.theme = opts.theme;
      rec.xterm.options.cursorBlink = rec.status === 'active' ? opts.cursorBlink : false;
    }
  }

  getBufferTextForTests(sessionId: string): string {
    const rec = this.records.get(sessionId);
    if (!rec) return '';
    const buf = rec.xterm.buffer.active;
    const lines: string[] = [];
    for (let i = 0; i < buf.length; i++) {
      const line = buf.getLine(i);
      if (line) lines.push(line.translateToString(true));
    }
    return lines.join('\n').trimEnd();
  }

  async disposeAll(): Promise<void> {
    const ids = Array.from(this.records.keys());
    for (const id of ids) {
      await this.closeSession(id);
    }
    this.unsubOutput?.();
    this.unsubExit?.();
    this.unsubOutput = null;
    this.unsubExit = null;
    this.eventsSubscribed = false;
    this.subscribePromise = null;
    this.sessionOrdinal = 1;
    this.pendingEarlyOutput.clear();
    this.closedSessionIds.clear();
    this.activeSpawns = 0;
    useTerminalStore.getState().resetForTests();
  }
}

export const terminalManager = new TerminalManager();
export { handleGlobalKeyDown };
