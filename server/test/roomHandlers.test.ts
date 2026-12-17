// T07: socket.io-client integration tests for the room handlers (R1, R5, R7, R8).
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

const HOST_KEY = '23456789';
// 1×1 transparent PNG, well under the 16 KB avatar budget (R6).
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

/** Find the socket whose OWN seat has `name` (not just a room that contains a player with that name). */
function seatOf(name: string): TypedSocket {
  const socket = sockets.find((s) => {
    const room = app.store.roomOfSocket(idOf(s));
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
    app = createApp({ clientOrigin: 'http://localhost:5173', hostKey: HOST_KEY });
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

  it('create: code "" gets a random 4-char room; first seat in snapshot, no host', async () => {
    const alice = makeSocket();
    await open(alice);
    const res = await join(alice, { code: '', name: 'Alice' });
    expect(res).toMatchObject({ ok: true, hostKeyClaimed: false });
    if (!res.ok) {
      return;
    }
    expect(res.state.code).toMatch(/^[2-9A-HJ-NP-Z]{4}$/);
    expect(res.state.players).toHaveLength(1);
    expect(res.state.players[0]).toMatchObject({
      socketId: alice.id,
      name: 'Alice',
      avatar: null,
      isHost: false,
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
    expect(res).toMatchObject({ ok: true, hostKeyClaimed: false });
    if (!res.ok) {
      return;
    }
    expect(res.state.players).toHaveLength(2);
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

    // Carol never got a seat: claiming must say not-in-room.
    let claimDenied: string | undefined;
    carol.once('host:claim:denied', (reason: string) => {
      claimDenied = reason;
    });
    carol.emit('host:claim', { hostKey: HOST_KEY });
    await settle();
    expect(claimDenied).toBe('not-in-room');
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

  it('join with the correct host key claims the seat: hostKeyClaimed + host:claimed + room:state', async () => {
    const henry = makeSocket();
    await open(henry);
    const created = await join(henry, { code: '', name: 'Henry' });
    if (!created.ok) {
      throw new Error('expected room creation');
    }
    ROOM_D = created.state.code;

    let claimed: Player | undefined;
    let snapshot: RoomState | undefined;
    henry.once('host:claimed', (p) => {
      claimed = p;
    });
    henry.once('room:state', (s) => {
      snapshot = s;
    });

    const ivy = makeSocket();
    await open(ivy);
    const res = await join(ivy, { code: ROOM_D, name: 'Ivy', hostKey: HOST_KEY });
    expect(res).toMatchObject({ ok: true, hostKeyClaimed: true });
    if (!res.ok) {
      return;
    }
    expect(res.state.players.find((p) => p.socketId === ivy.id)?.isHost).toBe(true);
    expect(claimed).toMatchObject({ socketId: ivy.id, isHost: true });
    expect(snapshot?.players.find((p) => p.socketId === ivy.id)?.isHost).toBe(true);
  });

  it('join with a WRONG host key: still seated, hostKeyClaimed false, visible notice', async () => {
    const jake = makeSocket();
    await open(jake);
    let notice: string | undefined;
    jake.once('host:claim:denied', (reason: string) => {
      notice = reason;
    });
    const res = await join(jake, { code: ROOM_D, name: 'Jake', hostKey: '99999999' });
    expect(res).toMatchObject({ ok: true, hostKeyClaimed: false });
    if (res.ok) {
      expect(res.state.players.find((p) => p.socketId === jake.id)?.isHost).toBe(false);
    }
    expect(notice).toBe('wrong-key');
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

  it('host:claim: wrong key → wrong-key; non-member → not-in-room; missing payload → wrong-key', async () => {
    const nate = makeSocket();
    await open(nate);
    let nateDenied: string | undefined;
    nate.once('host:claim:denied', (reason: string) => {
      nateDenied = reason;
    });
    nate.emit('host:claim', { hostKey: HOST_KEY });
    await settle();
    expect(nateDenied).toBe('not-in-room');

    const jake = seatOf('Jake');
    let denied: string | undefined;
    jake.once('host:claim:denied', (reason: string) => {
      denied = reason;
    });
    jake.emit('host:claim', { hostKey: '99999999' });
    await settle();
    expect(denied).toBe('wrong-key');

    const raw = jake as unknown as RawEmitSocket;
    let rawDenied: string | undefined;
    jake.once('host:claim:denied', (reason: string) => {
      rawDenied = reason;
    });
    raw.emit('host:claim');
    await settle();
    expect(rawDenied).toBe('wrong-key');
  });

  it('host:claim with correct key: claimed, displaced holder re-flagged, refresh re-claim is a no-op', async () => {
    const kim = seatOf('Kim');
    const ivy = seatOf('Ivy');

    let displacedView: RoomState | undefined;
    ivy.once('room:state', (s) => {
      displacedView = s;
    });
    kim.emit('host:claim', { hostKey: HOST_KEY });
    await settle();
    expect(displacedView).toBeDefined();
    if (displacedView !== undefined) {
      expect(displacedView.players.find((p) => p.socketId === kim.id)?.isHost).toBe(true);
      expect(displacedView.players.find((p) => p.socketId === ivy.id)?.isHost).toBe(false);
    }

    // Refresh/disconnect re-claim (R5): claiming again keeps the same holder.
    kim.emit('host:claim', { hostKey: HOST_KEY });
    await settle();
    expect(app.store.roomOfSocket(idOf(kim))?.hostHolderSocketId).toBe(kim.id);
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
