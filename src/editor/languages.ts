import type { Extension } from '@codemirror/state';
import type { LanguageId } from './types';

export interface LanguageDefinition {
  id: LanguageId;
  label: string;
  extensions: string[];
  load: () => Promise<Extension>;
}

export const LANGUAGE_DEFINITIONS: LanguageDefinition[] = [
  {
    id: 'typescript',
    label: 'TypeScript',
    extensions: ['.ts', '.mts', '.cts'],
    load: async () => {
      const { javascript } = await import('@codemirror/lang-javascript');
      return javascript({ typescript: true });
    },
  },
  {
    id: 'tsx',
    label: 'TypeScript JSX',
    extensions: ['.tsx'],
    load: async () => {
      const { javascript } = await import('@codemirror/lang-javascript');
      return javascript({ typescript: true, jsx: true });
    },
  },
  {
    id: 'javascript',
    label: 'JavaScript',
    extensions: ['.js', '.mjs', '.cjs'],
    load: async () => {
      const { javascript } = await import('@codemirror/lang-javascript');
      return javascript({ typescript: false });
    },
  },
  {
    id: 'jsx',
    label: 'JavaScript JSX',
    extensions: ['.jsx'],
    load: async () => {
      const { javascript } = await import('@codemirror/lang-javascript');
      return javascript({ typescript: false, jsx: true });
    },
  },
  {
    id: 'json',
    label: 'JSON',
    extensions: ['.json', '.jsonc', '.geojson'],
    load: async () => {
      const { json } = await import('@codemirror/lang-json');
      return json();
    },
  },
  {
    id: 'html',
    label: 'HTML',
    extensions: ['.html', '.htm', '.svg'],
    load: async () => {
      const { html } = await import('@codemirror/lang-html');
      return html();
    },
  },
  {
    id: 'css',
    label: 'CSS',
    extensions: ['.css', '.scss'],
    load: async () => {
      const { css } = await import('@codemirror/lang-css');
      return css();
    },
  },
  {
    id: 'python',
    label: 'Python',
    extensions: ['.py', '.pyi', '.pyw'],
    load: async () => {
      const { python } = await import('@codemirror/lang-python');
      return python();
    },
  },
  {
    id: 'markdown',
    label: 'Markdown',
    extensions: ['.md', '.mdx', '.markdown'],
    load: async () => {
      const { markdown } = await import('@codemirror/lang-markdown');
      return markdown();
    },
  },
  {
    id: 'rust',
    label: 'Rust',
    extensions: ['.rs'],
    load: async () => {
      const { rust } = await import('@codemirror/lang-rust');
      return rust();
    },
  },
  {
    id: 'plaintext',
    label: 'Plain Text',
    extensions: ['.txt', '.log', '.env', '.toml', '.yaml', '.yml', '.gitignore', '.cfg', '.ini'],
    load: async () => [],
  },
];

const extensionCache = new Map<LanguageId, Extension>();

export function detectLanguageFromFilename(filename: string): LanguageId {
  const lower = filename.toLowerCase();
  for (const def of LANGUAGE_DEFINITIONS) {
    if (def.extensions.some((ext) => lower.endsWith(ext))) {
      return def.id;
    }
  }
  return 'plaintext';
}

export function getLanguageLabel(id: LanguageId): string {
  return LANGUAGE_DEFINITIONS.find((d) => d.id === id)?.label ?? 'Plain Text';
}

export async function loadLanguageExtension(id: LanguageId): Promise<Extension> {
  const cached = extensionCache.get(id);
  if (cached) return cached;
  const def = LANGUAGE_DEFINITIONS.find((d) => d.id === id);
  if (!def) return [];
  const ext = await def.load();
  extensionCache.set(id, ext);
  return ext;
}
