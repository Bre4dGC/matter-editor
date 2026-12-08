import { Tooltip } from '@base-ui/react/tooltip';
import { FilePlus2, Files, Search, Settings } from 'lucide-react';
import { m } from 'motion/react';

import { executeCommand, formatShortcut } from '@/commands/commandRegistry';
import { M3_SPRING } from '@/motion/springs';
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
  { id: 'settings', label: 'Settings', shortcut: 'Ctrl+,', icon: Settings },
];

export function NavigationRail() {
  const activeRail = useWorkspaceStore((s) => s.activeRail);
  const sidebarOpen = useWorkspaceStore((s) => s.sidebarOpen);
  const viewMode = useEditorStore((s) => s.viewMode);

  const handleClick = (id: RailSection) => {
    const ws = useWorkspaceStore.getState();
    const ed = useEditorStore.getState();
    if (id === 'settings') {
      ws.setActiveRail('settings');
      ed.setViewMode(viewMode === 'settings' ? 'editor' : 'settings');
      return;
    }

    if (viewMode === 'settings') {
      ed.setViewMode('editor');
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
                  whileHover={{ scale: 1.04 }}
                  whileTap={{ scale: 0.93, borderRadius: '12px' }}
                  transition={M3_SPRING.expressiveFastSpatial}
                  className="flex items-center justify-center w-12 h-12 rounded-[var(--md-sys-shape-corner-large)] bg-[var(--md-sys-color-primary-container)] text-[var(--md-sys-color-on-primary-container)] shadow-[var(--md-sys-elevation-1)] hover:shadow-[var(--md-sys-elevation-2)] cursor-pointer transition-shadow"
                >
                  <FilePlus2 size={20} strokeWidth={2} />
                </m.button>
              }
            />
            <Tooltip.Portal>
              <Tooltip.Positioner side="right" sideOffset={8} className="z-50">
                <Tooltip.Popup className="rounded-[var(--md-sys-shape-corner-medium)] bg-[var(--md-sys-color-inverse-surface)] px-3 py-1.5 text-[11.5px] font-medium text-[var(--md-sys-color-inverse-on-surface)] shadow-[var(--md-sys-elevation-2)]">
                  New File ({formatShortcut('Ctrl+N')})
                </Tooltip.Popup>
              </Tooltip.Positioner>
            </Tooltip.Portal>
          </Tooltip.Root>

          {/* Top Navigation Destinations */}
          <div className="flex flex-col items-center gap-2.5 w-full pt-1">
            {RAIL_ITEMS.slice(0, 2).map((item) => {
              const isSelected =
                viewMode === 'editor' && activeRail === item.id && sidebarOpen;
              return (
                <RailButton
                  key={item.id}
                  item={item}
                  selected={isSelected}
                  onClick={() => handleClick(item.id)}
                />
              );
            })}
          </div>
        </div>

        <div className="flex flex-col items-center gap-2 w-full">
          <RailButton
            item={RAIL_ITEMS[2]!}
            selected={viewMode === 'settings'}
            onClick={() => handleClick('settings')}
          />
        </div>
      </Tooltip.Provider>
    </nav>
  );
}

function RailButton({
  item,
  selected,
  onClick,
}: {
  item: RailItem;
  selected: boolean;
  onClick: () => void;
}) {
  const Icon = item.icon;
  return (
    <Tooltip.Root>
      <Tooltip.Trigger
        render={
          <m.button
            type="button"
            aria-label={item.label}
            aria-pressed={selected}
            onClick={onClick}
            whileTap={{ scale: 0.94 }}
            transition={M3_SPRING.expressiveFastSpatial}
            className="group flex flex-col items-center gap-1 w-full py-0.5 cursor-pointer"
          >
            <span className="relative flex items-center justify-center w-14 h-8 rounded-full">
              {selected ? (
                <m.span
                  layoutId="m3-rail-active-pill"
                  transition={M3_SPRING.expressiveFastSpatial}
                  className="absolute inset-0 rounded-full bg-[var(--md-sys-color-secondary-container)]"
                />
              ) : (
                <span className="absolute inset-0 rounded-full transition-colors duration-150 group-hover:bg-[var(--md-sys-state-hover)]" />
              )}
              <span
                className={`relative z-10 flex items-center justify-center transition-colors ${
                  selected
                    ? 'text-[var(--md-sys-color-on-secondary-container)]'
                    : 'text-[var(--md-sys-color-on-surface-variant)]'
                }`}
              >
                <Icon size={18} strokeWidth={selected ? 2.2 : 1.75} />
              </span>
            </span>

            <span
              className={`text-[11px] leading-tight tracking-tight transition-colors ${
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
          <Tooltip.Popup className="rounded-[var(--md-sys-shape-corner-medium)] bg-[var(--md-sys-color-inverse-surface)] px-3 py-1.5 text-[11.5px] font-medium text-[var(--md-sys-color-inverse-on-surface)] shadow-[var(--md-sys-elevation-2)]">
            {item.label} ({formatShortcut(item.shortcut)})
          </Tooltip.Popup>
        </Tooltip.Positioner>
      </Tooltip.Portal>
    </Tooltip.Root>
  );
}
