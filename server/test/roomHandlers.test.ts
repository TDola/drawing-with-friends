// T07: socket.io-client integration tests for the room handlers (R1, R4, R5, R7, R8).
// Server listens on port 0; every socket is closed in afterAll.
import type { AddressInfo } from 'node:net';
import { io as connect, type Socket } from 'socket.io-client';
import { afterAll, beforeAll, describe, expect, it } from '@jest/globals';
import type {
  ClientToServerEvents,
  Player,
  RoomJoinPayload,
  RoomJoinResult,
  RoomState,
  ServerToClientEvents,
} from '../../shared/src/protocol.ts';
import { createApp, type App } from '../src/app.ts';

const PNG_1X1 =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';

type TypedSocket = Socket<ServerToClientEvents, ClientToServerEvents>;
/** Untyped emit surface for hostile/malformed-payload tests. */
type RawEmitSocket = { emit(event: string, ...args: unknown[]): void };

let app: App;
let url: string;
const sockets: TypedSocket[] = [];
// Codes of rooms created during the suite (set by the tests, in order).
let ROOM_AB = '';
let ROOM_B = '';
let ROOM_30 = '';
let ROOM_D = '';
let ROOM_SOLO = '';

/** Client-side `Socket.id` is typed `string | undefined`; connected sockets always have one. */
function idOf(socket: TypedSocket): string {
  if (socket.id === undefined) {
    throw new Error('socket has no id (not connected?)');
  }
  return socket.id;
}

function makeSocket(): TypedSocket {
  const socket = connect(url, {
    transports: ['websocket'],
    forceNew: true, // a fresh socketId per socket (same-origin otherwise reuses)
  }) as TypedSocket;
  sockets.push(socket);
  return socket;
}

/** `sockets[i]` under `noUncheckedIndexedAccess`, with a hard failure instead of `undefined`. */
function socketAt(index: number): TypedSocket {
  const socket = sockets[index];
  if (socket === undefined) {
    throw new Error(`socket #${index} was not created`);
  }
  return socket;
}

async function open(socket: TypedSocket): Promise<void> {
  if (socket.connected) {
    return;
  }
  await new Promise<void>((resolve) => socket.once('connect', () => resolve()));
}

/** `payload` may be intentionally malformed in hostile-input tests. */
async function join(socket: TypedSocket, payload: unknown): Promise<RoomJoinResult> {
  return await socket.emitWithAck('room:join', payload as RoomJoinPayload);
}

/** Find the socket whose OWN seat has `name` (disconnected sockets are skipped). */
function seatOf(name: string): TypedSocket {
  const socket = sockets.find((s) => {
    if (s.id === undefined) {
      return false;
    }
    const room = app.store.roomOfSocket(s.id);
    return room !== undefined && room.players.some((p) => p.name === name && p.socketId === s.id);
  });
  if (socket === undefined) {
    throw new Error(`no socket with seat name ${name}`);
  }
  return socket;
}

/** Wait ~100 ms so "event that should NOT arrive" checks are meaningful. */
async function settle(ms = 100): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

describe('room handlers (T07)', () => {
  beforeAll(async () => {
    app = createApp({ clientOrigin: 'http://localhost:5173' });
    await new Promise<void>((resolve) => app.http.listen(0, resolve));
    url = `http://127.0.0.1:${(app.http.address() as AddressInfo).port}`;
  });

  afterAll(async () => {
    for (const socket of sockets) {
      socket.removeAllListeners();
      socket.close();
    }
    await app.io.close();
  });

  it('create: code "" gets a random 4-char room; creator is the host (R4)', async () => {
    const alice = makeSocket();
    await open(alice);
    const res = await join(alice, { code: '', name: 'Alice' });
    expect(res).toMatchObject({ ok: true });
    if (!res.ok) {
      return;
    }
    expect(res.state.code).toMatch(/^[2-9A-HJ-NP-Z]{4}$/);
    expect(res.state.players).toHaveLength(1);
    expect(res.state.players[0]).toMatchObject({
      socketId: alice.id,
      name: 'Alice',
      avatar: null,
      isHost: true,
    });
    ROOM_AB = res.state.code;
  });

  it('join: player:joined + room:state broadcast to existing members (case-insensitive code)', async () => {
    const alice = socketAt(0);
    let joinedPlayer: Player | undefined;
    let snapshot: RoomState | undefined;
    alice.once('player:joined', (p) => {
      joinedPlayer = p;
    });
    alice.once('room:state', (s) => {
      snapshot = s;
    });

    const bob = makeSocket();
    await open(bob);
    const res = await join(bob, { code: ROOM_AB.toLowerCase(), name: 'Bob' });
    expect(res).toMatchObject({ ok: true });
    if (!res.ok) {
      return;
    }
    expect(res.state.players).toHaveLength(2);
    // Joining an existing room never grants the host seat (R4).
    expect(res.state.players.find((p) => p.socketId === bob.id)?.isHost).toBe(false);
    expect(joinedPlayer).toMatchObject({ socketId: bob.id, name: 'Bob' });
    expect(snapshot?.players).toHaveLength(2);
  });

  it('re-joining the same room is idempotent: no duplicate seat, no player:joined', async () => {
    const alice = socketAt(0);
    const bob = socketAt(1);
    let joinedAgain = false;
    const listener = () => {
      joinedAgain = true;
    };
    bob.once('player:joined', listener);

    const res = await join(alice, { code: ROOM_AB, name: 'Alice' });
    expect(res).toMatchObject({ ok: true });
    if (res.ok) {
      expect(res.state.players).toHaveLength(2);
    }
    await settle();
    expect(joinedAgain).toBe(false);
    bob.off('player:joined', listener);
  });

  it('bad name is denied (short, long, missing) without seating the socket', async () => {
    const carol = makeSocket();
    await open(carol);
    let deniedReason: string | undefined;
    carol.once('room:join:denied', (reason: string) => {
      deniedReason = reason;
    });

    expect(await join(carol, { code: ROOM_AB, name: 'Al' })).toEqual({
      ok: false,
      reason: 'bad-name',
    });
    expect(deniedReason).toBe('bad-name');
    expect(await join(carol, { code: ROOM_AB, name: 'x'.repeat(25) })).toEqual({
      ok: false,
      reason: 'bad-name',
    });
    expect(await join(carol, { code: ROOM_AB })).toEqual({ ok: false, reason: 'bad-name' });

    // Carol never got a seat.
    expect(app.store.roomOfSocket(idOf(carol))).toBeUndefined();
  });

  it('bad code formats are denied (short, forbidden char, long, missing, non-string)', async () => {
    const dave = makeSocket();
    await open(dave);
    expect(await join(dave, { code: 'AB', name: 'Dave' })).toEqual({
      ok: false,
      reason: 'bad-code',
    });
    expect(await join(dave, { code: 'AB0C', name: 'Dave' })).toEqual({
      ok: false,
      reason: 'bad-code',
    });
    expect(await join(dave, { code: 'ABCDEFG', name: 'Dave' })).toEqual({
      ok: false,
      reason: 'bad-code',
    });
    expect(await join(dave, { name: 'Dave' })).toEqual({ ok: false, reason: 'bad-code' });
    expect(await join(dave, { code: 42, name: 'Dave' })).toEqual({
      ok: false,
      reason: 'bad-code',
    });
  });

  it('well-formed unknown code → room-not-found (a typo never creates a ghost room)', async () => {
    const eve = makeSocket();
    await open(eve);
    expect(await join(eve, { code: 'ZZZZZ', name: 'Eve' })).toEqual({
      ok: false,
      reason: 'room-not-found',
    });
  });

  it('already-in-room: a seated socket cannot join another room or create one', async () => {
    const frank = makeSocket();
    await open(frank);
    const roomB = await join(frank, { code: '', name: 'Frank' });
    if (!roomB.ok) {
      throw new Error('expected room creation');
    }
    ROOM_B = roomB.state.code;

    const bob = socketAt(1);
    expect(await join(bob, { code: ROOM_B, name: 'Bob' })).toEqual({
      ok: false,
      reason: 'already-in-room',
    });
    expect(await join(bob, { code: '', name: 'Bob' })).toEqual({
      ok: false,
      reason: 'already-in-room',
    });
    // Bob is still exactly where he was.
    const res = await join(bob, { code: ROOM_AB, name: 'Bob' });
    expect(res).toMatchObject({ ok: true });
    if (res.ok) {
      expect(res.state.players).toHaveLength(2);
    }
  });

  it('no seat cap: a 30-player room joins in full, every seat in the snapshot (R3)', async () => {
    const grace = makeSocket();
    await open(grace);
    const roomC = await join(grace, { code: '', name: 'Grace' });
    if (!roomC.ok) {
      throw new Error('expected room creation');
    }
    ROOM_30 = roomC.state.code;
    const extras: TypedSocket[] = [];
    for (let i = 0; i < 29; i += 1) {
      const extra = makeSocket();
      await open(extra);
      extras.push(extra);
      const res = await join(extra, { code: ROOM_30, name: `Player${i}`.slice(0, 24) });
      expect(res).toMatchObject({ ok: true });
    }
    // All 30 seats visible in every snapshot.
    for (const extra of extras) {
      const res = await join(extra, { code: ROOM_30, name: 'whoever' });
      if (res.ok) {
        expect(res.state.players).toHaveLength(30);
      }
    }
  });

  it('legacy hostKey in the payload is ignored: joiner is a guest, no claim events (R4)', async () => {
    const henry = makeSocket();
    await open(henry);
    const created = await join(henry, { code: '', name: 'Henry' });
    if (!created.ok) {
      throw new Error('expected room creation');
    }
    ROOM_D = created.state.code;
    expect(created.state.players.find((p) => p.socketId === henry.id)?.isHost).toBe(true);

    const ivy = makeSocket();
    await open(ivy);
    // `host:claim:denied` no longer exists in the protocol; listen raw to
    // prove the legacy field never triggers any claim notice.
    let claimDenied: string | undefined;
    (ivy as unknown as { on(event: string, listener: (reason: string) => void): void }).on(
      'host:claim:denied',
      (reason: string) => {
        claimDenied = reason;
      },
    );
    const res = await join(ivy, { code: ROOM_D, name: 'Ivy', hostKey: '23456789' });
    expect(res).toMatchObject({ ok: true });
    if (res.ok) {
      expect(res.state.players.find((p) => p.socketId === ivy.id)?.isHost).toBe(false);
      // Henry stays host.
      expect(res.state.players.find((p) => p.socketId === henry.id)?.isHost).toBe(true);
    }
    await settle();
    expect(claimDenied).toBeUndefined();
  });

  it('host handover: host disconnects → seat passes to oldest member, room:state broadcast (R5)', async () => {
    const sam = makeSocket();
    await open(sam);
    const created = await join(sam, { code: '', name: 'Samuel' });
    if (!created.ok) {
      throw new Error('expected room creation');
    }
    const roomCode = created.state.code;

    const tess = makeSocket();
    await open(tess);
    expect(await join(tess, { code: roomCode, name: 'Tess' })).toMatchObject({ ok: true });

    let snapshot: RoomState | undefined;
    tess.once('room:state', (s) => {
      snapshot = s;
    });
    sam.disconnect();
    await settle();
    expect(snapshot?.players.find((p) => p.socketId === tess.id)?.isHost).toBe(true);

    // Room survives with Tess as host, then closes when she leaves too.
    expect(app.store.getRoom(roomCode)).toBeDefined();
    tess.disconnect();
    await settle();
    expect(app.store.getRoom(roomCode)).toBeUndefined();
  });

  it('avatar at join: valid stored, invalid keeps the seat with no avatar', async () => {
    const kim = makeSocket();
    await open(kim);
    const withAvatar = await join(kim, { code: ROOM_D, name: 'Kim', avatar: PNG_1X1 });
    expect(withAvatar).toMatchObject({ ok: true });
    if (withAvatar.ok) {
      expect(withAvatar.state.players.find((p) => p.socketId === kim.id)?.avatar).toBe(PNG_1X1);
    }

    const liam = makeSocket();
    await open(liam);
    let denied: string | undefined;
    liam.once('avatar:set:denied', (reason: string) => {
      denied = reason;
    });
    const badAvatar = await join(liam, { code: ROOM_D, name: 'Liam', avatar: 'not-a-data-url' });
    expect(badAvatar).toMatchObject({ ok: true });
    if (badAvatar.ok) {
      expect(badAvatar.state.players.find((p) => p.socketId === liam.id)?.avatar).toBeNull();
    }
    expect(denied).toBe('invalid');

    const mae = makeSocket();
    await open(mae);
    const badMime = await join(mae, {
      code: ROOM_D,
      name: 'Mae',
      avatar: 'data:image/svg+xml;base64,AAAA',
    });
    expect(badMime).toMatchObject({ ok: true });
    if (badMime.ok) {
      expect(badMime.state.players.find((p) => p.socketId === mae.id)?.avatar).toBeNull();
    }
  });

  it('avatar:set: valid → avatar:updated broadcast; invalid → denied, old avatar kept', async () => {
    const henry = seatOf('Henry');
    const kim = seatOf('Kim');

    let updated: Player | undefined;
    kim.once('avatar:updated', (p) => {
      updated = p;
    });
    henry.emit('avatar:set', { avatar: PNG_1X1 });
    await settle();
    expect(updated).toMatchObject({ socketId: henry.id, avatar: PNG_1X1 });

    let denied: string | undefined;
    henry.once('avatar:set:denied', (reason: string) => {
      denied = reason;
    });
    henry.emit('avatar:set', { avatar: 'garbage' });
    await settle();
    expect(denied).toBe('invalid');
    // Old avatar survived the denied change (verified via the re-join snapshot).
    const res = await join(henry, { code: ROOM_D, name: 'Henry' });
    if (res.ok) {
      expect(res.state.players.find((p) => p.socketId === henry.id)?.avatar).toBe(PNG_1X1);
    }

    // Unseated socket: silently ignored, server fine.
    const nate = sockets.find((s) => app.store.roomOfSocket(idOf(s)) === undefined);
    expect(nate).toBeDefined();
    if (nate !== undefined) {
      nate.emit('avatar:set', { avatar: 'garbage' });
      await settle();
      expect(nate.connected).toBe(true);
    }
  });

  it('disconnect: player:left + room:state; a solo room closes and its code stops resolving', async () => {
    const alice = socketAt(0);
    const bob = socketAt(1);
    const aliceId = idOf(alice); // capture BEFORE disconnect (client clears id)
    let leftSocket: string | undefined;
    let snapshot: RoomState | undefined;
    bob.once('player:left', (id: string) => {
      leftSocket = id;
    });
    bob.once('room:state', (s) => {
      snapshot = s;
    });
    alice.disconnect();
    await settle();
    expect(leftSocket).toBe(aliceId);
    expect(snapshot?.players.find((p) => p.socketId === aliceId)).toBeUndefined();

    // Solo room → closes on disconnect; its code no longer resolves.
    const oscar = makeSocket();
    await open(oscar);
    const solo = await join(oscar, { code: '', name: 'Oscar' });
    if (!solo.ok) {
      throw new Error('expected room creation');
    }
    ROOM_SOLO = solo.state.code;
    oscar.disconnect();
    await settle();
    expect(app.store.getRoom(ROOM_SOLO)).toBeUndefined();

    const peggy = makeSocket();
    await open(peggy);
    expect(await join(peggy, { code: ROOM_SOLO, name: 'Peggy' })).toEqual({
      ok: false,
      reason: 'room-not-found',
    });
  });

  it('malformed payloads (incl. no ack) never crash the server', async () => {
    const q = makeSocket();
    await open(q);
    const raw = q as unknown as RawEmitSocket;

    // No ack callback at all (hostile/legacy client): server must not throw.
    raw.emit('room:join', { code: '', name: 'Quinn' });
    await settle();
    expect(q.connected).toBe(true);

    // Every denial path with garbage payloads.
    raw.emit('room:join');
    raw.emit('room:join', null);
    raw.emit('room:join', 'a-string');
    raw.emit('room:join', 42);
    raw.emit('room:join', ['array']);
    raw.emit('room:join', { code: '', name: 123 });
    await settle();
    expect(q.connected).toBe(true);

    // Server still healthy: health check + a fresh join works.
    const health = await fetch(`${url}/api/health`);
    expect(health.status).toBe(200);

    const ryan = makeSocket();
    await open(ryan);
    const res = await join(ryan, { code: '', name: 'Ryan' });
    expect(res).toMatchObject({ ok: true });
  });
});
