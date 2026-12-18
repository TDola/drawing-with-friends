// T23 — tests for server/src/game/words.ts (R19 parse, R20 sufficiency).

import { describe, expect, it } from '@jest/globals';

import {
  checkWordSufficiency,
  MAX_WORDS,
  parseWordList,
} from '../src/game/words.ts';

describe('parseWordList (R19)', () => {
  it('splits on commas', () => {
    expect(parseWordList('cat, dog, bird').words).toEqual(['cat', 'dog', 'bird']);
  });

  it('splits on newlines and mixed delimiters', () => {
    expect(parseWordList('cat\ndog\n\nbird, fish\nmouse,').words).toEqual([
      'cat',
      'dog',
      'bird',
      'fish',
      'mouse',
    ]);
  });

  it('trims entries and drops empties silently', () => {
    const { words, rejected } = parseWordList('  cat ,  , dog,,\n\n  ');
    expect(words).toEqual(['cat', 'dog']);
    expect(rejected).toEqual([]);
  });

  it('dedupes case-insensitively, keeping the first occurrence', () => {
    const { words, rejected } = parseWordList('Cat, cat, CAT');
    expect(words).toEqual(['Cat']);
    expect(rejected).toEqual([
      { value: 'cat', reason: 'duplicate' },
      { value: 'CAT', reason: 'duplicate' },
    ]);
  });

  it('keeps diacritics verbatim; dedupe is case- (not diacritic-) insensitive', () => {
    // R19 dedupe is case-insensitive only: `café` and `cafe` are DIFFERENT words.
    const r = parseWordList('café, Cafe, café');
    expect(r.words).toEqual(['café', 'Cafe']);
    expect(r.rejected).toEqual([{ value: 'café', reason: 'duplicate' }]);
  });

  it('rejects entries shorter than 2 chars', () => {
    const r = parseWordList('a, ab, abc');
    expect(r.words).toEqual(['ab', 'abc']);
    expect(r.rejected).toEqual([{ value: 'a', reason: 'too-short' }]);
  });

  it('rejects entries longer than 30 chars (code points, not UTF-16 units)', () => {
    const ok = Array.from({ length: 30 }, () => 'a').join('');
    const tooLong = ok + 'b';
    // surrogate pair: 30 code points but 60 UTF-16 units — must be accepted
    const emoji = '🐱'.repeat(30);
    expect(Array.from(emoji).length).toBe(30);
    const r = parseWordList([tooLong, ok, emoji].join('\n'));
    expect(r.words).toEqual([ok, emoji]);
    expect(r.rejected).toEqual([{ value: tooLong, reason: 'too-long' }]);
  });

  it('caps accepted words at 50 and reports the rest as over-cap', () => {
    const entries = Array.from({ length: MAX_WORDS + 5 }, (_, i) => `word${i}`);
    const r = parseWordList(entries.join(','));
    expect(r.words).toHaveLength(MAX_WORDS);
    expect(r.words).toEqual(entries.slice(0, MAX_WORDS));
    expect(r.rejected).toHaveLength(5);
    expect(r.rejected.every((x) => x.reason === 'over-cap')).toBe(true);
  });

  it('keeps rejections in entry order and reports the reason per entry', () => {
    const r = parseWordList(['x', 'valid', 'valid', 'y'.repeat(31), 'ok'].join(','));
    expect(r.words).toEqual(['valid', 'ok']);
    expect(r.rejected).toEqual([
      { value: 'x', reason: 'too-short' },
      { value: 'valid', reason: 'duplicate' },
      { value: 'y'.repeat(31), reason: 'too-long' },
    ]);
  });

  it('min 1: an empty list parses to zero words (engine rejects the start)', () => {
    expect(parseWordList('').words).toEqual([]);
    expect(parseWordList('   \n  , ').words).toEqual([]);
  });

  it('never throws on non-string input', () => {
    expect(parseWordList(undefined).words).toEqual([]);
    expect(parseWordList(42).words).toEqual([]);
    expect(parseWordList(null).words).toEqual([]);
  });
});

describe('checkWordSufficiency (R20)', () => {
  it('exact: have === need is sufficient', () => {
    const s = checkWordSufficiency(6, 2, 3);
    expect(s).toEqual({ sufficient: true, have: 6, need: 6, shortfall: 0 });
  });

  it('short: reports the EXACT shortfall', () => {
    const s = checkWordSufficiency(4, 3, 2);
    expect(s).toEqual({ sufficient: false, have: 4, need: 6, shortfall: 2 });
  });

  it('ok: surplus words are sufficient', () => {
    expect(checkWordSufficiency(50, 4, 5).sufficient).toBe(true);
    expect(checkWordSufficiency(100, 1, 1)).toEqual({
      sufficient: true,
      have: 100,
      need: 1,
      shortfall: 0,
    });
  });

  it('is defensive about non-finite and negative inputs', () => {
    expect(checkWordSufficiency(10, NaN, 3)).toEqual({
      sufficient: true,
      have: 10,
      need: 0,
      shortfall: 0,
    });
    expect(checkWordSufficiency(-5, 2, -1)).toEqual({
      sufficient: true,
      have: 0,
      need: 0,
      shortfall: 0,
    });
    expect(checkWordSufficiency('5', 2, 3)).toEqual({
      sufficient: false,
      have: 0,
      need: 6,
      shortfall: 6,
    });
  });
});
