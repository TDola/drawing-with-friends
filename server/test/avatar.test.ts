import { describe, expect, it } from '@jest/globals';
import {
  MAX_AVATAR_BYTES,
  initialsFromName,
  validateAvatar,
} from '../src/rooms/avatar.ts';

/** `n` zero bytes encoded as strict base64 (decoded size is exactly `n`). */
const zeroB64 = (n: number): string => Buffer.alloc(n).toString('base64');

const dataUrl = (mime: string, payload: string): string =>
  `data:${mime};base64,${payload}`;

describe('validateAvatar', () => {
  describe('accepted mimes (R6: png/jpeg/webp)', () => {
    it('accepts png', () => {
      expect(validateAvatar(dataUrl('image/png', zeroB64(128)))).toEqual({
        ok: true,
        dataUrl: dataUrl('image/png', zeroB64(128)),
      });
    });

    it('accepts jpeg', () => {
      expect(validateAvatar(dataUrl('image/jpeg', zeroB64(128))).ok).toBe(true);
    });

    it('accepts webp', () => {
      expect(validateAvatar(dataUrl('image/webp', zeroB64(128))).ok).toBe(true);
    });

    it('accepts a realistic mixed-alphabet payload', () => {
      const payload = 'iVBORw0KGgoAAAANSUhEUg=='; // valid-looking png base64 head
      expect(validateAvatar(dataUrl('image/png', payload)).ok).toBe(true);
    });
  });

  describe('rejected mimes', () => {
    it.each(['image/gif', 'image/svg+xml', 'text/plain', 'image/x-icon'])(
      'rejects %s',
      (mime) => {
        expect(validateAvatar(dataUrl(mime, zeroB64(16)))).toEqual({
          ok: false,
          reason: 'bad-mime',
        });
      },
    );
  });

  describe('non-data-URL input', () => {
    it.each([
      ['plain string', 'hello world'],
      ['http url', 'https://example.com/a.png'],
      ['data: with no comma', 'data:image/png'],
      ['data: with empty mime', 'data:,AAAA'],
      ['empty string', ''],
      ['null', null as unknown as string],
      ['number', 42 as unknown as string],
      ['object', { a: 1 } as unknown as string],
      ['undefined', undefined as unknown as string],
    ])('rejects %s', (_label, input) => {
      const result = validateAvatar(input);
      expect(result.ok).toBe(false);
    });

    it('classifies plain strings as not-a-data-url', () => {
      expect(validateAvatar('hello')).toEqual({ ok: false, reason: 'not-a-data-url' });
    });

    it('classifies missing string as not-a-string', () => {
      expect(validateAvatar(null)).toEqual({ ok: false, reason: 'not-a-string' });
      expect(validateAvatar('')).toEqual({ ok: false, reason: 'not-a-string' });
    });

    it('rejects a data URL without the ;base64 parameter', () => {
      expect(validateAvatar('data:image/png,AAAA')).toEqual({
        ok: false,
        reason: 'not-a-data-url',
      });
    });

    it('rejects a data URL with an unknown parameter', () => {
      expect(validateAvatar('data:image/png;charset=utf8;base64,AAAA')).toEqual({
        ok: false,
        reason: 'not-a-data-url',
      });
    });
  });

  describe('garbage payloads', () => {
    it('rejects an empty payload', () => {
      expect(validateAvatar('data:image/png;base64,')).toEqual({
        ok: false,
        reason: 'bad-payload',
      });
    });

    it('rejects non-base64 characters', () => {
      expect(validateAvatar(dataUrl('image/png', 'AAAA!!!!'))).toEqual({
        ok: false,
        reason: 'bad-payload',
      });
    });

    it('rejects a payload whose length is not a multiple of four', () => {
      expect(validateAvatar(dataUrl('image/png', 'AAAAA'))).toEqual({
        ok: false,
        reason: 'bad-payload',
      });
    });

    it('accepts a line-wrapped payload (whitespace stripped)', () => {
      const payload = zeroB64(100).replace(/(.{10})(?=.)/g, '$1\n');
      expect(validateAvatar(dataUrl('image/png', payload)).ok).toBe(true);
    });
  });

  describe('size limit (R6: ≤16 KB decoded)', () => {
    it('accepts a payload decoding to exactly 16 KB', () => {
      expect(validateAvatar(dataUrl('image/png', zeroB64(MAX_AVATAR_BYTES))).ok).toBe(
        true,
      );
    });

    it('rejects a payload decoding to 16 KB + 1', () => {
      expect(validateAvatar(dataUrl('image/png', zeroB64(MAX_AVATAR_BYTES + 1)))).toEqual({
        ok: false,
        reason: 'too-large',
      });
    });

    it('rejects an absurdly large string without materialising a Buffer', () => {
      const huge = 'A'.repeat(1_000_000);
      expect(huge.length % 4).toBe(0);
      expect(validateAvatar(dataUrl('image/png', huge))).toEqual({
        ok: false,
        reason: 'too-large',
      });
    });
  });
});

describe('initialsFromName', () => {
  it('takes the first letter of a single word', () => {
    expect(initialsFromName('Alice')).toBe('A');
  });

  it('takes up to two initials', () => {
    expect(initialsFromName('Alice Wonderland')).toBe('AW');
  });

  it('is case-insensitive on input, uppercase on output', () => {
    expect(initialsFromName('alice wonderland')).toBe('AW');
  });

  it('ignores extra words', () => {
    expect(initialsFromName('A B C D')).toBe('AB');
  });

  it('handles leading/trailing and repeated whitespace', () => {
    expect(initialsFromName('  Bob   Marley  ')).toBe('BM');
  });

  it('returns empty string for blank input', () => {
    expect(initialsFromName('')).toBe('');
    expect(initialsFromName('   ')).toBe('');
  });

  it('returns empty string for non-string input', () => {
    expect(initialsFromName(null)).toBe('');
    expect(initialsFromName(42)).toBe('');
  });

  it('handles astral-plane first characters without splitting surrogates', () => {
    expect(initialsFromName('🎨 Master')).toBe('🎨M');
  });
});
