// T35 — tests for client/src/composables/useReconnect.ts (R4, R5, R7).
//
// The pure state machine (`reduceReconnect`) is tested exhaustively, and the
// reactive wrapper is driven by a FAKE socket (the established client pattern)
// to cover the kill/respawn flow: disconnect → reconnecting → connect →
// re-join (ok / room-gone / denied), including the "room gone → home" and
// "stale re-join ack" cases. (Live kill/respawn against a real server is
// covered in the server project, where R7 re-join idempotency is tested.)
import { describe, expect, it, jest } from '@jest/globals';
import type { RoomJoinResult, RoomState } from '../../shared/src/protocol.ts';
import type { GameSocket } from '../src/composables/useSocket.ts';
import {
  classifyRejoin,
  createReconnectState,
  reduceReconnect,
  storedJoinIsUsable,
  useReconnect,
} from '../src/composables/useReconnect.ts';
import type { ReconnectEvent, ReconnectState } from '../src/composables/useReconnect.ts';

// ---------------------------------------------------------------------------
// reduceReconnect (pure state machine)
// ---------------------------------------------------------------------------

const steady = (): ReconnectState => createReconnectState();

function apply(state: ReconnectState, events: ReconnectEvent[]): ReconnectState {
  return events.reduce((s, e) => reduceReconnect(s, e), state);
}

describe('reduceReconnect (R7 state machine)', () => {
  it('steady + socket-lost(in-room) → reconnecting, attempts=1', () => {
    const s = reduceReconnect(steady(), { type: 'socket-lost', inRoom: true });
    expect(s.phase).toBe('reconnecting');
    expect(s.attempts).toBe(1);
  });

  it('steady + socket-lost(out-of-room) is a no-op (nothing to reconnect)', () => {
    const s0 = steady();
    expect(reduceReconnect(s0, { type: 'socket-lost', inRoom: false })).toBe(s0);
  });

  it('full kill/respawn happy path → rejoined', () => {
    const s = apply(steady(), [
      { type: 'socket-lost', inRoom: true },
      { type: 'socket-restored' },
      { type: 'rejoin-ok' },
    ]);
    expect(s.phase).toBe('rejoined');
  });

  it('room gone → room-gone', () => {
    const s = apply(steady(), [
      { type: 'socket-lost', inRoom: true },
      { type: 'socket-restored' },
      { type: 'rejoin-room-gone' },
    ]);
    expect(s.phase).toBe('room-gone');
  });

  it('re-join denied (other reason) → denied', () => {
    const s = apply(steady(), [
      { type: 'socket-lost', inRoom: true },
      { type: 'socket-restored' },
      { type: 'rejoin-denied' },
    ]);
    expect(s.phase).toBe('denied');
  });

  it('re-join results are no-ops unless we are actually reconnecting (stale)', () => {
    const s0 = steady();
    expect(reduceReconnect(s0, { type: 'rejoin-ok' })).toBe(s0);
    expect(reduceReconnect(s0, { type: 'rejoin-room-gone' })).toBe(s0);
    expect(reduceReconnect(s0, { type: 'rejoin-denied' })).toBe(s0);
    // socket-restored outside reconnecting is also a no-op
    expect(reduceReconnect(s0, { type: 'socket-restored' })).toBe(s0);
  });

  it('abort leaves any in-flight phase; reset always returns to steady', () => {
    const mid = apply(steady(), [{ type: 'socket-lost', inRoom: true }, { type: 'socket-restored' }]);
    expect(reduceReconnect(mid, { type: 'abort' }).phase).toBe('aborted');
    expect(reduceReconnect(mid, { type: 'reset' }).phase).toBe('steady');
    expect(reduceReconnect(steady(), { type: 'reset' }).phase).toBe('steady');
  });

  it('never throws on unknown events', () => {
    const s0 = steady();
    expect(reduceReconnect(s0, { type: 'nope' } as unknown as ReconnectEvent)).toBe(s0);
  });
});

describe('storedJoinIsUsable (R7: needs code AND name)', () => {
  it('requires a non-empty code and name', () => {
    expect(storedJoinIsUsable({ code: 'AB12', name: 'Ann' })).toBe(true);
    expect(storedJoinIsUsable({ code: '', name: 'Ann' })).toBe(false);
    expect(storedJoinIsUsable({ code: 'AB12', name: '' })).toBe(false);
    expect(storedJoinIsUsable({ code: '  ', name: 'Ann' })).toBe(false);
    expect(storedJoinIsUsable(null)).toBe(false);
    expect(storedJoinIsUsable(undefined)).toBe(false);
  });
});

describe('classifyRejoin (R7 ack routing)', () => {
  it('ok → resume', () => {
    const ok = { ok: true, state: {} as RoomState };
    expect(classifyRejoin(ok)).toEqual({ event: { type: 'rejoin-ok' }, action: 'resume' });
  });
  it('room-not-found → home', () => {
    expect(classifyRejoin({ ok: false, reason: 'room-not-found' })).toEqual({
      event: { type: 'rejoin-room-gone' },
      action: 'home',
    });
  });
  it('other denials → home (denied)', () => {
    expect(classifyRejoin({ ok: false, reason: 'bad-name' }).event.type).toBe('rejoin-denied');
    expect(classifyRejoin({ ok: false, reason: 'already-in-room' }).action).toBe('home');
  });
  it('defensive on junk', () => {
    expect(classifyRejoin(null).event.type).toBe('rejoin-denied');
    expect(classifyRejoin('nope').action).toBe('home');
  });
});

// ---------------------------------------------------------------------------
// Fake socket + reactive wrapper
// ---------------------------------------------------------------------------

type Handler = (payload?: unknown) => void;

class FakeSocket {
  connected = false;
  connectCalls = 0;
  private listeners = new Map<string, Handler[]>();
  // What the re-join ack resolves to (tests set this).
  rejoinAck: RoomJoinResult | null = { ok: true, state: {} as RoomState };
  rejoinCalls: Array<{ code: string; name: string }> = [];

  on(event: string, fn: Handler): this {
    const list = this.listeners.get(event) ?? [];
    list.push(fn);
    this.listeners.set(event, list);
    return this;
  }
  // The retry loop calls `socket.connect()`; the test simulates the wire
  // actually coming back via `fireConnect()`, so this is a no-op marker.
  connect(): void {
    this.connectCalls += 1;
  }
  disconnect(): void {
    this.connected = false;
  }
  off(event: string, fn: Handler): this {
    const list = (this.listeners.get(event) ?? []).filter((f) => f !== fn);
    this.listeners.set(event, list);
    return this;
  }
  emitWithAck(event: string, payload?: unknown): Promise<RoomJoinResult> {
    if (event === 'room:join') {
      const p = (payload ?? {}) as { code?: string; name?: string };
      this.rejoinCalls.push({ code: p.code ?? '', name: p.name ?? '' });
      return Promise.resolve(this.rejoinAck as RoomJoinResult);
    }
    return Promise.reject(new Error('unexpected event ' + event));
  }
  // --- test controls ---
  listenersFor(event: string): Handler[] {
    return this.listeners.get(event) ?? [];
  }
  fireDisconnect(): void {
    this.connected = false;
    for (const fn of [...(this.listeners.get('disconnect') ?? [])]) fn();
  }
  fireConnect(): void {
    this.connected = true;
    for (const fn of [...(this.listeners.get('connect') ?? [])]) fn();
  }
  asGameSocket(): GameSocket {
    return this as unknown as GameSocket;
  }
}

interface Harness {
  rec: ReturnType<typeof useReconnect>;
  sock: FakeSocket;
  onRejoined: ReturnType<typeof jest.fn>;
  onHome: ReturnType<typeof jest.fn>;
  scheduled: Array<{ fn: () => void; ms: number }>;
  flush: () => void;
}

function harness(opts: { rejoinAck?: RoomJoinResult; inRoom?: boolean } = {}): Harness {
  const sock = new FakeSocket();
  sock.connected = true;
  sock.rejoinAck = opts.rejoinAck ?? ({ ok: true, state: {} as RoomState } as RoomJoinResult);
  const onRejoined = jest.fn();
  const onHome = jest.fn();
  const scheduled: Array<{ fn: () => void; ms: number }> = [];
  let timerSeq = 0;
  const rec = useReconnect({
    socket: sock.asGameSocket(),
    inRoom: () => opts.inRoom ?? true,
    stored: () => ({ code: 'AB12', name: 'Ann' }),
    onRejoined,
    onHome,
    schedule: (fn, ms) => {
      scheduled.push({ fn, ms });
      return timerSeq++;
    },
    cancel: () => undefined,
    retryDelayMs: 100,
  });
  rec.start();
  return {
    rec,
    sock,
    onRejoined,
    onHome,
    scheduled,
    flush: () => {
      const pending = [...scheduled];
      scheduled.length = 0;
      for (const p of pending) p.fn();
    },
  };
}

async function tick(): Promise<void> {
  // Let the re-join Promise settle.
  await new Promise((r) => setTimeout(r, 0));
}

describe('useReconnect (reactive wrapper, fake socket)', () => {
  it('kill/respawn happy path: re-joins with stored code+name and resumes', async () => {
    const h = harness({ inRoom: true });
    // Connection drops while in the room → reconnecting + a retry scheduled.
    h.sock.fireDisconnect();
    expect(h.rec.phase()).toBe('reconnecting');
    expect(h.scheduled.length).toBe(1);
    // Retry attempts to reconnect; the wire comes back.
    h.flush();
    h.sock.fireConnect();
    await tick();
    expect(h.rec.phase()).toBe('rejoined');
    expect(h.sock.rejoinCalls).toEqual([{ code: 'AB12', name: 'Ann' }]);
    expect(h.onRejoined).toHaveBeenCalledTimes(1);
    expect(h.onHome).not.toHaveBeenCalled();
    h.rec.stop();
  });

  it('room gone → onHome, no resume', async () => {
    const h = harness({
      inRoom: true,
      rejoinAck: { ok: false, reason: 'room-not-found' },
    });
    h.sock.fireDisconnect();
    h.flush();
    h.sock.fireConnect();
    await tick();
    expect(h.rec.phase()).toBe('room-gone');
    expect(h.onHome).toHaveBeenCalledTimes(1);
    expect(h.onRejoined).not.toHaveBeenCalled();
    h.rec.stop();
  });

  it('re-join denied (other) → onHome', async () => {
    const h = harness({ inRoom: true, rejoinAck: { ok: false, reason: 'bad-name' } });
    h.sock.fireDisconnect();
    h.flush();
    h.sock.fireConnect();
    await tick();
    expect(h.rec.phase()).toBe('denied');
    expect(h.onHome).toHaveBeenCalledTimes(1);
    h.rec.stop();
  });

  it('a drop OUTSIDE a room is ignored (no reconnect churn)', () => {
    const h = harness({ inRoom: false });
    h.sock.fireDisconnect();
    expect(h.rec.phase()).toBe('steady');
    expect(h.scheduled.length).toBe(0);
    h.rec.stop();
  });

  it('missing stored join → denied + onHome (cannot come back)', async () => {
    const sock = new FakeSocket();
    sock.connected = true;
    const onHome = jest.fn();
    const rec = useReconnect({
      socket: sock.asGameSocket(),
      inRoom: () => true,
      stored: () => null,
      onRejoined: jest.fn(),
      onHome,
      schedule: () => 0,
      cancel: () => undefined,
    });
    rec.start();
    sock.fireDisconnect();
    // in-room drop → reconnecting (a retry is scheduled); when the wire comes
    // back, the re-join is attempted, finds NO stored code+name → denied + home.
    sock.fireConnect();
    await tick();
    expect(rec.phase()).toBe('denied');
    expect(onHome).toHaveBeenCalled();
    rec.stop();
  });

  it('stop() unsubscribes and resets to steady', () => {
    const h = harness({ inRoom: true });
    h.sock.fireDisconnect();
    expect(h.rec.phase()).toBe('reconnecting');
    h.rec.stop();
    expect(h.rec.phase()).toBe('steady');
    // After stop, socket events no longer drive the machine.
    h.sock.fireConnect();
    h.sock.fireDisconnect();
    expect(h.rec.phase()).toBe('steady');
  });
});
