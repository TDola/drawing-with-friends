// T30 — tests for client/src/lib/startConfig.ts (C3, R18–R20).
import { describe, expect, it } from '@jest/globals';
import {
  canStartAnyway,
  parseWordsFeedback,
  prefillAfterPlayAgain,
  sufficiencyWarning,
  validateRoundTime,
  validateRounds,
  validateStartConfig,
} from '../src/lib/startConfig.ts';

describe('parseWordsFeedback (R19, C3 live feedback)', () => {
  it('counts valid words and reports the summary text', () => {
    const f = parseWordsFeedback('cat, dog, bird');
    expect(f.words).toEqual(['cat', 'dog', 'bird']);
    expect(f.rejected).toEqual([]);
    expect(f.text).toBe('3 words found');
  });

  it('lists per-entry rejections with reasons (C3 rejected entries)', () => {
    const f = parseWordsFeedback(['x', 'cat', 'cat', 'y'.repeat(31)].join(','));
    expect(f.words).toEqual(['cat']);
    expect(f.rejected).toEqual([
      { value: 'x', reason: 'too-short' },
      { value: 'cat', reason: 'duplicate' },
      { value: 'y'.repeat(31), reason: 'too-long' },
    ]);
    expect(f.text).toBe('1 word found, 3 rejected');
  });

  it('handles newlines/mixed delimiters, empties, cap 50', () => {
    const f = parseWordsFeedback('cat\ndog\n\n,');
    expect(f.words).toEqual(['cat', 'dog']);
    const many = Array.from({ length: 52 }, (_, i) => `w${i}`).join(',');
    const capped = parseWordsFeedback(many);
    expect(capped.words).toHaveLength(50);
    expect(capped.rejected).toHaveLength(2);
    expect(capped.rejected.every((r) => r.reason === 'over-cap')).toBe(true);
  });

  it('is defensive on non-strings', () => {
    expect(parseWordsFeedback(undefined).words).toEqual([]);
    expect(parseWordsFeedback(42).text).toBe('0 words found');
  });
});

describe('validateRounds / validateRoundTime (R18)', () => {
  it('accepts in-range integers, rejects everything else', () => {
    expect(validateRounds(1)).toBeNull();
    expect(validateRounds(10)).toBeNull();
    expect(validateRounds(0)).toMatch(/rounds/);
    expect(validateRounds(11)).toMatch(/rounds/);
    expect(validateRounds(2.5)).toMatch(/rounds/);
    expect(validateRounds('3')).toMatch(/rounds/);
    expect(validateRounds(NaN)).toMatch(/rounds/);

    expect(validateRoundTime(10)).toBeNull();
    expect(validateRoundTime(300)).toBeNull();
    expect(validateRoundTime(9)).toMatch(/round time/);
    expect(validateRoundTime(301)).toMatch(/round time/);
    expect(validateRoundTime(60.5)).toMatch(/round time/);
    expect(validateRoundTime('60')).toMatch(/round time/);
  });
});

describe('validateStartConfig (C3)', () => {
  it('ok for a fully valid form (sufficiency is a warning, not an error)', () => {
    const v = validateStartConfig({
      words: 'cat, dog',
      rounds: 3,
      roundTime: 60,
      players: 3, // needs 9 words — still "ok" (R20 start-anyway)
    });
    expect(v).toEqual({ wordsError: null, roundsError: null, roundTimeError: null, ok: true });
  });

  it('collects all field errors', () => {
    const v = validateStartConfig({ words: 'x', rounds: 0, roundTime: 5, players: 2 });
    expect(v.ok).toBe(false);
    expect(v.wordsError).toMatch(/word/);
    expect(v.roundsError).toMatch(/rounds/);
    expect(v.roundTimeError).toMatch(/round time/);
  });

  it('empty / all-junk words are an error', () => {
    expect(validateStartConfig({ words: '', rounds: 1, roundTime: 10, players: 2 }).wordsError).toMatch(/word/);
    expect(validateStartConfig({ words: 'x, y', rounds: 1, roundTime: 10, players: 2 }).wordsError).toMatch(/word/);
  });
});

describe('sufficiencyWarning (R20)', () => {
  it('null when sufficient (exact and surplus)', () => {
    expect(sufficiencyWarning(6, 2, 3)).toBeNull();
    expect(sufficiencyWarning(100, 2, 3)).toBeNull();
    expect(sufficiencyWarning(1, 1, 1)).toBeNull();
  });

  it('reports the EXACT shortfall with host-facing text', () => {
    const w = sufficiencyWarning(4, 2, 3);
    expect(w).not.toBeNull();
    expect(w?.have).toBe(4);
    expect(w?.need).toBe(6);
    expect(w?.shortfall).toBe(2);
    expect(w?.text).toMatch(/6 words needed/);
    expect(w?.text).toMatch(/3 rounds × 2 players/);
    expect(w?.text).toMatch(/2 short/);
    expect(w?.text).toMatch(/start/); // explicit "start anyway" affordance (C3)
  });

  it('is defensive on bad counts', () => {
    expect(sufficiencyWarning('4', 2, 3)).not.toBeNull();
    expect(sufficiencyWarning(4, NaN, 3)).toBeNull(); // 0 players → need 0
    expect(sufficiencyWarning(4, 2, 'x')).toBeNull(); // 0 rounds → need 0
  });

  it('drives the "start anyway" state (R20)', () => {
    expect(canStartAnyway(sufficiencyWarning(4, 2, 3))).toBe(true);
    expect(canStartAnyway(sufficiencyWarning(9, 2, 3))).toBe(false);
  });
});

describe('prefillAfterPlayAgain (C6)', () => {
  it('keeps the previous settings verbatim', () => {
    const prev = { words: 'cat, dog,\nbird', rounds: 5, roundTime: 120 };
    expect(prefillAfterPlayAgain(prev)).toEqual(prev);
  });

  it('falls back to defaults for missing/invalid fields', () => {
    expect(prefillAfterPlayAgain(null)).toEqual({ words: '', rounds: 3, roundTime: 60 });
    expect(prefillAfterPlayAgain(undefined)).toEqual({ words: '', rounds: 3, roundTime: 60 });
    expect(prefillAfterPlayAgain({ words: 'x', rounds: 99, roundTime: 2 })).toEqual({
      words: 'x',
      rounds: 3,
      roundTime: 60,
    });
  });
});
