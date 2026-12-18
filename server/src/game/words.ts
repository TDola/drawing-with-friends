// T23 — Word list parsing (R19) and sufficiency (R20). PURE: no I/O, no clock.
//
// R19: split on commas/newlines, trim, drop empties, case-insensitive dedupe,
// keep 2–30 chars, cap 50, min 1; report per-entry rejections.
// R20: a full game needs `rounds × players` unique words; both sides warn the
// host with the exact shortfall; the host may still start (words then cycle).

export const MIN_WORD_LEN = 2;
export const MAX_WORD_LEN = 30;
export const MAX_WORDS = 50;

/** Why one parsed entry was rejected (R19 "report per-entry rejections"). */
export type WordRejectionReason = 'too-short' | 'too-long' | 'duplicate' | 'over-cap';

/** A single rejected entry with its reason. */
export interface WordRejection {
  /** The entry as entered (after trim), for the live parse feedback (C3). */
  value: string;
  reason: WordRejectionReason;
}

/** Result of `parseWordList`. */
export interface WordListParse {
  /** Accepted words in entry order, first-occurrence casing kept; ≤50 (R19). */
  words: string[];
  /** Per-entry rejections, in entry order (R19). */
  rejected: WordRejection[];
}

/** Code-point length (surrogate-pair safe). */
function charLen(s: string): number {
  return Array.from(s).length;
}

/**
 * Parse a raw words string per R19.
 *
 * Never throws on any `raw` type (non-strings parse to zero words).
 * Empty entries are dropped silently; every NON-empty entry is either
 * accepted (first occurrence, case-insensitive dedupe) or reported in
 * `rejected` with a reason.
 */
export function parseWordList(raw: unknown): WordListParse {
  if (typeof raw !== 'string') return { words: [], rejected: [] };

  const words: string[] = [];
  const rejected: WordRejection[] = [];
  const seen = new Set<string>();

  for (const entry of raw.split(/[\n,]+/)) {
    const value = entry.trim();
    if (value === '') continue; // drop empties (R19), not a rejection

    const len = charLen(value);
    if (len < MIN_WORD_LEN) {
      rejected.push({ value, reason: 'too-short' });
      continue;
    }
    if (len > MAX_WORD_LEN) {
      rejected.push({ value, reason: 'too-long' });
      continue;
    }
    const key = value.toLowerCase();
    if (seen.has(key)) {
      rejected.push({ value, reason: 'duplicate' });
      continue;
    }
    if (words.length >= MAX_WORDS) {
      rejected.push({ value, reason: 'over-cap' });
      continue;
    }
    seen.add(key);
    words.push(value);
  }

  return { words, rejected };
}

/** R20 sufficiency result: the EXACT numbers both sides warn with. */
export interface Sufficiency {
  /** true when `have >= need` (full game possible). */
  sufficient: boolean;
  /** Parsed unique word count. */
  have: number;
  /** Words needed for a full game: `rounds × players` (R20). */
  need: number;
  /** `need − have`, 0 when sufficient. */
  shortfall: number;
}

/**
 * R20 sufficiency check: a full game needs `rounds × players` unique words.
 * Pure and defensive: non-finite/negative inputs are clamped to 0 (a room
 * with 0 players cannot start a game at all — the engine enforces that).
 */
export function checkWordSufficiency(
  wordCount: unknown,
  playerCount: unknown,
  rounds: unknown,
): Sufficiency {
  const have = Math.max(0, toFloor(wordCount));
  const players = Math.max(0, toFloor(playerCount));
  const r = Math.max(0, toFloor(rounds));
  const need = Math.max(0, players * r);
  const shortfall = Math.max(0, need - have);
  return { sufficient: shortfall === 0, have, need, shortfall };
}

function toFloor(v: unknown): number {
  return typeof v === 'number' && Number.isFinite(v) ? Math.floor(v) : 0;
}
