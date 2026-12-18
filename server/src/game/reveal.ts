// T25 — Reveal cadence (R22) and countdown tick math (R31). PURE: no I/O, no clock.
//
// R22: guessers see the word one letter at a time, cadence = totalMs / word.length,
// server-ticked (`word:revealed(count)`). Reveal STARTS at 0 letters (documented:
// `lettersVisibleAt(0, ...) === 0`) and ENDS at the full word when the clock is up.
// R31: the server ticks `turn:timeleft(remainingSec)` every second; the tick
// values are the seconds count-down from the first full second to 1.

function toNum(v: unknown): number {
  return typeof v === 'number' && Number.isFinite(v) ? Math.max(0, v) : 0;
}

function toInt(v: unknown): number {
  return typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.floor(v)) : 0;
}

/**
 * R22: ms of playtime per revealed letter = `totalMs / len`.
 * 0 for degenerate input (no cadence → no reveal ticks).
 */
export function revealIntervalMs(totalMs: unknown, len: unknown): number {
  const t = toNum(totalMs);
  const l = toInt(len);
  if (t <= 0 || l <= 0) return 0;
  return t / l;
}

/**
 * R22: how many letters are visible after `elapsedMs` of a `totalMs`-long turn
 * for a word of `len` letters.
 *
 * - monotonic non-decreasing in `elapsedMs`;
 * - starts at 0 (`elapsedMs <= 0` → 0, including `elapsedMs === 0`);
 * - ends at `len` (`elapsedMs >= totalMs` → full word);
 * - a boundary `elapsedMs === k × interval` reveals exactly `k` letters
 *   (no double-emit at the boundary, nothing past `len`).
 */
export function lettersVisibleAt(
  elapsedMs: unknown,
  totalMs: unknown,
  len: unknown,
): number {
  const t = toNum(totalMs);
  const l = toInt(len);
  if (t <= 0 || l <= 0) return 0;
  const e = toNum(elapsedMs);
  if (e <= 0) return 0;
  if (e >= t) return l;
  const count = Math.floor(e / revealIntervalMs(t, l));
  return Math.max(0, Math.min(l, count));
}

/**
 * R31: the `remainingSec` values a server should tick for a `totalMs` turn,
 * in emit order (descending): the first full second down to 1.
 *
 * 60 000 ms → [60, 59, …, 2, 1] (60 ticks). `turn:ended` is the authoritative
 * stop; there is no 0 tick. Degenerate input → no ticks.
 */
export function timeleftTicks(totalMs: unknown): number[] {
  const secs = Math.floor(toNum(totalMs) / 1000);
  const out: number[] = [];
  for (let s = secs; s >= 1; s -= 1) out.push(s);
  return out;
}
