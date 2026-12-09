import { Dialog } from '@base-ui/react/dialog';
import { Clock, Command } from 'lucide-react';
import { m } from 'motion/react';
import { useEffect, useMemo, useState } from 'react';

import {
  COMMAND_REGISTRY,
  executeCommand,
  formatShortcut,
  getRecentCommandIds,
  type MatterCommand,
} from '@/commands/commandRegistry';
import { useMotionPreferences } from '@/motion';
import { fuzzyMatch } from '@/services/fuzzy';
import { useUiStore } from '@/store/useUiStore';

export function CommandPalette() {
  const open = useUiStore((s) => s.commandPaletteOpen);
  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const { variants } = useMotionPreferences();

  useEffect(() => {
    if (open) {
      setQuery('');
      setSelectedIndex(0);
    }
  }, [open]);

  const results = useMemo(() => {
    const recentIds = getRecentCommandIds();
    const q = query.trim();

    if (!q) {
      const recentSet = new Set(recentIds);
      const recentCmds = recentIds
        .map((id) => COMMAND_REGISTRY.find((c) => c.id === id))
        .filter((c): c is MatterCommand => Boolean(c))
        .map((cmd) => ({ cmd, isRecent: true }));
      const rest = COMMAND_REGISTRY.filter((c) => !recentSet.has(c.id)).map((cmd) => ({
        cmd,
        isRecent: false,
      }));
      return [...recentCmds, ...rest];
    }

    const scored: Array<{ cmd: MatterCommand; score: number; isRecent: boolean }> = [];
    for (const cmd of COMMAND_REGISTRY) {
      const text = `${cmd.category}: ${cmd.title}`;
      const match = fuzzyMatch(q, text);
      if (match) {
        const recentBoost = recentIds.includes(cmd.id) ? 20 : 0;
        scored.push({
          cmd,
          score: match.score + recentBoost,
          isRecent: recentIds.includes(cmd.id),
        });
      }
    }
    scored.sort((a, b) => b.score - a.score);
    return scored.map(({ cmd, isRecent }) => ({ cmd, isRecent }));
  }, [query]);

  const clampedIndex = Math.min(selectedIndex, Math.max(0, results.length - 1));

  const runSelected = (cmd?: MatterCommand) => {
    const target = cmd ?? results[clampedIndex]?.cmd;
    if (!target) return;
    useUiStore.getState().closeCommandPalette();
    void executeCommand(target.id);
  };

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(next) => {
        if (!next) useUiStore.getState().closeCommandPalette();
      }}
    >
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 z-50 bg-[var(--md-sys-color-scrim)]" />
        <Dialog.Popup aria-label="Command Palette" className="fixed top-[12vh] left-1/2 -translate-x-1/2 z-50 w-[min(46rem,92vw)] outline-none">
          <m.div
            initial="initial"
            animate="animate"
            exit="exit"
            variants={variants.overlay}
            className="rounded-[var(--md-sys-shape-corner-extra-large)] border border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface-container-high)] shadow-[var(--md-sys-elevation-3)] overflow-hidden text-[var(--md-sys-color-on-surface)]"
          >
            <div className="flex items-center gap-3 px-5 h-14 border-b border-[var(--md-sys-color-outline-variant)]">
              <span className="flex items-center justify-center w-8 h-8 rounded-[var(--md-sys-shape-corner-medium)] bg-[var(--md-sys-color-primary-container)] text-[var(--md-sys-color-on-primary-container)] shrink-0">
                <Command size="1.23rem" />
              </span>
              <input
                autoFocus
                type="text"
                value={query}
                placeholder="Type a command..."
                aria-label="Search commands"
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
                    runSelected();
                  }
                }}
                className="flex-1 bg-transparent text-[1.08rem] text-[var(--md-sys-color-on-surface)] placeholder:text-[var(--md-sys-color-on-surface-variant)] outline-none"
              />
              <span className="px-2 py-0.5 rounded-full bg-[var(--md-sys-color-surface-container)] text-[0.81rem] font-semibold text-[var(--md-sys-color-on-surface-variant)]">
                ESC
              </span>
            </div>

            <div role="listbox" aria-label="Commands" className="max-h-84 overflow-y-auto p-2.5 space-y-1">
              {results.length === 0 ? (
                <div className="py-10 text-center text-[1rem] text-[var(--md-sys-color-on-surface-variant)]">
                  No matching commands found.
                </div>
              ) : (
                results.map(({ cmd, isRecent }, idx) => {
                  const isSelected = idx === clampedIndex;
                  return (
                    <button
                      key={cmd.id}
                      type="button"
                      role="option"
                      aria-selected={isSelected}
                      onMouseEnter={() => setSelectedIndex(idx)}
                      onClick={() => runSelected(cmd)}
                      className={`flex items-center justify-between w-full px-3.5 py-2.5 rounded-[var(--md-sys-shape-corner-large)] text-left text-[1rem] cursor-pointer transition-colors ${
                        isSelected
                          ? 'bg-[var(--md-sys-color-secondary-container)] text-[var(--md-sys-color-on-secondary-container)]'
                          : 'hover:bg-[var(--md-sys-state-hover)]'
                      }`}
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        <span className="px-2.5 py-0.5 rounded-full text-[0.81rem] font-semibold bg-[var(--md-sys-color-tertiary-container)] text-[var(--md-sys-color-on-tertiary-container)] shrink-0">
                          {cmd.category}
                        </span>
                        <span className="font-medium truncate">{cmd.title}</span>
                        {isRecent && !query.trim() && (
                          <Clock size="0.96rem" className="shrink-0 opacity-65" aria-label="Recent" />
                        )}
                      </span>

                      {cmd.shortcut && (
                        <kbd className="ml-3 shrink-0 px-2.5 py-0.5 rounded-full text-[0.85rem] font-mono bg-[var(--md-sys-color-surface)] text-[var(--md-sys-color-on-surface-variant)] border border-[var(--md-sys-color-outline-variant)]">
                          {formatShortcut(cmd.shortcut)}
                        </kbd>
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
