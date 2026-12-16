import { describe, expect, it } from '@jest/globals';
import { formatRoomCode } from '../src/composables/formatRoomCode.ts';

describe('formatRoomCode', () => {
  it('trims and upper-cases', () => {
    expect(formatRoomCode('  ab12 ')).toBe('AB12');
  });
});
