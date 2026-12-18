// T30 — Start-form logic (C3, R18–R20). PURE: no DOM, no socket, no clock.
//
// Mirrors the SERVER's validation (T23/T28) so the host sees the same rules
// live in the form:
// - words: raw string, R19 parse rules (commas/newlines, 2–30 chars,
//   case-insensitive dedupe, cap 50) with per-entry rejection reasons;
// - rounds: integer 1–10 (R18, default 3);
// - roundTime: integer 10–300 seconds (R18, default 60);
// - sufficiency: rounds × players unique words (R20) — the EXACT shortfall,
//   with an explicit "start anyway" (words then cycle, R21).
// The server remains authoritative; this module only drives the UI.

export const MIN_ROUNDS = 1;
export const MAX_ROUNDS = 10;
export const MIN_ROUND_SECONDS = 10;
export const MAX_ROUND_SECONDS = 300;
export const DEFAULT_ROUNDS = 3;
export const DEFAULT_ROUND_SECONDS = 60;

const MIN_WORD_LEN = 2;
const MAX_WORD_LEN = 30;
const MAX_WORDS = 50;

export type WordRejectionReason = 'too-short' | 'too-long' | 'duplicate' | 'over-cap';

export interface WordRejection {
  value: string;
  reason: WordRejectionReason;
}

/** Live parse feedback for the words textarea (C3). */
export interface WordsFeedback {
  /** Accepted words (first-occurrence casing kept), ≤50. */
  words: string[];
  /** Per-entry rejections, in entry order. */
  rejected: WordRejection[];
  /** One-line summary, e.g. "5 words found (2 rejected)". */
  text: string;
}

function charLen(s: string): number {
  return Array.from(s).length;
}

/**
 * R19 word parse + C3 feedback text. Pure; non-strings → empty feedback.
 * Empty entries are dropped silently (they are not "rejected").
 */
export function parseWordsFeedback(raw: unknown): WordsFeedback {
  if (typeof raw !== 'string') {
    return { words: [], rejected: [], text: '0 words found' };
  }

  const words: string[] = [];
  const rejected: WordRejection[] = [];
  const seen = new Set<string>();

  for (const entry of raw.split(/[\n,]+/)) {
    const value = entry.trim();
    if (value === '') continue;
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

  const text =
    rejected.length === 0
      ? `${words.length} word${words.length === 1 ? '' : 's'} found`
      : `${words.length} word${words.length === 1 ? '' : 's'} found, ${rejected.length} rejected`;
  return { words, rejected, text };
}

function isInt(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v) && Math.floor(v) === v;
}

/** R18: rounds must be an integer 1–10. Returns an error message or null. */
export function validateRounds(rounds: unknown): string | null {
  if (!isInt(rounds) || rounds < MIN_ROUNDS || rounds > MAX_ROUNDS) {
    return `rounds must be an integer between ${MIN_ROUNDS} and ${MAX_ROUNDS}`;
  }
  return null;
}

/** R18: round time must be an integer 10–300 seconds. Returns an error or null. */
export function validateRoundTime(roundTime: unknown): string | null {
  if (!isInt(roundTime) || roundTime < MIN_ROUND_SECONDS || roundTime > MAX_ROUND_SECONDS) {
    return `round time must be an integer between ${MIN_ROUND_SECONDS} and ${MAX_ROUND_SECONDS} seconds`;
  }
  return null;
}

export interface StartConfigInput {
  words: string;
  rounds: unknown;
  roundTime: unknown;
  /** Number of players in the room (sufficiency, R20). */
  players: unknown;
}

export interface StartConfigValidation {
  wordsError: string | null;
  roundsError: string | null;
  roundTimeError: string | null;
  /** true when every field is valid (sufficiency is a WARNING, not an error — R20). */
  ok: boolean;
}

/** Full form validation (C3). Sufficiency is deliberately NOT an error (R20). */
export function validateStartConfig(input: StartConfigInput): StartConfigValidation {
  const wordsError = parseWordsFeedback(input.words).words.length === 0
    ? 'at least one valid word (2–30 chars) is required'
    : null;
  const roundsError = validateRounds(input.rounds);
  const roundTimeError = validateRoundTime(input.roundTime);
  return {
    wordsError,
    roundsError,
    roundTimeError,
    ok: wordsError === null && roundsError === null && roundTimeError === null,
  };
}

/** R20 sufficiency: the EXACT shortfall, with host-facing warning text. */
export interface SufficiencyWarning {
  have: number;
  need: number;
  shortfall: number;
  text: string;
}

function toNonNegInt(v: unknown): number {
  return isInt(v) && v > 0 ? v : 0;
}

/**
 * R20: a full game needs `rounds × players` unique words. Returns the warning
 * (with exact numbers + text) or null when sufficient. Defensive: bad counts
 * → treated as 0 (the form validation handles the real errors).
 */
export function sufficiencyWarning(
  wordCount: unknown,
  playerCount: unknown,
  rounds: unknown,
): SufficiencyWarning | null {
  const have = toNonNegInt(wordCount);
  const players = toNonNegInt(playerCount);
  const roundsN = toNonNegInt(rounds);
  const need = players * roundsN;
  const shortfall = Math.max(0, need - have);
  if (shortfall === 0) return null;
  return {
    have,
    need,
    shortfall,
    text: `${need} words needed for ${roundsN} round${roundsN === 1 ? '' : 's'} × ${players} player${
      players === 1 ? '' : 's'
    }, ${have} found — ${shortfall} short. You can still start; words will then repeat.`,
  };
}

/** "Start anyway" is offered exactly when there is a shortfall (R20). */
export function canStartAnyway(warning: SufficiencyWarning | null): boolean {
  return warning !== null;
}

export interface GameSettings {
  words: string;
  rounds: number;
  roundTime: number;
}

/**
 * C6 "play again": prefill the start form with the PREVIOUS game's settings
 * (the raw words text, rounds and roundTime — verbatim, not re-parsed).
 */
export function prefillAfterPlayAgain(previous: GameSettings | null | undefined): GameSettings {
  if (previous === null || previous === undefined) {
    return { words: '', rounds: DEFAULT_ROUNDS, roundTime: DEFAULT_ROUND_SECONDS };
  }
  return {
    words: typeof previous.words === 'string' ? previous.words : '',
    // Out-of-range / invalid values fall back to defaults (the server rejected
    // them anyway, so re-sending the same broken value would just re-error).
    rounds: validateRounds(previous.rounds) === null ? (previous.rounds as number) : DEFAULT_ROUNDS,
    roundTime:
      validateRoundTime(previous.roundTime) === null ? (previous.roundTime as number) : DEFAULT_ROUND_SECONDS,
  };
}
