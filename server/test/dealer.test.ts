// T26 — tests for server/src/game/dealer.ts (R21 seeded deal, cycle, guards).

import { describe, expect, it } from '@jest/globals';

import { createWordDealer } from '../src/game/dealer.ts';

const WORDS = ['alpha', 'bravo', 'charlie', 'delta', 'echo'];

describe('createWordDealer (R21)', () => {
  it('is deterministic for a seed: same seed → same exact sequence', () => {
    const a = createWordDealer(WORDS, 42);
    const b = createWordDealer(WORDS, 42);
    const seqA = Array.from({ length: 5 }, () => a.nextWord());
    const seqB = Array.from({ length: 5 }, () => b.nextWord());
    expect(seqA).toEqual(seqB);
    expect(seqA).toEqual(expect.arrayContaining(WORDS));
  });

  it('shuffles (seed changes the order) but only reorders the same words', () => {
    const d = createWordDealer(WORDS, 7);
    const seq = Array.from({ length: 5 }, () => d.nextWord());
    expect([...seq].sort()).toEqual([...WORDS].sort());
    const other = createWordSeederOrder(WORDS, 8);
    expect(other).not.toEqual(createWordSeederOrder(WORDS, 7));
  });

  it('never repeats until exhausted (first pass is a permutation)', () => {
    const d = createWordDealer(WORDS, 123);
    const first = Array.from({ length: WORDS.length }, () => d.nextWord());
    expect(new Set(first).size).toBe(WORDS.length);
    expect([...first].sort()).toEqual([...WORDS].sort());
  });

  it('cycles the SAME order after exhaustion (R20 start-anyway)', () => {
    const d = createWordDealer(WORDS, 55);
    const cycle1 = Array.from({ length: WORDS.length }, () => d.nextWord());
    const cycle2 = Array.from({ length: WORDS.length }, () => d.nextWord());
    expect(cycle2).toEqual(cycle1);
  });

  it('tracks remainingCount across the cycle boundary', () => {
    const d = createWordDealer(WORDS, 9);
    expect(d.totalWords()).toBe(5);
    expect(d.remainingCount()).toBe(5);
    d.nextWord();
    expect(d.remainingCount()).toBe(4);
    d.nextWord();
    d.nextWord();
    d.nextWord();
    expect(d.remainingCount()).toBe(1);
    d.nextWord();
    expect(d.remainingCount()).toBe(0); // last of the cycle dealt
    d.nextWord();
    expect(d.remainingCount()).toBe(4); // wrapped → new cycle, 1 already dealt
  });

  it('filters empty/non-string entries and is deterministic after filtering', () => {
    const d = createWordDealer(['a', '', 'b', 42, 'A', null, 'c'], 1);
    expect(d.totalWords()).toBe(4);
    const first = Array.from({ length: d.totalWords() }, () => d.nextWord());
    expect([...first].sort()).toEqual(['A', 'a', 'b', 'c']);
  });

  it('guards the empty list: null nextWord, zero counts, never throws', () => {
    const d = createWordDealer([], 1);
    expect(d.totalWords()).toBe(0);
    expect(d.remainingCount()).toBe(0);
    expect(d.nextWord()).toBeNull();
    expect(d.nextWord()).toBeNull();

    const bad = createWordDealer(undefined, NaN);
    expect(bad.nextWord()).toBeNull();
    expect(bad.totalWords()).toBe(0);
  });

  it('handles a single-word list: always that word, remainingCount 1→0', () => {
    const d = createWordDealer(['only'], 3);
    expect(d.remainingCount()).toBe(1);
    expect(d.nextWord()).toBe('only');
    expect(d.remainingCount()).toBe(0); // cycle complete (1 word)
    expect(d.nextWord()).toBe('only');
    expect(d.remainingCount()).toBe(0);
  });
});

/** Helper: first full shuffled order for a seed (test-only). */
function createWordSeederOrder(words: readonly string[], seed: number): string[] {
  const d = createWordDealer(words, seed);
  return Array.from({ length: d.totalWords() }, () => d.nextWord()).filter(
    (w): w is string => w !== null,
  );
}
