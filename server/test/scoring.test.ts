// T24 — tests for server/src/game/scoring.ts (R24 points, R23 normalize).

import { describe, expect, it } from '@jest/globals';

import { normalizeGuess, pointsFromRemainingMs } from '../src/game/scoring.ts';

describe('pointsFromRemainingMs (R24)', () => {
  it('34 ms apart → a 3–4 point difference (hundredths precision)', () => {
    expect(pointsFromRemainingMs(1034) - pointsFromRemainingMs(1000)).toBe(3);
    expect(pointsFromRemainingMs(1068) - pointsFromRemainingMs(1034)).toBe(4);
  });

  it('same ms → equal points (ties are fine)', () => {
    expect(pointsFromRemainingMs(59500)).toBe(pointsFromRemainingMs(59500));
    expect(pointsFromRemainingMs(59500)).toBe(5950);
  });

  it('is 100 × seconds with hundredths precision', () => {
    expect(pointsFromRemainingMs(60_000)).toBe(6000);
    expect(pointsFromRemainingMs(60_500)).toBe(6050);
    expect(pointsFromRemainingMs(60_550)).toBe(6055); // Math.round half-up
  });

  it('1 ms → 0, and rounds down below .5 of a tenth', () => {
    expect(pointsFromRemainingMs(1)).toBe(0);
    expect(pointsFromRemainingMs(4)).toBe(0);
    expect(pointsFromRemainingMs(5)).toBe(1); // round(0.5) = 1
  });

  it('floors at 0 for negatives and non-finite input', () => {
    expect(pointsFromRemainingMs(-500)).toBe(0);
    expect(pointsFromRemainingMs(-0.4)).toBe(0);
    expect(pointsFromRemainingMs(NaN)).toBe(0);
    expect(pointsFromRemainingMs(Infinity)).toBe(0);
    expect(pointsFromRemainingMs(undefined)).toBe(0);
    expect(pointsFromRemainingMs('1000')).toBe(0);
  });
});

describe('normalizeGuess (R23)', () => {
  it('trims and lowercases', () => {
    expect(normalizeGuess('  Hello ')).toBe('hello');
    expect(normalizeGuess('CAFE')).toBe('cafe');
  });

  it('strips diacritics (case- AND diacritic-insensitive compare)', () => {
    expect(normalizeGuess('Café')).toBe('cafe');
    expect(normalizeGuess('CAFÉ')).toBe('cafe');
    expect(normalizeGuess('crème brûlée')).toBe('creme brulee');
    expect(normalizeGuess('über')).toBe('uber');
  });

  it('is case-insensitive across diacritics: "Café" === "cafe" === "CAFE"', () => {
    const a = normalizeGuess('Café');
    expect(a).toBe(normalizeGuess('cafe'));
    expect(a).toBe(normalizeGuess('CAFE'));
    expect(a).toBe(normalizeGuess('cAFE'));
  });

  it('handles combining marks and dotted capital İ', () => {
    expect(normalizeGuess('i̇')).toBe('i'); // precomposed i + combining dot
    expect(normalizeGuess('İ')).toBe('i'); // dotted capital I
  });

  it('keeps non-mark content (numbers, spaces, symbols) as-is', () => {
    expect(normalizeGuess('  a b 1  ')).toBe('a b 1');
    expect(normalizeGuess('naïve!')).toBe('naive!');
  });

  it('is defensive: non-strings normalize to empty, never throws', () => {
    expect(normalizeGuess(undefined)).toBe('');
    expect(normalizeGuess(null)).toBe('');
    expect(normalizeGuess(42)).toBe('');
    expect(normalizeGuess('')).toBe('');
  });
});
