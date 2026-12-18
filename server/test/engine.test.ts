// T28 — engine wiring integration tests (R18, R20, R22, R25, R26–R31).
// socket.io-client against a real app on port 0, driven by a VIRTUAL clock
// (`gameOptions.now`) + explicit `engines.get(code).tick()` steps — no real
// waiting, exact ms precision for the R24 score assertions.
import type { AddressInfo } from 'node:net';
import { io as connect, type Socket } from 'socket.io-client';
import { afterAll, beforeAll, describe, expect, it } from '@jest/globals';
import type {
  ClientToServerEvents,
  GameStartResult,
  GuessSubmitResult,
  RoomState,
  ServerToClientEvents,
  TurnEndedInfo,
  TurnStartedInfo,
} from '../../shared/src/protocol.ts';
import { createApp, type App } from '../src/app.ts';
import type { GameEngine } from '../src/game/engine.ts';

type TypedSocket = Socket<ServerToClientEvents, ClientToServerEvents>;
/** Untyped on/off surface for helpers that listen by event name. */
type ListenerSocket = {
  once(event: string, fn: (payload: unknown) => void): void;
  off(event: string, fn: (payload: unknown) => void): void;
};

/** Untyped ack surface for deliberately hostile payloads (R18 validation tests). */
type RawAckSocket = { emitWithAck: (event: string, payload?: unknown) => Promise<unknown> };

// ---------------------------------------------------------------------------
// virtual clock (the authoritative "server" time — R24/R31)
// ---------------------------------------------------------------------------
let vnow = 1_000_000;
const clock = {
  now: (): number => vnow,
  set(t: number): void {
    vnow = t;
  },
};

let app: App;
let url: string;
const sockets: TypedSocket[] = [];

function makeSocket(): TypedSocket {
  const socket = connect(url, { transports: ['websocket'], forceNew: true }) as TypedSocket;
  sockets.push(socket);
  return socket;
}

async function open(socket: TypedSocket): Promise<void> {
  if (socket.connected) return;
  await new Promise<void>((resolve) => socket.once('connect', () => resolve()));
}

async function join(socket: TypedSocket, code: string, name: string): Promise<RoomState> {
  const res = (await socket.emitWithAck('room:join', { code, name })) as {
    ok: boolean;
    state: RoomState;
  };
  expect(res.ok).toBe(true);
  return res.state;
}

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

async function settle(ms = 150): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

/** True when `socket` received `event` within the settle window. */
async function seesEvent(socket: TypedSocket, event: string, settleMs = 200): Promise<boolean> {
  const loose = socket as unknown as ListenerSocket;
  let got = false;
  loose.once(event, () => {
    got = true;
  });
  await settle(settleMs);
  return got;
}

function engine(code: string): GameEngine {
  const eng = app.engines.get(code);
  if (eng === undefined) throw new Error(`no engine for room ${code}`);
  return eng;
}

async function startGame(
  socket: TypedSocket,
  payload: Record<string, unknown>,
): Promise<GameStartResult> {
  return (await (socket as unknown as RawAckSocket).emitWithAck('game:start', payload)) as GameStartResult;
}

async function guess(socket: TypedSocket, word: unknown): Promise<GuessSubmitResult> {
  return (await (socket as unknown as RawAckSocket).emitWithAck('guess:submit', { word })) as GuessSubmitResult;
}

/** The clear error message of an `invalid` start ack (R18), when present. */
function errMsg(result: GameStartResult): string {
  if (result.ok === false && result.reason === 'invalid') return result.error;
  throw new Error(`expected an invalid ack, got ${JSON.stringify(result)}`);
}

/** Fresh 2-player room; host joins first (turn 1 drawer). Returns ids + code. */
async function freshRoom(): Promise<{
  code: string;
  host: TypedSocket;
  guest: TypedSocket;
  hostId: string;
  guestId: string;
}> {
  const host = makeSocket();
  await open(host);
  const state = await join(host, '', 'Host');
  const guest = makeSocket();
  await open(guest);
  await join(guest, state.code, 'Guest');
  const hostId = host.id;
  const guestId = guest.id;
  if (hostId === undefined || guestId === undefined) throw new Error('socket not connected');
  return { code: state.code, host, guest, hostId, guestId };
}

describe('game engine (T28)', () => {
  beforeAll(async () => {
    app = createApp({
      clientOrigin: 'http://localhost:5173',
      gameOptions: { now: clock.now, tickMs: 60_000, turnEndHoldMs: 3_000 }, // auto-ticks disabled in practice (virtual clock)
    });
    await new Promise<void>((resolve) => app.http.listen(0, resolve));
    url = `http://127.0.0.1:${(app.http.address() as AddressInfo).port}`;
  });

  afterAll(async () => {
    for (const socket of sockets) {
      socket.removeAllListeners();
      socket.close();
    }
    await app.io.close();
    await new Promise<void>((resolve) => app.http.close(() => resolve()));
  });

  it('full 2-turn game: reveal, private correct, public wrong, timeout, exact scores, replay', async () => {
    const { code, host, guest, hostId, guestId } = await freshRoom();

    clock.set(1_000_000);
    const startedP = expectEvent<TurnStartedInfo>(host, 'turn:started');
    const startedG = expectEvent<TurnStartedInfo>(guest, 'turn:started');
    const ack = await startGame(host, { words: 'red, blue', rounds: 1, roundTime: 10 });
    expect(ack).toEqual({ ok: true });

    const started = await startedP;
    const startedGuest = await startedG;
    expect(started).toMatchObject({
      turnNumber: 1,
      totalTurns: 2,
      drawer: hostId, // host joined first → turn 1 drawer (R21 join order)
    });
    expect(started.turnOrder).toEqual([hostId, guestId]);
    // R30: personalized — the drawer gets the FULL word, the guesser gets ''
    expect(started.word).toEqual(expect.stringMatching(/^[a-z]+$/));
    expect(startedGuest.word).toBe('');
    const word = started.word;
    expect(['red', 'blue']).toContain(word);

    // the snapshot agrees with the personalized start event (R30)
    const drawerState = await join(host, code, 'Host');
    expect(drawerState.game?.word).toBe(word);

    // ---- wrong guess: PUBLIC feed (R26)
    clock.set(1_002_000);
    const feedH = expectEvent<Record<string, unknown>>(host, 'guess:made');
    const feedG = expectEvent<Record<string, unknown>>(guest, 'guess:made');
    const wrongAck = await guess(guest, 'zzz');
    expect(wrongAck).toEqual({ ok: false, reason: 'wrong' });
    expect(await feedH).toEqual({ socketId: guestId, name: 'Guest', guess: 'zzz' });
    expect(await feedG).toMatchObject({ socketId: guestId, guess: 'zzz' });

    // ---- correct guess: PRIVATE ack + event (R26), exact R24 points
    // Register EVERY listener before triggering: the server emits
    // guess:accepted and turn:ended before the ack; the next turn:started
    // only arrives once the turn-end hold has elapsed (a later tick).
    clock.set(1_004_000); // 4000 ms in → 6000 ms left → 600 points
    const accepted = expectEvent<{ points: number; solved: boolean }>(guest, 'guess:accepted');
    const endedH = expectEvent<TurnEndedInfo>(host, 'turn:ended');
    const endedG = expectEvent<TurnEndedInfo>(guest, 'turn:ended');
    const t2h = expectEvent<TurnStartedInfo>(host, 'turn:started');
    const t2g = expectEvent<TurnStartedInfo>(guest, 'turn:started');
    const okAck = await guess(guest, `  ${word.toUpperCase()}  `); // case-insensitive (R23)
    expect(okAck).toEqual({ ok: true, points: 600, solved: true });
    expect(await accepted).toEqual({ points: 600, solved: true });

    // R26: the drawer must NOT receive the private event
    const hostSawAccepted = await seesEvent(host, 'guess:accepted');
    expect(hostSawAccepted).toBe(false);

    const ended = await endedH;
    expect(await endedG).toEqual(ended);
    expect(ended.word).toBe(word);
    expect(ended.solvers).toEqual([guestId]);
    expect(ended.points).toEqual({ [guestId]: 600 });
    // C6: the overlay can announce who is up next — the scheduled turn-2 drawer.
    expect(ended.nextDrawer).toBe(guestId);
    const scoreById = new Map(ended.scores.map((r) => [r.socketId, r.score]));
    expect(scoreById.get(guestId)).toBe(600);
    expect(scoreById.get(hostId)).toBe(0);

    // ---- next turn started (R27) with the second drawer (personalized, R30).
    // The server HOLDS the ended turn (turnEndHoldMs = 3000) so the overlay
    // can sit: turn 1 ended at 1_004_000 → the hold expires at 1_007_000.
    expect(await seesEvent(host, 'turn:started')).toBe(false); // still held
    clock.set(1_007_000);
    engine(code).tick();
    const started2 = await t2h;
    const started2Guest = await t2g;
    expect(started2).toMatchObject({ turnNumber: 2, drawer: guestId, totalTurns: 2 });
    expect(started2.word).toBe(''); // host is not the turn-2 drawer
    expect(started2.mask).toBe('_'.repeat(started2Guest.word.length)); // underscores, one per letter
    expect(started2Guest.word).toEqual(expect.stringMatching(/^[a-z]+$/)); // guest IS the drawer

    // ---- turn 2 times out (R25) with no solvers → game over (R27)
    // turn 2 started at 1_007_000 with 10 s → deadline 1_017_000
    clock.set(1_017_000);
    const ended2h = expectEvent<TurnEndedInfo>(host, 'turn:ended');
    const ended2g = expectEvent<TurnEndedInfo>(guest, 'turn:ended');
    const overH = expectEvent<Array<{ socketId: string; score: number }>>(host, 'game:ended');
    const overG = expectEvent<Array<{ socketId: string; score: number }>>(guest, 'game:ended');
    engine(code).tick();
    const ended2 = await ended2h;
    expect(await ended2g).toEqual(ended2);
    expect(ended2.solvers).toEqual([]);
    expect(ended2.points).toEqual({});
    // the game's LAST turn announces no next drawer
    expect(ended2.nextDrawer).toBeNull();

    // game:ended follows the hold (1_017_000 + 3000)
    clock.set(1_020_000);
    engine(code).tick();
    const over = await overH;
    expect(await overG).toEqual(over);
    expect(over).toEqual([
      { socketId: guestId, name: 'Guest', score: 600 },
      { socketId: hostId, name: 'Host', score: 0 },
    ]);

    // ---- replay (C6 "play again"): a new game may start after game:ended
    clock.set(1_023_000);
    const replayH = expectEvent<TurnStartedInfo>(host, 'turn:started');
    const replayAck = await startGame(host, { words: 'red, blue', rounds: 1, roundTime: 10 });
    expect(replayAck).toEqual({ ok: true });
    const replay = await replayH;
    expect(replay).toMatchObject({ turnNumber: 1, totalTurns: 2, drawer: hostId });

    // the running game is not restartable (R18)
    const busy = await startGame(host, { words: 'red, blue', rounds: 1, roundTime: 10 });
    expect(busy).toEqual({ ok: false, reason: 'game-running' });
  }, 15000);

  it('turn change wipes the board: fresh canvas per turn, after the hold', async () => {
    const { code, host, guest } = await freshRoom();
    clock.set(6_000_000);
    const started = expectEvent<TurnStartedInfo>(host, 'turn:started');
    const ack = await startGame(host, { words: 'red, blue', rounds: 1, roundTime: 10 });
    expect(ack).toEqual({ ok: true });
    await started;

    // the guest draws a stroke during turn 1 → the board has content
    const begin = (await (guest as unknown as RawAckSocket).emitWithAck('stroke:begin', {
      color: '#ff0000',
      width: 0.05,
      tool: 'pen',
      points: [[0.1, 0.1]],
    })) as { ok: boolean; id?: string };
    expect(begin.ok).toBe(true);
    guest.emit('stroke:end', { id: begin.id ?? '' });
    const before = await join(host, code, 'Host');
    expect(before.board.length).toBeGreaterThan(0);

    // the last (only) non-drawer solves → turn:ended; the board SURVIVES the
    // hold (the overlay gets its moment) ...
    const fullWord = (await join(host, code, 'Host')).game?.word ?? '';
    expect(['red', 'blue']).toContain(fullWord);
    clock.set(6_002_000);
    const endedH = expectEvent<TurnEndedInfo>(host, 'turn:ended');
    await guess(guest, fullWord);
    expect((await endedH).solvers).toEqual([guest.id]);
    const held = await join(host, code, 'Host');
    expect(held.board.length).toBeGreaterThan(0); // not wiped yet
    expect(await seesEvent(host, 'board:cleared')).toBe(false);

    // ... and is wiped exactly when the held turn advances.
    const cleared = expectEvent<void>(host, 'board:cleared');
    const t2 = expectEvent<TurnStartedInfo>(host, 'turn:started');
    clock.set(6_005_000); // 6_002_000 + turnEndHoldMs (3000)
    engine(code).tick();
    await t2;
    await cleared;
    const after = await join(host, code, 'Host');
    expect(after.board).toEqual([]);
  }, 15000);

  it('reveal cadence + countdown ticks (R22, R31) on a controlled 2-letter word', async () => {
    const { code, host, guest } = await freshRoom();
    clock.set(2_000_000);
    const started = expectEvent<TurnStartedInfo>(host, 'turn:started');
    const ack = await startGame(host, { words: 'ab, cd', rounds: 1, roundTime: 10 });
    expect(ack).toEqual({ ok: true });
    await started;
    void guest; // turn 1 drawer is host (joined first)

    const eng = engine(code);
    // t=0: first countdown tick (full seconds), no reveal yet (starts at 0)
    const sec0 = expectEvent<number>(host, 'turn:timeleft');
    eng.tick();
    expect(await sec0).toBe(10);
    expect(await seesEvent(host, 'word:revealed')).toBe(false);

    // cadence = 10 000 / 2 = 5000 ms per letter
    const secA = expectEvent<number>(host, 'turn:timeleft');
    clock.set(2_001_000);
    eng.tick();
    expect(await secA).toBe(9);

    clock.set(2_004_999);
    eng.tick();
    expect(await seesEvent(host, 'word:revealed')).toBe(false); // not yet at cadence

    const rev1 = expectEvent<{ count: number; mask: string }>(host, 'word:revealed');
    clock.set(2_005_000);
    eng.tick();
    const r1 = await rev1;
    expect(r1.count).toBe(1);
    // R30: the mask is the full word length — one slot per letter, `_` holes
    expect(r1.mask).toHaveLength(2);
    expect(r1.mask.replace(/_/g, '')).toHaveLength(1); // exactly one letter visible

    clock.set(2_009_999);
    eng.tick();
    expect(await seesEvent(host, 'word:revealed')).toBe(false); // no double-emit

    // deadline: last letter AND the timeout end (R25)
    const rev2 = expectEvent<{ count: number; mask: string }>(host, 'word:revealed');
    const ended = expectEvent<TurnEndedInfo>(host, 'turn:ended');
    clock.set(2_010_000);
    eng.tick();
    const r2 = await rev2;
    expect(r2.count).toBe(2);
    expect(r2.mask).not.toContain('_'); // every letter revealed
    const endedInfo = await ended;
    expect(endedInfo.solvers).toEqual([]);
    expect(endedInfo.word).toHaveLength(2);
  }, 15000);

  it('mid-turn joiner: spectator snapshot with feed, scores, underscore mask (R22, R29, R30)', async () => {
    const { code, host, guest } = await freshRoom();
    clock.set(3_000_000);
    const started = expectEvent<TurnStartedInfo>(host, 'turn:started');
    const ack = await startGame(host, { words: 'apple, banana', rounds: 1, roundTime: 30 });
    expect(ack).toEqual({ ok: true });
    await started;

    // a wrong guess lands in the feed (R26)
    clock.set(3_002_000);
    await guess(guest, 'wrong');
    // drawer's full word (personalized) for the mask assertion
    const fullWord = (await join(host, code, 'Host')).game?.word ?? '';
    expect(['apple', 'banana']).toContain(fullWord);

    // late joiner mid-turn → SPECTATOR snapshot (R29)
    const late = makeSocket();
    await open(late);
    const state = await join(late, code, 'Late');
    expect(state.game).not.toBeNull();
    const game = state.game as NonNullable<RoomState['game']>;
    expect(game.status).toBe('running');
    expect(game.mayGuess).toBe(false); // spectator (R29)
    expect(game.drawer).toBe(host.id);
    expect(game.feed).toEqual([{ socketId: guest.id, name: 'Guest', guess: 'wrong' }]);
    // R30: the guesser view is the underscore skeleton — one slot per letter,
    // exactly `revealed` letters visible, the rest `_` holes (random positions)
    expect(game.word).toBe('');
    expect(game.mask).toHaveLength(fullWord.length);
    expect(game.mask.replace(/_/g, '')).toHaveLength(game.revealed);
    for (const ch of game.mask.replace(/_/g, '')) expect(fullWord).toContain(ch);
    expect(game.scores).toHaveLength(2);
    expect(game.remainingSec).toBeGreaterThanOrEqual(0);

    // the spectator cannot guess (R29)
    expect(await guess(late, 'nope')).toEqual({ ok: false, reason: 'not-in-turn' });
    // and their denied guess is NOT in the feed (only valid wrong guesses, R23/R26)
    const after = (await join(late, code, 'Late')).game as NonNullable<RoomState['game']>;
    expect(after.feed).toHaveLength(1);
  }, 15000);

  it('game:start validation and sufficiency (R18, R19, R20)', async () => {
    const { host, guest } = await freshRoom();
    clock.set(4_000_000);

    // non-host is gated (R5, R18)
    expect(await startGame(guest, { words: 'red', rounds: 1, roundTime: 10 })).toEqual({
      ok: false,
      reason: 'not-host',
    });

    // out-of-range config → clear errors (R18)
    expect(await startGame(host, { words: 'red, blue', rounds: 0, roundTime: 10 })).toMatchObject({
      ok: false,
      reason: 'invalid',
    });
    expect(
      errMsg(await startGame(host, { words: 'red, blue', rounds: 11, roundTime: 10 })),
    ).toMatch(/rounds/);
    expect(
      errMsg(await startGame(host, { words: 'red, blue', rounds: 1, roundTime: 5 })),
    ).toMatch(/round time/);
    expect(
      errMsg(await startGame(host, { words: 'red, blue', rounds: 1, roundTime: 400 })),
    ).toMatch(/round time/);
    expect(await startGame(host, { words: '', rounds: 1, roundTime: 10 })).toMatchObject({
      ok: false,
      reason: 'invalid',
    });
    expect(
      errMsg(await startGame(host, { words: 'x', rounds: 1, roundTime: 10 })),
    ).toMatch(/word/);

    // sufficiency: 2 players × 3 rounds needs 6 words (R20) — exact shortfall
    const short = await startGame(host, {
      words: 'one, two, three, four',
      rounds: 3,
      roundTime: 10,
    });
    expect(short).toEqual({
      ok: false,
      reason: 'insufficient-words',
      warning: { have: 4, need: 6, shortfall: 2 },
    });

    // start-anyway (R20): the dealer then cycles (R21)
    const go = expectEvent<TurnStartedInfo>(host, 'turn:started');
    const forced = await startGame(host, {
      words: 'one, two, three, four',
      rounds: 3,
      roundTime: 10,
      force: true,
    });
    expect(forced).toEqual({ ok: true });
    expect(await go).toMatchObject({ turnNumber: 1, totalTurns: 6 });
  }, 15000);

  it('game:start / guess:submit without an ack callback do not throw (gameHandlers fallbacks)', async () => {
    // Emit WITHOUT an ack: the server-side `safeAck` no-op fallbacks run
    // (gameHandlers.ts). A stray socket outside any room exercises the
    // room-undefined path with no ack to deliver. The server must survive.
    const stray = makeSocket();
    await open(stray);
    const loose = stray as unknown as { emit: (event: string, ...args: unknown[]) => void };
    loose.emit('game:start', { words: 'a, b', rounds: 1, roundTime: 10 });
    loose.emit('guess:submit', { word: 'abc' });
    loose.emit('game:start');
    loose.emit('guess:submit');
    loose.emit('guess:submit', null);
    loose.emit('guess:submit', ['array']);
    await settle();
    // Still alive: a fresh room works afterwards.
    const { host, guest } = await freshRoom();
    const ack = await startGame(host, { words: 'red, blue', rounds: 1, roundTime: 10 });
    expect(ack).toEqual({ ok: true });
    await settle();
    expect(guest.connected).toBe(true);
  }, 15000);
});
