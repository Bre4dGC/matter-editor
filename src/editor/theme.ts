import { HighlightStyle, syntaxHighlighting } from '@codemirror/language';
import { EditorView } from '@codemirror/view';
import type { Extension } from '@codemirror/state';
import { tags } from '@lezer/highlight';

/**
 * Material 3 Expressive CodeMirror 6 theme driven entirely by CSS custom properties.
 * Light/Dark and Accent palette changes update tokens.css variables without
 * needing to rebuild CodeMirror theme extensions.
 */
export const matterEditorTheme: Extension = EditorView.theme({
  '&': {
    backgroundColor: 'var(--md-sys-color-surface)',
    color: 'var(--md-sys-color-on-surface)',
    height: '100%',
  },
  '.cm-content': {
    caretColor: 'var(--md-sys-color-primary)',
    padding: '12px 0 48px 0',
  },
  '.cm-cursor, .cm-dropCursor': {
    borderLeftColor: 'var(--md-sys-color-primary)',
    borderLeftWidth: '2px',
    borderRadius: '1px',
    /* Intentional: never animate left/top on .cm-cursor so typing, multi-cursor, and IME input remain 100% immediate. */
  },
  '&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, .cm-selectionBackground, .cm-content ::selection':
    {
      backgroundColor: 'var(--matter-editor-selection)',
    },
  '.cm-gutters': {
    backgroundColor: 'var(--matter-editor-gutter-bg)',
    color: 'var(--md-sys-color-outline)',
    borderRight: '1px solid var(--md-sys-color-outline-variant)',
    paddingRight: '4px',
    userSelect: 'none',
  },
  '.cm-lineNumbers .cm-gutterElement': {
    minWidth: '40px',
    padding: '0 8px 0 12px',
    fontSize: '0.88em',
    fontVariantNumeric: 'tabular-nums',
  },
  '.cm-activeLineGutter': {
    backgroundColor: 'var(--matter-editor-active-line)',
    color: 'var(--md-sys-color-on-surface)',
    fontWeight: '600',
  },
  '.cm-activeLine': {
    backgroundColor: 'var(--matter-editor-active-line)',
  },
  '.cm-foldGutter .cm-gutterElement': {
    padding: '0 4px',
    cursor: 'pointer',
    color: 'var(--md-sys-color-outline)',
  },
  '.cm-foldGutter .cm-gutterElement:hover': {
    color: 'var(--md-sys-color-primary)',
  },
  '.cm-matchingBracket, .cm-nonmatchingBracket': {
    backgroundColor: 'var(--matter-editor-bracket)',
    outline: '1px solid var(--md-sys-color-primary)',
    borderRadius: '3px',
  },
  '.cm-searchMatch': {
    backgroundColor: 'var(--matter-editor-match)',
    borderRadius: '2px',
  },
  '.cm-searchMatch.cm-searchMatch-selected': {
    backgroundColor: 'var(--matter-editor-match-active)',
    outline: '1px solid var(--md-sys-color-warning)',
  },
  '.cm-selectionMatch': {
    backgroundColor: 'var(--md-sys-color-selection)',
    borderRadius: '2px',
  },
  '.cm-tooltip': {
    backgroundColor: 'var(--md-sys-color-surface-container-high)',
    color: 'var(--md-sys-color-on-surface)',
    border: '1px solid var(--md-sys-color-outline-variant)',
    borderRadius: '12px',
    boxShadow: 'var(--md-sys-elevation-2)',
    overflow: 'hidden',
  },
  '.cm-tooltip-autocomplete > ul': {
    fontFamily: 'var(--md-sys-typescale-code-font)',
    fontSize: '12.5px',
    padding: '4px',
  },
  '.cm-tooltip-autocomplete ul li': {
    borderRadius: '8px',
    padding: '4px 8px',
  },
  '.cm-tooltip-autocomplete ul li[aria-selected]': {
    backgroundColor: 'var(--md-sys-color-secondary-container)',
    color: 'var(--md-sys-color-on-secondary-container)',
  },
  '.cm-diagnostic': {
    padding: '6px 10px',
    borderRadius: '8px',
    fontSize: '12px',
  },
  '.cm-diagnostic-error': {
    borderLeft: '3px solid var(--md-sys-color-error)',
  },
  '.cm-diagnostic-warning': {
    borderLeft: '3px solid var(--md-sys-color-warning)',
  },
});

export const matterHighlightStyle = HighlightStyle.define([
  { tag: [tags.keyword, tags.modifier, tags.operatorKeyword], color: 'var(--matter-syntax-keyword)', fontWeight: '500' },
  { tag: [tags.string, tags.special(tags.string), tags.regexp], color: 'var(--matter-syntax-string)' },
  { tag: [tags.number, tags.bool, tags.null, tags.atom], color: 'var(--matter-syntax-number)' },
  { tag: [tags.comment, tags.lineComment, tags.blockComment, tags.docComment], color: 'var(--matter-syntax-comment)', fontStyle: 'italic' },
  { tag: [tags.function(tags.variableName), tags.function(tags.propertyName)], color: 'var(--matter-syntax-function)' },
  { tag: [tags.typeName, tags.className, tags.namespace, tags.macroName], color: 'var(--matter-syntax-type)' },
  { tag: [tags.variableName, tags.self], color: 'var(--matter-syntax-variable)' },
  { tag: [tags.propertyName, tags.attributeName], color: 'var(--matter-syntax-property)' },
  { tag: [tags.operator, tags.compareOperator, tags.arithmeticOperator], color: 'var(--matter-syntax-operator)' },
  { tag: [tags.tagName, tags.angleBracket], color: 'var(--matter-syntax-tag)' },
  { tag: [tags.punctuation, tags.bracket, tags.separator], color: 'var(--matter-syntax-punctuation)' },
  { tag: tags.heading, color: 'var(--md-sys-color-primary)', fontWeight: '600' },
  { tag: tags.strong, fontWeight: '700' },
  { tag: tags.emphasis, fontStyle: 'italic' },
  { tag: tags.link, color: 'var(--md-sys-color-primary)', textDecoration: 'underline' },
]);

export const matterSyntaxHighlighting: Extension = syntaxHighlighting(matterHighlightStyle);

export function buildTypographyTheme(fontFamily: string, fontSize: number, lineHeight: number): Extension {
  return EditorView.theme({
    '.cm-scroller': {
      fontFamily,
      fontSize: `${fontSize}px`,
      lineHeight: String(lineHeight),
    },
  });
}
