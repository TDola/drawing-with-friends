// T31 — tests for client/src/lib/turnDisplay.ts (C4/C5, R22, R31).
import { describe, expect, it } from '@jest/globals';
import { formatClock, isUrgent, maskWord, slotsFromMask } from '../src/lib/turnDisplay.ts';

describe('maskWord (C5 revealed prefix + blank boxes)', () => {
  it('masks at 0: all blank boxes', () => {
    const m = maskWord('banana', 0);
    expect(m.slots).toEqual(['', '', '', '', '', '']);
    expect(m.text).toBe('_ _ _ _ _ _');
  });

  it('masks mid-word: revealed prefix, rest blank', () => {
    const m = maskWord('banana', 3);
    expect(m.slots).toEqual(['b', 'a', 'n', '', '', '']);
    expect(m.text).toBe('b a n _ _ _');
  });

  it('reveals the full word at the end (no blanks)', () => {
    const m = maskWord('banana', 6);
    expect(m.slots).toEqual(['b', 'a', 'n', 'a', 'n', 'a']);
    expect(m.text).toBe('b a n a n a');
  });

  it('clamps the count to the word length (overshoot stays full)', () => {
    expect(maskWord('cat', 99).slots).toEqual(['c', 'a', 't']);
    expect(maskWord('cat', -5).slots).toEqual(['', '', '']);
  });

  it('is defensive: non-strings → empty, non-finite counts → 0 revealed', () => {
    expect(maskWord(undefined, 2)).toEqual({ slots: [], text: '' });
    expect(maskWord(42, 2)).toEqual({ slots: [], text: '' });
    expect(maskWord('cat', NaN).slots).toEqual(['', '', '']);
    expect(maskWord('cat', '2').slots).toEqual(['', '', '']);
  });

  it('counts code points (emoji word), not UTF-16 units', () => {
    const word = '🐱🐱🐱';
    expect(maskWord(word, 1).slots).toEqual(['🐱', '', '']);
    expect(maskWord(word, 3).slots).toEqual(['🐱', '🐱', '🐱']);
  });
});

describe('formatClock (R31 big countdown)', () => {
  it('formats mm:ss', () => {
    expect(formatClock(0)).toBe('0:00');
    expect(formatClock(5)).toBe('0:05');
    expect(formatClock(59)).toBe('0:59');
    expect(formatClock(60)).toBe('1:00');
    expect(formatClock(61)).toBe('1:01');
    expect(formatClock(125)).toBe('2:05');
    expect(formatClock(3661)).toBe('61:01');
  });

  it('is defensive: negatives/non-finite → 0:00', () => {
    expect(formatClock(-1)).toBe('0:00');
    expect(formatClock(NaN)).toBe('0:00');
    expect(formatClock(Infinity)).toBe('0:00');
    expect(formatClock(undefined)).toBe('0:00');
  });

  it('floors fractional seconds (ticks are whole seconds, R31)', () => {
    expect(formatClock(59.9)).toBe('0:59');
  });
});

describe('isUrgent (R31 last-5 red-border rule)', () => {
  it('true exactly during seconds 5..1, false at 0 and above 5', () => {
    expect(isUrgent(5)).toBe(true);
    expect(isUrgent(4)).toBe(true);
    expect(isUrgent(3)).toBe(true);
    expect(isUrgent(2)).toBe(true);
    expect(isUrgent(1)).toBe(true);
    expect(isUrgent(0)).toBe(false);
    expect(isUrgent(6)).toBe(false);
    expect(isUrgent(60)).toBe(false);
  });

  it('is defensive on non-numbers', () => {
    expect(isUrgent(undefined)).toBe(false);
    expect(isUrgent(NaN)).toBe(false);
    expect(isUrgent('5')).toBe(false);
    expect(isUrgent(null)).toBe(false);
  });
});

describe('slotsFromMask (C5 server-sent underscore mask, R22/R30)', () => {
  it('maps `_` holes to blank slots and keeps revealed letters', () => {
    expect(slotsFromMask('_b_a__')).toEqual(['', 'b', '', 'a', '', '']);
  });

  it('handles the all-blank skeleton and the fully revealed word', () => {
    expect(slotsFromMask('___')).toEqual(['', '', '']);
    expect(slotsFromMask('cat')).toEqual(['c', 'a', 't']);
    expect(slotsFromMask('')).toEqual([]);
  });

  it('counts code points (emoji word), not UTF-16 units', () => {
    expect(slotsFromMask('__')).toEqual(['', '']);
    expect(slotsFromMask('🐱_')).toEqual(['🐱', '']);
  });

  it('is defensive: non-strings → []', () => {
    expect(slotsFromMask(undefined)).toEqual([]);
    expect(slotsFromMask(42)).toEqual([]);
    expect(slotsFromMask(null)).toEqual([]);
  });
});
