import {
  ArrowDownToLine,
  ArrowUpToLine,
  CheckSquare,
  Clipboard,
  Command,
  Copy,
  FileCode2,
  FilePlus2,
  FolderOpen,
  Image as ImageIcon,
  Maximize2,
  PanelBottom,
  PanelLeft,
  Redo2,
  Replace,
  RotateCcw,
  Save,
  Scissors,
  Search,
  Settings,
  Shapes,
  Trash2,
  Undo2,
} from 'lucide-react';
import { redo, selectAll, undo } from '@codemirror/commands';
import { AnimatePresence, m } from 'motion/react';
import type { LucideIcon } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';

import { boardController } from '@/canvas/boardController';
import { executeCommand, formatShortcut } from '@/commands/commandRegistry';
import { editorController } from '@/editor/editorController';
import { useMotionPreferences } from '@/motion';
import { useEditorStore } from '@/store/useEditorStore';
import { useUiStore } from '@/store/useUiStore';

type ContextZone = 'editor' | 'input' | 'board' | 'shell';

interface ContextActionItem {
  kind: 'item';
  id: string;
  label: string;
  shortcut?: string;
  icon: LucideIcon;
  disabled?: boolean;
  danger?: boolean;
  onSelect: () => void;
}

interface ContextSeparator {
  kind: 'separator';
  id: string;
}

type ContextEntry = ContextActionItem | ContextSeparator;

interface MenuState {
  open: boolean;
  x: number;
  y: number;
  zone: ContextZone;
  targetEl: HTMLElement | null;
  selectedText: string;
}

const MENU_WIDTH = 246;
const ESTIMATED_MAX_HEIGHT = 360;

async function writeClipboardText(text: string): Promise<void> {
  if (!text) return;
  try {
    await navigator.clipboard?.writeText(text);
  } catch {
    // Clipboard permission may be restricted in headless contexts
  }
}

async function readClipboardText(): Promise<string> {
  try {
    return (await navigator.clipboard?.readText()) ?? '';
  } catch {
    return '';
  }
}

function clampMenuPosition(clientX: number, clientY: number): { x: number; y: number } {
  const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 800;
  const x = Math.max(8, Math.min(clientX, vw - MENU_WIDTH - 12));
  const y = Math.max(8, Math.min(clientY, vh - ESTIMATED_MAX_HEIGHT - 12));
  return { x, y };
}

export function GlobalContextMenu() {
  const [menu, setMenu] = useState<MenuState>({
    open: false,
    x: 0,
    y: 0,
    zone: 'shell',
    targetEl: null,
    selectedText: '',
  });
  const [activeIndex, setActiveIndex] = useState(0);
  const popupRef = useRef<HTMLDivElement | null>(null);
  const { variants } = useMotionPreferences();

  const close = () => {
    setMenu((prev) => (prev.open ? { ...prev, open: false, targetEl: null } : prev));
  };

  useEffect(() => {
    const onContextMenu = (e: MouseEvent) => {
      if (e.defaultPrevented) return;
      const target = e.target instanceof HTMLElement ? e.target : null;
      // Preserve dedicated Base UI context menus for Explorer tree items and Editor tabs
      if (target?.closest('[role="treeitem"], [role="tab"]')) return;

      e.preventDefault();
      const { x, y } = clampMenuPosition(e.clientX, e.clientY);

      let zone: ContextZone = 'shell';
      let targetEl: HTMLElement | null = null;
      if (target?.closest('.cm-editor')) {
        zone = 'editor';
        targetEl = target.closest('.cm-editor');
      } else if (
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target?.closest('[contenteditable="true"]')
      ) {
        zone = 'input';
        targetEl =
          target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement
            ? target
            : target?.closest<HTMLElement>('[contenteditable="true"]') ?? null;
      } else if (target?.closest('.matter-board-host')) {
        zone = 'board';
        targetEl = target.closest('.matter-board-host');
      }

      const selectedText = window.getSelection()?.toString() ?? '';
      setActiveIndex(0);
      setMenu({ open: true, x, y, zone, targetEl, selectedText });
    };

    const onPointerDown = (e: MouseEvent) => {
      if (!popupRef.current) return;
      if (e.target instanceof Node && !popupRef.current.contains(e.target)) {
        close();
      }
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        close();
      }
    };

    window.addEventListener('contextmenu', onContextMenu);
    window.addEventListener('mousedown', onPointerDown, true);
    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('blur', close);
    window.addEventListener('resize', close);
    return () => {
      window.removeEventListener('contextmenu', onContextMenu);
      window.removeEventListener('mousedown', onPointerDown, true);
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('blur', close);
      window.removeEventListener('resize', close);
    };
  }, []);

  const entries = useMemo<ContextEntry[]>(() => {
    if (!menu.open) return [];

    if (menu.zone === 'editor') {
      const view = editorController.host.getView();
      const sel = view?.state.selection.main;
      const hasSelection = Boolean(sel && !sel.empty);
      const selectedSlice =
        view && sel && !sel.empty ? view.state.sliceDoc(sel.from, sel.to) : menu.selectedText;

      return [
        {
          kind: 'item',
          id: 'ed.undo',
          label: 'Undo',
          shortcut: formatShortcut('Ctrl+Z'),
          icon: Undo2,
          disabled: !view,
          onSelect: () => {
            if (!view) return;
            undo(view);
            view.focus();
          },
        },
        {
          kind: 'item',
          id: 'ed.redo',
          label: 'Redo',
          shortcut: formatShortcut('Ctrl+Y'),
          icon: Redo2,
          disabled: !view,
          onSelect: () => {
            if (!view) return;
            redo(view);
            view.focus();
          },
        },
        { kind: 'separator', id: 'sep-ed-1' },
        {
          kind: 'item',
          id: 'ed.cut',
          label: 'Cut',
          shortcut: formatShortcut('Ctrl+X'),
          icon: Scissors,
          disabled: !hasSelection,
          onSelect: () => {
            if (!view || !sel || sel.empty) return;
            void writeClipboardText(selectedSlice);
            view.dispatch({
              changes: { from: sel.from, to: sel.to, insert: '' },
              userEvent: 'delete.cut',
            });
            view.focus();
          },
        },
        {
          kind: 'item',
          id: 'ed.copy',
          label: 'Copy',
          shortcut: formatShortcut('Ctrl+C'),
          icon: Copy,
          disabled: !hasSelection && !menu.selectedText,
          onSelect: () => {
            void writeClipboardText(selectedSlice);
            view?.focus();
          },
        },
        {
          kind: 'item',
          id: 'ed.paste',
          label: 'Paste',
          shortcut: formatShortcut('Ctrl+V'),
          icon: Clipboard,
          disabled: !view,
          onSelect: () => {
            if (!view) return;
            void readClipboardText().then((txt) => {
              if (!txt) return;
              const cur = view.state.selection.main;
              view.dispatch({
                changes: { from: cur.from, to: cur.to, insert: txt },
                selection: { anchor: cur.from + txt.length },
                userEvent: 'input.paste',
              });
              view.focus();
            });
          },
        },
        {
          kind: 'item',
          id: 'ed.selectAll',
          label: 'Select All',
          shortcut: formatShortcut('Ctrl+A'),
          icon: CheckSquare,
          disabled: !view,
          onSelect: () => {
            if (!view) return;
            selectAll(view);
            view.focus();
          },
        },
        { kind: 'separator', id: 'sep-ed-2' },
        {
          kind: 'item',
          id: 'ed.find',
          label: 'Find in File',
          shortcut: formatShortcut('Ctrl+F'),
          icon: Search,
          onSelect: () => void executeCommand('editor.find'),
        },
        {
          kind: 'item',
          id: 'ed.replace',
          label: 'Replace in File',
          shortcut: formatShortcut('Ctrl+H'),
          icon: Replace,
          onSelect: () => void executeCommand('editor.replace'),
        },
        {
          kind: 'item',
          id: 'ed.save',
          label: 'Save File',
          shortcut: formatShortcut('Ctrl+S'),
          icon: Save,
          onSelect: () => void executeCommand('file.save'),
        },
        { kind: 'separator', id: 'sep-ed-3' },
        {
          kind: 'item',
          id: 'ed.palette',
          label: 'Command Palette...',
          shortcut: formatShortcut('Ctrl+Shift+P'),
          icon: Command,
          onSelect: () => useUiStore.getState().openCommandPalette(),
        },
      ];
    }

    if (menu.zone === 'input') {
      const el = menu.targetEl;
      const isTextControl = el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement;
      const start = isTextControl ? el.selectionStart ?? 0 : 0;
      const end = isTextControl ? el.selectionEnd ?? 0 : 0;
      const selected = isTextControl ? el.value.slice(start, end) : menu.selectedText;
      const hasSel = selected.length > 0;
      const isReadOnly = isTextControl ? el.readOnly || el.disabled : false;

      return [
        {
          kind: 'item',
          id: 'in.cut',
          label: 'Cut',
          shortcut: formatShortcut('Ctrl+X'),
          icon: Scissors,
          disabled: !hasSel || isReadOnly || !isTextControl,
          onSelect: () => {
            if (!isTextControl || isReadOnly || start === end) return;
            void writeClipboardText(el.value.slice(start, end));
            el.setRangeText('', start, end, 'end');
            el.dispatchEvent(new Event('input', { bubbles: true }));
            el.focus();
          },
        },
        {
          kind: 'item',
          id: 'in.copy',
          label: 'Copy',
          shortcut: formatShortcut('Ctrl+C'),
          icon: Copy,
          disabled: !hasSel,
          onSelect: () => {
            void writeClipboardText(selected);
            el?.focus();
          },
        },
        {
          kind: 'item',
          id: 'in.paste',
          label: 'Paste',
          shortcut: formatShortcut('Ctrl+V'),
          icon: Clipboard,
          disabled: isReadOnly || !isTextControl,
          onSelect: () => {
            if (!isTextControl || isReadOnly) return;
            void readClipboardText().then((txt) => {
              if (!txt) return;
              el.setRangeText(txt, start, end, 'end');
              el.dispatchEvent(new Event('input', { bubbles: true }));
              el.focus();
            });
          },
        },
        { kind: 'separator', id: 'sep-in-1' },
        {
          kind: 'item',
          id: 'in.selectAll',
          label: 'Select All',
          shortcut: formatShortcut('Ctrl+A'),
          icon: CheckSquare,
          disabled: !isTextControl,
          onSelect: () => {
            if (!isTextControl) return;
            el.focus();
            el.select();
          },
        },
      ];
    }

    if (menu.zone === 'board') {
      const activeId = useEditorStore.getState().activeTabId;
      const rec = activeId ? boardController.registry.get(activeId) : undefined;
      const hasSelection = Boolean(rec && rec.selectedIds.length > 0);
      const list: ContextEntry[] = [];

      if (activeId && hasSelection) {
        list.push(
          {
            kind: 'item',
            id: 'bd.duplicate',
            label: 'Duplicate Selected',
            shortcut: formatShortcut('Ctrl+D'),
            icon: Copy,
            onSelect: () => boardController.duplicateSelected(activeId),
          },
          {
            kind: 'item',
            id: 'bd.front',
            label: 'Bring to Front',
            icon: ArrowUpToLine,
            onSelect: () => boardController.reorderSelected(activeId, 'front'),
          },
          {
            kind: 'item',
            id: 'bd.back',
            label: 'Send to Back',
            icon: ArrowDownToLine,
            onSelect: () => boardController.reorderSelected(activeId, 'back'),
          },
          {
            kind: 'item',
            id: 'bd.delete',
            label: 'Delete Selected',
            shortcut: 'Del',
            icon: Trash2,
            danger: true,
            onSelect: () => boardController.deleteSelected(activeId),
          },
          { kind: 'separator', id: 'sep-bd-1' },
        );
      }

      list.push(
        {
          kind: 'item',
          id: 'bd.undo',
          label: 'Undo',
          shortcut: formatShortcut('Ctrl+Z'),
          icon: Undo2,
          disabled: !rec?.history.canUndo(),
          onSelect: () => {
            if (activeId) boardController.undo(activeId);
          },
        },
        {
          kind: 'item',
          id: 'bd.redo',
          label: 'Redo',
          shortcut: formatShortcut('Ctrl+Y'),
          icon: Redo2,
          disabled: !rec?.history.canRedo(),
          onSelect: () => {
            if (activeId) boardController.redo(activeId);
          },
        },
        { kind: 'separator', id: 'sep-bd-2' },
        {
          kind: 'item',
          id: 'bd.fit',
          label: 'Fit Content to View',
          shortcut: formatShortcut('Ctrl+0'),
          icon: Maximize2,
          onSelect: () => {
            if (activeId) boardController.fitToView(activeId);
          },
        },
        {
          kind: 'item',
          id: 'bd.resetZoom',
          label: 'Reset Zoom (100%)',
          icon: RotateCcw,
          onSelect: () => {
            if (activeId) boardController.updateSettings(activeId, { viewport: { panX: 0, panY: 0, zoom: 1 } });
          },
        },
        { kind: 'separator', id: 'sep-bd-3' },
        {
          kind: 'item',
          id: 'bd.exportPng',
          label: 'Export PNG (2x)',
          icon: ImageIcon,
          onSelect: () => void executeCommand('canvas.exportPng'),
        },
        {
          kind: 'item',
          id: 'bd.exportSvg',
          label: 'Export SVG',
          icon: FileCode2,
          onSelect: () => void executeCommand('canvas.exportSvg'),
        },
      );
      return list;
    }

    // Default Shell / Workspace context menu
    return [
      {
        kind: 'item',
        id: 'sh.quickOpen',
        label: 'Quick Open File...',
        shortcut: formatShortcut('Ctrl+P'),
        icon: Search,
        onSelect: () => void executeCommand('view.quickOpen'),
      },
      {
        kind: 'item',
        id: 'sh.palette',
        label: 'Command Palette...',
        shortcut: formatShortcut('Ctrl+Shift+P'),
        icon: Command,
        onSelect: () => void executeCommand('view.commandPalette'),
      },
      { kind: 'separator', id: 'sep-sh-1' },
      {
        kind: 'item',
        id: 'sh.newFile',
        label: 'New File',
        shortcut: formatShortcut('Ctrl+N'),
        icon: FilePlus2,
        onSelect: () => void executeCommand('file.new'),
      },
      {
        kind: 'item',
        id: 'sh.newBoard',
        label: 'New Diagram Board',
        icon: Shapes,
        onSelect: () => void executeCommand('canvas.newBoard'),
      },
      {
        kind: 'item',
        id: 'sh.openFolder',
        label: 'Open Folder...',
        icon: FolderOpen,
        onSelect: () => void executeCommand('workspace.openFolder'),
      },
      { kind: 'separator', id: 'sep-sh-2' },
      {
        kind: 'item',
        id: 'sh.sidebar',
        label: 'Toggle Sidebar',
        shortcut: formatShortcut('Ctrl+B'),
        icon: PanelLeft,
        onSelect: () => void executeCommand('view.toggleSidebar'),
      },
      {
        kind: 'item',
        id: 'sh.panel',
        label: 'Toggle Bottom Panel',
        shortcut: formatShortcut('Ctrl+J'),
        icon: PanelBottom,
        onSelect: () => void executeCommand('view.toggleBottomPanel'),
      },
      {
        kind: 'item',
        id: 'sh.settings',
        label: 'Settings',
        shortcut: formatShortcut('Ctrl+,'),
        icon: Settings,
        onSelect: () => void executeCommand('view.openSettings'),
      },
    ];
  }, [menu]);

  const selectableItems = entries.filter((item): item is ContextActionItem => item.kind === 'item');

  useEffect(() => {
    if (menu.open) {
      popupRef.current?.focus({ preventScroll: true });
    }
  }, [menu.open, menu.x, menu.y]);

  return (
    <AnimatePresence>
      {menu.open && (
        <m.div
          ref={popupRef}
          role="menu"
          aria-label="Matter Context Menu"
          tabIndex={-1}
          initial="initial"
          animate="animate"
          exit="exit"
          variants={variants.overlay}
          style={{ left: `${menu.x}px`, top: `${menu.y}px`, width: `${MENU_WIDTH}px` }}
          onKeyDown={(e) => {
            if (selectableItems.length === 0) return;
            if (e.key === 'ArrowDown') {
              e.preventDefault();
              setActiveIndex((i) => (i + 1) % selectableItems.length);
            } else if (e.key === 'ArrowUp') {
              e.preventDefault();
              setActiveIndex((i) => (i - 1 + selectableItems.length) % selectableItems.length);
            } else if (e.key === 'Enter') {
              e.preventDefault();
              const chosen = selectableItems[activeIndex];
              if (chosen && !chosen.disabled) {
                close();
                chosen.onSelect();
              }
            }
          }}
          className="fixed z-50 rounded-[var(--md-sys-shape-corner-extra-large)] border border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface-container-high)] p-1.5 shadow-[var(--md-sys-elevation-2)] text-[0.9rem] text-[var(--md-sys-color-on-surface)] space-y-0.5 select-none outline-none"
        >
          {entries.map((entry) => {
            if (entry.kind === 'separator') {
              return (
                <div
                  key={entry.id}
                  role="separator"
                  className="my-1 border-t border-[var(--md-sys-color-outline-variant)]/75"
                />
              );
            }
            const Icon = entry.icon;
            const itemIdx = selectableItems.indexOf(entry);
            const isHighlighted = itemIdx === activeIndex && !entry.disabled;
            return (
              <button
                key={entry.id}
                type="button"
                role="menuitem"
                disabled={entry.disabled}
                onMouseEnter={() => {
                  if (!entry.disabled && itemIdx >= 0) setActiveIndex(itemIdx);
                }}
                onClick={() => {
                  if (entry.disabled) return;
                  close();
                  entry.onSelect();
                }}
                className={`m3-state-layer flex w-full items-center justify-between gap-2.5 rounded-[var(--md-sys-shape-corner-large)] px-3 py-1.5 text-left transition-colors ${
                  entry.disabled
                    ? 'opacity-40 cursor-default'
                    : entry.danger
                      ? `text-[var(--md-sys-color-error)] cursor-pointer ${isHighlighted ? 'bg-[var(--md-sys-state-hover)]' : 'hover:bg-[var(--md-sys-state-hover)]'}`
                      : `text-[var(--md-sys-color-on-surface)] cursor-pointer ${isHighlighted ? 'bg-[var(--md-sys-color-secondary-container)]/55' : 'hover:bg-[var(--md-sys-state-hover)]'}`
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <Icon className="w-3.75 h-3.75 shrink-0 opacity-85" strokeWidth={1.85} />
                  <span className="truncate font-medium">{entry.label}</span>
                </span>
                {entry.shortcut && (
                  <span className="text-[0.75rem] font-mono text-[var(--md-sys-color-on-surface-variant)] shrink-0">
                    {entry.shortcut}
                  </span>
                )}
              </button>
            );
          })}
        </m.div>
      )}
    </AnimatePresence>
  );
}
