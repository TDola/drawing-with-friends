// T19: palette — R16 (exactly 12 distinct valid hex swatches).
import { describe, expect, it } from '@jest/globals';
import { isValidSwatch, PALETTE } from '../src/lib/palette.ts';

const HEX6 = /^#[0-9a-f]{6}$/;

describe('PALETTE (R16)', () => {
  it('has exactly 12 swatches', () => {
    expect(PALETTE).toHaveLength(12);
  });

  it('has 12 DISTINCT values', () => {
    const set = new Set(PALETTE);
    expect(set.size).toBe(12);
  });

  it('every swatch is a valid lowercase #rrggbb hex', () => {
    for (const swatch of PALETTE) {
      expect(swatch).toMatch(HEX6);
    }
  });
});

describe('isValidSwatch (R16)', () => {
  it('accepts every palette member', () => {
    for (const swatch of PALETTE) {
      expect(isValidSwatch(swatch)).toBe(true);
    }
  });

  it('rejects other well-formed hex colors (no colour picker, R16)', () => {
    expect(isValidSwatch('#123456')).toBe(false);
    expect(isValidSwatch('#e53936')).toBe(false); // one off from a swatch
  });

  it('rejects malformed or non-string values without throwing', () => {
    expect(isValidSwatch('red')).toBe(false);
    expect(isValidSwatch('#e5393')).toBe(false);
    expect(isValidSwatch('#GGGGGG')).toBe(false);
    expect(isValidSwatch('#E53935')).toBe(false); // case-sensitive membership
    expect(isValidSwatch('')).toBe(false);
    expect(isValidSwatch(3)).toBe(false);
    expect(isValidSwatch(null)).toBe(false);
    expect(isValidSwatch(undefined)).toBe(false);
    expect(isValidSwatch(['#000000'])).toBe(false);
    expect(isValidSwatch({ toString: () => '#000000' })).toBe(false);
  });
});
