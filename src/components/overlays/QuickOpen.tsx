import { Dialog } from '@base-ui/react/dialog';
import { Clock, Search } from 'lucide-react';
import { m } from 'motion/react';
import { useEffect, useMemo, useState } from 'react';

import { FileIcon } from '@/components/icons/FileIcon';
import { editorController } from '@/editor/editorController';
import { useMotionPreferences } from '@/motion';
import { fuzzyMatch } from '@/services/fuzzy';
import { useUiStore } from '@/store/useUiStore';
import { useWorkspaceStore } from '@/store/useWorkspaceStore';

interface QuickOpenEntry {
  path: string;
  name: string;
  relativePath: string;
  isRecent: boolean;
}

export function QuickOpen() {
  const open = useUiStore((s) => s.quickOpenOpen);
  const workspaceFiles = useWorkspaceStore((s) => s.workspaceFiles);
  const recentFiles = useWorkspaceStore((s) => s.recentFiles);
  const workspaceRoot = useWorkspaceStore((s) => s.workspaceRoot);

  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const { variants } = useMotionPreferences();

  useEffect(() => {
    if (open) {
      setQuery('');
      setSelectedIndex(0);
      if (workspaceRoot) {
        void useWorkspaceStore.getState().refreshWorkspaceFiles();
      }
    }
  }, [open, workspaceRoot]);

  const candidates = useMemo<QuickOpenEntry[]>(() => {
    const recentSet = new Set(recentFiles);
    const seen = new Set<string>();
    const list: QuickOpenEntry[] = [];

    for (const p of recentFiles) {
      seen.add(p);
      const name = p.split(/[/\\]/).pop() ?? p;
      const wsMatch = workspaceFiles.find((f) => f.path === p);
      list.push({
        path: p,
        name,
        relativePath: wsMatch?.relativePath ?? p,
        isRecent: true,
      });
    }

    for (const f of workspaceFiles) {
      if (seen.has(f.path)) continue;
      list.push({
        path: f.path,
        name: f.name,
        relativePath: f.relativePath,
        isRecent: recentSet.has(f.path),
      });
    }

    return list;
  }, [workspaceFiles, recentFiles]);

  const results = useMemo(() => {
    const q = query.trim();
    if (!q) return candidates.slice(0, 60);

    const scored: Array<{ entry: QuickOpenEntry; score: number }> = [];
    for (const entry of candidates) {
      const nameMatch = fuzzyMatch(q, entry.name);
      const pathMatch = fuzzyMatch(q, entry.relativePath);
      if (!nameMatch && !pathMatch) continue;
      const score =
        (nameMatch ? nameMatch.score + 35 : 0) +
        (pathMatch ? pathMatch.score : 0) +
        (entry.isRecent ? 15 : 0);
      scored.push({ entry, score });
    }
    scored.sort((a, b) => b.score - a.score);
    return scored.slice(0, 60).map((s) => s.entry);
  }, [candidates, query]);

  const clampedIndex = Math.min(selectedIndex, Math.max(0, results.length - 1));

  const openEntry = (entry?: QuickOpenEntry) => {
    const target = entry ?? results[clampedIndex];
    if (!target) return;
    useUiStore.getState().closeQuickOpen();
    void editorController.openFilePath(target.path, { authorizeStandalone: true });
  };

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(next) => {
        if (!next) useUiStore.getState().closeQuickOpen();
      }}
    >
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 z-50 bg-[var(--md-sys-color-scrim)]" />
        <Dialog.Popup aria-label="Quick Open" className="fixed top-[12vh] left-1/2 -translate-x-1/2 z-50 w-[min(45rem,92vw)] outline-none">
          <m.div
            initial="initial"
            animate="animate"
            exit="exit"
            variants={variants.overlay}
            className="rounded-[var(--md-sys-shape-corner-extra-large)] border border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface-container-high)] shadow-[var(--md-sys-elevation-3)] overflow-hidden text-[var(--md-sys-color-on-surface)]"
          >
            <div className="flex items-center gap-3 px-5 h-14 border-b border-[var(--md-sys-color-outline-variant)]">
              <span className="flex items-center justify-center w-8 h-8 rounded-[var(--md-sys-shape-corner-medium)] bg-[var(--md-sys-color-secondary-container)] text-[var(--md-sys-color-on-secondary-container)] shrink-0">
                <Search size="1.23rem" />
              </span>
              <input
                autoFocus
                type="text"
                value={query}
                placeholder="Search files by name..."
                aria-label="Quick Open filename"
                onChange={(e) => {
                  setQuery(e.target.value);
                  setSelectedIndex(0);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'ArrowDown') {
                    e.preventDefault();
                    setSelectedIndex((i) => Math.min(results.length - 1, i + 1));
                  } else if (e.key === 'ArrowUp') {
                    e.preventDefault();
                    setSelectedIndex((i) => Math.max(0, i - 1));
                  } else if (e.key === 'Enter') {
                    e.preventDefault();
                    openEntry();
                  }
                }}
                className="flex-1 bg-transparent text-[1.08rem] text-[var(--md-sys-color-on-surface)] placeholder:text-[var(--md-sys-color-on-surface-variant)] outline-none"
              />
              <span className="px-2 py-0.5 rounded-full bg-[var(--md-sys-color-surface-container)] text-[0.81rem] font-semibold text-[var(--md-sys-color-on-surface-variant)]">
                ESC
              </span>
            </div>

            <div role="listbox" aria-label="Matching files" className="max-h-84 overflow-y-auto p-2.5 space-y-1">
              {results.length === 0 ? (
                <div className="py-10 text-center text-[1rem] text-[var(--md-sys-color-on-surface-variant)]">
                  {workspaceRoot
                    ? 'No matching files in workspace.'
                    : 'Open a folder to browse and search workspace files.'}
                </div>
              ) : (
                results.map((entry, idx) => {
                  const isSelected = idx === clampedIndex;
                  return (
                    <button
                      key={entry.path}
                      type="button"
                      role="option"
                      aria-selected={isSelected}
                      onMouseEnter={() => setSelectedIndex(idx)}
                      onClick={() => openEntry(entry)}
                      className={`flex items-center justify-between w-full px-3.5 py-2.5 rounded-[var(--md-sys-shape-corner-large)] text-left text-[1rem] cursor-pointer transition-colors ${
                        isSelected
                          ? 'bg-[var(--md-sys-color-secondary-container)] text-[var(--md-sys-color-on-secondary-container)]'
                          : 'hover:bg-[var(--md-sys-state-hover)]'
                      }`}
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        <FileIcon name={entry.name} size={15.5} />
                        <span className="font-semibold shrink-0">{entry.name}</span>
                        <span className="text-[0.885rem] text-[var(--md-sys-color-on-surface-variant)] truncate">
                          {entry.relativePath}
                        </span>
                      </span>
                      {entry.isRecent && (
                        <Clock size="0.96rem" className="shrink-0 opacity-65 ml-2" aria-label="Recent file" />
                      )}
                    </button>
                  );
                })
              )}
            </div>
          </m.div>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
