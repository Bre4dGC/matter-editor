import type { DocumentEncoding, LineEnding } from '@/editor/types';

export interface DirEntryDto {
  name: string;
  path: string;
  isDir: boolean;
  sizeBytes: number;
  mtimeMs: number;
}

export interface ReadFileResult {
  path: string;
  name: string;
  content: string;
  encoding: DocumentEncoding;
  lineEnding: LineEnding;
  sizeBytes: number;
  mtimeMs: number;
  isBinary: boolean;
  isLarge: boolean;
  tooLarge: boolean;
}

export interface WriteFileResult {
  path: string;
  mtimeMs: number;
  sizeBytes: number;
}

export interface FileStatDto {
  path: string;
  exists: boolean;
  isDir: boolean;
  sizeBytes: number;
  mtimeMs: number;
}

export interface SearchMatchDto {
  lineNumber: number;
  column: number;
  matchLength: number;
  lineText: string;
}

export interface FileSearchResultDto {
  path: string;
  relativePath: string;
  matches: SearchMatchDto[];
}

export interface WorkspaceSearchResponse {
  files: FileSearchResultDto[];
  totalMatches: number;
  truncated: boolean;
}

export interface WorkspaceFileItem {
  path: string;
  relativePath: string;
  name: string;
}

export interface PersistedSession {
  lastWorkspace: string | null;
  recentWorkspaces: string[];
  recentFiles: string[];
  openFilePaths: string[];
  activeFilePath: string | null;
  pinnedPaths: string[];
  sidebarOpen: boolean;
  sidebarWidth: number;
  bottomPanelOpen: boolean;
  bottomPanelHeight: number;
}

export function isTauriRuntime(): boolean {
  return (
    typeof window !== 'undefined' &&
    Boolean((window as unknown as { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__)
  );
}

// ============================================================================
// Virtual FS Fallback (ONLY used outside Tauri, e.g. Vitest / Playwright)
// ============================================================================
interface VirtualNode {
  isDir: boolean;
  content: string;
  encoding: DocumentEncoding;
  lineEnding: LineEnding;
  mtimeMs: number;
  isBinary?: boolean;
}

const virtualFiles = new Map<string, VirtualNode>();
let virtualListeners: Array<(paths: string[]) => void> = [];

function normalizeVPath(p: string): string {
  return p.replace(/\\/g, '/').replace(/\/+$/, '') || '/';
}

function seedVirtualWorkspaceIfEmpty(): void {
  if (virtualFiles.size > 0) return;
  const now = Date.now();
  const root = '/workspace/matter-demo';
  const dirs = [
    root,
    `${root}/src`,
    `${root}/src/components`,
    `${root}/src/styles`,
    `${root}/docs`,
    `${root}/node_modules`,
    `${root}/node_modules/ignored-pkg`,
  ];
  for (const d of dirs) {
    virtualFiles.set(d, { isDir: true, content: '', encoding: 'UTF-8', lineEnding: 'LF', mtimeMs: now });
  }

  const files: Array<[string, string]> = [
    [
      `${root}/README.md`,
      `# Matter Demo Workspace\n\nWelcome to **Matter** — a Material 3 Expressive desktop code editor.\n\n- Built with Tauri 2, React 19, TypeScript, and CodeMirror 6\n- Preserves cursor, selection, and scroll state across tabs\n`,
    ],
    [
      `${root}/package.json`,
      `{\n  "name": "matter-demo",\n  "version": "1.0.0",\n  "private": true,\n  "scripts": {\n    "dev": "vite",\n    "test": "vitest run"\n  }\n}\n`,
    ],
    [
      `${root}/src/main.ts`,
      `export interface WorkspaceTheme {\n  mode: 'light' | 'dark' | 'system';\n  accent: 'monochrome' | 'cobalt' | 'sage' | 'terracotta' | 'plum' | 'teal' | 'amber';\n}\n\nexport function greetEditor(name: string): string {\n  return \`Hello from \${name} — Material 3 Expressive!\`;\n}\n\nconsole.log(greetEditor('Matter'));\n`,
    ],
    [
      `${root}/src/components/Counter.tsx`,
      `import { useState } from 'react';\n\nexport function Counter({ initial = 0 }: { initial?: number }) {\n  const [count, setCount] = useState(initial);\n  return (\n    <button type="button" onClick={() => setCount((c) => c + 1)}>\n      Count: {count}\n    </button>\n  );\n}\n`,
    ],
    [
      `${root}/src/styles/theme.css`,
      `:root {\n  --matter-surface: #141417;\n  --matter-primary: #d8dae6;\n}\n`,
    ],
    [
      `${root}/docs/notes.py`,
      `def summarize_lines(lines: list[str]) -> int:\n    """Return the count of non-empty lines."""\n    return sum(1 for line in lines if line.strip())\n`,
    ],
    [
      `${root}/docs/engine.rs`,
      `pub fn normalize_line_ending(input: &str) -> String {\n    input.replace("\\r\\n", "\\n")\n}\n`,
    ],
    [
      `${root}/node_modules/ignored-pkg/index.js`,
      `// Should be excluded from workspace search by default\nexport const ignoredToken = 'matterDemoIgnored';\n`,
    ],
  ];

  for (const [p, content] of files) {
    virtualFiles.set(p, {
      isDir: false,
      content,
      encoding: 'UTF-8',
      lineEnding: 'LF',
      mtimeMs: now,
    });
  }
}

export function resetVirtualFsForTests(): void {
  virtualFiles.clear();
  virtualListeners = [];
  seedVirtualWorkspaceIfEmpty();
}

export function getVirtualDemoRoot(): string {
  seedVirtualWorkspaceIfEmpty();
  return '/workspace/matter-demo';
}

export function injectVirtualFileForTests(path: string, content: string, isBinary = false): void {
  seedVirtualWorkspaceIfEmpty();
  const norm = normalizeVPath(path);
  const parts = norm.split('/').filter(Boolean);
  let cur = '';
  for (let i = 0; i < parts.length - 1; i++) {
    cur += '/' + parts[i];
    if (!virtualFiles.has(cur)) {
      virtualFiles.set(cur, { isDir: true, content: '', encoding: 'UTF-8', lineEnding: 'LF', mtimeMs: Date.now() });
    }
  }
  virtualFiles.set(norm, {
    isDir: false,
    content,
    encoding: isBinary ? 'Binary' : 'UTF-8',
    lineEnding: 'LF',
    mtimeMs: Date.now(),
    isBinary,
  });
}

function notifyVirtualWatchers(paths: string[]): void {
  for (const cb of virtualListeners) {
    cb(paths);
  }
}

export function triggerVirtualExternalModifyForTests(path: string, newContent: string): void {
  const norm = normalizeVPath(path);
  const existing = virtualFiles.get(norm);
  if (!existing || existing.isDir) return;
  existing.content = newContent;
  existing.mtimeMs = Date.now() + 1000;
  notifyVirtualWatchers([norm]);
}

// ============================================================================
// Unified Platform API
// ============================================================================
async function tauriInvoke<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  const { invoke } = await import('@tauri-apps/api/core');
  return invoke<T>(cmd, args);
}

export const platform = {
  async pickFolderDialog(): Promise<string | null> {
    if (isTauriRuntime()) {
      const { open } = await import('@tauri-apps/plugin-dialog');
      const selected = await open({ directory: true, multiple: false, title: 'Open Folder in Matter' });
      return typeof selected === 'string' ? selected : null;
    }
    seedVirtualWorkspaceIfEmpty();
    return '/workspace/matter-demo';
  },

  async pickOpenFileDialog(): Promise<string | null> {
    if (isTauriRuntime()) {
      const { open } = await import('@tauri-apps/plugin-dialog');
      const selected = await open({ directory: false, multiple: false, title: 'Open File in Matter' });
      return typeof selected === 'string' ? selected : null;
    }
    seedVirtualWorkspaceIfEmpty();
    return '/workspace/matter-demo/src/main.ts';
  },

  async pickSaveFileDialog(defaultPath?: string): Promise<string | null> {
    if (isTauriRuntime()) {
      const { save } = await import('@tauri-apps/plugin-dialog');
      const selected = await save({ defaultPath, title: 'Save File As' });
      return selected ?? null;
    }
    seedVirtualWorkspaceIfEmpty();
    return defaultPath ? normalizeVPath(defaultPath) : '/workspace/matter-demo/untitled.txt';
  },

  async authorizeWorkspace(path: string): Promise<string> {
    if (isTauriRuntime()) {
      return tauriInvoke<string>('authorize_workspace', { path });
    }
    seedVirtualWorkspaceIfEmpty();
    return normalizeVPath(path);
  },

  async authorizeFile(path: string): Promise<string> {
    if (isTauriRuntime()) {
      return tauriInvoke<string>('authorize_file', { path });
    }
    seedVirtualWorkspaceIfEmpty();
    return normalizeVPath(path);
  },

  async readDirLazy(path: string, excludedDirs: string[]): Promise<DirEntryDto[]> {
    if (isTauriRuntime()) {
      return tauriInvoke<DirEntryDto[]>('read_dir_lazy', { path, excludedDirs });
    }
    seedVirtualWorkspaceIfEmpty();
    const norm = normalizeVPath(path);
    const prefix = norm === '/' ? '/' : `${norm}/`;
    const excluded = new Set(excludedDirs);
    const out: DirEntryDto[] = [];
    for (const [key, node] of virtualFiles.entries()) {
      if (!key.startsWith(prefix)) continue;
      const rest = key.slice(prefix.length);
      if (!rest || rest.includes('/')) continue;
      if (node.isDir && excluded.has(rest)) continue;
      out.push({
        name: rest,
        path: key,
        isDir: node.isDir,
        sizeBytes: node.content.length,
        mtimeMs: node.mtimeMs,
      });
    }
    out.sort((a, b) => {
      if (a.isDir !== b.isDir) return a.isDir ? -1 : 1;
      return a.name.toLowerCase().localeCompare(b.name.toLowerCase());
    });
    return out;
  },

  async readTextFile(path: string): Promise<ReadFileResult> {
    if (isTauriRuntime()) {
      return tauriInvoke<ReadFileResult>('read_text_file', { path });
    }
    seedVirtualWorkspaceIfEmpty();
    const norm = normalizeVPath(path);
    const node = virtualFiles.get(norm);
    if (!node || node.isDir) {
      throw new Error(`File not found: ${path}`);
    }
    const name = norm.split('/').pop() ?? norm;
    const sizeBytes = node.content.length;
    const isLarge = sizeBytes > 2 * 1024 * 1024;
    return {
      path: norm,
      name,
      content: node.isBinary ? '' : node.content,
      encoding: node.encoding,
      lineEnding: node.lineEnding,
      sizeBytes,
      mtimeMs: node.mtimeMs,
      isBinary: Boolean(node.isBinary),
      isLarge,
      tooLarge: sizeBytes > 20 * 1024 * 1024,
    };
  },

  async writeTextFile(
    path: string,
    content: string,
    lineEnding: LineEnding,
    expectedMtimeMs?: number,
    force = false,
  ): Promise<WriteFileResult> {
    if (isTauriRuntime()) {
      return tauriInvoke<WriteFileResult>('write_text_file', {
        path,
        content,
        lineEnding,
        expectedMtimeMs: expectedMtimeMs ?? null,
        force,
      });
    }
    seedVirtualWorkspaceIfEmpty();
    const norm = normalizeVPath(path);
    const existing = virtualFiles.get(norm);
    if (!force && existing && expectedMtimeMs && existing.mtimeMs !== expectedMtimeMs) {
      throw new Error(
        `CONFLICT: File was modified on disk (expected ${expectedMtimeMs}, found ${existing.mtimeMs})`,
      );
    }
    const mtimeMs = Date.now();
    virtualFiles.set(norm, {
      isDir: false,
      content,
      encoding: existing?.encoding ?? 'UTF-8',
      lineEnding,
      mtimeMs,
    });
    return { path: norm, mtimeMs, sizeBytes: content.length };
  },

  async createEntry(parentPath: string, relativeName: string, isDir: boolean): Promise<string> {
    if (isTauriRuntime()) {
      return tauriInvoke<string>('create_entry', { parentPath, relativeName, isDir });
    }
    seedVirtualWorkspaceIfEmpty();
    const cleanRel = relativeName.replace(/\\/g, '/').replace(/^\/+/, '');
    if (!cleanRel || cleanRel.includes('..')) {
      throw new Error('Invalid entry name');
    }
    const target = `${normalizeVPath(parentPath)}/${cleanRel}`;
    if (virtualFiles.has(target)) {
      throw new Error(`'${relativeName}' already exists`);
    }
    const segments = cleanRel.split('/');
    let cur = normalizeVPath(parentPath);
    for (let i = 0; i < segments.length - 1; i++) {
      cur = `${cur}/${segments[i]}`;
      if (!virtualFiles.has(cur)) {
        virtualFiles.set(cur, {
          isDir: true,
          content: '',
          encoding: 'UTF-8',
          lineEnding: 'LF',
          mtimeMs: Date.now(),
        });
      }
    }
    virtualFiles.set(target, {
      isDir,
      content: '',
      encoding: 'UTF-8',
      lineEnding: 'LF',
      mtimeMs: Date.now(),
    });
    return target;
  },

  async renameEntry(oldPath: string, newName: string): Promise<string> {
    if (isTauriRuntime()) {
      return tauriInvoke<string>('rename_entry', { oldPath, newName });
    }
    seedVirtualWorkspaceIfEmpty();
    const normOld = normalizeVPath(oldPath);
    const parent = normOld.slice(0, normOld.lastIndexOf('/')) || '/';
    const normNew = `${parent}/${newName.trim()}`;
    if (virtualFiles.has(normNew) && normNew !== normOld) {
      throw new Error(`Target '${newName}' already exists`);
    }
    const updates: Array<[string, VirtualNode]> = [];
    for (const [key, val] of Array.from(virtualFiles.entries())) {
      if (key === normOld || key.startsWith(`${normOld}/`)) {
        const suffix = key.slice(normOld.length);
        updates.push([`${normNew}${suffix}`, val]);
        virtualFiles.delete(key);
      }
    }
    for (const [k, v] of updates) {
      virtualFiles.set(k, v);
    }
    return normNew;
  },

  async deleteEntry(path: string): Promise<void> {
    if (isTauriRuntime()) {
      return tauriInvoke<void>('delete_entry', { path });
    }
    seedVirtualWorkspaceIfEmpty();
    const norm = normalizeVPath(path);
    for (const key of Array.from(virtualFiles.keys())) {
      if (key === norm || key.startsWith(`${norm}/`)) {
        virtualFiles.delete(key);
      }
    }
  },

  async statFile(path: string): Promise<FileStatDto> {
    if (isTauriRuntime()) {
      return tauriInvoke<FileStatDto>('stat_file', { path });
    }
    seedVirtualWorkspaceIfEmpty();
    const norm = normalizeVPath(path);
    const node = virtualFiles.get(norm);
    return {
      path: norm,
      exists: Boolean(node),
      isDir: Boolean(node?.isDir),
      sizeBytes: node?.content.length ?? 0,
      mtimeMs: node?.mtimeMs ?? 0,
    };
  },

  async searchWorkspace(
    root: string,
    query: string,
    options: {
      caseSensitive: boolean;
      wholeWord: boolean;
      useRegex: boolean;
      excludedDirs: string[];
      maxResults?: number;
    },
  ): Promise<WorkspaceSearchResponse> {
    if (isTauriRuntime()) {
      return tauriInvoke<WorkspaceSearchResponse>('search_workspace', {
        root,
        query,
        caseSensitive: options.caseSensitive,
        wholeWord: options.wholeWord,
        useRegex: options.useRegex,
        excludedDirs: options.excludedDirs,
        maxResults: options.maxResults ?? 500,
      });
    }
    seedVirtualWorkspaceIfEmpty();
    if (!query) return { files: [], totalMatches: 0, truncated: false };
    const normRoot = normalizeVPath(root);
    const excluded = new Set(options.excludedDirs);
    const rawPattern = options.useRegex
      ? query
      : query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const finalPattern = options.wholeWord ? `\\b(?:${rawPattern})\\b` : rawPattern;
    const regex = new RegExp(finalPattern, options.caseSensitive ? 'g' : 'gi');
    const max = options.maxResults ?? 500;
    const files: FileSearchResultDto[] = [];
    let totalMatches = 0;
    let truncated = false;

    for (const [key, node] of virtualFiles.entries()) {
      if (node.isDir || node.isBinary || !key.startsWith(`${normRoot}/`)) continue;
      const rel = key.slice(normRoot.length + 1);
      if (rel.split('/').some((seg) => excluded.has(seg))) continue;

      const matches: SearchMatchDto[] = [];
      const lines = node.content.split('\n');
      for (let i = 0; i < lines.length; i++) {
        const line = lines[i] ?? '';
        regex.lastIndex = 0;
        let m: RegExpExecArray | null;
        while ((m = regex.exec(line)) !== null) {
          if (m[0].length === 0) {
            regex.lastIndex++;
            continue;
          }
          matches.push({
            lineNumber: i + 1,
            column: m.index + 1,
            matchLength: m[0].length,
            lineText: line.slice(0, 240),
          });
          totalMatches++;
          if (totalMatches >= max) {
            truncated = true;
            break;
          }
        }
        if (truncated) break;
      }
      if (matches.length > 0) {
        files.push({ path: key, relativePath: rel, matches });
      }
      if (truncated) break;
    }

    return { files, totalMatches, truncated };
  },

  async listWorkspaceFiles(root: string, excludedDirs: string[]): Promise<WorkspaceFileItem[]> {
    if (isTauriRuntime()) {
      return tauriInvoke<WorkspaceFileItem[]>('list_workspace_files', { root, excludedDirs });
    }
    seedVirtualWorkspaceIfEmpty();
    const normRoot = normalizeVPath(root);
    const excluded = new Set(excludedDirs);
    const out: WorkspaceFileItem[] = [];
    for (const [key, node] of virtualFiles.entries()) {
      if (node.isDir || !key.startsWith(`${normRoot}/`)) continue;
      const rel = key.slice(normRoot.length + 1);
      if (rel.split('/').some((seg) => excluded.has(seg))) continue;
      out.push({ path: key, relativePath: rel, name: rel.split('/').pop() ?? rel });
    }
    out.sort((a, b) => a.relativePath.localeCompare(b.relativePath));
    return out;
  },

  async watchWorkspace(root: string): Promise<void> {
    if (isTauriRuntime()) {
      await tauriInvoke<void>('watch_workspace', { root });
    }
  },

  async unwatchWorkspace(): Promise<void> {
    if (isTauriRuntime()) {
      await tauriInvoke<void>('unwatch_workspace');
    }
  },

  async subscribeFsChanges(handler: (paths: string[]) => void): Promise<() => void> {
    if (isTauriRuntime()) {
      const { listen } = await import('@tauri-apps/api/event');
      return listen<{ paths: string[] }>('matter://fs-changed', (ev) => {
        if (ev.payload?.paths?.length) handler(ev.payload.paths);
      });
    }
    virtualListeners.push(handler);
    return () => {
      virtualListeners = virtualListeners.filter((cb) => cb !== handler);
    };
  },

  windowControls: {
    async minimize(): Promise<void> {
      if (!isTauriRuntime()) return;
      const { getCurrentWindow } = await import('@tauri-apps/api/window');
      await getCurrentWindow().minimize();
    },
    async toggleMaximize(): Promise<void> {
      if (!isTauriRuntime()) return;
      const { getCurrentWindow } = await import('@tauri-apps/api/window');
      await getCurrentWindow().toggleMaximize();
    },
    async close(): Promise<void> {
      if (!isTauriRuntime()) return;
      const { getCurrentWindow } = await import('@tauri-apps/api/window');
      await getCurrentWindow().close();
    },
    async isMaximized(): Promise<boolean> {
      if (!isTauriRuntime()) return false;
      const { getCurrentWindow } = await import('@tauri-apps/api/window');
      return getCurrentWindow().isMaximized();
    },
    async setTitle(title: string): Promise<void> {
      if (!isTauriRuntime()) {
        if (typeof document !== 'undefined') document.title = title;
        return;
      }
      const { getCurrentWindow } = await import('@tauri-apps/api/window');
      await getCurrentWindow().setTitle(title);
    },
  },
};
