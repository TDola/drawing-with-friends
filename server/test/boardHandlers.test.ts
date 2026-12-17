// T16: socket.io-client integration tests for the board handlers (R9–R13, R15–R17).
// Two socket clients (host + guest); server listens on port 0; all sockets
// are closed in afterAll.
import type { AddressInfo } from 'node:net';
import { io as connect, type Socket } from 'socket.io-client';
import { afterAll, beforeAll, describe, expect, it } from '@jest/globals';
import type {
  BoardOverflowInfo,
  BoardPoint,
  BrushTool,
  ClientToServerEvents,
  FillOp,
  RoomState,
  ServerToClientEvents,
} from '../../shared/src/protocol.ts';
import { createApp, type App } from '../src/app.ts';

type TypedSocket = Socket<ServerToClientEvents, ClientToServerEvents>;
/** Untyped emit surface for hostile/malformed-payload tests. */
type RawEmitSocket = {
  emit(event: string, ...args: unknown[]): void;
  emitWithAck<T = unknown>(event: string, ...args: unknown[]): Promise<T>;
};
/** Untyped on/off surface for helpers that listen by event name. */
type ListenerSocket = {
  once(event: string, fn: (payload: unknown) => void): void;
  off(event: string, fn: (payload: unknown) => void): void;
};

let app: App;
let url: string;
const sockets: TypedSocket[] = [];
let ROOM = '';

function makeSocket(): TypedSocket {
  const socket = connect(url, {
    transports: ['websocket'],
    forceNew: true,
  }) as TypedSocket;
  sockets.push(socket);
  return socket;
}

/** `sockets[i]` under `noUncheckedIndexedAccess`, with a hard failure. */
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

/** Join (or re-join) with a well-formed payload; returns the snapshot. */
async function join(socket: TypedSocket, code: string, name: string): Promise<RoomState> {
  const res = await socket.emitWithAck('room:join', { code, name });
  expect(res).toMatchObject({ ok: true });
  if (!res.ok) {
    throw new Error(`join failed for ${name}`);
  }
  return res.state;
}

/** Wait for the NEXT event of `event` (resolves with the payload). */
function expectEvent<T>(socket: TypedSocket, event: string, ms = 1000): Promise<T> {
  const loose = socket as unknown as ListenerSocket;
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      loose.off(event, handler);
      reject(new Error(`timed out waiting for ${event}`));
    }, ms);
    const handler = (payload: unknown): void => {
      clearTimeout(timer);
      resolve(payload as T);
    };
    loose.once(event, handler);
  });
}

/** Settle window so "event that should NOT arrive" checks are meaningful. */
async function settle(ms = 120): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

/** True when `socket` received `event` within the settle window. */
async function seesEvent(socket: TypedSocket, event: string, settleMs = 120): Promise<boolean> {
  const loose = socket as unknown as ListenerSocket;
  let got = false;
  loose.once(event, () => {
    got = true;
  });
  await settle(settleMs);
  return got;
}

const COLOR = '#ff8800';
const SEED: BoardPoint = [0.5, 0.5];
const POINTS: BoardPoint[] = [
  [0.1, 0.1],
  [0.2, 0.2],
  [0.3, 0.3],
];

describe('board handlers (T16)', () => {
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

  it('seats a host + a guest in one room', async () => {
    const host = makeSocket();
    await open(host);
    const state = await join(host, '', 'Hosty');
    ROOM = state.code;
    expect(state.players[0]?.isHost).toBe(true);

    const guest = makeSocket();
    await open(guest);
    await join(guest, ROOM, 'Guesty');
  });

  it('live stroke: begin → point → end, both clients see the R10 events', async () => {
    const host = socketAt(0);
    const guest = socketAt(1);

    const beginSeen = expectEvent<{ id: string; color: string; width: number; tool: BrushTool }>(
      guest,
      'stroke:begin',
    );
    const begin = await host.emitWithAck('stroke:begin', {
      color: COLOR,
      width: 0.25,
      tool: 'pen',
      points: [POINTS[0] as BoardPoint],
    });
    expect(begin).toMatchObject({ ok: true });
    if (!begin.ok) return;
    const strokeId = begin.id;
    expect(strokeId).toMatch(/^[0-9a-f-]{8,}$/);

    const meta = await beginSeen;
    expect(meta).toEqual({ id: strokeId, color: COLOR, width: 0.25, tool: 'pen' });

    const pointSeen = expectEvent<{ id: string; points: BoardPoint[] }>(guest, 'stroke:point');
    host.emit('stroke:point', { id: strokeId, points: POINTS });
    const chunk = await pointSeen;
    expect(chunk).toEqual({ id: strokeId, points: POINTS });

    const endSeen = expectEvent<string>(guest, 'stroke:end');
    host.emit('stroke:end', { id: strokeId });
    expect(await endSeen).toBe(strokeId);
  });

  it('late joiner sees the board in the join snapshot (R12)', async () => {
    const late = makeSocket();
    await open(late);
    const state = await join(late, ROOM, 'Latey');
    expect(state.board).toHaveLength(1);
    // The stroke kept its begin point plus the appended batch.
    expect(state.board[0]).toMatchObject({
      color: COLOR,
      tool: 'pen',
      points: [
        [0.1, 0.1],
        [0.1, 0.1],
        [0.2, 0.2],
        [0.3, 0.3],
      ],
    });
  });

  it('fill:apply broadcasts the FillOp and lands in the snapshot (R13)', async () => {
    const host = socketAt(0);
    const guest = socketAt(1);

    const opSeen = expectEvent<FillOp>(guest, 'fill:apply');
    host.emit('fill:apply', { seedPoint: SEED, color: '#00ff00' });
    const op = await opSeen;
    expect(op).toMatchObject({ seedPoint: [0.5, 0.5], color: '#00ff00' });
    expect(op.id).toMatch(/^[0-9a-f-]{8,}$/); // server-assigned (R9)

    const late = makeSocket();
    await open(late);
    const state = await join(late, ROOM, 'Filler');
    expect(state.board).toHaveLength(2);
    expect(state.board[1]?.id).toBe(op.id);
  });

  it('malformed stroke:begin payloads are rejected and never broadcast', async () => {
    const host = socketAt(0);
    const guest = socketAt(1);
    const badBodies: unknown[] = [
      { color: 'red', width: 0.2, tool: 'pen', points: POINTS }, // color not hex
      { color: COLOR, width: 0, tool: 'pen', points: POINTS }, // width 0
      { color: COLOR, width: 2, tool: 'pen', points: POINTS }, // width > 1
      { color: COLOR, width: 'fat', tool: 'pen', points: POINTS }, // width not a number
      { color: COLOR, width: 0.2, tool: 'laser', points: POINTS }, // bad tool
      { color: COLOR, width: 0.2, tool: 'pen', points: [[-0.1, 0]] }, // coord < 0
      { color: COLOR, width: 0.2, tool: 'pen', points: [[0, 2]] }, // coord > 1
      { color: COLOR, width: 0.2, tool: 'pen', points: [] }, // empty batch
      { color: COLOR, width: 0.2, tool: 'pen', points: 'nope' }, // not an array
      null, // garbage
      42, // garbage
    ];
    for (const body of badBodies) {
      const res = await (host as RawEmitSocket).emitWithAck('stroke:begin', body);
      expect(res).toEqual({ ok: false, reason: 'invalid' });
    }
    expect(await seesEvent(guest, 'stroke:begin')).toBe(false);
  });

  it('malformed stroke:point / stroke:end payloads are ignored (no crash)', async () => {
    const host = socketAt(0);
    const guest = socketAt(1);
    const before = app.board.size(ROOM);

    (host as RawEmitSocket).emit('stroke:point', { id: 'ghost', points: POINTS });
    (host as RawEmitSocket).emit('stroke:point', { id: 'ghost', points: [[5, 5]] });
    (host as RawEmitSocket).emit('stroke:point', { id: 'ghost', points: [] });
    (host as RawEmitSocket).emit('stroke:point', 'garbage');
    (host as RawEmitSocket).emit('stroke:end', { id: 'ghost' });
    (host as RawEmitSocket).emit('stroke:end', 7);
    (host as RawEmitSocket).emit('stroke:end');

    await settle();
    expect(await seesEvent(guest, 'stroke:point')).toBe(false);
    expect(await seesEvent(guest, 'stroke:end')).toBe(false);
    expect(app.board.size(ROOM)).toBe(before);
  });

  it('malformed fill:apply payloads are ignored (no crash)', async () => {
    const host = socketAt(0);
    const guest = socketAt(1);
    (host as RawEmitSocket).emit('fill:apply', { seedPoint: [2, 0.5], color: '#00ff00' });
    (host as RawEmitSocket).emit('fill:apply', { seedPoint: [0.5], color: '#00ff00' });
    (host as RawEmitSocket).emit('fill:apply', { seedPoint: SEED, color: 'green' });
    (host as RawEmitSocket).emit('fill:apply', [SEED, '#00ff00']);
    await settle();
    expect(await seesEvent(guest, 'fill:apply')).toBe(false);
  });

  it('a non-seated socket cannot draw', async () => {
    const outsider = makeSocket();
    await open(outsider);
    const res = await (outsider as RawEmitSocket).emitWithAck('stroke:begin', {
      color: COLOR,
      width: 0.2,
      tool: 'pen',
      points: POINTS,
    });
    expect(res).toEqual({ ok: false, reason: 'invalid' });
    (outsider as RawEmitSocket).emit('fill:apply', { seedPoint: SEED, color: '#00ff00' });
    (outsider as RawEmitSocket).emit('board:clear');
    await settle();
  });

  it('board:clear is host-gated (R17): non-host denied, host clears', async () => {
    const host = socketAt(0);
    const guest = socketAt(1);
    const before = app.board.size(ROOM);
    expect(before).toBeGreaterThan(0);

    const denied = await guest.emitWithAck('board:clear');
    expect(denied).toEqual({ ok: false, reason: 'not-host' });
    await settle();
    expect(app.board.size(ROOM)).toBe(before); // untouched

    const clearedSeen = expectEvent<undefined>(guest, 'board:cleared');
    const ok = await host.emitWithAck('board:clear');
    expect(ok).toEqual({ ok: true });
    await clearedSeen;
    expect(app.board.size(ROOM)).toBe(0);
  });

  it('overflow past 500 primitives drops the oldest + notifies (R11)', async () => {
    const host = socketAt(0);
    const guest = socketAt(1);
    const MAX = 500;

    // Clean slate: host clears (broadcasts board:cleared when non-empty).
    const cleared = await host.emitWithAck('board:clear');
    expect(cleared).toEqual({ ok: true });
    await settle();

    const firstSeen = expectEvent<FillOp>(guest, 'fill:apply');
    (host as RawEmitSocket).emit('fill:apply', { seedPoint: [0.05, 0.05], color: '#111111' });
    const firstOp = await firstSeen;
    expect(firstOp.id).toMatch(/^[0-9a-f-]{8,}$/);

    for (let i = 1; i < MAX; i += 1) {
      (host as RawEmitSocket).emit('fill:apply', { seedPoint: [0.1, 0.1], color: '#222222' });
    }
    // Let the broadcast queue drain before the overflowing fill.
    await settle(300);
    expect(app.board.size(ROOM)).toBe(MAX);

    const overflowSeen = expectEvent<BoardOverflowInfo>(guest, 'board:overflow');
    (host as RawEmitSocket).emit('fill:apply', { seedPoint: [0.9, 0.9], color: '#333333' });
    const info = await overflowSeen;
    expect(info).toEqual({ droppedCount: 1, total: MAX });
    expect(app.board.size(ROOM)).toBe(MAX);

    const snap = app.board.snapshot(ROOM);
    expect(snap.some((p) => p.id === firstOp.id)).toBe(false); // oldest dropped
    const last = snap[snap.length - 1];
    if (last !== undefined && 'seedPoint' in last) {
      expect(last.seedPoint).toEqual([0.9, 0.9]); // newest kept
    }
  });

  it('an abandoned in-flight stroke is released on disconnect', async () => {
    const host = socketAt(0);
    const guest = socketAt(1);
    // Clean slate first (the overflow test left a full board).
    const cleared = await host.emitWithAck('board:clear');
    expect(cleared).toEqual({ ok: true });
    await settle();

    const begin = await host.emitWithAck('stroke:begin', {
      color: COLOR,
      width: 0.2,
      tool: 'pen',
      points: [POINTS[0] as BoardPoint],
    });
    expect(begin).toMatchObject({ ok: true });
    if (!begin.ok) return;
    host.emit('stroke:point', { id: begin.id, points: POINTS });
    await settle();

    // Disconnect mid-stroke; the room stays alive (guest remains).
    host.removeAllListeners();
    host.close();
    await settle();

    // The abandoned stroke is NOT in the snapshot…
    const late = makeSocket();
    await open(late);
    const state = await join(late, ROOM, 'Specter');
    expect(state.board).toHaveLength(0);

    // …and `stroke:end` for it is ignored (guest sees nothing).
    (late as RawEmitSocket).emit('stroke:end', { id: begin.id });
    await settle();
    expect(await seesEvent(guest, 'stroke:end')).toBe(false);
  });

  it('the board is dropped when the room closes (no leak)', async () => {
    // The abandoned test ended with an empty board.
    expect(app.board.size(ROOM)).toBe(0);

    // Disconnect every remaining member; the room closes.
    for (const socket of sockets) {
      socket.removeAllListeners();
      socket.close();
    }
    await settle();

    expect(app.board.size(ROOM)).toBe(0);
    expect(app.board.snapshot(ROOM)).toEqual([]);
  });
});
