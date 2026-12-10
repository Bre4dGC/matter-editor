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

export interface LanguageBreakdownItem {
  name: string;
  bytes: number;
  fileCount: number;
  percentage: number | null;
}

export interface WorkspaceOverviewDto {
  rootPath: string;
  name: string;
  gitBranch: string | null;
  languages: LanguageBreakdownItem[];
  hasReliableLanguageStats: boolean;
  frameworks: string[];
  totalCodeFiles: number;
  sampledPartial: boolean;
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

export type TerminalShellId = 'auto' | 'pwsh' | 'powershell' | 'cmd';

export interface ShellInfoDto {
  id: string;
  label: string;
  executable: string;
  available: boolean;
}

export interface TerminalSessionDto {
  sessionId: string;
  shellId: string;
  shellName: string;
  cwd: string;
  cols: number;
  rows: number;
}

export interface TerminalOutputEvent {
  sessionId: string;
  data: string;
}

export interface TerminalExitEvent {
  sessionId: string;
  exitCode: number | null;
  error: string | null;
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
  byteLength?: number;
}

const virtualFiles = new Map<string, VirtualNode>();
let virtualListeners: Array<(paths: string[]) => void> = [];

interface VirtualTerminalState {
  sessionId: string;
  cwd: string;
  cols: number;
  rows: number;
  closed: boolean;
  lineBuffer: string;
  awaitingPrompt: ((answer: string) => void) | null;
  runningTimer: ReturnType<typeof setTimeout> | null;
}

const virtualTerminals = new Map<string, VirtualTerminalState>();
let virtualTerminalSeq = 1;
let virtualTerminalFailNextSpawn: string | null = null;
let virtualTermOutputListeners: Array<(ev: TerminalOutputEvent) => void> = [];
let virtualTermExitListeners: Array<(ev: TerminalExitEvent) => void> = [];

export function __setVirtualTerminalFailNextSpawn(message: string | null): void {
  virtualTerminalFailNextSpawn = message;
}

function emitVirtualTermOutput(sessionId: string, data: string): void {
  const session = virtualTerminals.get(sessionId);
  if (!session || session.closed) return;
  for (const cb of virtualTermOutputListeners) {
    cb({ sessionId, data });
  }
}

function emitVirtualTermExit(sessionId: string, exitCode: number | null, error: string | null = null): void {
  const session = virtualTerminals.get(sessionId);
  if (!session || session.closed) return;
  session.closed = true;
  if (session.runningTimer) {
    clearTimeout(session.runningTimer);
    session.runningTimer = null;
  }
  virtualTerminals.delete(sessionId);
  for (const cb of virtualTermExitListeners) {
    cb({ sessionId, exitCode, error });
  }
}

function virtualPrompt(cwd: string): string {
  return `PS ${cwd}> `;
}

function executeVirtualCommand(session: VirtualTerminalState, rawCmd: string): void {
  const cmd = rawCmd.trim();
  const id = session.sessionId;
  if (!cmd) {
    emitVirtualTermOutput(id, virtualPrompt(session.cwd));
    return;
  }

  const lower = cmd.toLowerCase();
  if (lower === 'pwd' || lower === 'get-location') {
    emitVirtualTermOutput(id, `\r\nPath\r\n----\r\n${session.cwd}\r\n\r\n${virtualPrompt(session.cwd)}`);
    return;
  }

  if (lower === 'cls' || lower === 'clear') {
    emitVirtualTermOutput(id, `\x1b[2J\x1b[H${virtualPrompt(session.cwd)}`);
    return;
  }

  if (lower === 'ls' || lower === 'dir' || lower === 'get-childitem') {
    const entries: string[] = [];
    for (const [key, node] of virtualFiles.entries()) {
      if (!key.startsWith(`${session.cwd}/`)) continue;
      const rest = key.slice(session.cwd.length + 1);
      if (!rest.includes('/')) {
        entries.push(node.isDir ? `d-----  ${rest}/` : `-a----  ${rest}`);
      }
    }
    const listing = entries.length > 0 ? entries.sort().join('\r\n') : '(empty directory)';
    emitVirtualTermOutput(id, `\r\n${listing}\r\n\r\n${virtualPrompt(session.cwd)}`);
    return;
  }

  const echoMatch = cmd.match(/^(?:echo|write-output)\s+(.+)$/i);
  if (echoMatch) {
    const body = (echoMatch[1] ?? '').replace(/^['"]|['"]$/g, '');
    emitVirtualTermOutput(id, `\x1b[32m${body}\x1b[0m\r\n${virtualPrompt(session.cwd)}`);
    return;
  }

  const readHostMatch = cmd.match(/^read-host(?:\s+(.+))?$/i);
  if (readHostMatch) {
    const label = (readHostMatch[1] ?? 'Input').replace(/^['"]|['"]$/g, '');
    emitVirtualTermOutput(id, `${label}: `);
    session.awaitingPrompt = (answer: string) => {
      emitVirtualTermOutput(id, `Got: ${answer}\r\n${virtualPrompt(session.cwd)}`);
    };
    return;
  }

  if (/^(?:start-sleep|sleep)(?:\s+\d+)?$/i.test(cmd)) {
    emitVirtualTermOutput(id, `Waiting (press Ctrl+C to cancel)...\r\n`);
    session.runningTimer = setTimeout(() => {
      session.runningTimer = null;
      if (!session.closed) {
        emitVirtualTermOutput(id, `Done.\r\n${virtualPrompt(session.cwd)}`);
      }
    }, 3000);
    return;
  }

  const exitMatch = cmd.match(/^exit(?:\s+(-?\d+))?$/i);
  if (exitMatch) {
    const code = exitMatch[1] ? Number.parseInt(exitMatch[1], 10) : 0;
    emitVirtualTermExit(id, Number.isFinite(code) ? code : 0, null);
    return;
  }

  emitVirtualTermOutput(
    id,
    `\x1b[31m${cmd}: term not found in virtual shell\x1b[0m\r\n${virtualPrompt(session.cwd)}`,
  );
}

function handleVirtualTerminalInput(session: VirtualTerminalState, data: string): void {
  if (session.closed) return;
  for (let i = 0; i < data.length; i++) {
    const ch = data[i] ?? '';
    if (ch === '\x03') {
      // Ctrl+C interrupts active line, Read-Host prompt, or running sleep without killing shell
      session.lineBuffer = '';
      session.awaitingPrompt = null;
      if (session.runningTimer) {
        clearTimeout(session.runningTimer);
        session.runningTimer = null;
      }
      emitVirtualTermOutput(session.sessionId, `^C\r\n${virtualPrompt(session.cwd)}`);
      continue;
    }

    if (ch === '\x7f' || ch === '\b') {
      if (session.lineBuffer.length > 0) {
        session.lineBuffer = session.lineBuffer.slice(0, -1);
        emitVirtualTermOutput(session.sessionId, '\b \b');
      }
      continue;
    }

    if (ch === '\r' || ch === '\n') {
      const submitted = session.lineBuffer;
      session.lineBuffer = '';
      emitVirtualTermOutput(session.sessionId, '\r\n');
      if (session.awaitingPrompt) {
        const resolver = session.awaitingPrompt;
        session.awaitingPrompt = null;
        resolver(submitted);
      } else if (!session.runningTimer) {
        executeVirtualCommand(session, submitted);
      }
      continue;
    }

    session.lineBuffer += ch;
    emitVirtualTermOutput(session.sessionId, ch);
  }
}

function normalizeVPath(p: string): string {
  return p.replace(/\\/g, '/').replace(/\/+$/, '') || '/';
}

function seedVirtualWorkspaceIfEmpty(): void {
  if (virtualFiles.size > 0) return;
  const now = Date.now();
  const root = '/workspace/matter-demo';
  const rustRoot = '/workspace/ferrum-engine';
  const notesRoot = '/workspace/plain-notes';

  const dirs = [
    root,
    `${root}/.git`,
    `${root}/src`,
    `${root}/src/components`,
    `${root}/src/styles`,
    `${root}/src/utils`,
    `${root}/docs`,
    `${root}/node_modules`,
    `${root}/node_modules/ignored-pkg`,
    rustRoot,
    `${rustRoot}/.git`,
    `${rustRoot}/src`,
    `${rustRoot}/target`,
    notesRoot,
  ];
  for (const d of dirs) {
    virtualFiles.set(d, { isDir: true, content: '', encoding: 'UTF-8', lineEnding: 'LF', mtimeMs: now });
  }

  const files: Array<[string, string]> = [
    [
      `${root}/.git/HEAD`,
      `ref: refs/heads/main\n`,
    ],
    [
      `${root}/README.md`,
      `# Matter Demo Workspace\n\nWelcome to **Matter** — a Material 3 Expressive desktop code editor.\n\n- Built with Tauri 2, React 19, TypeScript, and CodeMirror 6\n- Preserves cursor, selection, and scroll state across tabs\n`,
    ],
    [
      `${root}/package.json`,
      `{\n  "name": "matter-demo",\n  "version": "1.0.0",\n  "private": true,\n  "dependencies": {\n    "react": "^19.1.0",\n    "motion": "^12.6.3"\n  },\n  "devDependencies": {\n    "vite": "^7.3.8",\n    "vitest": "^3.2.7"\n  },\n  "scripts": {\n    "dev": "vite",\n    "test": "vitest run"\n  }\n}\n`,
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
      `${root}/src/utils/format.ts`,
      `export function formatTokenCount(count: number, noun: string): string {\n  const safe = Number.isFinite(count) ? Math.max(0, Math.round(count)) : 0;\n  return \`\${safe} \${safe === 1 ? noun : \`\${noun}s\`}\`;\n}\n\nexport function clampPercentage(value: number): number {\n  if (!Number.isFinite(value)) return 0;\n  return Math.min(100, Math.max(0, Math.round(value * 10) / 10));\n}\n\nexport function normalizeWorkspacePath(input: string): string {\n  return input.replace(/\\\\/g, '/').replace(/\\/+$/, '') || '/';\n}\n\nexport function formatByteSize(bytes: number): string {\n  if (bytes < 1024) return \`\${bytes} B\`;\n  if (bytes < 1024 * 1024) return \`\${(bytes / 1024).toFixed(1)} KB\`;\n  return \`\${(bytes / (1024 * 1024)).toFixed(2)} MB\`;\n}\n`,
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
    // Workspace 2: Ferrum Engine (Rust + Axum + Tokio)
    [
      `${rustRoot}/.git/HEAD`,
      `ref: refs/heads/feat/runtime\n`,
    ],
    [
      `${rustRoot}/Cargo.toml`,
      `[package]\nname = "ferrum-engine"\nversion = "0.4.2"\nedition = "2021"\n\n[dependencies]\naxum = "0.8"\ntokio = { version = "1", features = ["full"] }\nserde = { version = "1", features = ["derive"] }\n`,
    ],
    [
      `${rustRoot}/src/lib.rs`,
      `pub mod codec;\npub mod scheduler;\n\n#[derive(Debug, Clone, Copy, PartialEq, Eq)]\npub enum EngineState {\n    Idle,\n    Running,\n    Draining,\n}\n\npub fn compute_budget(queue_depth: usize, max_batch: usize) -> usize {\n    queue_depth.min(max_batch).max(1)\n}\n\npub fn summarize_engine(state: EngineState, pending: usize) -> String {\n    format!("state={state:?} pending={pending} budget={}", compute_budget(pending, 64))\n}\n`,
    ],
    [
      `${rustRoot}/src/scheduler.rs`,
      `use std::collections::VecDeque;\n\npub struct WorkQueue<T> {\n    items: VecDeque<T>,\n    capacity: usize,\n}\n\nimpl<T> WorkQueue<T> {\n    pub fn with_capacity(capacity: usize) -> Self {\n        Self { items: VecDeque::with_capacity(capacity), capacity }\n    }\n\n    pub fn push(&mut self, item: T) -> bool {\n        if self.items.len() >= self.capacity {\n            return false;\n        }\n        self.items.push_back(item);\n        true\n    }\n\n    pub fn pop(&mut self) -> Option<T> {\n        self.items.pop_front()\n    }\n}\n`,
    ],
    [
      `${rustRoot}/src/codec.rs`,
      `pub fn encode_frame(payload: &[u8]) -> Vec<u8> {\n    let mut frame = Vec::with_capacity(payload.len() + 4);\n    let len = payload.len() as u32;\n    frame.extend_from_slice(&len.to_le_bytes());\n    frame.extend_from_slice(payload);\n    frame\n}\n\npub fn decode_frame_header(bytes: &[u8]) -> Option<usize> {\n    let header: [u8; 4] = bytes.get(..4)?.try_into().ok()?;\n    Some(u32::from_le_bytes(header) as usize)\n}\n`,
    ],
    [
      `${rustRoot}/target/generated.rs`,
      `// Generated build artifact that must remain excluded from language overview\npub const IGNORED_ARTIFACT: &str = "skip";\n`.repeat(15),
    ],
    // Workspace 3: Plain Notes (documentation only — no programming languages or Git)
    [
      `${notesRoot}/README.md`,
      `# Design & Architecture Notes\n\nThis folder contains plain documentation and notes with no programming source files.\n`,
    ],
    [
      `${notesRoot}/journal.txt`,
      `2026-12-09 — Living Interface review notes:\n- Keep workspace transitions crisp and non-blocking.\n- Preserve monochrome surface hierarchy.\n`,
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

let virtualReadOnlyPrefix: string | null = null;

export function __setVirtualReadOnlyPrefix(prefix: string | null): void {
  virtualReadOnlyPrefix = prefix ? normalizeVPath(prefix) : null;
}

export function resetVirtualFsForTests(): void {
  virtualFiles.clear();
  virtualListeners = [];
  virtualReadOnlyPrefix = null;
  seedVirtualWorkspaceIfEmpty();
}

export function getVirtualDemoRoot(): string {
  seedVirtualWorkspaceIfEmpty();
  return '/workspace/matter-demo';
}

export function getVirtualRustRoot(): string {
  seedVirtualWorkspaceIfEmpty();
  return '/workspace/ferrum-engine';
}

export function getVirtualNotesRoot(): string {
  seedVirtualWorkspaceIfEmpty();
  return '/workspace/plain-notes';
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

const BUILTIN_OVERVIEW_EXCLUDED = new Set([
  'node_modules',
  '.git',
  'target',
  'dist',
  'build',
  'out',
  '.next',
  '.nuxt',
  '.svelte-kit',
  '.turbo',
  '.cache',
  'coverage',
  'vendor',
  'venv',
  '.venv',
  '__pycache__',
  '.mypy_cache',
  '.pytest_cache',
]);

function detectVirtualLanguage(relPath: string): string | null {
  const lower = relPath.toLowerCase();
  const base = lower.split('/').pop() ?? lower;
  if (
    base === 'package-lock.json' ||
    base === 'pnpm-lock.yaml' ||
    base === 'yarn.lock' ||
    base === 'cargo.lock' ||
    base === 'poetry.lock' ||
    base === 'composer.lock' ||
    base.endsWith('.min.js') ||
    base.endsWith('.min.css') ||
    base.endsWith('.map') ||
    base.endsWith('.d.ts')
  ) {
    return null;
  }
  const dot = base.lastIndexOf('.');
  if (dot < 0) return null;
  const ext = base.slice(dot + 1);
  const map: Record<string, string> = {
    ts: 'TypeScript',
    tsx: 'TypeScript',
    mts: 'TypeScript',
    cts: 'TypeScript',
    js: 'JavaScript',
    jsx: 'JavaScript',
    mjs: 'JavaScript',
    cjs: 'JavaScript',
    rs: 'Rust',
    py: 'Python',
    pyi: 'Python',
    go: 'Go',
    java: 'Java',
    kt: 'Kotlin',
    kts: 'Kotlin',
    c: 'C',
    h: 'C',
    cpp: 'C++',
    cc: 'C++',
    cxx: 'C++',
    hpp: 'C++',
    cs: 'C#',
    swift: 'Swift',
    rb: 'Ruby',
    php: 'PHP',
    html: 'HTML',
    htm: 'HTML',
    css: 'CSS',
    scss: 'CSS',
    sass: 'CSS',
    less: 'CSS',
    vue: 'Vue',
    svelte: 'Svelte',
    sql: 'SQL',
    sh: 'Shell',
    ps1: 'Shell',
  };
  return map[ext] ?? null;
}

function inspectVirtualWorkspace(root: string, excludedDirs: string[]): WorkspaceOverviewDto {
  const normRoot = normalizeVPath(root);
  const name = normRoot.split('/').filter(Boolean).pop() ?? normRoot;
  const excluded = new Set([...BUILTIN_OVERVIEW_EXCLUDED, ...excludedDirs]);

  // Git branch
  let gitBranch: string | null = null;
  const headNode = virtualFiles.get(`${normRoot}/.git/HEAD`);
  if (headNode && !headNode.isDir) {
    const line = headNode.content.split(/\r?\n/)[0]?.trim() ?? '';
    if (line.startsWith('ref:')) {
      const refPath = line.slice(4).trim();
      gitBranch = refPath.startsWith('refs/heads/')
        ? refPath.slice('refs/heads/'.length)
        : (refPath.split('/').pop() ?? null);
    } else if (line.length >= 7 && /^[0-9a-f]+$/i.test(line)) {
      gitBranch = line.slice(0, 7);
    }
  }

  // Frameworks
  const frameworks: string[] = [];
  const pushFw = (fw: string) => {
    if (frameworks.length < 4 && !frameworks.includes(fw)) frameworks.push(fw);
  };
  if (virtualFiles.has(`${normRoot}/tauri.conf.json`) || virtualFiles.has(`${normRoot}/src-tauri/tauri.conf.json`)) {
    pushFw('Tauri');
  }
  const pkgNode = virtualFiles.get(`${normRoot}/package.json`);
  if (pkgNode && !pkgNode.isDir) {
    try {
      const pkg = JSON.parse(pkgNode.content) as Record<string, Record<string, unknown> | undefined>;
      const keys = new Set([
        ...Object.keys(pkg.dependencies ?? {}),
        ...Object.keys(pkg.devDependencies ?? {}),
        ...Object.keys(pkg.peerDependencies ?? {}),
      ]);
      const rules: Array<[string[], string]> = [
        [['@tauri-apps/api', '@tauri-apps/cli'], 'Tauri'],
        [['next'], 'Next.js'],
        [['react', 'react-dom'], 'React'],
        [['vue'], 'Vue'],
        [['svelte'], 'Svelte'],
        [['vite'], 'Vite'],
        [['tailwindcss', '@tailwindcss/vite'], 'Tailwind CSS'],
        [['express'], 'Express'],
      ];
      for (const [candidates, label] of rules) {
        if (candidates.some((c) => keys.has(c))) pushFw(label);
      }
    } catch {
      // ignore invalid JSON
    }
  }
  const cargoNode = virtualFiles.get(`${normRoot}/Cargo.toml`);
  if (cargoNode && !cargoNode.isDir) {
    const lower = cargoNode.content.toLowerCase();
    for (const [dep, label] of [
      ['tauri', 'Tauri'],
      ['axum', 'Axum'],
      ['actix-web', 'Actix'],
      ['tokio', 'Tokio'],
    ] as const) {
      if (lower.includes(dep)) pushFw(label);
    }
  }

  // Languages from actual files
  const langStats = new Map<string, { bytes: number; fileCount: number }>();
  let totalCodeFiles = 0;
  let totalCodeBytes = 0;
  let sampledPartial = false;

  for (const [key, node] of virtualFiles.entries()) {
    if (node.isDir || node.isBinary || !key.startsWith(`${normRoot}/`)) continue;
    const rel = key.slice(normRoot.length + 1);
    if (rel.split('/').some((seg) => excluded.has(seg))) continue;
    const lang = detectVirtualLanguage(rel);
    if (!lang) continue;

    if (totalCodeFiles >= 2500) {
      sampledPartial = true;
      break;
    }
    const bytes = node.content.length;
    totalCodeFiles += 1;
    totalCodeBytes += bytes;
    const prev = langStats.get(lang) ?? { bytes: 0, fileCount: 0 };
    langStats.set(lang, { bytes: prev.bytes + bytes, fileCount: prev.fileCount + 1 });
  }

  const sorted = Array.from(langStats.entries())
    .map(([lang, s]) => ({ name: lang, bytes: s.bytes, fileCount: s.fileCount }))
    .sort((a, b) => b.bytes - a.bytes || b.fileCount - a.fileCount || a.name.localeCompare(b.name));

  const hasReliableLanguageStats = !sampledPartial && totalCodeFiles >= 3 && totalCodeBytes >= 1024;
  const condensed: Array<{ name: string; bytes: number; fileCount: number }> = [];
  sorted.forEach((item, idx) => {
    if (idx < 4) {
      condensed.push(item);
    } else {
      const other = condensed[4];
      if (other) {
        other.bytes += item.bytes;
        other.fileCount += item.fileCount;
      } else {
        condensed.push({ name: 'Other', bytes: item.bytes, fileCount: item.fileCount });
      }
    }
  });

  const languages: LanguageBreakdownItem[] = [];
  for (const item of condensed) {
    let percentage: number | null = null;
    if (hasReliableLanguageStats && totalCodeBytes > 0) {
      const pct = Math.round((item.bytes / totalCodeBytes) * 1000) / 10;
      if (pct < 0.5 && condensed.length > 1 && item.name !== 'Other') {
        continue;
      }
      percentage = pct;
    }
    languages.push({ ...item, percentage });
  }

  return {
    rootPath: normRoot,
    name,
    gitBranch,
    languages,
    hasReliableLanguageStats,
    frameworks,
    totalCodeFiles,
    sampledPartial,
  };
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
    const norm = normalizeVPath(path);
    const node = virtualFiles.get(norm);
    if (!node || !node.isDir) {
      throw new Error(`Workspace directory not found: ${path}`);
    }
    return norm;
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
    if (
      virtualReadOnlyPrefix &&
      (norm === virtualReadOnlyPrefix || norm.startsWith(`${virtualReadOnlyPrefix}/`))
    ) {
      throw new Error('Permission denied: workspace is read-only (EACCES)');
    }
    const existing = virtualFiles.get(norm);
    if (!force && existing && expectedMtimeMs && existing.mtimeMs !== expectedMtimeMs) {
      throw new Error(
        `CONFLICT: File was modified on disk (expected ${expectedMtimeMs}, found ${existing.mtimeMs})`,
      );
    }
    // Mirror Rust fs::create_dir_all(parent) while preserving any sibling entries
    const parts = norm.split('/').filter(Boolean);
    let cur = '';
    for (let i = 0; i < parts.length - 1; i++) {
      cur += `/${parts[i]}`;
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

  async writeBinaryFile(path: string, bytes: Uint8Array): Promise<WriteFileResult> {
    if (isTauriRuntime()) {
      return tauriInvoke<WriteFileResult>('write_binary_file', {
        path,
        bytes: Array.from(bytes),
      });
    }
    seedVirtualWorkspaceIfEmpty();
    const norm = normalizeVPath(path);
    if (
      virtualReadOnlyPrefix &&
      (norm === virtualReadOnlyPrefix || norm.startsWith(`${virtualReadOnlyPrefix}/`))
    ) {
      throw new Error('Permission denied: workspace is read-only (EACCES)');
    }
    const parts = norm.split('/').filter(Boolean);
    let cur = '';
    for (let i = 0; i < parts.length - 1; i++) {
      cur += `/${parts[i]}`;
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
    const mtimeMs = Date.now();
    virtualFiles.set(norm, {
      isDir: false,
      content: '',
      encoding: 'Binary',
      lineEnding: 'LF',
      mtimeMs,
      isBinary: true,
      byteLength: bytes.byteLength,
    });
    return { path: norm, mtimeMs, sizeBytes: bytes.byteLength };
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
      sizeBytes: node?.byteLength ?? node?.content.length ?? 0,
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

  async inspectWorkspace(root: string, excludedDirs: string[]): Promise<WorkspaceOverviewDto> {
    if (isTauriRuntime()) {
      return tauriInvoke<WorkspaceOverviewDto>('inspect_workspace', { root, excludedDirs });
    }
    seedVirtualWorkspaceIfEmpty();
    return inspectVirtualWorkspace(root, excludedDirs);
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

  terminal: {
    async listShells(): Promise<ShellInfoDto[]> {
      if (isTauriRuntime()) {
        return tauriInvoke<ShellInfoDto[]>('terminal_list_shells');
      }
      return [
        { id: 'powershell', label: 'Windows PowerShell', executable: 'powershell.exe', available: true },
        { id: 'cmd', label: 'Command Prompt', executable: 'cmd.exe', available: true },
      ];
    },

    async spawn(options: {
      cwd?: string | null;
      cols: number;
      rows: number;
      shell?: TerminalShellId;
    }): Promise<TerminalSessionDto> {
      if (isTauriRuntime()) {
        return tauriInvoke<TerminalSessionDto>('terminal_spawn', {
          cwd: options.cwd ?? null,
          cols: options.cols,
          rows: options.rows,
          shell: options.shell ?? 'auto',
        });
      }
      if (virtualTerminalFailNextSpawn) {
        const msg = virtualTerminalFailNextSpawn;
        virtualTerminalFailNextSpawn = null;
        throw new Error(msg);
      }
      seedVirtualWorkspaceIfEmpty();
      const cwd = normalizeVPath(options.cwd || '/workspace/matter-demo');
      const sessionId = `term-v-${virtualTerminalSeq++}`;
      const cols = Math.max(20, Math.min(500, Math.round(options.cols)));
      const rows = Math.max(5, Math.min(200, Math.round(options.rows)));
      const state: VirtualTerminalState = {
        sessionId,
        cwd,
        cols,
        rows,
        closed: false,
        lineBuffer: '',
        awaitingPrompt: null,
        runningTimer: null,
      };
      virtualTerminals.set(sessionId, state);
      const shellId = options.shell === 'cmd' ? 'cmd' : options.shell === 'pwsh' ? 'pwsh' : 'powershell';
      const shellName =
        shellId === 'cmd'
          ? 'Command Prompt'
          : shellId === 'pwsh'
            ? 'PowerShell'
            : 'Windows PowerShell';

      queueMicrotask(() => {
        emitVirtualTermOutput(sessionId, `${shellName} (Matter Virtual PTY)\r\n${virtualPrompt(cwd)}`);
      });

      return {
        sessionId,
        shellId,
        shellName,
        cwd,
        cols,
        rows,
      };
    },

    async write(sessionId: string, data: string): Promise<void> {
      if (isTauriRuntime()) {
        await tauriInvoke<void>('terminal_write', { sessionId, data });
        return;
      }
      const session = virtualTerminals.get(sessionId);
      if (!session || session.closed) {
        throw new Error('Terminal session has already closed');
      }
      handleVirtualTerminalInput(session, data);
    },

    async resize(sessionId: string, cols: number, rows: number): Promise<void> {
      if (isTauriRuntime()) {
        await tauriInvoke<void>('terminal_resize', { sessionId, cols, rows });
        return;
      }
      const session = virtualTerminals.get(sessionId);
      if (!session || session.closed) {
        throw new Error('Terminal session has already closed');
      }
      session.cols = Math.max(20, Math.min(500, Math.round(cols)));
      session.rows = Math.max(5, Math.min(200, Math.round(rows)));
    },

    async kill(sessionId: string): Promise<void> {
      if (isTauriRuntime()) {
        await tauriInvoke<void>('terminal_kill', { sessionId });
        return;
      }
      const session = virtualTerminals.get(sessionId);
      if (!session) return;
      session.closed = true;
      if (session.runningTimer) {
        clearTimeout(session.runningTimer);
        session.runningTimer = null;
      }
      virtualTerminals.delete(sessionId);
    },

    async subscribeOutput(handler: (ev: TerminalOutputEvent) => void): Promise<() => void> {
      if (isTauriRuntime()) {
        const { listen } = await import('@tauri-apps/api/event');
        return listen<TerminalOutputEvent>('matter://terminal-output', (ev) => {
          if (ev.payload) handler(ev.payload);
        });
      }
      virtualTermOutputListeners.push(handler);
      return () => {
        virtualTermOutputListeners = virtualTermOutputListeners.filter((cb) => cb !== handler);
      };
    },

    async subscribeExit(handler: (ev: TerminalExitEvent) => void): Promise<() => void> {
      if (isTauriRuntime()) {
        const { listen } = await import('@tauri-apps/api/event');
        return listen<TerminalExitEvent>('matter://terminal-exit', (ev) => {
          if (ev.payload) handler(ev.payload);
        });
      }
      virtualTermExitListeners.push(handler);
      return () => {
        virtualTermExitListeners = virtualTermExitListeners.filter((cb) => cb !== handler);
      };
    },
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
