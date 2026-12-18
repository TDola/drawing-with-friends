import { describe, expect, it } from '@jest/globals';
import type { Player, RoomState } from '../../shared/src/protocol.ts';
import { applyLobbyEvent, isRoomState, useRoomState } from '../src/composables/useRoomState.ts';
import type { GameSocket } from '../src/composables/useSocket.ts';

// ---------------------------------------------------------------------------
// Fakes
// ---------------------------------------------------------------------------

function player(
  overrides: Partial<Player> & { socketId: string } = { socketId: 's1' },
): Player {
  return {
    name: 'Alice',
    avatar: null,
    isHost: false,
    joinedAt: 1,
    ...overrides,
  };
}

function room(code: string, players: Player[]): RoomState {
  return { code, players, board: [], game: null };
}

/** Minimal socket with on/off + an `emit` for tests; tracks registration. */
class FakeSocket {
  private listeners = new Map<string, Array<(payload: unknown) => void>>();

  on(event: string, fn: (payload: unknown) => void): this {
    const list = this.listeners.get(event) ?? [];
    list.push(fn);
    this.listeners.set(event, list);
    return this;
  }

  off(event: string, fn: (payload: unknown) => void): this {
    const list = this.listeners.get(event) ?? [];
    const at = list.indexOf(fn);
    if (at >= 0) list.splice(at, 1);
    this.listeners.set(event, list);
    return this;
  }

  count(event: string): number {
    return this.listeners.get(event)?.length ?? 0;
  }

  total(): number {
    let n = 0;
    for (const list of this.listeners.values()) n += list.length;
    return n;
  }

  emit(event: string, payload: unknown): void {
    const list = [...(this.listeners.get(event) ?? [])];
    for (const fn of list) fn(payload);
  }
}

/** The composable only uses on/off for the four lobby events, so a structural
 * cast is all that's needed to wire the fake in. */
function asGame(socket: FakeSocket): GameSocket {
  return socket as unknown as GameSocket;
}

// ---------------------------------------------------------------------------
// isRoomState
// ---------------------------------------------------------------------------

describe('isRoomState', () => {
  it('accepts a well-formed snapshot', () => {
    expect(isRoomState(room('K7TP', [player()]))).toBe(true);
  });

  it('rejects malformed snapshots', () => {
    expect(isRoomState(null)).toBe(false);
    expect(isRoomState({ code: 'X' })).toBe(false);
    expect(isRoomState({ code: 3, players: [] })).toBe(false);
    expect(isRoomState({ code: 'X', players: [{}] })).toBe(false);
    expect(isRoomState({ code: 'X', players: [], board: 'nope' })).toBe(false);
    expect(isRoomState({ code: 'X', players: [], board: 3 })).toBe(false);
  });

  it('accepts a snapshot with an empty board list (R12)', () => {
    expect(isRoomState({ code: 'X', players: [], board: [], game: null })).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// applyLobbyEvent — the pure reducer
// ---------------------------------------------------------------------------

describe('applyLobbyEvent', () => {
  it('room:state replaces the snapshot wholesale (authoritative, R7)', () => {
    const before = room('AAAA', [player({ socketId: 'a' })]);
    const after = room('BBBB', [player({ socketId: 'b', isHost: true })]);
    expect(applyLobbyEvent(before, 'room:state', after)).toBe(after);
  });

  it('room:state with a malformed payload keeps the old state', () => {
    const before = room('AAAA', [player({ socketId: 'a' })]);
    expect(applyLobbyEvent(before, 'room:state', { nope: 1 })).toBe(before);
    expect(applyLobbyEvent(before, 'room:state', null)).toBe(before);
    expect(applyLobbyEvent(null, 'room:state', { code: 'X', players: [player()], board: [], game: null })).not.toBeNull();
  });

  it('player:joined adds a seat and restores join order', () => {
    const base = room('K7TP', [player({ socketId: 'a', joinedAt: 100 })]);
    const after = applyLobbyEvent(base, 'player:joined', player({ socketId: 'b', joinedAt: 50 }));
    expect(after?.players.map((p) => p.socketId)).toEqual(['b', 'a']);
  });

  it('player:joined dedups by socket id (re-emit is a no-op)', () => {
    const base = room('K7TP', [player({ socketId: 'a' })]);
    expect(applyLobbyEvent(base, 'player:joined', player({ socketId: 'a' }))).toBe(base);
  });

  it('player:left removes only the named seat', () => {
    const base = room('K7TP', [
      player({ socketId: 'a' }),
      player({ socketId: 'b' }),
    ]);
    expect(applyLobbyEvent(base, 'player:left', 'b')?.players.map((p) => p.socketId)).toEqual(['a']);
    // Unknown id → no-op
    expect(applyLobbyEvent(base, 'player:left', 'ghost')).toBe(base);
    expect(applyLobbyEvent(base, 'player:left', 42)).toBe(base);
  });

  it('avatar:updated replaces the seat (identity preserved)', () => {
    const base = room('K7TP', [
      player({ socketId: 'a' }),
      player({ socketId: 'b' }),
    ]);
    const updated = player({ socketId: 'b', avatar: 'data:image/png;base64,QQ==', name: 'Bee' });
    const after = applyLobbyEvent(base, 'avatar:updated', updated);
    expect(after?.players.find((p) => p.socketId === 'b')).toBe(updated);
    // Unknown seat → no-op
    expect(applyLobbyEvent(base, 'avatar:updated', player({ socketId: 'ghost' }))).toBe(base);
    expect(applyLobbyEvent(base, 'avatar:updated', { bad: 1 })).toBe(base);
  });

  it('unknown events never change the state', () => {
    const base = room('K7TP', [player()]);
    expect(applyLobbyEvent(base, 'turn:started', { anything: 1 })).toBe(base);
    expect(applyLobbyEvent(base, '', null)).toBe(base);
  });

  it('every event is safe on a null state', () => {
    expect(applyLobbyEvent(null, 'player:joined', player())).toBeNull();
    expect(applyLobbyEvent(null, 'player:left', 'a')).toBeNull();
    expect(applyLobbyEvent(null, 'avatar:updated', player())).toBeNull();
    expect(applyLobbyEvent(null, 'room:state', { junk: true })).toBeNull();
  });

  it('never throws on hostile payloads', () => {
    const base = room('K7TP', [player()]);
    for (const payload of [undefined, NaN, [], 'str', { players: 'no' }]) {
      for (const event of ['room:state', 'player:joined', 'player:left', 'avatar:updated']) {
        expect(() => applyLobbyEvent(base, event, payload)).not.toThrow();
      }
    }
  });
});

// ---------------------------------------------------------------------------
// useRoomState — reactive wrapper + socket wiring
// ---------------------------------------------------------------------------

describe('useRoomState', () => {
  it('holds an initial snapshot and clears it', () => {
    const initial = room('K7TP', [player()]);
    const roomState = useRoomState(initial);
    expect(roomState.state.value).toBe(initial);
    roomState.clear();
    expect(roomState.state.value).toBeNull();
    roomState.set(initial);
    expect(roomState.state.value).toBe(initial);
  });

  it('starts null by default', () => {
    expect(useRoomState().state.value).toBeNull();
  });

  it('applies live events through the socket listeners', () => {
    const roomState = useRoomState(null);
    const socket = new FakeSocket();
    roomState.attach(asGame(socket));

    expect(roomState.state.value).toBeNull();
    socket.emit('room:state', room('K7TP', [player({ socketId: 'a' })]));
    expect(roomState.state.value?.players.map((p) => p.socketId)).toEqual(['a']);

    socket.emit('player:joined', player({ socketId: 'b', joinedAt: 0 }));
    expect(roomState.state.value?.players.map((p) => p.socketId)).toEqual(['b', 'a']);

    socket.emit('avatar:updated', player({ socketId: 'a', avatar: 'data:image/png;base64,QQ==' }));
    expect(roomState.state.value?.players.find((p) => p.socketId === 'a')?.avatar)
      .toBe('data:image/png;base64,QQ==');

    socket.emit('player:left', 'b');
    expect(roomState.state.value?.players.map((p) => p.socketId)).toEqual(['a']);
  });

  it('ignores malformed live payloads and unknown events', () => {
    const roomState = useRoomState(room('K7TP', [player({ socketId: 'a' })]));
    const socket = new FakeSocket();
    roomState.attach(asGame(socket));
    const before = roomState.state.value;

    socket.emit('room:state', { junk: 1 });
    socket.emit('player:joined', 'not-a-player');
    socket.emit('player:left', 7);
    socket.emit('avatar:updated', {});
    socket.emit('mystery:event', null);

    expect(roomState.state.value).toBe(before);
  });

  it('detach() removes every listener', () => {
    const roomState = useRoomState(null);
    const socket = new FakeSocket();
    roomState.attach(asGame(socket));
    expect(socket.total()).toBe(4);

    roomState.detach();
    expect(socket.total()).toBe(0);

    // Events after detach must not mutate the state.
    socket.emit('room:state', room('ZZZZ', []));
    expect(roomState.state.value).toBeNull();
  });

  it('re-attach does not duplicate listeners (idempotent)', () => {
    const roomState = useRoomState(null);
    const socket = new FakeSocket();
    roomState.attach(asGame(socket));
    roomState.attach(asGame(socket));
    roomState.attach(asGame(socket));
    expect(socket.total()).toBe(4);

    roomState.detach();
    expect(socket.total()).toBe(0);
  });

  it('works across two sockets without cross-talk', () => {
    const roomState = useRoomState(null);
    const s1 = new FakeSocket();
    const s2 = new FakeSocket();
    roomState.attach(asGame(s1));
    s1.emit('room:state', room('K7TP', [player({ socketId: 'a' })]));

    roomState.attach(asGame(s2)); // detaches s1
    s1.emit('player:left', 'a'); // stale socket — must be ignored
    expect(roomState.state.value?.players.map((p) => p.socketId)).toEqual(['a']);

    s2.emit('player:left', 'a');
    expect(roomState.state.value?.players).toEqual([]);
  });
});
