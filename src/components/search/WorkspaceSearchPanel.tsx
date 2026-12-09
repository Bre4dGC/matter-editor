import { ChevronDown, ChevronRight, FolderSearch, Search, X } from 'lucide-react';
import { m } from 'motion/react';
import { useEffect, useState } from 'react';

import { FileIcon } from '@/components/icons/FileIcon';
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
  const { variants } = useMotionPreferences();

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
      <div className="flex items-center justify-between px-4 h-11 shrink-0 border-b border-[var(--md-sys-color-outline-variant)]">
        <span className="m3-emphasized-label text-[0.925rem] uppercase tracking-wider text-[var(--md-sys-color-on-surface-variant)]">
          Search
        </span>
        {searchResults.length > 0 && (
          <button
            type="button"
            onClick={() => useWorkspaceStore.getState().setBottomPanelTab('search')}
            className="m3-morph-pill px-2.5 h-6 text-[0.85rem] font-semibold bg-[var(--md-sys-color-primary-container)] text-[var(--md-sys-color-on-primary-container)] cursor-pointer"
          >
            Open in Panel
          </button>
        )}
      </div>

      {!workspaceRoot ? (
        <div className="flex flex-col items-center justify-center flex-1 px-6 text-center gap-3">
          <div className="flex items-center justify-center w-12 h-12 rounded-[var(--md-sys-shape-corner-large-increased)] bg-[var(--md-sys-color-secondary-container)] text-[var(--md-sys-color-on-secondary-container)]">
            <FolderSearch size="1.7rem" />
          </div>
          <p className="text-[0.96rem] text-[var(--md-sys-color-on-surface-variant)] leading-relaxed">
            Open a folder to search across workspace files.
          </p>
        </div>
      ) : (
        <>
          <div className="p-3 space-y-2.5 border-b border-[var(--md-sys-color-outline-variant)]">
            <div className="relative flex items-center">
              <Search
                size="1.08rem"
                className="absolute left-3.5 text-[var(--md-sys-color-primary)] pointer-events-none"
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
                className="w-full h-9 pl-9 pr-8 rounded-full border border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface)] text-[0.96rem] text-[var(--md-sys-color-on-surface)] outline-none focus:border-[var(--md-sys-color-primary)] transition-colors"
              />
              {searchQuery && (
                <button
                  type="button"
                  aria-label="Clear search"
                  onClick={() => useWorkspaceStore.getState().clearSearch()}
                  className="absolute right-2.5 flex items-center justify-center w-5 h-5 rounded-full text-[var(--md-sys-color-on-surface-variant)] hover:bg-[var(--md-sys-state-hover)] cursor-pointer"
                >
                  <X size="1rem" />
                </button>
              )}
            </div>

            <div className="flex items-center justify-between gap-2">
              <div className="m3-connected-group p-0.5 rounded-full bg-[var(--md-sys-color-surface-container-low)]">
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
                <span className="text-[0.85rem] tabular-nums font-medium text-[var(--md-sys-color-on-surface-variant)]">
                  {searchLoading
                    ? 'Searching...'
                    : `${searchTotalMatches}${searchTruncated ? '+' : ''} in ${searchResults.length} files`}
                </span>
              )}
            </div>

            {searchError && (
              <p className="text-[0.885rem] text-[var(--md-sys-color-error)]">{searchError}</p>
            )}
          </div>

          <m.div
            key={`${workspaceRoot}:${searchResults.length > 0 ? 'hits' : 'idle'}`}
            initial="initial"
            animate="animate"
            variants={variants.pane}
            className="flex-1 overflow-y-auto p-2 space-y-1.5"
          >
            {searchQuery.trim() && !searchLoading && searchResults.length === 0 && !searchError && (
              <p className="px-2 py-6 text-center text-[0.925rem] text-[var(--md-sys-color-on-surface-variant)]">
                No results found for "{searchQuery}".
              </p>
            )}

            {searchResults.map((fileGroup) => {
              const isCollapsed = Boolean(collapsedFiles[fileGroup.path]);
              const fileName = fileGroup.relativePath.split('/').pop() ?? fileGroup.relativePath;
              return (
                <div
                  key={fileGroup.path}
                  className="rounded-[var(--md-sys-shape-corner-large)] bg-[var(--md-sys-color-surface-container-low)] p-1"
                >
                  <button
                    type="button"
                    onClick={() => toggleFileGroup(fileGroup.path)}
                    className="m3-state-layer flex items-center justify-between w-full px-2.5 py-1.5 text-left rounded-[var(--md-sys-shape-corner-medium)] cursor-pointer"
                  >
                    <span className="flex items-center gap-1.5 min-w-0">
                      {isCollapsed ? (
                        <ChevronRight size="1rem" className="shrink-0" />
                      ) : (
                        <ChevronDown size="1rem" className="shrink-0" />
                      )}
                      <FileIcon name={fileName} size={13.5} />
                      <span className="text-[0.925rem] font-medium truncate">
                        {fileGroup.relativePath}
                      </span>
                    </span>
                    <span className="ml-2 shrink-0 rounded-full px-2 py-0.5 text-[0.81rem] font-semibold tabular-nums bg-[var(--md-sys-color-tertiary-container)] text-[var(--md-sys-color-on-tertiary-container)]">
                      {fileGroup.matches.length}
                    </span>
                  </button>

                  {!isCollapsed && (
                    <div className="pl-4 pt-0.5 space-y-0.5">
                      {fileGroup.matches.map((m, idx) => (
                        <button
                          key={`${fileGroup.path}-${m.lineNumber}-${m.column}-${idx}`}
                          type="button"
                          onClick={() =>
                            void editorController.openFilePath(fileGroup.path, {
                              line: m.lineNumber,
                              column: m.column,
                            })
                          }
                          className="m3-state-layer flex items-center gap-2 w-full px-2 py-1 rounded-[var(--md-sys-shape-corner-medium)] text-left text-[0.885rem] cursor-pointer"
                        >
                          <span className="shrink-0 tabular-nums text-[var(--md-sys-color-on-surface-variant)] w-7 text-right">
                            {m.lineNumber}
                          </span>
                          <HighlightedSnippet
                            text={m.lineText}
                            col={m.column}
                            length={m.matchLength}
                          />
                        </button>
                      ))}
                    </div>
                  )}
                </div>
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
