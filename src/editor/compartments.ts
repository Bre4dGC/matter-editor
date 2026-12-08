import { autocompletion, closeBrackets } from '@codemirror/autocomplete';
import { bracketMatching, foldGutter, indentUnit } from '@codemirror/language';
import { linter } from '@codemirror/lint';
import { highlightSelectionMatches } from '@codemirror/search';
import { Compartment, EditorState, type Extension, type StateEffect } from '@codemirror/state';
import { EditorView, highlightActiveLine, highlightActiveLineGutter, lineNumbers } from '@codemirror/view';

import { getDiagnosticsForDocument } from './languageService';
import { buildTypographyTheme } from './theme';
import type { EditorSettingsSnapshot, LanguageId } from './types';

/**
 * Holds CodeMirror 6 Compartments so any user setting or language change
 * can be reconfigured dynamically without recreating EditorState.
 */
export class EditorCompartments {
  readonly language = new Compartment();
  readonly tabSize = new Compartment();
  readonly indentUnit = new Compartment();
  readonly wordWrap = new Compartment();
  readonly lineNumbers = new Compartment();
  readonly activeLine = new Compartment();
  readonly bracketMatching = new Compartment();
  readonly codeFolding = new Compartment();
  readonly autocomplete = new Compartment();
  readonly readOnly = new Compartment();
  readonly typography = new Compartment();
  readonly selectionMatches = new Compartment();
  readonly linter = new Compartment();

  createInitialExtensions(
    languageExtension: Extension,
    languageId: LanguageId,
    settings: EditorSettingsSnapshot,
    options: { readOnly: boolean; isLarge: boolean },
  ): Extension[] {
    const unit = settings.insertSpaces ? ' '.repeat(settings.tabSize) : '\t';
    const allowHeavy = !options.isLarge;

    return [
      this.language.of(languageExtension),
      this.tabSize.of(EditorState.tabSize.of(settings.tabSize)),
      this.indentUnit.of(indentUnit.of(unit)),
      this.wordWrap.of(settings.wordWrap ? EditorView.lineWrapping : []),
      this.lineNumbers.of(
        settings.lineNumbers ? [lineNumbers(), highlightActiveLineGutter()] : [],
      ),
      this.activeLine.of(settings.highlightActiveLine ? highlightActiveLine() : []),
      this.bracketMatching.of(
        settings.bracketMatching && allowHeavy ? [bracketMatching(), closeBrackets()] : [],
      ),
      this.codeFolding.of(settings.codeFolding && allowHeavy ? foldGutter() : []),
      this.autocomplete.of(settings.autocomplete && allowHeavy ? autocompletion() : []),
      this.selectionMatches.of(allowHeavy ? highlightSelectionMatches() : []),
      this.readOnly.of(EditorState.readOnly.of(options.readOnly)),
      this.typography.of(
        buildTypographyTheme(settings.fontFamily, settings.fontSize, settings.lineHeight),
      ),
      this.linter.of(buildLinterExtension(languageId, allowHeavy)),
    ];
  }

  buildSettingsEffects(
    settings: EditorSettingsSnapshot,
    options: { isLarge: boolean },
  ): StateEffect<unknown>[] {
    const unit = settings.insertSpaces ? ' '.repeat(settings.tabSize) : '\t';
    const allowHeavy = !options.isLarge;

    return [
      this.tabSize.reconfigure(EditorState.tabSize.of(settings.tabSize)),
      this.indentUnit.reconfigure(indentUnit.of(unit)),
      this.wordWrap.reconfigure(settings.wordWrap ? EditorView.lineWrapping : []),
      this.lineNumbers.reconfigure(
        settings.lineNumbers ? [lineNumbers(), highlightActiveLineGutter()] : [],
      ),
      this.activeLine.reconfigure(settings.highlightActiveLine ? highlightActiveLine() : []),
      this.bracketMatching.reconfigure(
        settings.bracketMatching && allowHeavy ? [bracketMatching(), closeBrackets()] : [],
      ),
      this.codeFolding.reconfigure(settings.codeFolding && allowHeavy ? foldGutter() : []),
      this.autocomplete.reconfigure(settings.autocomplete && allowHeavy ? autocompletion() : []),
      this.selectionMatches.reconfigure(allowHeavy ? highlightSelectionMatches() : []),
      this.typography.reconfigure(
        buildTypographyTheme(settings.fontFamily, settings.fontSize, settings.lineHeight),
      ),
    ];
  }
}

export function buildLinterExtension(languageId: LanguageId, enabled: boolean): Extension {
  if (!enabled || languageId !== 'json') {
    return [];
  }
  return linter(
    (view) => {
      const items = getDiagnosticsForDocument(languageId, view.state.doc.toString());
      return items.map((d) => ({
        from: d.from,
        to: d.to,
        severity: d.severity,
        message: d.message,
        source: d.source,
      }));
    },
    { delay: 300 },
  );
}
