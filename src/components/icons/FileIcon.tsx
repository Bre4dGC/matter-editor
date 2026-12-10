import {
  Braces,
  Code2,
  FileCode2,
  FileJson,
  FileText,
  FileType2,
  Folder,
  FolderOpen,
  Shapes,
  Terminal,
} from 'lucide-react';

interface FileIconProps {
  name: string;
  isDir?: boolean;
  isOpen?: boolean;
  size?: number | string;
}

export function FileIcon({ name, isDir = false, isOpen = false, size = 15 }: FileIconProps) {
  const scaledSize = typeof size === 'number' ? `${(size / 13).toFixed(3)}rem` : size;
  if (isDir) {
    const FolderIcon = isOpen ? FolderOpen : Folder;
    return (
      <FolderIcon
        size={scaledSize}
        strokeWidth={1.75}
        className="shrink-0 text-[var(--md-sys-color-primary)]"
      />
    );
  }

  const lower = name.toLowerCase();
  if (lower.endsWith('.matter-board.json')) {
    return <Shapes size={scaledSize} strokeWidth={1.75} className="shrink-0 text-[var(--md-sys-color-primary)]" />;
  }
  if (lower.endsWith('.ts') || lower.endsWith('.tsx')) {
    return <FileCode2 size={scaledSize} strokeWidth={1.75} className="shrink-0 text-[var(--matter-syntax-function)]" />;
  }
  if (lower.endsWith('.js') || lower.endsWith('.jsx') || lower.endsWith('.mjs')) {
    return <Code2 size={scaledSize} strokeWidth={1.75} className="shrink-0 text-[var(--matter-syntax-number)]" />;
  }
  if (lower.endsWith('.json')) {
    return <FileJson size={scaledSize} strokeWidth={1.75} className="shrink-0 text-[var(--matter-syntax-string)]" />;
  }
  if (lower.endsWith('.css') || lower.endsWith('.scss') || lower.endsWith('.html')) {
    return <Braces size={scaledSize} strokeWidth={1.75} className="shrink-0 text-[var(--matter-syntax-type)]" />;
  }
  if (lower.endsWith('.rs')) {
    return <Terminal size={scaledSize} strokeWidth={1.75} className="shrink-0 text-[var(--matter-syntax-tag)]" />;
  }
  if (lower.endsWith('.py')) {
    return <FileCode2 size={scaledSize} strokeWidth={1.75} className="shrink-0 text-[var(--matter-syntax-keyword)]" />;
  }
  if (lower.endsWith('.md') || lower.endsWith('.mdx')) {
    return <FileType2 size={scaledSize} strokeWidth={1.75} className="shrink-0 text-[var(--md-sys-color-primary)]" />;
  }
  return <FileText size={scaledSize} strokeWidth={1.75} className="shrink-0 text-[var(--md-sys-color-on-surface-variant)]" />;
}
