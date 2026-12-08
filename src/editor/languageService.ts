import type { DiagnosticItem, LanguageId } from './types';

/**
 * Future LSP-ready Language Service interface.
 * Distinguishes syntax highlighting (CodeMirror/Lezer) from semantic intelligence.
 * Currently provides real JSON syntax validation only — never fabricated diagnostics.
 */
export interface LanguageServiceProvider {
  readonly id: string;
  readonly supportsLanguages: LanguageId[];
  validate(text: string): DiagnosticItem[];
}

const jsonSyntaxProvider: LanguageServiceProvider = {
  id: 'matter-json-validator',
  supportsLanguages: ['json'],
  validate(text: string): DiagnosticItem[] {
    if (!text.trim()) return [];
    try {
      JSON.parse(text);
      return [];
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Invalid JSON syntax';
      const pos = extractJsonErrorOffset(text, message);
      const safeTo = Math.min(text.length, pos + 1);
      return [
        {
          from: pos,
          to: Math.max(pos, safeTo),
          severity: 'error',
          message,
          source: 'JSON',
        },
      ];
    }
  },
};

const providers: LanguageServiceProvider[] = [jsonSyntaxProvider];

export function getDiagnosticsForDocument(
  languageId: LanguageId,
  text: string,
): DiagnosticItem[] {
  const out: DiagnosticItem[] = [];
  for (const provider of providers) {
    if (provider.supportsLanguages.includes(languageId)) {
      out.push(...provider.validate(text));
    }
  }
  return out;
}

function extractJsonErrorOffset(text: string, message: string): number {
  const posMatch = /position\s+(\d+)/i.exec(message);
  if (posMatch && posMatch[1]) {
    const num = Number.parseInt(posMatch[1], 10);
    if (!Number.isNaN(num)) {
      return Math.max(0, Math.min(text.length, num));
    }
  }
  const lineColMatch = /line\s+(\d+)\s+column\s+(\d+)/i.exec(message);
  if (lineColMatch && lineColMatch[1] && lineColMatch[2]) {
    const targetLine = Number.parseInt(lineColMatch[1], 10);
    const targetCol = Number.parseInt(lineColMatch[2], 10);
    const lines = text.split('\n');
    let offset = 0;
    for (let i = 0; i < Math.min(targetLine - 1, lines.length); i++) {
      offset += (lines[i]?.length ?? 0) + 1;
    }
    return Math.min(text.length, offset + Math.max(0, targetCol - 1));
  }
  return 0;
}
