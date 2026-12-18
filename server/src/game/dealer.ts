// T26 — Word dealer (R21). PURE: seeded, no Math.random, no I/O.
//
// R21: words dealt at random, NEVER repeated until exhausted — then they
// cycle (the host may start with a shortfall, R20). Deterministic per seed
// so tests can assert exact sequences.

/** A deterministic 32-bit PRNG (mulberry32). */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Fisher–Yates shuffle with a seeded PRNG (pure: `order` is not mutated). */
function shuffled(list: readonly string[], rand: () => number): string[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rand() * (i + 1));
    const tmp = out[i];
    out[i] = out[j] ?? '';
    out[j] = tmp ?? '';
  }
  return out;
}

/**
 * Word dealer for one room's game (R21):
 * - `nextWord()` returns the next word; no repeats until the list is
 *   exhausted, then the SAME shuffled order cycles again (R20 start-anyway);
 * - `remainingCount()` = words left in the CURRENT cycle before a repeat
 *   (0 right after the last word of a cycle, back to `total` on the wrap);
 * - `totalWords()` = parsed word count.
 * Empty (or non-array) input is guarded: `totalWords() === 0` and
 * `nextWord()` returns `null` (the engine refuses to start such a game).
 */
export interface WordDealer {
  nextWord(): string | null;
  remainingCount(): number;
  totalWords(): number;
}

export function createWordDealer(words: unknown, seed: unknown): WordDealer {
  const list = Array.isArray(words)
    ? words.filter((w): w is string => typeof w === 'string' && w !== '')
    : [];
  const order = shuffled(list, mulberry32(typeof seed === 'number' && Number.isFinite(seed) ? seed : 0));
  let dealt = 0;

  return {
    nextWord(): string | null {
      if (order.length === 0) return null;
      const w = order[dealt % order.length] ?? null;
      dealt += 1;
      return w;
    },
    remainingCount(): number {
      if (order.length === 0) return 0;
      const r = dealt % order.length;
      // 0 words left when a cycle just completed (dealt > 0, r === 0);
      // a fresh dealer still has the whole first cycle ahead of it.
      if (r === 0) return dealt === 0 ? order.length : 0;
      return order.length - r;
    },
    totalWords(): number {
      return order.length;
    },
  };
}
