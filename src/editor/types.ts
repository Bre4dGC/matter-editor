import type { EditorState, Text } from '@codemirror/state';

export type DocumentId = string;
export type LineEnding = 'LF' | 'CRLF';
export type DocumentEncoding =
  | 'UTF-8'
  | 'UTF-8 BOM'
  | 'UTF-16 LE'
  | 'UTF-16 BE'
  | 'Windows-1252'
  | 'Binary';

export type LanguageId =
  | 'typescript'
  | 'tsx'
  | 'javascript'
  | 'jsx'
  | 'json'
  | 'html'
  | 'css'
  | 'python'
  | 'markdown'
  | 'rust'
  | 'plaintext';

export interface EditorSettingsSnapshot {
  fontFamily: string;
  fontSize: number;
  lineHeight: number;
  tabSize: number;
  insertSpaces: boolean;
  wordWrap: boolean;
  lineNumbers: boolean;
  highlightActiveLine: boolean;
  bracketMatching: boolean;
  codeFolding: boolean;
  autocomplete: boolean;
}

export interface DocumentMetadata {
  id: DocumentId;
  kind?: 'code' | 'board';
  path: string | null;
  name: string;
  languageId: LanguageId;
  isDirty: boolean;
  isPinned: boolean;
  isBinary: boolean;
  isLarge: boolean;
  tooLarge: boolean;
  externalModified: boolean;
  readOnly: boolean;
  encoding: DocumentEncoding;
  lineEnding: LineEnding;
  sizeBytes: number;
  diskMtimeMs: number;
  savedVersion: number;
}

export interface DocumentRecord {
  metadata: DocumentMetadata;
  state: EditorState;
  savedText: Text;
  scrollTop: number;
  scrollLeft: number;
}

export interface CursorMetrics {
  line: number;
  column: number;
  selectionCount: number;
  selectedChars: number;
  totalLines: number;
}

export interface DiagnosticItem {
  from: number;
  to: number;
  severity: 'error' | 'warning' | 'info';
  message: string;
  source: string;
}
