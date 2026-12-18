// T24 — Scoring (R24) and guess normalization (R23). PURE: no I/O, no clock.
//
// R24: points = Math.round(remainingMs / 10) (= 100 × seconds, hundredths
// precision); remainingMs is captured SERVER-SIDE at packet processing;
// floored at 0. Ties (same ms) → equal points (fine).
// R23: compare guesses case- AND diacritic-insensitively.

/**
 * R24: points from server-side remaining ms.
 * `Math.round(ms/10)`, floored at 0; defensive (non-finite → 0).
 */
export function pointsFromRemainingMs(ms: unknown): number {
  if (typeof ms !== 'number' || !Number.isFinite(ms)) return 0;
  return Math.max(0, Math.round(ms / 10));
}

/**
 * R23: canonical form for guessing — trim, lowercase, strip diacritics.
 * `'Café '` → `'cafe'`. Defensive: non-strings normalize to `''`.
 */
export function normalizeGuess(s: unknown): string {
  if (typeof s !== 'string') return '';
  return s
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '');
}
