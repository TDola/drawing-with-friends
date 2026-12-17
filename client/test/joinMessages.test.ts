import { describe, expect, it } from '@jest/globals';
import { joinDeniedMessage } from '../src/lib/joinMessages.ts';
import type { RoomJoinDeniedReason } from '../../shared/src/protocol.ts';

describe('joinDeniedMessage (R8)', () => {
  const ALL_REASONS: readonly RoomJoinDeniedReason[] = [
    'bad-code',
    'room-not-found',
    'already-in-room',
    'bad-name',
  ];

  it('returns a non-empty message for every denial reason', () => {
    for (const reason of ALL_REASONS) {
      expect(joinDeniedMessage(reason).length).toBeGreaterThan(0);
    }
  });

  it('tells the user a bad code is malformed', () => {
    expect(joinDeniedMessage('bad-code')).toMatch(/4–6 characters/i);
  });

  it('tells the user the room does not exist', () => {
    expect(joinDeniedMessage('room-not-found')).toMatch(/no room/i);
  });

  it('tells the user they are already seated', () => {
    expect(joinDeniedMessage('already-in-room')).toMatch(/already joined/i);
  });

  it('tells the user the name bounds (3–24)', () => {
    expect(joinDeniedMessage('bad-name')).toMatch(/3–24 characters/);
  });

  it('messages are distinct per reason', () => {
    const messages = ALL_REASONS.map((reason) => joinDeniedMessage(reason));
    expect(new Set(messages).size).toBe(ALL_REASONS.length);
  });
});
