// T25 — tests for server/src/game/reveal.ts (R22 reveal cadence, R31 tick math).

import { describe, expect, it } from '@jest/globals';

import {
  lettersVisibleAt,
  revealIntervalMs,
  revealOrder,
  timeleftTicks,
} from '../src/game/reveal.ts';

describe('revealIntervalMs (R22 cadence = totalMs / len)', () => {
  it('is totalMs / len', () => {
    expect(revealIntervalMs(60_000, 6)).toBe(10_000);
    expect(revealIntervalMs(5_000, 10)).toBe(500);
    expect(revealIntervalMs(61_000, 3)).toBeCloseTo(20_333.333_333_333);
  });

  it('is 0 for degenerate input (no cadence → no reveal ticks)', () => {
    expect(revealIntervalMs(60_000, 0)).toBe(0);
    expect(revealIntervalMs(0, 6)).toBe(0);
    expect(revealIntervalMs(NaN, 6)).toBe(0);
    expect(revealIntervalMs(60_000, NaN)).toBe(0);
  });
});

describe('lettersVisibleAt (R22)', () => {
  const TOTAL = 60_000;
  const LEN = 6; // cadence 10 000 ms

  it('starts at 0 (documented: the first reveal tick shows letter 1)', () => {
    expect(lettersVisibleAt(0, TOTAL, LEN)).toBe(0);
    expect(lettersVisibleAt(-5, TOTAL, LEN)).toBe(0);
    expect(lettersVisibleAt(NaN, TOTAL, LEN)).toBe(0);
  });

  it('ends at the full word when the clock is up (and stays there)', () => {
    expect(lettersVisibleAt(TOTAL - 1, TOTAL, LEN)).toBe(5);
    expect(lettersVisibleAt(TOTAL, TOTAL, LEN)).toBe(LEN);
    expect(lettersVisibleAt(2 * TOTAL, TOTAL, LEN)).toBe(LEN);
  });

  it('reveals one letter per cadence step, exactly k at boundary k × cadence', () => {
    expect(lettersVisibleAt(9_999, TOTAL, LEN)).toBe(0);
    expect(lettersVisibleAt(10_000, TOTAL, LEN)).toBe(1);
    expect(lettersVisibleAt(10_001, TOTAL, LEN)).toBe(1);
    expect(lettersVisibleAt(19_999, TOTAL, LEN)).toBe(1);
    expect(lettersVisibleAt(20_000, TOTAL, LEN)).toBe(2);
    expect(lettersVisibleAt(50_000, TOTAL, LEN)).toBe(5);
  });

  it('is monotonic non-decreasing (no double-emit at a boundary)', () => {
    let prev = 0;
    for (let e = 0; e <= TOTAL + 1; e += 250) {
      const v = lettersVisibleAt(e, TOTAL, LEN);
      expect(v).toBeGreaterThanOrEqual(prev);
      prev = v;
    }
  });

  it('handles words longer than the time (sub-second cadence)', () => {
    expect(lettersVisibleAt(2_400, 5_000, 10)).toBe(4);
    expect(lettersVisibleAt(2_500, 5_000, 10)).toBe(5);
    expect(lettersVisibleAt(4_999, 5_000, 10)).toBe(9);
    expect(lettersVisibleAt(5_000, 5_000, 10)).toBe(10);
  });

  it('is defensive: degenerate sizes → 0, never throws', () => {
    expect(lettersVisibleAt(1_000, TOTAL, 0)).toBe(0);
    expect(lettersVisibleAt(1_000, 0, LEN)).toBe(0);
    expect(lettersVisibleAt(1_000, NaN, LEN)).toBe(0);
    expect(lettersVisibleAt(1_000, TOTAL, '6')).toBe(0);
  });
});

describe('timeleftTicks (R31 cadence math)', () => {
  it('60 s turn → 60 ticks, 60 down to 1, strictly descending', () => {
    const expected = Array.from({ length: 60 }, (_, i) => 60 - i);
    expect(timeleftTicks(60_000)).toEqual(expected);
  });

  it('floors sub-second remainders (no 0 tick, no double at boundary)', () => {
    expect(timeleftTicks(60_500)).toHaveLength(60);
    expect(timeleftTicks(1_000)).toEqual([1]);
    expect(timeleftTicks(999)).toEqual([]);
    expect(timeleftTicks(0)).toEqual([]);
    expect(timeleftTicks(-10_000)).toEqual([]);
    expect(timeleftTicks(NaN)).toEqual([]);
    expect(timeleftTicks(undefined)).toEqual([]);
  });

  it('matches the R31 rule: last 5 seconds are the urgent window', () => {
    expect(timeleftTicks(60_000).slice(-5)).toEqual([5, 4, 3, 2, 1]);
  });
});

describe('revealOrder (R22/R30: random letter positions)', () => {
  it('is a permutation of [0..len-1]', () => {
    const order = revealOrder(6, 42);
    expect(order).toHaveLength(6);
    expect([...order].sort((a, b) => a - b)).toEqual([0, 1, 2, 3, 4, 5]);
  });

  it('is deterministic for a given (len, seed)', () => {
    expect(revealOrder(8, 7)).toEqual(revealOrder(8, 7));
    expect(revealOrder(8, 8)).not.toEqual(revealOrder(8, 7)); // different seed shuffles
  });

  it('actually shuffles: not every seed yields the identity order', () => {
    const orders = new Set([1, 2, 3, 4, 5, 6].map((s) => revealOrder(5, s).join(',')));
    expect(orders.size).toBeGreaterThan(1);
  });

  it('is defensive: len <= 0 / non-finite → [], non-finite seed still shuffles', () => {
    expect(revealOrder(0, 1)).toEqual([]);
    expect(revealOrder(-3, 1)).toEqual([]);
    expect(revealOrder(NaN, 1)).toEqual([]);
    const order = revealOrder(4, NaN);
    expect(order).toHaveLength(4);
    expect([...order].sort((a, b) => a - b)).toEqual([0, 1, 2, 3]);
  });
});
