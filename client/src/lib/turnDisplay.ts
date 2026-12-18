// T31 — Turn display helpers (C4/C5, R22, R31). PURE: no DOM, no reactivity.
//
// - `maskWord(word, revealedCount)` — sequential masking (legacy helper).
// - `slotsFromMask(mask)` — the guesser's word banner: the server sends the
//   mask (revealed letters at RANDOM positions, `_` for hidden ones, R22/R30);
//   this splits it into per-letter slots for rendering (C5). Plain text only (C8).
// - `formatClock(sec)` — `mm:ss` for the big countdown (R31).
// - `isUrgent(remainingSec)` — R31 last-5 rule: the guess box flashes with a
//   red border during the last 5 seconds (toggle every second).

export interface MaskedWord {
  /** One entry per letter: the revealed letter, or `''` for a blank box. */
  slots: string[];
  /** Plain-text rendering (C8: no HTML), e.g. `b_` + `a_` → `"b _ a _ _ _"`. */
  text: string;
}

function toIntClamped(v: unknown, min: number, max: number): number {
  if (typeof v !== 'number' || !Number.isFinite(v)) return min;
  return Math.min(max, Math.max(min, Math.floor(v)));
}

/**
 * Split a server mask (revealed letters + `_` holes, R22/R30) into one slot
 * per letter: the revealed letter, or `''` for a hidden one. Code-point safe.
 * Defensive: non-strings → [].
 */
export function slotsFromMask(mask: unknown): string[] {
  if (typeof mask !== 'string') return [];
  return Array.from(mask).map((ch) => (ch === '_' ? '' : ch));
}

/**
 * Mask a word by its revealed letter count (R22).
 * `maskWord('banana', 2)` → slots `['b','a','','','','']`.
 * Defensive: non-strings → empty word; the count is clamped to 0..len.
 */
export function maskWord(word: unknown, revealedCount: unknown): MaskedWord {
  if (typeof word !== 'string') return { slots: [], text: '' };
  const letters = Array.from(word);
  const revealed = toIntClamped(revealedCount, 0, letters.length);
  const slots = letters.map((letter, i) => (i < revealed ? letter : ''));
  return { slots, text: slots.map((s) => (s === '' ? '_' : s)).join(' ') };
}

/**
 * R31: format whole seconds as `mm:ss` (61 → `1:01`, 5 → `0:05`).
 * Defensive: negatives/non-finite → `0:00`.
 */
export function formatClock(sec: unknown): string {
  if (typeof sec !== 'number' || !Number.isFinite(sec) || sec < 0) return '0:00';
  const total = Math.floor(sec);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

/**
 * R31: the last-5-seconds urgency window — `remainingSec <= 5 && remainingSec > 0`.
 * The client toggles the red border every second, driven by this pure check.
 */
export function isUrgent(remainingSec: unknown): boolean {
  if (typeof remainingSec !== 'number' || !Number.isFinite(remainingSec)) return false;
  return remainingSec <= 5 && remainingSec > 0;
}
