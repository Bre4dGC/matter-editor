export interface FuzzyMatchResult {
  score: number;
  indices: number[];
}

/**
 * Fast, deterministic fuzzy matcher prioritizing exact prefix, word-boundary,
 * and consecutive character runs (suitable for Quick Open and Command Palette).
 */
export function fuzzyMatch(query: string, target: string): FuzzyMatchResult | null {
  const q = query.trim().toLowerCase();
  if (!q) return { score: 0, indices: [] };

  const tLower = target.toLowerCase();
  const indices: number[] = [];
  let qi = 0;
  let score = 0;
  let consecutive = 0;

  for (let ti = 0; ti < tLower.length && qi < q.length; ti++) {
    if (tLower[ti] === q[qi]) {
      indices.push(ti);
      consecutive++;
      score += 10 + consecutive * 6;

      // Boundary bonuses (start of string, after '/', '-', '_', '.', ' ')
      if (ti === 0) {
        score += 24;
      } else {
        const prev = target[ti - 1] ?? '';
        if (prev === '/' || prev === '\\' || prev === '-' || prev === '_' || prev === '.' || prev === ' ') {
          score += 18;
        } else if (target[ti] !== tLower[ti]) {
          // CamelCase uppercase transition
          score += 14;
        }
      }

      qi++;
    } else {
      consecutive = 0;
      score -= 1;
    }
  }

  if (qi < q.length) {
    return null;
  }

  // Prefer shorter, tighter matches
  score -= Math.floor((target.length - q.length) * 0.4);
  return { score, indices };
}
