import { openSearchPanel } from '@codemirror/search';
import { EditorState } from '@codemirror/state';
import { EditorView, type ViewUpdate } from '@codemirror/view';

import type { DocumentRegistry } from './documentRegistry';
import type { CursorMetrics, DocumentId, DocumentMetadata } from './types';

export interface EditorHostCallbacks {
  onCursorMetrics: (metrics: CursorMetrics) => void;
  onMetadataChange: (metadata: DocumentMetadata) => void;
}

/**
 * Manages a single persistent CodeMirror 6 EditorView for an editor group.
 * Switching tabs swaps EditorStates via view.setState() and restores scroll
 * without recreating the EditorView or storing text in React state.
 */
export class EditorHost {
  private view: EditorView | null = null;
  private activeDocId: DocumentId | null = null;
  private readonly registry: DocumentRegistry;
  private readonly callbacks: EditorHostCallbacks;
  private rafHandle: number | null = null;
  private pendingCursor = false;

  constructor(registry: DocumentRegistry, callbacks: EditorHostCallbacks) {
    this.registry = registry;
    this.callbacks = callbacks;
  }

  getView(): EditorView | null {
    return this.view;
  }

  getActiveDocId(): DocumentId | null {
    return this.activeDocId;
  }

  mount(container: HTMLElement): void {
    if (this.view) {
      if (this.view.dom.parentElement !== container) {
        container.appendChild(this.view.dom);
      }
      return;
    }

    const updateListener = EditorView.updateListener.of((update: ViewUpdate) => {
      this.handleViewUpdate(update);
    });

    this.view = new EditorView({
      state: EditorState.create({ doc: '', extensions: [updateListener] }),
      parent: container,
    });
  }

  /**
   * Returns the extension that must be included in each DocumentRecord's EditorState
   * so the persistent EditorView keeps listening after view.setState(record.state).
   */
  createUpdateExtension() {
    return EditorView.updateListener.of((update: ViewUpdate) => {
      this.handleViewUpdate(update);
    });
  }

  switchDocument(docId: DocumentId | null): void {
    if (!this.view) {
      this.activeDocId = docId;
      return;
    }

    if (this.activeDocId && this.activeDocId !== docId && this.registry.has(this.activeDocId)) {
      this.registry.updateLiveState(this.activeDocId, this.view.state);
      this.registry.saveScrollPosition(
        this.activeDocId,
        this.view.scrollDOM.scrollTop,
        this.view.scrollDOM.scrollLeft,
      );
    }

    this.activeDocId = docId;
    if (!docId) {
      return;
    }

    const record = this.registry.get(docId);
    if (!record) {
      return;
    }

    if (this.view.state !== record.state) {
      this.view.setState(record.state);
    }

    const { scrollTop, scrollLeft } = record;
    requestAnimationFrame(() => {
      if (!this.view || this.activeDocId !== docId) return;
      this.view.scrollDOM.scrollTop = scrollTop;
      this.view.scrollDOM.scrollLeft = scrollLeft;
    });

    this.emitCursorMetricsNow(record.state);
  }

  focus(): void {
    this.view?.focus();
  }

  getActiveContent(): string {
    return this.view ? this.view.state.doc.toString() : '';
  }

  goToLineColumn(line: number, column = 1): void {
    if (!this.view) return;
    const clampedLine = Math.max(1, Math.min(line, this.view.state.doc.lines));
    const lineInfo = this.view.state.doc.line(clampedLine);
    const pos = Math.min(lineInfo.to, lineInfo.from + Math.max(0, column - 1));
    this.view.dispatch({
      selection: { anchor: pos },
      effects: EditorView.scrollIntoView(pos, { y: 'center' }),
    });
    this.view.focus();
  }

  openFind(): void {
    if (!this.view) return;
    openSearchPanel(this.view);
  }

  openReplace(): void {
    if (!this.view) return;
    openSearchPanel(this.view);
    const toggleBtn = this.view.dom.querySelector<HTMLButtonElement>(
      '.matter-search-panel button[aria-label="Toggle Replace"]',
    );
    if (toggleBtn && toggleBtn.getAttribute('aria-expanded') !== 'true') {
      toggleBtn.click();
    }
    const replaceInput = this.view.dom.querySelector<HTMLInputElement>(
      '.matter-search-panel input[aria-label="Replace"]',
    );
    replaceInput?.focus();
  }

  dispose(): void {
    if (this.rafHandle !== null) {
      cancelAnimationFrame(this.rafHandle);
      this.rafHandle = null;
    }
    if (this.view) {
      this.view.destroy();
      this.view = null;
    }
    this.activeDocId = null;
  }

  private handleViewUpdate(update: ViewUpdate): void {
    if (!this.activeDocId) return;

    if (update.docChanged) {
      const prevDirty = this.registry.get(this.activeDocId)?.metadata.isDirty ?? false;
      const meta = this.registry.updateLiveState(this.activeDocId, update.state);
      if (meta && meta.isDirty !== prevDirty) {
        this.callbacks.onMetadataChange(meta);
      }
    } else {
      const rec = this.registry.get(this.activeDocId);
      if (rec) {
        rec.state = update.state;
      }
    }

    if (update.selectionSet || update.docChanged) {
      this.scheduleCursorMetrics();
    }
  }

  private scheduleCursorMetrics(): void {
    if (this.pendingCursor) return;
    this.pendingCursor = true;
    this.rafHandle = requestAnimationFrame(() => {
      this.pendingCursor = false;
      if (this.view) {
        this.emitCursorMetricsNow(this.view.state);
      }
    });
  }

  private emitCursorMetricsNow(state: EditorState): void {
    const sel = state.selection.main;
    const lineObj = state.doc.lineAt(sel.head);
    const selectedChars = state.selection.ranges.reduce(
      (sum, range) => sum + Math.abs(range.to - range.from),
      0,
    );
    this.callbacks.onCursorMetrics({
      line: lineObj.number,
      column: sel.head - lineObj.from + 1,
      selectionCount: state.selection.ranges.length,
      selectedChars,
      totalLines: state.doc.lines,
    });
  }
}
