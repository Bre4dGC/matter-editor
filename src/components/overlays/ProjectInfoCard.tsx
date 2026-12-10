import { Blocks, Folder, FolderGit2, GitBranch, X } from 'lucide-react';
import { AnimatePresence, m } from 'motion/react';
import { useEffect, useRef } from 'react';

import { useMotionPreferences } from '@/motion';
import { useWorkspaceStore } from '@/store/useWorkspaceStore';

const AUTO_DISMISS_MS = 2600;

const SEGMENT_TONES = [
  'var(--md-sys-color-primary)',
  'var(--md-sys-color-secondary)',
  'var(--md-sys-color-tertiary)',
  'var(--md-sys-color-outline)',
  'var(--md-sys-color-outline-variant)',
] as const;

export function ProjectInfoCard() {
  const visible = useWorkspaceStore((s) => s.projectCardVisible);
  const workspaceRoot = useWorkspaceStore((s) => s.workspaceRoot);
  const overview = useWorkspaceStore((s) => s.projectOverview);
  const { variants } = useMotionPreferences();
  const pausedRef = useRef(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const scheduleDismiss = () => {
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      if (!pausedRef.current) {
        useWorkspaceStore.getState().dismissProjectCard();
      }
    }, AUTO_DISMISS_MS);
  };

  useEffect(() => {
    if (!visible) return;
    pausedRef.current = false;
    scheduleDismiss();
    return () => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [visible, overview?.rootPath]);

  const shouldRender = visible && Boolean(workspaceRoot) && Boolean(overview);

  return (
    <AnimatePresence mode="wait">
      {shouldRender && overview && (
        <m.div
          key={overview.rootPath}
          initial="initial"
          animate="animate"
          exit="exit"
          variants={variants.projectCard}
          className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center px-4"
        >
          <aside
            role="status"
            aria-live="polite"
            aria-label="Project Overview"
            onMouseEnter={() => {
              pausedRef.current = true;
              if (timerRef.current) clearTimeout(timerRef.current);
            }}
            onMouseLeave={() => {
              pausedRef.current = false;
              scheduleDismiss();
            }}
            onFocus={() => {
              pausedRef.current = true;
              if (timerRef.current) clearTimeout(timerRef.current);
            }}
            onBlur={() => {
              pausedRef.current = false;
              scheduleDismiss();
            }}
            className="pointer-events-auto w-[min(25rem,100%)] rounded-[var(--md-sys-shape-corner-extra-large)] border border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface-container-high)]/95 p-4.5 shadow-[var(--md-sys-elevation-3)] text-[var(--md-sys-color-on-surface)] space-y-3"
          >
          {/* Header */}
          <div className="flex items-start justify-between gap-2.5">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="flex items-center justify-center w-9 h-9 rounded-[var(--md-sys-shape-corner-large)] bg-[var(--md-sys-color-secondary-container)] text-[var(--md-sys-color-on-secondary-container)] shrink-0">
                {overview.gitBranch ? (
                  <FolderGit2 className="w-[1.2rem] h-[1.2rem]" strokeWidth={1.85} />
                ) : overview.frameworks.length > 0 ? (
                  <Blocks className="w-[1.2rem] h-[1.2rem]" strokeWidth={1.85} />
                ) : (
                  <Folder className="w-[1.2rem] h-[1.2rem]" strokeWidth={1.85} />
                )}
              </span>

              <div className="min-w-0">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="m3-emphasized-title text-[1.04rem] leading-tight truncate">
                    {overview.name}
                  </span>
                  {overview.gitBranch && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[var(--md-sys-color-surface-container)] border border-[var(--md-sys-color-outline-variant)] text-[0.79rem] font-medium text-[var(--md-sys-color-on-surface-variant)] shrink-0 max-w-[9rem]">
                      <GitBranch className="w-[0.78rem] h-[0.78rem] shrink-0" strokeWidth={2} />
                      <span className="truncate">{overview.gitBranch}</span>
                    </span>
                  )}
                </div>
                <div
                  title={overview.rootPath}
                  className="text-[0.81rem] font-mono text-[var(--md-sys-color-on-surface-variant)] truncate mt-0.5"
                >
                  {overview.rootPath}
                </div>
              </div>
            </div>

            <button
              type="button"
              aria-label="Dismiss project overview"
              onClick={() => useWorkspaceStore.getState().dismissProjectCard()}
              className="m3-morph-pill flex items-center justify-center w-6.5 h-6.5 text-[var(--md-sys-color-on-surface-variant)] hover:bg-[var(--md-sys-state-hover)] hover:text-[var(--md-sys-color-on-surface)] shrink-0 cursor-pointer"
            >
              <X className="w-[0.95rem] h-[0.95rem]" />
            </button>
          </div>

          {/* Language breakdown */}
          {overview.languages.length > 0 && (
            <div className="space-y-1.5">
              {overview.hasReliableLanguageStats && (
                <div
                  aria-hidden="true"
                  className="h-1.5 w-full rounded-full overflow-hidden flex gap-0.5 bg-[var(--md-sys-color-surface-container)]"
                >
                  {overview.languages.map((lang, idx) => (
                    <span
                      key={lang.name}
                      style={{
                        width: `${Math.max(lang.percentage ?? 0, 2)}%`,
                        backgroundColor: SEGMENT_TONES[idx % SEGMENT_TONES.length],
                      }}
                      className="h-full first:rounded-l-full last:rounded-r-full"
                    />
                  ))}
                </div>
              )}

              <div className="flex items-center flex-wrap gap-x-3 gap-y-1">
                {overview.languages.map((lang, idx) => (
                  <span
                    key={lang.name}
                    className={
                      overview.hasReliableLanguageStats
                        ? 'inline-flex items-center gap-1.5 text-[0.83rem] text-[var(--md-sys-color-on-surface-variant)]'
                        : 'inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[var(--md-sys-color-surface-container)] text-[0.81rem] font-medium text-[var(--md-sys-color-on-surface-variant)]'
                    }
                  >
                    <span
                      aria-hidden="true"
                      className="w-2 h-2 rounded-full shrink-0"
                      style={{ backgroundColor: SEGMENT_TONES[idx % SEGMENT_TONES.length] }}
                    />
                    <span className="font-medium text-[var(--md-sys-color-on-surface)]">
                      {lang.name}
                    </span>
                    {lang.percentage !== null && (
                      <span className="tabular-nums text-[0.8rem] opacity-85">
                        {lang.percentage}%
                      </span>
                    )}
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* Frameworks / Technologies */}
          {overview.frameworks.length > 0 && (
            <div className="flex items-center flex-wrap gap-1.5 pt-0.5 border-t border-[var(--md-sys-color-outline-variant)]/65">
              {overview.frameworks.map((fw) => (
                <span
                  key={fw}
                  className="px-2.5 py-0.5 rounded-full bg-[var(--md-sys-color-tertiary-container)] text-[var(--md-sys-color-on-tertiary-container)] text-[0.8rem] font-medium"
                >
                  {fw}
                </span>
              ))}
            </div>
          )}
        </aside>
        </m.div>
      )}
    </AnimatePresence>
  );
}
