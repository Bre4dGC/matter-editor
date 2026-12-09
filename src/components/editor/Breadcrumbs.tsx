import { ChevronRight } from 'lucide-react';

import { FileIcon } from '@/components/icons/FileIcon';
import { useEditorStore } from '@/store/useEditorStore';
import { useWorkspaceStore } from '@/store/useWorkspaceStore';

export function Breadcrumbs() {
  const activeTabId = useEditorStore((s) => s.activeTabId);
  const activeTab = useEditorStore((s) => s.tabs.find((t) => t.id === activeTabId));
  const workspaceRoot = useWorkspaceStore((s) => s.workspaceRoot);

  if (!activeTab) return null;

  let segments: string[] = [activeTab.name];
  let isExternalToWorkspace = false;
  if (activeTab.path) {
    const normPath = activeTab.path.replace(/\\/g, '/');
    const normRoot = workspaceRoot?.replace(/\\/g, '/');
    if (normRoot && normPath.startsWith(`${normRoot}/`)) {
      segments = normPath.slice(normRoot.length + 1).split('/');
    } else {
      isExternalToWorkspace = Boolean(normRoot);
      segments = normPath.split('/').filter(Boolean).slice(-4);
    }
  }

  return (
    <div
      aria-label="File Breadcrumbs"
      className="flex items-center gap-1 px-4 h-8 shrink-0 text-[0.885rem] text-[var(--md-sys-color-on-surface-variant)] bg-[var(--md-sys-color-surface)] border-b border-[var(--md-sys-color-outline-variant)] overflow-x-auto select-none"
    >
      {isExternalToWorkspace && (
        <span
          title={activeTab.path ?? undefined}
          className="mr-1 px-2 py-0.5 rounded-full bg-[var(--md-sys-color-surface-container-high)] text-[0.76rem] font-medium text-[var(--md-sys-color-on-surface-variant)] shrink-0"
        >
          External
        </span>
      )}
      {segments.map((seg, idx) => {
        const isLast = idx === segments.length - 1;
        return (
          <span key={`${seg}-${idx}`} className="flex items-center gap-1 shrink-0">
            {idx > 0 && <ChevronRight size="0.925rem" className="opacity-50" />}
            {isLast ? (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[var(--md-sys-color-surface-container-low)] text-[var(--md-sys-color-on-surface)] font-semibold">
                <FileIcon name={seg} size={12.5} />
                <span>{seg}</span>
              </span>
            ) : (
              <span className="px-1.5 py-0.5 rounded-full text-[var(--md-sys-color-on-surface-variant)]">
                {seg}
              </span>
            )}
          </span>
        );
      })}
    </div>
  );
}
