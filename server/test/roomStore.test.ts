import { describe, it, expect } from '@jest/globals';
import {
  RoomStore,
  NAME_MIN_LEN,
  NAME_MAX_LEN,
  type Room,
} from '../src/rooms/roomStore.ts';
import { CODE_ALPHABET } from '../src/util/codes.ts';

const CREATOR = 'creator-socket';

function createRoom(store: RoomStore, code?: string): Room {
  const result = store.createRoom({ hostSocketId: CREATOR, code });
  if (!result.ok) throw new Error(`createRoom failed: ${result.reason}`);
  return result.room;
}

function join(store: RoomStore, room: Room, name: string, socketId: string) {
  return store.joinRoom(room.code, name, socketId);
}

describe('RoomStore.createRoom', () => {
  it('creates a room with a 4-char unambiguous code', () => {
    const store = new RoomStore();
    const room = createRoom(store);
    expect(room.code).toHaveLength(4);
    for (const ch of room.code) {
      expect(CODE_ALPHABET).toContain(ch);
      expect('01IO'.includes(ch)).toBe(false);
    }
  });

  it('stamps the creator as host (R4)', () => {
    const room = createRoom(new RoomStore());
    expect(room.hostHolderSocketId).toBe(CREATOR);
  });

  it('starts empty (the creator is not seated by create)', () => {
    const room = createRoom(new RoomStore());
    expect(room.players).toEqual([]);
  });

  it('rejects a missing/empty creator socket id', () => {
    const store = new RoomStore();
    expect(store.createRoom({ hostSocketId: '' }).ok).toBe(false);
    expect(store.createRoom({ hostSocketId: 5 as unknown as string }).ok).toBe(false);
  });

  it('creates distinct rooms with distinct codes', () => {
    const store = new RoomStore();
    const a = createRoom(store);
    const b = createRoom(store);
    expect(a.code).not.toBe(b.code);
  });

  it('accepts a supplied valid code (case-insensitive)', () => {
    const store = new RoomStore();
    const room = createRoom(store, 'ab23');
    expect(room.code).toBe('AB23');
    expect(store.getRoom('ab23')).toBe(room);
    expect(store.getRoom('AB23')).toBe(room);
  });

  it('rejects bad codes: wrong length, ambiguous chars, non-string', () => {
    const store = new RoomStore();
    for (const bad of ['ABC', 'ABCDE1', 'AB0C', 'AB1C', 'ABOC', 'ABIC', 'AB-C', 1234, null]) {
      const result = store.createRoom({ hostSocketId: CREATOR, code: bad as unknown });
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.reason).toBe('bad-code');
    }
  });

  it('rejects a code that is already taken', () => {
    const store = new RoomStore();
    createRoom(store, 'AB23');
    const result = store.createRoom({ hostSocketId: CREATOR, code: 'ab23' });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toBe('code-taken');
  });
});

describe('RoomStore.joinRoom', () => {
  it('adds a seat in join order with empty avatar', () => {
    const store = new RoomStore();
    const room = createRoom(store);
    const first = join(store, room, 'alice', 's1');
    const second = join(store, room, 'bob', 's2');
    expect(first.ok).toBe(true);
    expect(second.ok).toBe(true);
    if (first.ok && second.ok) {
      expect(second.room.players.map((p) => p.socketId)).toEqual(['s1', 's2']);
      expect(second.room.players.map((p) => p.name)).toEqual(['alice', 'bob']);
      expect(second.room.players.every((p) => p.avatar === null)).toBe(true);
    }
  });

  it('is case-insensitive on the code', () => {
    const store = new RoomStore();
    const room = createRoom(store, 'AB23');
    expect(join(store, room, 'alice', 's1').ok).toBe(true);
    expect(store.roomOfSocket('s1')).toBe(room);
  });

  it('rejects unknown rooms', () => {
    const store = new RoomStore();
    expect(store.joinRoom('ZZ99', 'alice', 's1').ok).toBe(false);
  });

  it('has no seat cap: a 30-player department all fits (R3)', () => {
    const store = new RoomStore();
    const room = createRoom(store);
    for (let i = 1; i <= 30; i += 1) {
      expect(join(store, room, `player${i}`, `s${i}`).ok).toBe(true);
    }
    expect(room.players).toHaveLength(30);
    // …and a late 31st seat (mid-game joiner) is accepted too.
    expect(join(store, room, 'player31', 's31').ok).toBe(true);
    expect(room.players).toHaveLength(31);
  });

  it('makes re-joining the same room idempotent (no dup seat)', () => {
    const store = new RoomStore();
    const room = createRoom(store);
    expect(join(store, room, 'alice', 's1').ok).toBe(true);
    const again = join(store, room, 'alice2', 's1');
    expect(again.ok).toBe(true);
    if (again.ok) {
      expect(again.room.players).toHaveLength(1);
      expect(again.room.players.at(0)?.name).toBe('alice');
    }
  });

  it('enforces one seat per socket across rooms', () => {
    const store = new RoomStore();
    const a = createRoom(store);
    const b = createRoom(store);
    expect(join(store, a, 'alice', 's1').ok).toBe(true);
    const cross = join(store, b, 'alice', 's1');
    expect(cross.ok).toBe(false);
    if (!cross.ok) expect(cross.reason).toBe('already-in-room');
    expect(b.players).toHaveLength(0);
  });

  it('rejects bad names (short, long, non-string)', () => {
    const store = new RoomStore();
    const room = createRoom(store);
    const expectBadName = (name: unknown) => {
      const result = store.joinRoom(room.code, name as string, 's1');
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.reason).toBe('bad-name');
    };
    expectBadName('ab');
    expectBadName('x'.repeat(NAME_MIN_LEN - 1));
    expectBadName('x'.repeat(NAME_MAX_LEN + 1));
    expectBadName(42);
    expect(room.players).toHaveLength(0);
  });

  it('accepts names at the length bounds', () => {
    const store = new RoomStore();
    const room = createRoom(store);
    expect(join(store, room, 'x'.repeat(NAME_MIN_LEN), 's1').ok).toBe(true);
    expect(join(store, room, 'y'.repeat(NAME_MAX_LEN), 's2').ok).toBe(true);
  });

  it('rejects empty/non-string socket ids', () => {
    const store = new RoomStore();
    const room = createRoom(store);
    expect(store.joinRoom(room.code, 'alice', '').ok).toBe(false);
    expect(store.joinRoom(room.code, 'alice', 5 as unknown as string).ok).toBe(false);
  });
});

describe('RoomStore presence', () => {
  it('roomOfSocket finds the member room, undefined otherwise', () => {
    const store = new RoomStore();
    const room = createRoom(store);
    join(store, room, 'alice', 's1');
    expect(store.roomOfSocket('s1')).toBe(room);
    expect(store.roomOfSocket('nobody')).toBeUndefined();
  });

  it('getRoom is undefined for unknown codes', () => {
    const store = new RoomStore();
    expect(store.getRoom('NOPE')).toBeUndefined();
  });
});

describe('RoomStore.leaveRoom', () => {
  it('removes one seat and keeps the room', () => {
    const store = new RoomStore();
    const room = createRoom(store);
    join(store, room, 'alice', 's1');
    join(store, room, 'bob', 's2');

    const result = store.leaveRoom('s1');
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.roomClosed).toBe(false);
      expect(result.left?.players.map((p) => p.socketId)).toEqual(['s2']);
      expect(store.getRoom(room.code)).toBe(room);
      expect(store.roomOfSocket('s1')).toBeUndefined();
    }
  });

  it('closes the room when the last player leaves', () => {
    const store = new RoomStore();
    const room = createRoom(store);
    join(store, room, 'alice', 's1');

    const result = store.leaveRoom('s1');
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.roomClosed).toBe(true);
      expect(store.getRoom(room.code)).toBeUndefined();
    }
    // Leaving again is a clean no-op rejection.
    expect(store.leaveRoom('s1').ok).toBe(false);
  });

  it('rejects sockets that never joined', () => {
    const store = new RoomStore();
    createRoom(store);
    expect(store.leaveRoom('ghost').ok).toBe(false);
  });

  it('passes the host seat to the oldest remaining member when the holder leaves (R5)', () => {
    const store = new RoomStore();
    const room = createRoom(store);
    join(store, room, 'alice', 's1');
    join(store, room, 'bob', 's2');
    room.hostHolderSocketId = 's1';

    store.leaveRoom('s1');
    expect(room.hostHolderSocketId).toBe('s2');
  });

  it('clears the host seat when the holder is the last player', () => {
    const store = new RoomStore();
    const room = createRoom(store);
    join(store, room, 'alice', 's1');
    room.hostHolderSocketId = 's1';

    store.leaveRoom('s1');
    expect(room.hostHolderSocketId).toBeNull();
  });

  it('keeps the host seat when a non-holder leaves', () => {
    const store = new RoomStore();
    const room = createRoom(store);
    join(store, room, 'alice', 's1');
    join(store, room, 'bob', 's2');
    room.hostHolderSocketId = 's2';

    store.leaveRoom('s1');
    expect(room.hostHolderSocketId).toBe('s2');
  });
});

describe('RoomStore.setAvatar', () => {
  it('stores an avatar for a seated socket', () => {
    const store = new RoomStore();
    const room = createRoom(store);
    join(store, room, 'alice', 's1');

    const result = store.setAvatar('s1', 'data:image/png;base64,AAAA');
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.room.players.at(0)?.avatar).toBe('data:image/png;base64,AAAA');
    }
  });

  it('clears the avatar with null', () => {
    const store = new RoomStore();
    const room = createRoom(store);
    join(store, room, 'alice', 's1');
    store.setAvatar('s1', 'data:image/png;base64,AAAA');

    const result = store.setAvatar('s1', null);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.room.players.at(0)?.avatar).toBeNull();
    }
  });

  it('rejects sockets that are not in a room', () => {
    const store = new RoomStore();
    createRoom(store);
    expect(store.setAvatar('ghost', 'data:image/png;base64,AAAA').ok).toBe(false);
  });
});
