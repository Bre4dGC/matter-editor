import { findNext, openSearchPanel, replaceAll, replaceNext } from '@codemirror/search';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { DocumentRegistry } from '@/editor/documentRegistry';
import { EditorHost } from '@/editor/editorHost';
import type { EditorSettingsSnapshot } from '@/editor/types';

const SETTINGS: EditorSettingsSnapshot = {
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

describe('CodeMirror 6 Search & Replace Panel', () => {
  let container: HTMLDivElement;
  let registry: DocumentRegistry;
  let host: EditorHost;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    registry = new DocumentRegistry();
    host = new EditorHost(registry, {
      onCursorMetrics: () => {},
      onMetadataChange: () => {},
    });
    host.mount(container);
  });

  afterEach(() => {
    host.dispose();
    registry.clear();
    container.remove();
  });

  it('finds and replaces matches in the active document', async () => {
    await registry.createOrGet(
      {
        id: 'search-doc',
        path: '/sample.ts',
        name: 'sample.ts',
        content: 'const alpha = 1;\nconst alphaTwo = 2;\nconst alpha = 3;',
      },
      SETTINGS,
      [host.createUpdateExtension()],
    );
    host.switchDocument('search-doc');
    const view = host.getView()!;

    openSearchPanel(view);
    const findInput = container.querySelector<HTMLInputElement>(
      '.matter-search-panel input[aria-label="Find"]',
    );
    expect(findInput).not.toBeNull();

    findInput!.value = 'alpha';
    findInput!.dispatchEvent(new Event('input', { bubbles: true }));

    findNext(view);
    expect(view.state.selection.main.from).toBe(6);
    expect(view.state.selection.main.to).toBe(11);

    host.openReplace();
    const replaceInput = container.querySelector<HTMLInputElement>(
      '.matter-search-panel input[aria-label="Replace"]',
    )!;
    replaceInput.value = 'beta';
    replaceInput.dispatchEvent(new Event('input', { bubbles: true }));

    replaceNext(view);
    expect(view.state.doc.toString()).toContain('const beta = 1;');

    replaceAll(view);
    expect(view.state.doc.toString()).toBe(
      'const beta = 1;\nconst betaTwo = 2;\nconst beta = 3;',
    );
  });
});
