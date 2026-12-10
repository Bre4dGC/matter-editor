import { ContextMenu } from '@base-ui/react/context-menu';
import { Pin, Plus, X } from 'lucide-react';
import { AnimatePresence, m, useIsPresent } from 'motion/react';

import { FileIcon } from '@/components/icons/FileIcon';
import { editorController } from '@/editor/editorController';
import type { DocumentMetadata } from '@/editor/types';
import { useMotionPreferences } from '@/motion';
import { useEditorStore } from '@/store/useEditorStore';

export function TabBar() {
  const tabs = useEditorStore((s) => s.tabs);
  const activeTabId = useEditorStore((s) => s.activeTabId);
  const { isFull, transitions, variants } = useMotionPreferences();

  return (
    <div
      role="tablist"
      aria-label="Open Documents"
      className="flex items-center gap-1.5 px-2.5 py-1.5 overflow-x-auto shrink-0 select-none bg-[var(--md-sys-color-surface-container-low)] border-b border-[var(--md-sys-color-outline-variant)]"
      style={{ minHeight: 'calc(var(--matter-tab-height) + 0.75rem)' }}
    >
      <AnimatePresence initial={false}>
        {tabs.map((tab) => (
          <m.div
            key={tab.id}
            initial="initial"
            animate="animate"
            exit="exit"
            variants={variants.tab}
            className="shrink-0"
          >
            <EditorTabItem
              tab={tab}
              isActive={tab.id === activeTabId}
            />
          </m.div>
        ))}
      </AnimatePresence>

      <m.button
        type="button"
        aria-label="New Untitled File"
        title="New File (Ctrl+N)"
        whileHover={isFull ? { scale: 1.06 } : undefined}
        whileTap={isFull ? { scale: 0.9, borderRadius: '10px' } : undefined}
        transition={transitions.micro}
        onClick={() => void editorController.createNewUntitledFile()}
        className="flex items-center justify-center w-8 h-8 rounded-full bg-[var(--md-sys-color-surface-container)] hover:bg-[var(--md-sys-color-surface-container-high)] text-[var(--md-sys-color-on-surface-variant)] hover:text-[var(--md-sys-color-primary)] shrink-0 ml-0.5 cursor-pointer transition-colors"
      >
        <Plus size="1.155rem" strokeWidth={2} />
      </m.button>
    </div>
  );
}

function EditorTabItem({
  tab,
  isActive,
}: {
  tab: DocumentMetadata;
  isActive: boolean;
}) {
  const { isOff, transitions } = useMotionPreferences();
  const isPresent = useIsPresent();
  return (
    <ContextMenu.Root>
      <ContextMenu.Trigger
        render={
          <div
            role="tab"
            aria-selected={isActive}
            tabIndex={0}
            title={tab.path ?? tab.name}
            onClick={() => editorController.switchTab(tab.id)}
            onMouseDown={(e) => {
              if (e.button === 1) {
                e.preventDefault();
                void editorController.closeTab(tab.id);
              }
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                editorController.switchTab(tab.id);
              }
            }}
            className={`group relative flex items-center gap-2 px-3.5 rounded-full text-[0.96rem] max-w-[20rem] shrink-0 cursor-pointer transition-colors ${
              isActive
                ? 'text-[var(--md-sys-color-on-secondary-container)] m3-emphasized-title'
                : 'text-[var(--md-sys-color-on-surface-variant)] hover:bg-[var(--md-sys-state-hover)] font-medium'
            }`}
            style={{ height: 'var(--matter-tab-height)' }}
          >
            {isActive && isPresent && (
              isOff ? (
                <span
                  aria-hidden="true"
                  className="absolute inset-0 rounded-full bg-[var(--md-sys-color-secondary-container)]"
                />
              ) : (
                <m.span
                  layoutId="m3-active-tab-pill"
                  transition={transitions.tabIndicator}
                  aria-hidden="true"
                  className="absolute inset-0 rounded-full bg-[var(--md-sys-color-secondary-container)]"
                />
              )
            )}

            <span className="relative z-10 flex items-center gap-2 min-w-0">
              <FileIcon name={tab.name} size={14} />
              <span className="truncate">{tab.name}</span>

              {tab.isPinned && (
                <Pin
                  size="0.85rem"
                  strokeWidth={2.2}
                  className="shrink-0 text-[var(--md-sys-color-primary)]"
                  aria-label="Pinned tab"
                />
              )}

              <button
                type="button"
                aria-label={`Close ${tab.name}`}
                onClick={(e) => {
                  e.stopPropagation();
                  void editorController.closeTab(tab.id);
                }}
                className="flex items-center justify-center w-4.5 h-4.5 rounded-full hover:bg-[var(--md-sys-state-pressed)] cursor-pointer shrink-0 transition-colors"
              >
                {tab.isDirty ? (
                  <>
                    <span
                      aria-label="Unsaved changes"
                      className="w-2 h-2 rounded-full bg-[var(--md-sys-color-primary)] group-hover:hidden"
                    />
                    <X size="0.925rem" className="hidden group-hover:block" />
                  </>
                ) : (
                  <X
                    size="0.925rem"
                    className={isActive ? 'opacity-80 hover:opacity-100' : 'opacity-0 group-hover:opacity-80'}
                  />
                )}
              </button>
            </span>
          </div>
        }
      />

      <ContextMenu.Portal>
        <ContextMenu.Positioner className="z-50">
          <ContextMenu.Popup className="matter-animate-pop w-48 rounded-[var(--md-sys-shape-corner-large-increased)] border border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface-container-high)] p-1.5 shadow-[var(--md-sys-elevation-2)] text-[0.96rem] text-[var(--md-sys-color-on-surface)] space-y-0.5">
            <ContextMenu.Item
              onClick={() => void editorController.closeTab(tab.id)}
              className="m3-state-layer rounded-[var(--md-sys-shape-corner-medium)] px-3 py-2 cursor-pointer outline-none"
            >
              Close
            </ContextMenu.Item>
            <ContextMenu.Item
              onClick={() => void editorController.closeOtherTabs(tab.id)}
              className="m3-state-layer rounded-[var(--md-sys-shape-corner-medium)] px-3 py-2 cursor-pointer outline-none"
            >
              Close Others
            </ContextMenu.Item>
            <ContextMenu.Item
              onClick={() => editorController.togglePinTab(tab.id)}
              className="m3-state-layer rounded-[var(--md-sys-shape-corner-medium)] px-3 py-2 cursor-pointer outline-none"
            >
              {tab.isPinned ? 'Unpin Tab' : 'Pin Tab'}
            </ContextMenu.Item>
          </ContextMenu.Popup>
        </ContextMenu.Positioner>
      </ContextMenu.Portal>
    </ContextMenu.Root>
  );
}
