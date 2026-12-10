import { Tooltip } from '@base-ui/react/tooltip';
import { FilePlus2, Files, ListChecks, Search, Settings, Shapes } from 'lucide-react';
import { AnimatePresence, m } from 'motion/react';

import { executeCommand, formatShortcut } from '@/commands/commandRegistry';
import { useMotionPreferences } from '@/motion';
import { useEditorStore } from '@/store/useEditorStore';
import { useWorkspaceStore, type RailSection } from '@/store/useWorkspaceStore';

interface RailItem {
  id: RailSection;
  label: string;
  shortcut: string;
  icon: typeof Files;
}

const RAIL_ITEMS: RailItem[] = [
  { id: 'explorer', label: 'Explorer', shortcut: 'Ctrl+B', icon: Files },
  { id: 'search', label: 'Search', shortcut: 'Ctrl+Shift+F', icon: Search },
  { id: 'tasks', label: 'Tasks', shortcut: 'Ctrl+Shift+T', icon: ListChecks },
  { id: 'canvas', label: 'Canvas', shortcut: 'Ctrl+Shift+D', icon: Shapes },
  { id: 'settings', label: 'Settings', shortcut: 'Ctrl+,', icon: Settings },
];

export function NavigationRail() {
  const activeRail = useWorkspaceStore((s) => s.activeRail);
  const sidebarOpen = useWorkspaceStore((s) => s.sidebarOpen);
  const viewMode = useEditorStore((s) => s.viewMode);
  const { isFull, transitions } = useMotionPreferences();

  const handleClick = (id: RailSection) => {
    const ws = useWorkspaceStore.getState();
    const ed = useEditorStore.getState();
    if (id === 'settings') {
      if (viewMode === 'settings') {
        ws.setActiveRail('explorer');
        ed.setViewMode('editor');
      } else {
        ws.setActiveRail('settings');
        ed.setViewMode('settings');
      }
      return;
    }

    if (viewMode === 'settings') {
      ed.setViewMode('editor');
      ws.setActiveRail(id);
      ws.setSidebarOpen(true);
      return;
    }

    if (activeRail === id && sidebarOpen) {
      ws.setSidebarOpen(false);
    } else {
      ws.setActiveRail(id);
      ws.setSidebarOpen(true);
    }
  };

  return (
    <nav
      aria-label="Primary Workspace Navigation"
      className="flex flex-col items-center justify-between py-2 shrink-0 bg-[var(--md-sys-color-surface-container-low)] select-none"
      style={{ width: 'var(--matter-rail-width)' }}
    >
      <Tooltip.Provider delay={350}>
        <div className="flex flex-col items-center gap-3 w-full">
          {/* M3 Expressive Rail FAB */}
          <Tooltip.Root>
            <Tooltip.Trigger
              render={
                <m.button
                  type="button"
                  aria-label="Create New File"
                  onClick={() => void executeCommand('file.new')}
                  whileHover={isFull ? { scale: 1.04 } : undefined}
                  whileTap={isFull ? { scale: 0.93, borderRadius: '0.75rem' } : undefined}
                  transition={transitions.iconMorph}
                  className="flex items-center justify-center w-12 h-12 rounded-[var(--md-sys-shape-corner-large)] bg-[var(--md-sys-color-primary-container)] text-[var(--md-sys-color-on-primary-container)] shadow-[var(--md-sys-elevation-1)] hover:shadow-[var(--md-sys-elevation-2)] cursor-pointer transition-shadow"
                >
                  <FilePlus2 className="w-[1.4rem] h-[1.4rem]" strokeWidth={2} />
                </m.button>
              }
            />
            <Tooltip.Portal>
              <Tooltip.Positioner side="right" sideOffset={8} className="z-50">
                <Tooltip.Popup className="rounded-[var(--md-sys-shape-corner-medium)] bg-[var(--md-sys-color-inverse-surface)] px-3 py-1.5 text-[0.885rem] font-medium text-[var(--md-sys-color-inverse-on-surface)] shadow-[var(--md-sys-elevation-2)]">
                  New File ({formatShortcut('Ctrl+N')})
                </Tooltip.Popup>
              </Tooltip.Positioner>
            </Tooltip.Portal>
          </Tooltip.Root>

          {/* Top Navigation Destinations (share local layoutId only between adjacent items) */}
          <div className="flex flex-col items-center gap-2.5 w-full pt-1">
            {RAIL_ITEMS.slice(0, 4).map((item) => {
              const isSelected =
                viewMode === 'editor' && activeRail === item.id && sidebarOpen;
              return (
                <TopRailButton
                  key={item.id}
                  item={item}
                  selected={isSelected}
                  onClick={() => handleClick(item.id)}
                />
              );
            })}
          </div>
        </div>

        {/* Bottom Settings Destination (local morph + gear rotation instead of 700px flying pill) */}
        <div className="flex flex-col items-center gap-2 w-full">
          <SettingsRailButton
            item={RAIL_ITEMS[4]!}
            selected={viewMode === 'settings'}
            onClick={() => handleClick('settings')}
          />
        </div>
      </Tooltip.Provider>
    </nav>
  );
}

function TopRailButton({
  item,
  selected,
  onClick,
}: {
  item: RailItem;
  selected: boolean;
  onClick: () => void;
}) {
  const Icon = item.icon;
  const { isFull, isOff, transitions } = useMotionPreferences();
  return (
    <Tooltip.Root>
      <Tooltip.Trigger
        render={
          <m.button
            type="button"
            aria-label={item.label}
            aria-pressed={selected}
            onClick={onClick}
            whileTap={isFull ? { scale: 0.93 } : undefined}
            transition={transitions.navIndicator}
            className="group flex flex-col items-center gap-1 w-full py-0.5 cursor-pointer"
          >
            <span className="relative flex items-center justify-center w-14 h-8 rounded-full">
              <span className="absolute inset-0 rounded-full transition-colors duration-150 group-hover:bg-[var(--md-sys-state-hover)]" />
              <AnimatePresence initial={false}>
                {selected && (
                  <m.span
                    key="top-pill"
                    layoutId={isOff ? undefined : 'm3-rail-top-pill'}
                    initial={isFull ? { opacity: 0, scaleX: 0.45, scaleY: 0.72 } : { opacity: isOff ? 1 : 0 }}
                    animate={{ opacity: 1, scaleX: 1, scaleY: 1 }}
                    exit={isFull ? { opacity: 0, scaleX: 0.45, scaleY: 0.72 } : { opacity: 0 }}
                    transition={transitions.navIndicator}
                    className="absolute inset-0 rounded-full bg-[var(--md-sys-color-secondary-container)]"
                  />
                )}
              </AnimatePresence>
              <span
                className={`relative z-10 flex items-center justify-center transition-colors ${
                  selected
                    ? 'text-[var(--md-sys-color-on-secondary-container)]'
                    : 'text-[var(--md-sys-color-on-surface-variant)]'
                }`}
              >
                <Icon className="w-[1.32rem] h-[1.32rem]" strokeWidth={selected ? 2.2 : 1.75} />
              </span>
            </span>

            <span
              className={`text-[0.845rem] leading-tight tracking-tight transition-colors ${
                selected
                  ? 'm3-emphasized-label text-[var(--md-sys-color-on-surface)]'
                  : 'font-medium text-[var(--md-sys-color-on-surface-variant)]'
              }`}
            >
              {item.label}
            </span>
          </m.button>
        }
      />
      <Tooltip.Portal>
        <Tooltip.Positioner side="right" sideOffset={8} className="z-50">
          <Tooltip.Popup className="rounded-[var(--md-sys-shape-corner-medium)] bg-[var(--md-sys-color-inverse-surface)] px-3 py-1.5 text-[0.885rem] font-medium text-[var(--md-sys-color-inverse-on-surface)] shadow-[var(--md-sys-elevation-2)]">
            {item.label} ({formatShortcut(item.shortcut)})
          </Tooltip.Popup>
        </Tooltip.Positioner>
      </Tooltip.Portal>
    </Tooltip.Root>
  );
}

function SettingsRailButton({
  item,
  selected,
  onClick,
}: {
  item: RailItem;
  selected: boolean;
  onClick: () => void;
}) {
  const Icon = item.icon;
  const { isFull, isOff, transitions } = useMotionPreferences();
  return (
    <Tooltip.Root>
      <Tooltip.Trigger
        render={
          <m.button
            type="button"
            aria-label={item.label}
            aria-pressed={selected}
            onClick={onClick}
            whileTap={isFull ? { scale: 0.92 } : undefined}
            transition={transitions.iconMorph}
            className="group flex flex-col items-center gap-1 w-full py-0.5 cursor-pointer"
          >
            <span className="relative flex items-center justify-center w-14 h-8 rounded-full">
              <span className="absolute inset-0 rounded-full transition-colors duration-150 group-hover:bg-[var(--md-sys-state-hover)]" />
              <AnimatePresence initial={false}>
                {selected && (
                  <m.span
                    key="settings-pill"
                    initial={
                      isFull
                        ? { opacity: 0, scaleX: 0.35, scaleY: 0.65, borderRadius: '0.5rem' }
                        : { opacity: isOff ? 1 : 0, borderRadius: '9999px' }
                    }
                    animate={{ opacity: 1, scaleX: 1, scaleY: 1, borderRadius: '9999px' }}
                    exit={
                      isFull
                        ? { opacity: 0, scaleX: 0.38, scaleY: 0.68, borderRadius: '0.5rem' }
                        : { opacity: 0 }
                    }
                    transition={transitions.iconMorph}
                    className="absolute inset-0 bg-[var(--md-sys-color-secondary-container)]"
                  />
                )}
              </AnimatePresence>
              <m.span
                animate={isFull ? { rotate: selected ? 60 : 0, scale: selected ? 1.06 : 1 } : { rotate: 0, scale: 1 }}
                transition={transitions.iconMorph}
                className={`relative z-10 flex items-center justify-center transition-colors ${
                  selected
                    ? 'text-[var(--md-sys-color-on-secondary-container)]'
                    : 'text-[var(--md-sys-color-on-surface-variant)]'
                }`}
              >
                <Icon className="w-[1.32rem] h-[1.32rem]" strokeWidth={selected ? 2.2 : 1.75} />
              </m.span>
            </span>

            <span
              className={`text-[0.845rem] leading-tight tracking-tight transition-colors ${
                selected
                  ? 'm3-emphasized-label text-[var(--md-sys-color-on-surface)]'
                  : 'font-medium text-[var(--md-sys-color-on-surface-variant)]'
              }`}
            >
              {item.label}
            </span>
          </m.button>
        }
      />
      <Tooltip.Portal>
        <Tooltip.Positioner side="right" sideOffset={8} className="z-50">
          <Tooltip.Popup className="rounded-[var(--md-sys-shape-corner-medium)] bg-[var(--md-sys-color-inverse-surface)] px-3 py-1.5 text-[0.885rem] font-medium text-[var(--md-sys-color-inverse-on-surface)] shadow-[var(--md-sys-elevation-2)]">
            {item.label} ({formatShortcut(item.shortcut)})
          </Tooltip.Popup>
        </Tooltip.Positioner>
      </Tooltip.Portal>
    </Tooltip.Root>
  );
}
