import { undo } from '@codemirror/commands';
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';

import { DocumentRegistry } from '@/editor/documentRegistry';
import { EditorHost } from '@/editor/editorHost';
import type { CursorMetrics, DocumentMetadata, EditorSettingsSnapshot } from '@/editor/types';

const DEFAULT_EDITOR_SETTINGS: EditorSettingsSnapshot = {
  fontFamily: 'monospace',
  fontSize: 13.5,
  lineHeight: 1.5,
  tabSize: 2,
  insertSpaces: true,
  wordWrap: false,
  lineNumbers: true,
  highlightActiveLine: true,
  bracketMatching: true,
  codeFolding: true,
  autocomplete: true,
};

describe('CodeMirror 6 DocumentRegistry & EditorHost', () => {
  let container: HTMLDivElement;
  let registry: DocumentRegistry;
  let host: EditorHost;
  let cursorUpdates: CursorMetrics[];
  let metaUpdates: DocumentMetadata[];

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    cursorUpdates = [];
    metaUpdates = [];
    registry = new DocumentRegistry();
    host = new EditorHost(registry, {
      onCursorMetrics: (m) => cursorUpdates.push(m),
      onMetadataChange: (meta) => metaUpdates.push(meta),
    });
    host.mount(container);
  });

  afterEach(() => {
    host.dispose();
    registry.clear();
    container.remove();
  });

  it('maintains a single persistent EditorView across multiple open documents', async () => {
    const initialView = host.getView();
    expect(initialView).not.toBeNull();

    await registry.createOrGet(
      { id: 'doc1', path: '/a.ts', name: 'a.ts', content: 'const a = 1;' },
      DEFAULT_EDITOR_SETTINGS,
      [host.createUpdateExtension()],
    );
    await registry.createOrGet(
      { id: 'doc2', path: '/b.ts', name: 'b.ts', content: 'const b = 2;' },
      DEFAULT_EDITOR_SETTINGS,
      [host.createUpdateExtension()],
    );

    host.switchDocument('doc1');
    expect(host.getView()).toBe(initialView);
    expect(host.getActiveContent()).toBe('const a = 1;');

    host.switchDocument('doc2');
    expect(host.getView()).toBe(initialView);
    expect(host.getActiveContent()).toBe('const b = 2;');
    expect(container.querySelectorAll('.cm-editor').length).toBe(1);
  });

  it('isolates edits per document and clears dirty flag when undoing back to saved state', async () => {
    await registry.createOrGet(
      { id: 'doc1', path: '/a.ts', name: 'a.ts', content: 'hello' },
      DEFAULT_EDITOR_SETTINGS,
      [host.createUpdateExtension()],
    );
    await registry.createOrGet(
      { id: 'doc2', path: '/b.ts', name: 'b.ts', content: 'world' },
      DEFAULT_EDITOR_SETTINGS,
      [host.createUpdateExtension()],
    );

    host.switchDocument('doc1');
    const view = host.getView()!;
    view.dispatch({ changes: { from: 5, insert: '!' } });

    expect(registry.get('doc1')?.metadata.isDirty).toBe(true);
    expect(registry.get('doc2')?.metadata.isDirty).toBe(false);
    expect(registry.get('doc2')?.state.doc.toString()).toBe('world');

    // Undo back to saved snapshot clears dirty state
    undo(view);
    expect(view.state.doc.toString()).toBe('hello');
    expect(registry.get('doc1')?.metadata.isDirty).toBe(false);

    // Edit again and markSaved
    view.dispatch({ changes: { from: 5, insert: ' matter' } });
    expect(registry.get('doc1')?.metadata.isDirty).toBe(true);
    const saved = registry.markSaved('doc1', '/a.ts', 'a.ts', 1234, 10, view, 'doc1');
    expect(saved?.isDirty).toBe(false);
    expect(metaUpdates.length).toBeGreaterThan(0);
  });

  it('preserves cursor selection, undo history, and scroll position when switching tabs', async () => {
    const rafQueue: FrameRequestCallback[] = [];
    const rafSpy = vi
      .spyOn(window, 'requestAnimationFrame')
      .mockImplementation((cb: FrameRequestCallback) => {
        rafQueue.push(cb);
        return rafQueue.length;
      });

    try {
      const longDoc = Array.from({ length: 80 }, (_, i) => `const line_${i} = ${i};`).join('\n');
      await registry.createOrGet(
        { id: 'doc1', path: '/long.ts', name: 'long.ts', content: longDoc },
        DEFAULT_EDITOR_SETTINGS,
        [host.createUpdateExtension()],
      );
      await registry.createOrGet(
        { id: 'doc2', path: '/short.ts', name: 'short.ts', content: 'short file' },
        DEFAULT_EDITOR_SETTINGS,
        [host.createUpdateExtension()],
      );

      host.switchDocument('doc1');
      const view = host.getView()!;
      const line12 = view.state.doc.line(12);
      view.dispatch({ selection: { anchor: line12.from + 6 } });
      view.scrollDOM.scrollTop = 240;
      view.scrollDOM.scrollLeft = 18;

      host.switchDocument('doc2');
      expect(host.getActiveContent()).toBe('short file');

      host.switchDocument('doc1');
      // Flush scheduled scroll restoration frames
      while (rafQueue.length > 0) {
        rafQueue.shift()?.(0);
      }

      expect(view.state.selection.main.head).toBe(line12.from + 6);
      expect(view.scrollDOM.scrollTop).toBe(240);
      expect(view.scrollDOM.scrollLeft).toBe(18);
    } finally {
      rafSpy.mockRestore();
    }
  });

  it('reconfigures preferences via Compartments without recreating EditorState', async () => {
    await registry.createOrGet(
      { id: 'doc1', path: '/a.ts', name: 'a.ts', content: 'const x = 1;' },
      DEFAULT_EDITOR_SETTINGS,
      [host.createUpdateExtension()],
    );
    host.switchDocument('doc1');
    const view = host.getView()!;
    const beforeDoc = view.state.doc;

    registry.reconfigureAllSettings(
      { ...DEFAULT_EDITOR_SETTINGS, tabSize: 4, wordWrap: true, fontSize: 16 },
      view,
      'doc1',
    );

    expect(view.state.tabSize).toBe(4);
    expect(view.state.doc).toBe(beforeDoc);
  });

  it('handles large files gracefully and disposes editor resources cleanly', async () => {
    await registry.createOrGet(
      {
        id: 'big',
        path: '/big.txt',
        name: 'big.txt',
        content: 'large content',
        sizeBytes: 3 * 1024 * 1024,
        isLarge: true,
      },
      DEFAULT_EDITOR_SETTINGS,
      [host.createUpdateExtension()],
    );
    expect(registry.get('big')?.metadata.isLarge).toBe(true);

    host.dispose();
    expect(host.getView()).toBeNull();
    expect(container.querySelectorAll('.cm-editor').length).toBe(0);
  });
});
