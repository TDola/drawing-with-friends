// T28 — Game engine wiring (R18, R20, R22, R26–R31).
//
// Sits between the Socket.IO handlers and the pure TurnMachine (T27):
// - host-gated `game:start` (R18) with word parsing (T23/R19), sufficiency
//   warning (R20) and start-anyway (`force`) → the dealer then cycles (R21);
// - the authoritative 1 s server clock: reveal ticks (R22), `turn:timeleft`
//   (R31) and the turn timeout (R25);
// - emits the R27 events, the private `guess:accepted` (R26) and the public
//   wrong-guess feed `guess:made` (cap 20, R26);
// - personalized join snapshots mid-turn (R22, R29, R30);
// - the turn-end HOLD: when a turn ends (all solved OR timeout) the engine
//   waits `turnEndHoldMs` before starting the next turn, so the turn-end
//   overlay can sit for a moment and announce the next drawer;
// - `onTurnStarted`: invoked at every turn start so the app can clear the
//   board (fresh canvas per turn) and broadcast `board:cleared`.
//
// The clock (`now`) and the tick interval are INJECTED so tests can drive the
// game deterministically with a virtual clock (see `GameEnginesOptions`).

import { randomInt } from 'node:crypto';
import type { Server as IoServer } from 'socket.io';
import type {
  ClientToServerEvents,
  GameStartResult,
  GameView,
  GuessSubmitResult,
  ServerToClientEvents,
  TurnStartedBase,
} from '../../../shared/src/protocol.ts';
import type { Room, RoomStore } from '../rooms/roomStore.ts';
import { checkWordSufficiency, parseWordList } from './words.ts';
import { TurnMachine, type GamePlayer } from './turnMachine.ts';

type Io = IoServer<ClientToServerEvents, ServerToClientEvents>;

const MIN_ROUNDS = 1;
const MAX_ROUNDS = 10;
const MIN_ROUND_SECONDS = 10;
const MAX_ROUND_SECONDS = 300;
/** Hostile-input size cap for the raw words blob (R19 cap is 50 words anyway). */
const MAX_WORDS_RAW_LEN = 4096;
/** Default turn-end hold (ms): the overlay sits this long before the next turn. */
const DEFAULT_TURN_END_HOLD_MS = 3000;

export interface GameEnginesOptions {
  /** Server clock (default: `Date.now`). Injected for deterministic tests. */
  now?: () => number;
  /** Timer interval for the R31/reveal/timeout ticks (default: 1000 ms). */
  tickMs?: number;
  /**
   * How long a ended turn sits before the next one starts (default 3000 ms).
   * The turn-end overlay uses this moment to show the word, the solvers and
   * WHO is up next before the board wipes and the next turn begins.
   */
  turnEndHoldMs?: number;
  /**
   * Invoked at EVERY turn start (including the first) with the room code —
   * the app clears the board there so each turn gets a fresh canvas.
   */
  onTurnStarted?: (code: string) => void;
}

function isInt(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v) && Math.floor(v) === v;
}

/** One active (or finished) game for one room. */
export class GameEngine {
  private readonly io: Io;
  private readonly code: string;
  private readonly ctx: () => { roster: GamePlayer[]; now: number };
  private readonly tickMs: number;
  private readonly holdMs: number;
  private readonly onTurnStarted: ((code: string) => void) | null;
  readonly machine: TurnMachine;
  private ticker: NodeJS.Timeout | null = null;
  /** Server time the held turn-end may advance at; null when nothing is held. */
  private pendingAdvanceAt: number | null = null;

  constructor(
    io: Io,
    code: string,
    ctx: () => { roster: GamePlayer[]; now: number },
    tickMs: number,
    machine: TurnMachine,
    holdMs = DEFAULT_TURN_END_HOLD_MS,
    onTurnStarted: ((code: string) => void) | null = null,
  ) {
    this.io = io;
    this.code = code;
    this.ctx = ctx;
    this.tickMs = tickMs;
    this.machine = machine;
    this.holdMs = holdMs;
    this.onTurnStarted = onTurnStarted;
  }

  /** Start the authoritative tick timer (R31). Unref'd: tests never hang. */
  begin(): void {
    if (this.ticker !== null) return;
    if (this.tickMs <= 0) return;
    const t = setInterval(() => {
      try {
        this.tick();
      } catch (err) {
        console.error('game tick failed', err);
      }
    }, this.tickMs);
    t.unref?.();
    this.ticker = t;
  }

  /** One clock step (R22 reveal, R31 countdown, R25 timeout, then advance). */
  tick(): void {
    const now = this.ctx().now;
    const m = this.machine;
    if (m.phase() !== 'running') return;

    const revealed = m.tickReveal(now);
    if (revealed !== null) {
      // R30: the guessers' mask leaves the server — revealed letters at their
      // RANDOM positions, `_` for the hidden ones (the count alone is not renderable).
      this.io.to(this.code).emit('word:revealed', { count: revealed, mask: m.currentMask() });
    }

    const sec = m.tickTimeleft(now);
    if (sec !== null) this.io.to(this.code).emit('turn:timeleft', sec);

    const ended = m.endTurnIfTimeout(now);
    if (ended !== null) {
      this.io.to(this.code).emit('turn:ended', ended);
      // Let the turn-end overlay sit for a moment before the next turn starts.
      this.scheduleAdvance(now);
      return;
    }
    this.maybeAdvance(now);
  }

  /**
   * Hold the ended turn for `turnEndHoldMs`, then advance on the next tick
   * whose clock time reaches the hold deadline. Called from the timeout path
   * (`tick`) and the all-solved path (`GameEngines.guess`).
   */
  scheduleAdvance(now: number): void {
    this.pendingAdvanceAt = now + Math.max(0, this.holdMs);
  }

  /** Advance when a held turn-end's deadline has passed (clock-driven). */
  private maybeAdvance(now: number): void {
    if (this.pendingAdvanceAt === null) return;
    if (now < this.pendingAdvanceAt) return;
    this.pendingAdvanceAt = null;
    const { roster } = this.ctx();
    this.advance(roster, now);
  }

  /**
   * R27/R30: `turn:started` is personalized — the drawer gets the full word,
   * every other receiver gets an all-underscore mask (they know the word
   * length from the first moment; letters fill in randomly via `word:revealed`).
   */
  emitTurnStarted(info: TurnStartedBase): void {
    const { roster } = this.ctx();
    const word = this.machine.currentWord();
    const letterCount = Array.from(word).length;
    // Fresh canvas for the new turn: clear the board BEFORE the turn:started
    // events go out, so clients see the wipe then the new turn.
    this.onTurnStarted?.(this.code);
    for (const p of roster) {
      const isDrawer = p.socketId === info.drawer;
      this.io.to(p.socketId).emit('turn:started', {
        ...info,
        word: isDrawer ? word : '',
        mask: isDrawer ? '' : '_'.repeat(letterCount),
      });
    }
  }

  /** Start the next turn, or end the game (R21, R27). */
  advance(roster: GamePlayer[], now: number): void {
    const info = this.machine.nextTurn(roster, now);
    if (info !== null) {
      this.emitTurnStarted(info);
      return;
    }
    this.io.to(this.code).emit('game:ended', this.machine.finalScoreboard());
    this.release();
  }

  release(): void {
    if (this.ticker !== null) {
      clearInterval(this.ticker);
      this.ticker = null;
    }
    this.pendingAdvanceAt = null;
  }
}

/** Per-room game registry: start / guess / snapshots / lifecycle. */
export class GameEngines {
  private readonly io: Io;
  private readonly rooms: RoomStore;
  private readonly byRoom = new Map<string, GameEngine>();
  private readonly now: () => number;
  private readonly tickMs: number;
  private readonly turnEndHoldMs: number;
  private readonly onTurnStarted: ((code: string) => void) | null;

  constructor(io: Io, rooms: RoomStore, options: GameEnginesOptions = {}) {
    this.io = io;
    this.rooms = rooms;
    this.now = options.now ?? Date.now;
    this.tickMs = options.tickMs ?? 1000;
    this.turnEndHoldMs =
      typeof options.turnEndHoldMs === 'number' && Number.isFinite(options.turnEndHoldMs)
        ? Math.max(0, Math.floor(options.turnEndHoldMs))
        : DEFAULT_TURN_END_HOLD_MS;
    this.onTurnStarted = typeof options.onTurnStarted === 'function' ? options.onTurnStarted : null;
  }

  /** The engine for a room, if the room has (had) a game. */
  get(code: string): GameEngine | undefined {
    const c = code.toUpperCase();
    return this.byRoom.get(c);
  }

  /** R22/R29/R30: the join snapshot's personalized game view (null = no game). */
  viewFor(code: string, receiver: string): GameView | null {
    const engine = this.get(code);
    if (engine === undefined) return null;
    return engine.machine.snapshot(receiver, this.now());
  }

  /**
   * `game:start` (R18, R20). Host-gated; validates rounds/roundTime/words;
   * warns on the exact word shortfall (R20); `force` starts anyway (the
   * dealer then cycles, R21). Starts the first turn and the server clock.
   */
  startGame(code: string, socketId: string, payload: unknown): GameStartResult {
    const c = code.toUpperCase();
    const room = this.rooms.getRoom(c);
    if (room === undefined) {
      return { ok: false, reason: 'invalid', error: 'room is gone' };
    }
    if (room.hostHolderSocketId !== socketId) {
      return { ok: false, reason: 'not-host' };
    }
    const existing = this.byRoom.get(c);
    if (existing !== undefined && existing.machine.phase() === 'running') {
      return { ok: false, reason: 'game-running' };
    }

    const record =
      typeof payload === 'object' && payload !== null && !Array.isArray(payload)
        ? (payload as Record<string, unknown>)
        : {};
    const wordsRaw = record['words'];
    const rounds = record['rounds'];
    const roundTime = record['roundTime'];
    const force = record['force'] === true;

    if (typeof wordsRaw !== 'string' || wordsRaw.length === 0 || wordsRaw.length > MAX_WORDS_RAW_LEN) {
      return { ok: false, reason: 'invalid', error: 'words must be a non-empty list' };
    }
    if (!isInt(rounds) || rounds < MIN_ROUNDS || rounds > MAX_ROUNDS) {
      return {
        ok: false,
        reason: 'invalid',
        error: `rounds must be an integer between ${MIN_ROUNDS} and ${MAX_ROUNDS}`,
      };
    }
    if (
      !isInt(roundTime) ||
      roundTime < MIN_ROUND_SECONDS ||
      roundTime > MAX_ROUND_SECONDS
    ) {
      return {
        ok: false,
        reason: 'invalid',
        error: `round time must be an integer between ${MIN_ROUND_SECONDS} and ${MAX_ROUND_SECONDS} seconds`,
      };
    }

    const { words } = parseWordList(wordsRaw);
    if (words.length === 0) {
      return { ok: false, reason: 'invalid', error: 'at least one valid word (2–30 chars) is required' };
    }
    const players = this.rosterOf(room);
    if (players.length < 2) {
      return { ok: false, reason: 'invalid', error: 'at least 2 players are needed to start' };
    }

    const suff = checkWordSufficiency(words.length, players.length, rounds);
    if (!suff.sufficient && !force) {
      return {
        ok: false,
        reason: 'insufficient-words',
        warning: { have: suff.have, need: suff.need, shortfall: suff.shortfall },
      };
    }

    // A fresh engine per game; `seed` is server-chosen (R21: words random).
    let started: ReturnType<TurnMachine['start']>;
    try {
      const machine = new TurnMachine(words, {
        rounds,
        roundTimeMs: roundTime * 1000,
        seed: randomInt(0, 2 ** 31),
      });
      started = machine.start(players, this.now());
      const engine = new GameEngine(this.io, c, () => {
        const r = this.rooms.getRoom(c);
        return { roster: r === undefined ? [] : this.rosterOf(r), now: this.now() };
      }, this.tickMs, machine, this.turnEndHoldMs, this.onTurnStarted);
      engine.begin();
      this.byRoom.set(c, engine);
      // R30: the drawer's word leaves the server, personalized per receiver.
      engine.emitTurnStarted(started);
      return { ok: true };
    } catch {
      return { ok: false, reason: 'invalid', error: 'cannot start the game' };
    }
  }

  /**
   * `guess:submit` (R23, R26): correct → private `guess:accepted` (and, when
   * that was the last solver, `turn:ended` + next turn); wrong → public
   * `guess:made` feed entry; everything else → denial ack only.
   */
  guess(code: string, socketId: string, rawWord: unknown): GuessSubmitResult {
    const c = code.toUpperCase();
    const room = this.rooms.getRoom(c);
    const engine = this.byRoom.get(c);
    if (room === undefined || engine === undefined) {
      return { ok: false, reason: 'not-in-turn' };
    }
    if (!room.players.some((p) => p.socketId === socketId)) {
      return { ok: false, reason: 'not-in-turn' };
    }

    const result = engine.machine.guess(socketId, rawWord, this.now());
    if (result.ok) {
      // R26: correct guesses are PRIVATE — only this socket hears it.
      this.io.to(socketId).emit('guess:accepted', { points: result.points, solved: true });
      if (result.turnEnded !== null) {
        this.io.to(c).emit('turn:ended', result.turnEnded);
        // All solved: let the turn-end overlay sit for a moment (showing the
        // word, the solvers and who is up next) before the next turn starts.
        engine.scheduleAdvance(this.now());
      }
      return { ok: true, points: result.points, solved: true };
    }
    if (result.reason === 'wrong' && result.feedEntry !== null) {
      this.io.to(c).emit('guess:made', result.feedEntry);
    }
    return { ok: false, reason: result.reason === 'correct' ? 'not-in-turn' : result.reason };
  }

  /** Room closed (last seat left): drop the engine and its timer (no leak). */
  release(code: string): void {
    const c = code.toUpperCase();
    this.byRoom.get(c)?.release();
    this.byRoom.delete(c);
  }

  private rosterOf(room: Room): GamePlayer[] {
    return room.players.map((p) => ({ socketId: p.socketId, name: p.name }));
  }
}

