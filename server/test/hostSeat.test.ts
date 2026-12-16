import { describe, it, expect } from '@jest/globals';
import { claimHost, releaseHost, isHost } from '../src/rooms/hostSeat.ts';
import { RoomStore, type Room } from '../src/rooms/roomStore.ts';

const HOST_KEY = 'AB23CD45EF';

function freshRoom(code: string, players: string[] = ['alice', 'bob']): Room {
  const store = new RoomStore();
  const created = store.createRoom({ hostKey: HOST_KEY, code });
  if (!created.ok) throw new Error('createRoom failed');
  for (const socketId of players) {
    store.joinRoom(code, 'alice', socketId);
  }
  return store.getRoom(code) as Room;
}

function seatNames(room: Room): string[] {
  return room.players.map((p) => p.socketId);
}

describe('claimHost', () => {
  it('claims the seat with the correct key', () => {
    const room = freshRoom('ABCD', ['alice']);
    const result = claimHost(room, 'alice', HOST_KEY);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.displaced).toBeNull();
      expect(room.hostHolderSocketId).toBe('alice');
    }
  });

  it('rejects a wrong key and leaves state unchanged', () => {
    const room = freshRoom('ABCD', ['alice']);
    room.hostHolderSocketId = 'bob';
    const result = claimHost(room, 'alice', 'WRONGKEY');
    expect(result).toEqual({ ok: false, reason: 'wrong-key' });
    expect(room.hostHolderSocketId).toBe('bob');
  });

  it('rejects non-string keys without touching state', () => {
    const room = freshRoom('ABCD', ['alice']);
    for (const bad of [42, null, undefined, ['AB23CD45EF'], { key: HOST_KEY }, true]) {
      const result = claimHost(room, 'alice', bad);
      expect(result).toEqual({ ok: false, reason: 'wrong-key' });
    }
    expect(room.hostHolderSocketId).toBeNull();
  });

  it('rejects keys of a different length', () => {
    const room = freshRoom('ABCD', ['alice']);
    expect(claimHost(room, 'alice', 'ABCD')).toEqual({ ok: false, reason: 'wrong-key' });
    expect(claimHost(room, 'alice', HOST_KEY + 'X')).toEqual({ ok: false, reason: 'wrong-key' });
    expect(room.hostHolderSocketId).toBeNull();
  });

  it('rejects a socket that has no seat in the room', () => {
    const room = freshRoom('ABCD', ['alice']);
    expect(claimHost(room, 'eve', HOST_KEY)).toEqual({ ok: false, reason: 'not-in-room' });
    expect(room.hostHolderSocketId).toBeNull();
  });

  it('rejects an empty or non-string socketId', () => {
    const room = freshRoom('ABCD', ['alice']);
    expect(claimHost(room, '', HOST_KEY)).toEqual({ ok: false, reason: 'not-in-room' });
    expect(claimHost(room, 7 as unknown as string, HOST_KEY)).toEqual({
      ok: false,
      reason: 'not-in-room',
    });
    expect(room.hostHolderSocketId).toBeNull();
  });

  it('displaces the current holder', () => {
    const room = freshRoom('ABCD', ['alice', 'bob']);
    room.hostHolderSocketId = 'alice';
    const result = claimHost(room, 'bob', HOST_KEY);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.displaced).toBe('alice');
      expect(room.hostHolderSocketId).toBe('bob');
      // Displaced player keeps their seat; only the host seat moved.
      expect(seatNames(room)).toEqual(['alice', 'bob']);
    }
  });

  it('re-claim by the same socket is allowed (refresh case)', () => {
    const room = freshRoom('ABCD', ['alice']);
    expect(claimHost(room, 'alice', HOST_KEY).ok).toBe(true);
    const again = claimHost(room, 'alice', HOST_KEY);
    expect(again.ok).toBe(true);
    if (again.ok) {
      expect(again.displaced).toBe('alice');
      expect(room.hostHolderSocketId).toBe('alice');
    }
  });

  it('never exposes the host key in the result', () => {
    const room = freshRoom('ABCD', ['alice']);
    const result = claimHost(room, 'alice', HOST_KEY);
    expect(JSON.stringify(result.ok ? { ok: true, displaced: result.displaced } : result)).not.toContain(HOST_KEY);
  });
});

describe('releaseHost', () => {
  it('frees the seat when the holder releases', () => {
    const room = freshRoom('ABCD', ['alice']);
    room.hostHolderSocketId = 'alice';
    expect(releaseHost(room, 'alice')).toBe(true);
    expect(room.hostHolderSocketId).toBeNull();
  });

  it('leaves state unchanged when the socket does not hold the seat', () => {
    const room = freshRoom('ABCD', ['alice', 'bob']);
    room.hostHolderSocketId = 'alice';
    expect(releaseHost(room, 'bob')).toBe(false);
    expect(room.hostHolderSocketId).toBe('alice');
  });

  it('is a no-op when the seat is unclaimed', () => {
    const room = freshRoom('ABCD', ['alice']);
    expect(releaseHost(room, 'alice')).toBe(false);
    expect(room.hostHolderSocketId).toBeNull();
  });

  it('ignores a non-string socketId', () => {
    const room = freshRoom('ABCD', ['alice']);
    room.hostHolderSocketId = 'alice';
    expect(releaseHost(room, 3 as unknown as string)).toBe(false);
    expect(room.hostHolderSocketId).toBe('alice');
  });
});

describe('isHost', () => {
  it('is true only for the current holder', () => {
    const room = freshRoom('ABCD', ['alice', 'bob']);
    room.hostHolderSocketId = 'alice';
    expect(isHost(room, 'alice')).toBe(true);
    expect(isHost(room, 'bob')).toBe(false);
  });

  it('is false for everyone when the seat is unclaimed', () => {
    const room = freshRoom('ABCD', ['alice', 'bob']);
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

describe('integration with RoomStore (release on leave)', () => {
  it('host seat frees when the holder leaves', () => {
    const store = new RoomStore();
    const created = store.createRoom({ hostKey: HOST_KEY, code: 'ABCD' });
    if (!created.ok) throw new Error('createRoom failed');
    const room = created.room;
    store.joinRoom('ABCD', 'alice', 'alice');
    store.joinRoom('ABCD', 'bob', 'bob');
    expect(claimHost(room, 'alice', HOST_KEY).ok).toBe(true);
    expect(isHost(room, 'alice')).toBe(true);

    store.leaveRoom('alice');
    expect(isHost(room, 'alice')).toBe(false);
    // Remaining members can re-claim.
    expect(claimHost(room, 'bob', HOST_KEY).ok).toBe(true);
    expect(isHost(room, 'bob')).toBe(true);
  });

  it('re-claim after a displaced holder reconnects', () => {
    const store = new RoomStore();
    const created = store.createRoom({ hostKey: HOST_KEY, code: 'EFGH' });
    if (!created.ok) throw new Error('createRoom failed');
    const room = created.room;
    store.joinRoom('EFGH', 'alice', 'alice');
    store.joinRoom('EFGH', 'bob', 'bob');
    claimHost(room, 'alice', HOST_KEY);
    const displaced = claimHost(room, 'bob', HOST_KEY);
    expect(displaced.ok).toBe(true);
    if (displaced.ok) {
      expect(displaced.displaced).toBe('alice');
    }
    // Alice's refresh-reclaim displaces bob again.
    expect(claimHost(room, 'alice', HOST_KEY).ok).toBe(true);
    expect(isHost(room, 'alice')).toBe(true);
    expect(isHost(room, 'bob')).toBe(false);
  });
});
