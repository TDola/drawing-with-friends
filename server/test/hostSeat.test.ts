import { describe, it, expect } from '@jest/globals';
import { transferHost, isHost } from '../src/rooms/hostSeat.ts';
import { RoomStore, type Room } from '../src/rooms/roomStore.ts';

const CREATOR = 'creator-socket';

function freshRoom(code: string, players: string[] = ['alice', 'bob']): Room {
  const store = new RoomStore();
  const created = store.createRoom({ hostSocketId: CREATOR, code });
  if (!created.ok) throw new Error('createRoom failed');
  for (const socketId of players) {
    store.joinRoom(code, 'alice', socketId);
  }
  return store.getRoom(code) as Room;
}

function seatIds(room: Room): string[] {
  return room.players.map((p) => p.socketId);
}

describe('transferHost', () => {
  it('passes the seat to the oldest remaining member when the holder leaves', () => {
    const room = freshRoom('ABCD', ['alice', 'bob', 'carol']);
    room.hostHolderSocketId = 'alice';
    // Simulate the leave: RoomStore removes the seat BEFORE transferring (R5).
    room.players = room.players.filter((p) => p.socketId !== 'alice');
    const next = transferHost(room, 'alice');
    expect(next).toBe('bob');
    expect(room.hostHolderSocketId).toBe('bob');
    expect(seatIds(room)).toEqual(['bob', 'carol']);
  });

  it('returns null and clears the seat when the room becomes empty', () => {
    const room = freshRoom('ABCD', ['alice']);
    room.players = [];
    room.hostHolderSocketId = 'alice';
    const next = transferHost(room, 'alice');
    expect(next).toBeNull();
    expect(room.hostHolderSocketId).toBeNull();
  });

  it('is a no-op (returns current holder) when the socket does not hold the seat', () => {
    const room = freshRoom('ABCD', ['alice', 'bob']);
    room.hostHolderSocketId = 'alice';
    expect(transferHost(room, 'bob')).toBe('alice');
    expect(room.hostHolderSocketId).toBe('alice');
  });

  it('is a no-op when the seat is unheld', () => {
    const room = freshRoom('ABCD', ['alice']);
    room.hostHolderSocketId = null;
    expect(transferHost(room, 'alice')).toBeNull();
    expect(room.hostHolderSocketId).toBeNull();
  });
});

describe('isHost', () => {
  it('is true only for the current holder', () => {
    const room = freshRoom('ABCD', ['alice', 'bob']);
    room.hostHolderSocketId = 'alice';
    expect(isHost(room, 'alice')).toBe(true);
    expect(isHost(room, 'bob')).toBe(false);
  });

  it('is false for everyone when the seat is unheld', () => {
    const room = freshRoom('ABCD', ['alice', 'bob']);
    room.hostHolderSocketId = null;
    expect(isHost(room, 'alice')).toBe(false);
    expect(isHost(room, 'bob')).toBe(false);
  });

  it('is false for non-string socketIds', () => {
    const room = freshRoom('ABCD', ['alice']);
    room.hostHolderSocketId = 'alice';
    expect(isHost(room, null)).toBe(false);
    expect(isHost(room, 5)).toBe(false);
  });
});

describe('integration with RoomStore (R4, R5)', () => {
  it('creator is host; leave passes the seat to the oldest remaining member', () => {
    const store = new RoomStore();
    const created = store.createRoom({ hostSocketId: 'alice', code: 'ABCD' });
    if (!created.ok) throw new Error('createRoom failed');
    const room = created.room;
    store.joinRoom('ABCD', 'alice', 'alice');
    store.joinRoom('ABCD', 'bob', 'bob');
    expect(isHost(room, 'alice')).toBe(true);
    expect(isHost(room, 'bob')).toBe(false);

    store.leaveRoom('alice');
    expect(isHost(room, 'alice')).toBe(false);
    expect(isHost(room, 'bob')).toBe(true);
  });

  it('seat ends up null when the last member leaves', () => {
    const store = new RoomStore();
    const created = store.createRoom({ hostSocketId: 'alice', code: 'EFGH' });
    if (!created.ok) throw new Error('createRoom failed');
    const room = created.room;
    store.joinRoom('EFGH', 'alice', 'alice');

    store.leaveRoom('alice');
    expect(room.hostHolderSocketId).toBeNull();
  });

  it('non-holder leaving does not move the seat', () => {
    const store = new RoomStore();
    const created = store.createRoom({ hostSocketId: 'bob', code: 'JKLM' });
    if (!created.ok) throw new Error('createRoom failed');
    const room = created.room;
    store.joinRoom('JKLM', 'alice', 'alice');
    store.joinRoom('JKLM', 'bob', 'bob');
    expect(isHost(room, 'bob')).toBe(true);

    store.leaveRoom('alice');
    expect(isHost(room, 'bob')).toBe(true);
  });
});
