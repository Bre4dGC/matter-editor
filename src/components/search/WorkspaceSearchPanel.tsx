import { ChevronRight, FolderSearch, Search, SearchX, X } from 'lucide-react';
import { m } from 'motion/react';
import { useEffect, useState } from 'react';

import { FileIcon } from '@/components/icons/FileIcon';
import { Collapse, CountBadge, EmptyArt, PanelHeader, SpringButton, SpringIconButton } from '@/components/ui/Expressive';
import { editorController } from '@/editor/editorController';
import { useMotionPreferences } from '@/motion';
import { useWorkspaceStore } from '@/store/useWorkspaceStore';

export function WorkspaceSearchPanel() {
  const workspaceRoot = useWorkspaceStore((s) => s.workspaceRoot);
  const searchQuery = useWorkspaceStore((s) => s.searchQuery);
  const searchOptions = useWorkspaceStore((s) => s.searchOptions);
  const searchResults = useWorkspaceStore((s) => s.searchResults);
  const searchTotalMatches = useWorkspaceStore((s) => s.searchTotalMatches);
  const searchTruncated = useWorkspaceStore((s) => s.searchTruncated);
  const searchLoading = useWorkspaceStore((s) => s.searchLoading);
  const searchError = useWorkspaceStore((s) => s.searchError);

  const [collapsedFiles, setCollapsedFiles] = useState<Record<string, boolean>>({});
  const { variants, isFull, transitions } = useMotionPreferences();

  // Debounced search on query or option change
  useEffect(() => {
    if (!workspaceRoot || !searchQuery.trim()) return;
    const handle = setTimeout(() => {
      void useWorkspaceStore.getState().runWorkspaceSearch();
    }, 200);
    return () => clearTimeout(handle);
  }, [workspaceRoot, searchQuery, searchOptions]);

  const toggleFileGroup = (path: string) => {
    setCollapsedFiles((prev) => ({ ...prev, [path]: !prev[path] }));
  };

  return (
    <div className="flex flex-col h-full select-none">
      <PanelHeader
        title="Search"
        badge={
          searchTotalMatches > 0 ? (
            <CountBadge key="search-count">
              {searchTotalMatches}
              {searchTruncated ? '+' : ''}
            </CountBadge>
          ) : undefined
        }
        trailing={
          searchResults.length > 0 ? (
            <SpringButton
              tone="tonal"
              onClick={() => useWorkspaceStore.getState().setBottomPanelTab('search')}
              className="px-2.5 h-6 text-[0.8rem] font-semibold"
            >
              Open in Panel
            </SpringButton>
          ) : undefined
        }
      />

      {!workspaceRoot ? (
        <div className="flex flex-col items-center justify-center flex-1 px-6 text-center gap-3">
          <EmptyArt icon={FolderSearch} />
          <p className="text-[0.96rem] text-[var(--md-sys-color-on-surface-variant)] leading-relaxed">
            Open a folder to search across workspace files.
          </p>
        </div>
      ) : (
        <>
          <div className="mx-2.5 mt-2.5 mb-1.5 p-2 rounded-[var(--md-sys-shape-corner-extra-large)] bg-[var(--md-sys-color-surface-container-low)] border border-[var(--md-sys-color-outline-variant)]/60 space-y-2 shrink-0">
            <div className="relative flex items-center">
              <Search
                size="1.05rem"
                className="absolute left-3 text-[var(--md-sys-color-primary)] pointer-events-none"
              />
              <input
                type="text"
                value={searchQuery}
                placeholder="Search in workspace..."
                aria-label="Workspace search query"
                onChange={(e) => useWorkspaceStore.getState().setSearchQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    void useWorkspaceStore.getState().runWorkspaceSearch();
                  }
                }}
                className="w-full h-8 pl-8.5 pr-8 rounded-full border border-[var(--md-sys-color-outline-variant)]/70 bg-[var(--md-sys-color-surface)] text-[0.9rem] text-[var(--md-sys-color-on-surface)] placeholder:text-[var(--md-sys-color-on-surface-variant)] outline-none focus:border-[var(--md-sys-color-primary)] focus:shadow-[0_0_0_3px_color-mix(in_srgb,var(--md-sys-color-primary)_16%,transparent)] transition-[border-color,box-shadow] duration-200"
              />
              {searchQuery && (
                <SpringIconButton
                  label="Clear search"
                  onClick={() => useWorkspaceStore.getState().clearSearch()}
                  className="absolute right-1.5 w-6 h-6"
                >
                  <X size="0.95rem" />
                </SpringIconButton>
              )}
              {searchLoading && (
                <span
                  aria-hidden="true"
                  className="matter-switch-bar absolute left-3 right-3 -bottom-1 rounded-full"
                />
              )}
            </div>

            <div className="flex items-center justify-between gap-2 px-0.5">
              <div className="m3-connected-group p-0.5 rounded-full bg-[var(--md-sys-color-surface)] border border-[var(--md-sys-color-outline-variant)]/65">
                <SearchOptionChip
                  label="Aa"
                  title="Match Case"
                  active={searchOptions.caseSensitive}
                  onClick={() =>
                    useWorkspaceStore
                      .getState()
                      .setSearchOptions({ caseSensitive: !searchOptions.caseSensitive })
                  }
                />
                <SearchOptionChip
                  label="ab"
                  title="Whole Word"
                  active={searchOptions.wholeWord}
                  onClick={() =>
                    useWorkspaceStore
                      .getState()
                      .setSearchOptions({ wholeWord: !searchOptions.wholeWord })
                  }
                />
                <SearchOptionChip
                  label=".*"
                  title="Use Regular Expression"
                  active={searchOptions.useRegex}
                  onClick={() =>
                    useWorkspaceStore
                      .getState()
                      .setSearchOptions({ useRegex: !searchOptions.useRegex })
                  }
                />
              </div>

              {searchQuery.trim() && (
                <span className="text-[0.8rem] tabular-nums font-medium text-[var(--md-sys-color-on-surface-variant)]">
                  {searchLoading
                    ? 'Searching...'
                    : `${searchTotalMatches}${searchTruncated ? '+' : ''} in ${searchResults.length} files`}
                </span>
              )}
            </div>

            {searchError && (
              <p className="px-1 text-[0.84rem] text-[var(--md-sys-color-error)]">{searchError}</p>
            )}
          </div>

          <m.div
            key={`${workspaceRoot}:${searchResults.length > 0 ? 'hits' : 'idle'}`}
            initial="initial"
            animate="animate"
            variants={variants.stagger}
            className="flex-1 overflow-y-auto p-2 space-y-1.5"
          >
            {!searchQuery.trim() && (
              <m.div variants={variants.listItem} className="flex flex-col items-center gap-2 px-4 py-10 text-center">
                <EmptyArt icon={Search} />
                <p className="text-[0.9rem] text-[var(--md-sys-color-on-surface-variant)] leading-relaxed">
                  Type to search every file in the workspace.
                </p>
              </m.div>
            )}
            {searchQuery.trim() && !searchLoading && searchResults.length === 0 && !searchError && (
              <m.div variants={variants.listItem} className="flex flex-col items-center gap-2 px-4 py-8 text-center">
                <EmptyArt icon={SearchX} />
                <p className="text-[0.925rem] text-[var(--md-sys-color-on-surface-variant)]">
                  No results found for "{searchQuery}".
                </p>
              </m.div>
            )}

            {searchResults.map((fileGroup, groupIndex) => {
              const isCollapsed = Boolean(collapsedFiles[fileGroup.path]);
              const fileName = fileGroup.relativePath.split('/').pop() ?? fileGroup.relativePath;
              return (
                <m.div
                  key={fileGroup.path}
                  variants={groupIndex < 24 ? variants.listItem : undefined}
                  className="rounded-[var(--md-sys-shape-corner-large)] bg-[var(--md-sys-color-surface-container-low)]/65 hover:bg-[var(--md-sys-color-surface-container-high)]/80 border border-transparent hover:border-[var(--md-sys-color-outline-variant)]/60 p-1 transition-colors"
                >
                  <button
                    type="button"
                    onClick={() => toggleFileGroup(fileGroup.path)}
                    aria-expanded={!isCollapsed}
                    className="m3-state-layer flex items-center justify-between w-full px-2.5 py-1.5 text-left rounded-[var(--md-sys-shape-corner-medium)] cursor-pointer"
                  >
                    <span className="flex items-center gap-1.5 min-w-0">
                      <ChevronRight
                        size="1rem"
                        className={`shrink-0 transition-transform duration-300 ease-[cubic-bezier(0.34,1.56,0.64,1)] ${isCollapsed ? '' : 'rotate-90'}`}
                      />
                      <FileIcon name={fileName} size={13.5} />
                      <span className="text-[0.925rem] font-medium truncate">
                        {fileGroup.relativePath}
                      </span>
                    </span>
                    <span className="ml-2 shrink-0 rounded-full px-2 py-0.5 text-[0.81rem] font-semibold tabular-nums bg-[var(--md-sys-color-tertiary-container)] text-[var(--md-sys-color-on-tertiary-container)]">
                      {fileGroup.matches.length}
                    </span>
                  </button>

                  <Collapse open={!isCollapsed}>
                    <div className="pl-4 pt-0.5 space-y-0.5">
                      {fileGroup.matches.map((match, idx) => (
                        <m.button
                          key={`${fileGroup.path}-${match.lineNumber}-${match.column}-${idx}`}
                          type="button"
                          whileHover={isFull ? { x: 3 } : undefined}
                          whileTap={isFull ? { scale: 0.98 } : undefined}
                          transition={transitions.micro}
                          onClick={() =>
                            void editorController.openFilePath(fileGroup.path, {
                              line: match.lineNumber,
                              column: match.column,
                            })
                          }
                          className="m3-state-layer flex items-center gap-2 w-full px-2 py-1 rounded-[var(--md-sys-shape-corner-medium)] text-left text-[0.885rem] cursor-pointer"
                        >
                          <span className="shrink-0 tabular-nums text-[var(--md-sys-color-on-surface-variant)] w-7 text-right">
                            {match.lineNumber}
                          </span>
                          <HighlightedSnippet
                            text={match.lineText}
                            col={match.column}
                            length={match.matchLength}
                          />
                        </m.button>
                      ))}
                    </div>
                  </Collapse>
                </m.div>
              );
            })}
          </m.div>
        </>
      )}
    </div>
  );
}

function SearchOptionChip({
  label,
  title,
  active,
  onClick,
}: {
  label: string;
  title: string;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      title={title}
      aria-label={title}
      aria-pressed={active}
      data-active={active ? 'true' : 'false'}
      onClick={onClick}
      className={`m3-connected-btn h-6.5 px-2.5 font-mono text-[0.885rem] cursor-pointer ${
        active
          ? 'bg-[var(--md-sys-color-secondary-container)] text-[var(--md-sys-color-on-secondary-container)] font-semibold'
          : 'bg-transparent text-[var(--md-sys-color-on-surface-variant)] hover:bg-[var(--md-sys-state-hover)]'
      }`}
    >
      {label}
    </button>
  );
}

export function HighlightedSnippet({
  text,
  col,
  length,
}: {
  text: string;
  col: number;
  length: number;
}) {
  const start = Math.max(0, col - 1);
  const end = Math.min(text.length, start + length);
  const before = text.slice(Math.max(0, start - 20), start);
  const hit = text.slice(start, end);
  const after = text.slice(end, end + 48);

  return (
    <span className="truncate font-mono text-[0.885rem] text-[var(--md-sys-color-on-surface)]">
      <span className="text-[var(--md-sys-color-on-surface-variant)]">{before.trimStart()}</span>
      <mark className="rounded-md px-1 bg-[var(--md-sys-color-primary-container)] text-[var(--md-sys-color-on-primary-container)] font-semibold">
        {hit}
      </mark>
      <span className="text-[var(--md-sys-color-on-surface-variant)]">{after}</span>
    </span>
  );
}
