import { describe, it, expect } from '@jest/globals';
import { CODE_ALPHABET, generateCode } from '../src/util/codes.ts';

describe('CODE_ALPHABET', () => {
  it('contains no 0/O/1/I characters', () => {
    for (const ch of CODE_ALPHABET) {
      expect('01IO'.includes(ch)).toBe(false);
    }
  });

  it('has unique characters', () => {
    expect(new Set(CODE_ALPHABET).size).toBe(CODE_ALPHABET.length);
  });
});

describe('generateCode', () => {
  it('returns a string of the requested length', () => {
    for (const len of [4, 6, 8, 16]) {
      const code = generateCode(len);
      expect(code).toHaveLength(len);
      expect(typeof code).toBe('string');
    }
  });

  it('only uses the unambiguous alphabet', () => {
    const code = generateCode(32);
    for (const ch of code) {
      expect(CODE_ALPHABET).toContain(ch);
    }
  });

  it('produces different codes for the same length', () => {
    expect(generateCode(8)).not.toBe(generateCode(8));
  });

  it('handles len 1 and the max length', () => {
    expect(generateCode(1)).toHaveLength(1);
    expect(generateCode(64)).toHaveLength(64);
  });

  it('rejects invalid lengths', () => {
    expect(() => generateCode(0)).toThrow(TypeError);
    expect(() => generateCode(-3)).toThrow(TypeError);
    expect(() => generateCode(65)).toThrow(TypeError);
    expect(() => generateCode(2.5)).toThrow(TypeError);
    expect(() => generateCode(NaN)).toThrow(TypeError);
  });
});
