import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands';
import { searchKeymap } from '@codemirror/search';
import { EditorState, type Extension, type StateEffect } from '@codemirror/state';
import { type EditorView, drawSelection, keymap, rectangularSelection } from '@codemirror/view';

import { EditorCompartments, buildLinterExtension } from './compartments';
import { detectLanguageFromFilename, loadLanguageExtension } from './languages';
import { createMatterSearchPanelExtension } from './searchPanel';
import { matterEditorTheme, matterSyntaxHighlighting } from './theme';
import type {
  DocumentEncoding,
  DocumentId,
  DocumentMetadata,
  DocumentRecord,
  EditorSettingsSnapshot,
  LanguageId,
  LineEnding,
} from './types';

export interface OpenDocumentParams {
  id: DocumentId;
  path: string | null;
  name: string;
  content: string;
  encoding?: DocumentEncoding;
  lineEnding?: LineEnding;
  sizeBytes?: number;
  diskMtimeMs?: number;
  isBinary?: boolean;
  isLarge?: boolean;
  tooLarge?: boolean;
  isPinned?: boolean;
  languageId?: LanguageId;
}

/**
 * Stable registry of open CodeMirror 6 EditorStates.
 * Guarantees each document maintains its own EditorState, undo history,
 * selection, scroll position, and saved snapshot without storing text in Zustand.
 */
export class DocumentRegistry {
  private readonly records = new Map<DocumentId, DocumentRecord>();
  readonly compartments = new EditorCompartments();

  has(id: DocumentId): boolean {
    return this.records.has(id);
  }

  get(id: DocumentId): DocumentRecord | undefined {
    return this.records.get(id);
  }

  findByPath(path: string): DocumentRecord | undefined {
    for (const rec of this.records.values()) {
      if (rec.metadata.path === path) return rec;
    }
    return undefined;
  }

  getAllMetadata(): DocumentMetadata[] {
    return Array.from(this.records.values()).map((r) => ({ ...r.metadata }));
  }

  size(): number {
    return this.records.size;
  }

  async createOrGet(
    params: OpenDocumentParams,
    settings: EditorSettingsSnapshot,
    extraExtensions: Extension[] = [],
  ): Promise<DocumentRecord> {
    const existing = this.records.get(params.id);
    if (existing) return existing;

    const languageId = params.languageId ?? detectLanguageFromFilename(params.name);
    const langExt =
      params.isBinary || params.tooLarge ? [] : await loadLanguageExtension(languageId);
    const readOnly = Boolean(params.isBinary || params.tooLarge);
    const isLarge = Boolean(params.isLarge);

    const state = EditorState.create({
      doc: params.isBinary || params.tooLarge ? '' : params.content,
      extensions: [
        history(),
        drawSelection(),
        rectangularSelection(),
        EditorState.allowMultipleSelections.of(true),
        matterEditorTheme,
        matterSyntaxHighlighting,
        createMatterSearchPanelExtension(),
        keymap.of([indentWithTab, ...defaultKeymap, ...historyKeymap, ...searchKeymap]),
        ...this.compartments.createInitialExtensions(langExt, languageId, settings, {
          readOnly,
          isLarge,
        }),
        ...extraExtensions,
      ],
    });

    const record: DocumentRecord = {
      metadata: {
        id: params.id,
        path: params.path,
        name: params.name,
        languageId,
        isDirty: false,
        isPinned: Boolean(params.isPinned),
        isBinary: Boolean(params.isBinary),
        isLarge,
        tooLarge: Boolean(params.tooLarge),
        externalModified: false,
        readOnly,
        encoding: params.encoding ?? 'UTF-8',
        lineEnding: params.lineEnding ?? 'LF',
        sizeBytes: params.sizeBytes ?? params.content.length,
        diskMtimeMs: params.diskMtimeMs ?? 0,
        savedVersion: 0,
      },
      state,
      savedText: state.doc,
      scrollTop: 0,
      scrollLeft: 0,
    };

    this.records.set(params.id, record);
    return record;
  }

  updateLiveState(id: DocumentId, nextState: EditorState): DocumentMetadata | undefined {
    const rec = this.records.get(id);
    if (!rec) return undefined;
    rec.state = nextState;
    const isDirty = !nextState.doc.eq(rec.savedText);
    if (rec.metadata.isDirty !== isDirty) {
      rec.metadata.isDirty = isDirty;
    }
    return { ...rec.metadata };
  }

  saveScrollPosition(id: DocumentId, scrollTop: number, scrollLeft: number): void {
    const rec = this.records.get(id);
    if (!rec) return;
    rec.scrollTop = scrollTop;
    rec.scrollLeft = scrollLeft;
  }

  markSaved(
    id: DocumentId,
    savedPath: string,
    savedName: string,
    diskMtimeMs: number,
    sizeBytes: number,
    activeView?: EditorView | null,
    activeDocId?: DocumentId | null,
  ): DocumentMetadata | undefined {
    const rec = this.records.get(id);
    if (!rec) return undefined;
    const currentState =
      activeView && activeDocId === id ? activeView.state : rec.state;
    rec.state = currentState;
    rec.savedText = currentState.doc;
    rec.metadata = {
      ...rec.metadata,
      path: savedPath,
      name: savedName,
      diskMtimeMs,
      sizeBytes,
      isDirty: false,
      externalModified: false,
      savedVersion: rec.metadata.savedVersion + 1,
    };
    return { ...rec.metadata };
  }

  async changeLanguage(
    id: DocumentId,
    languageId: LanguageId,
    activeView?: EditorView | null,
    activeDocId?: DocumentId | null,
  ): Promise<DocumentMetadata | undefined> {
    const rec = this.records.get(id);
    if (!rec) return undefined;
    const langExt = await loadLanguageExtension(languageId);
    const effects: StateEffect<unknown>[] = [
      this.compartments.language.reconfigure(langExt),
      this.compartments.linter.reconfigure(buildLinterExtension(languageId, !rec.metadata.isLarge)),
    ];
    if (activeView && activeDocId === id) {
      activeView.dispatch({ effects });
      rec.state = activeView.state;
    } else {
      rec.state = rec.state.update({ effects }).state;
    }
    rec.metadata.languageId = languageId;
    return { ...rec.metadata };
  }

  replaceContentFromDisk(
    id: DocumentId,
    content: string,
    diskMtimeMs: number,
    encoding: DocumentEncoding,
    lineEnding: LineEnding,
    sizeBytes: number,
    activeView?: EditorView | null,
    activeDocId?: DocumentId | null,
  ): DocumentMetadata | undefined {
    const rec = this.records.get(id);
    if (!rec) return undefined;

    const current = activeView && activeDocId === id ? activeView.state : rec.state;
    const tr = current.update({
      changes: { from: 0, to: current.doc.length, insert: content },
    });
    if (activeView && activeDocId === id) {
      activeView.dispatch(tr);
      rec.state = activeView.state;
    } else {
      rec.state = tr.state;
    }
    rec.savedText = rec.state.doc;
    rec.metadata = {
      ...rec.metadata,
      diskMtimeMs,
      encoding,
      lineEnding,
      sizeBytes,
      isDirty: false,
      externalModified: false,
      savedVersion: rec.metadata.savedVersion + 1,
    };
    return { ...rec.metadata };
  }

  reconfigureAllSettings(
    settings: EditorSettingsSnapshot,
    activeView?: EditorView | null,
    activeDocId?: DocumentId | null,
  ): void {
    for (const [id, rec] of this.records.entries()) {
      const effects = this.compartments.buildSettingsEffects(settings, {
        isLarge: rec.metadata.isLarge,
      });
      if (activeView && activeDocId === id) {
        activeView.dispatch({ effects });
        rec.state = activeView.state;
      } else {
        rec.state = rec.state.update({ effects }).state;
      }
    }
  }

  updateMetadata(
    id: DocumentId,
    patch: Partial<DocumentMetadata>,
  ): DocumentMetadata | undefined {
    const rec = this.records.get(id);
    if (!rec) return undefined;
    rec.metadata = { ...rec.metadata, ...patch };
    return { ...rec.metadata };
  }

  delete(id: DocumentId): boolean {
    return this.records.delete(id);
  }

  clear(): void {
    this.records.clear();
  }
}
