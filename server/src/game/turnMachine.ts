// T27 — Turn machine: the pure game state machine (R18, R21, R23–R26, R28, R29).
//
// PURE: no I/O, no timers, no Math.random. All "now" values are injected by
// the engine (server clock, captured at packet processing — R24).
//
// Behavior (documented, per R18/R21/R29):
// - The drawer SCHEDULE is fixed at game start: join order repeated for each
//   round, so turn n (1-based) is drawn by roster[(n-1) % roster.length].
//   "1 round = every player draws once" (R21); total turns = rounds × players.
// - participants of a turn = the room's roster (join order) at the moment the
//   turn starts. A mid-turn joiner is a SPECTATOR for that turn (mayGuess =
//   false, guesses denied) and becomes a participant from the next turn on (R29).
// - A turn ends EXACTLY ONCE — on the last non-drawer solve (R25) or when the
//   clock hits zero (R25); whichever happens second is ignored.
// - Scores are cumulative across turns (R28); the scoreboard is sorted score
//   desc, ties keep join order.
// - Roster changes (join/leave, reconnect with a fresh socket id) are handled
//   by re-resolving `members` from the room at each turn boundary; the drawer
//   schedule is the one fixed at start (if that seat left, the turn's drawer
//   falls back to the first current member — an edge the plan doesn't test).

import type {
  GameView,
  GuessFeedEntry,
  ScoreboardRow,
  TurnEndedInfo,
  TurnStartedBase,
} from '../../../shared/src/protocol.ts';
import { createWordDealer } from './dealer.ts';
import { lettersVisibleAt, revealOrder } from './reveal.ts';
import { normalizeGuess, pointsFromRemainingMs } from './scoring.ts';

/** A room seat as far as the game cares (T27: identity + display name). */
export interface GamePlayer {
  socketId: string;
  name: string;
}

/** Engine-validated game settings (the engine enforces R18 ranges; clamped here). */
export interface TurnMachineConfig {
  /** Rounds, 1–10 (R18). */
  rounds: number;
  /** Round time in ms (R18: 10–300 s). */
  roundTimeMs: number;
  /** Seed for the word dealer (R21). */
  seed: number;
}

export type TurnPhase = 'idle' | 'running' | 'ended';

export type GuessDenialReason = 'wrong' | 'drawer' | 'already-solved' | 'invalid' | 'not-in-turn';

/** Result of `guess`. `ok` true ⇒ correct (private, R26); `reason` 'wrong' ⇒ valid but wrong (public feed, R26). */
export interface GuessResult {
  ok: boolean;
  reason: 'correct' | GuessDenialReason;
  /** Points earned (ok only). */
  points: number;
  /** true when this solve ended the turn (ok only). */
  allSolved: boolean;
  /** Set exactly once per turn, when this call ended it. */
  turnEnded: TurnEndedInfo | null;
  /** The feed entry added for a wrong guess (the engine broadcasts it, R26). */
  feedEntry: GuessFeedEntry | null;
}

interface ActiveTurn {
  turnNumber: number;
  drawer: string;
  word: string;
  startMs: number;
  deadlineMs: number;
  revealed: number;
  /**
   * R22/R30: the order in which this word's letter positions are revealed —
   * a random permutation, so letters pop in at RANDOM positions over time.
   */
  revealPlan: number[];
  /** Seconds last emitted by `tickTimeleft`; Infinity ⇒ not yet emitted (first tick emits the full seconds). */
  lastSec: number;
  /** Participant socket ids (roster at turn start, R29). */
  members: string[];
  /** Display names at turn start (feed entries keep these, C5). */
  names: Map<string, string>;
  /** Solvers in solve order. */
  solved: string[];
  /** Points earned this turn, socket id → points (R24, R28). */
  points: Record<string, number>;
  /** Wrong-guess feed, newest last, cap 20 (R26). */
  feed: GuessFeedEntry[];
  ended: boolean;
}

const FEED_CAP = 20;
const MIN_PLAYERS = 2;

function charLen(s: string): number {
  return Array.from(s).length;
}

/**
 * R30: build the guessers' word view from a word, its reveal plan and the
 * revealed count — revealed letters at their RANDOM plan positions, `_` for
 * every hidden letter. One code point per letter (emoji-safe).
 */
function maskFromPlan(word: string, plan: readonly number[], revealed: number): string {
  const chars = Array.from(word);
  const slots: string[] = chars.map(() => '_');
  const n = Math.min(revealed, plan.length, chars.length);
  for (let i = 0; i < n; i += 1) {
    const pos = plan[i];
    if (typeof pos !== 'number' || !Number.isInteger(pos) || pos < 0 || pos >= chars.length) {
      continue;
    }
    const ch = chars[pos];
    if (ch !== undefined) slots[pos] = ch;
  }
  return slots.join('');
}

function toFinite(v: unknown, fallback: number): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
}

/**
 * The turn machine. One instance per room, per game.
 *
 * Engine flow (T28):
 *   start(players, now)                     → emit `turn:started`
 *   per tick (1 s) + per packet:
 *     tickReveal(now)      → emit `word:revealed(count)` when non-null
 *     tickTimeleft(now)    → emit `turn:timeleft(sec)`  when non-null
 *     endTurnIfTimeout(now)→ emit `turn:ended` when non-null
 *   guess(id, raw, now)     → ack + (`guess:accepted` / `guess:made`) [+ `turn:ended`]
 *   nextTurn(players, now)  → `turn:started` … or null ⇒ `game:ended` with finalScoreboard()
 */
export class TurnMachine {
  private readonly config: TurnMachineConfig;
  private readonly dealer: ReturnType<typeof createWordDealer>;
  /** Fixed drawer schedule (join order × rounds, R21). */
  private turnOrder: string[] = [];
  /** Roster (join order) at game start — the scheduling baseline. */
  private roster: GamePlayer[] = [];
  /** Cumulative scores (R28), socket id → points. */
  private readonly scores = new Map<string, number>();
  /** 0-based index of the active turn into `turnOrder`. */
  private turnIndex = -1;
  private turn: ActiveTurn | null = null;
  private state: TurnPhase = 'idle';

  constructor(words: readonly string[], config: TurnMachineConfig) {
    if (!Array.isArray(words) || words.length === 0) {
      throw new Error('turn machine needs at least one word');
    }
    this.dealer = createWordDealer(words, config.seed);
    this.config = {
      rounds: Math.min(10, Math.max(1, Math.floor(toFinite(config.rounds, 3)))),
      roundTimeMs: Math.min(300_000, Math.max(10_000, Math.floor(toFinite(config.roundTimeMs, 60_000)))),
      seed: Math.floor(toFinite(config.seed, 0)),
    };
  }

  phase(): TurnPhase {
    return this.state;
  }

  /** Turn number of the current (or last) turn, 1-based; 0 before start. */
  currentTurnNumber(): number {
    return this.turn?.turnNumber ?? 0;
  }

  /** Word of the current turn (for the drawer; the engine never leaks it to others, R30). */
  currentWord(): string {
    return this.turn?.word ?? '';
  }

  /**
   * Start the game (engine validated ≥2 players per R18).
   * Throws when already started — the engine guards this with a `game-running` ack.
   */
  start(players: readonly GamePlayer[], nowMs: number): TurnStartedBase {
    if (this.state !== 'idle') throw new Error('game already started');
    const seats = this.normalizePlayers(players);
    if (seats.length < MIN_PLAYERS) throw new Error(`need at least ${MIN_PLAYERS} players`);
    this.roster = seats;
    this.state = 'running';
    this.turnOrder = this.buildSchedule(seats);
    this.beginTurn(seats, 0, nowMs);
    return this.startedInfo();
  }

  /**
   * Reveal progress (R22, server-ticked): the NEW letter count if it grew
   * since the last call, else null. Cadence = roundTime / word.length.
   * Starts at 0 (documented) and ends at the full word.
   */
  tickReveal(nowMs: number): number | null {
    const t = this.activeTurn();
    if (!t) return null;
    const count = lettersVisibleAt(nowMs - t.startMs, this.config.roundTimeMs, charLen(t.word));
    if (count <= t.revealed) return null;
    t.revealed = count;
    return count;
  }

  /**
   * R30: the guessers' current word view — the revealed letters at their
   * RANDOM positions (per this turn's reveal plan), `_` for every hidden
   * letter. One code point per letter. `''` when no turn is active.
   */
  currentMask(): string {
    const t = this.activeTurn();
    if (!t) return '';
    return maskFromPlan(t.word, t.revealPlan, t.revealed);
  }

  /**
   * R31 countdown: the NEW `remainingSec` (ceil) when a whole-second boundary
   * was crossed, else null. First tick (t ≈ 0) emits the full seconds; there is
   * no 0 — `turn:ended` is the authoritative stop.
   */
  tickTimeleft(nowMs: number): number | null {
    const t = this.activeTurn();
    if (!t) return null;
    const remainingMs = t.deadlineMs - nowMs;
    if (remainingMs <= 0) return null;
    const sec = Math.ceil(remainingMs / 1000);
    if (sec >= t.lastSec) return null;
    t.lastSec = sec;
    return sec;
  }

  /**
   * R23/R24/R26: apply one guess at server time `nowMs`.
   * Rules: participants only (spectators denied, R29), non-drawer, not already
   * solved, 2–30 chars, case- AND diacritic-insensitive compare.
   * Correct → points from remaining ms (R24); ends the turn exactly when the
   * LAST non-drawer solved (R25). Wrong → feed entry (cap 20, R26).
   */
  guess(socketId: unknown, raw: unknown, nowMs: number): GuessResult {
    const t = this.activeTurn();
    const deny = (reason: GuessDenialReason): GuessResult => ({
      ok: false,
      reason,
      points: 0,
      allSolved: false,
      turnEnded: null,
      feedEntry: null,
    });

    if (!t || typeof socketId !== 'string' || socketId === '') return deny('not-in-turn');
    if (!t.members.includes(socketId)) return deny('not-in-turn');
    if (socketId === t.drawer) return deny('drawer');
    if (t.solved.includes(socketId)) return deny('already-solved');

    const text = typeof raw === 'string' ? raw.trim() : '';
    if (charLen(text) < 2 || charLen(text) > 30) return deny('invalid');

    if (normalizeGuess(text) !== normalizeGuess(t.word)) {
      const entry: GuessFeedEntry = { socketId, name: t.names.get(socketId) ?? '', guess: text };
      t.feed.push(entry);
      if (t.feed.length > FEED_CAP) t.feed.splice(0, t.feed.length - FEED_CAP);
      return { ok: false, reason: 'wrong', points: 0, allSolved: false, turnEnded: null, feedEntry: entry };
    }

    const points = pointsFromRemainingMs(Math.max(0, t.deadlineMs - nowMs));
    t.solved.push(socketId);
    t.points[socketId] = points;
    this.scores.set(socketId, (this.scores.get(socketId) ?? 0) + points);
    const allSolved = t.members.every((id) => id === t.drawer || t.solved.includes(id));
    if (allSolved) {
      return { ok: true, reason: 'correct', points, allSolved: true, turnEnded: this.endTurn(), feedEntry: null };
    }
    return { ok: true, reason: 'correct', points, allSolved: false, turnEnded: null, feedEntry: null };
  }

  /** R25: end the turn when the clock hits zero — exactly once. */
  endTurnIfTimeout(nowMs: number): TurnEndedInfo | null {
    const t = this.activeTurn();
    if (!t || nowMs < t.deadlineMs) return null;
    return this.endTurn();
  }

  /**
   * Start the next turn with the CURRENT roster (join order).
   * Returns null when the game is over (call `finalScoreboard()`) or when the
   * current turn has not ended yet (R25: exactly one end per turn).
   */
  nextTurn(players: readonly GamePlayer[], nowMs: number): TurnStartedBase | null {
    if (this.state !== 'running') return null;
    const t = this.turn;
    if (!t || !t.ended) return null;
    const seats = this.normalizePlayers(players);
    if (seats.length < MIN_PLAYERS) {
      this.state = 'ended'; // nobody left to play a turn
      return null;
    }
    this.turnIndex += 1;
    if (this.turnIndex >= this.turnOrder.length) {
      this.state = 'ended'; // all rounds × players turns are done (R21)
      return null;
    }
    this.beginTurn(seats, this.turnIndex, nowMs);
    return this.startedInfo();
  }

  /** R28/R34: final scoreboard — score desc, ties keep join order. */
  finalScoreboard(): ScoreboardRow[] {
    const rows = this.scoreboard();
    return [...rows].sort((a, b) => (b.score - a.score) || (this.rankOf(a.socketId) - this.rankOf(b.socketId)));
  }

  /** R22/R28/R29/R30: receiver-personalized snapshot (join mid-turn, R29). */
  snapshot(receiver: string, nowMs: number): GameView {
    const t = this.turn;
    const running = this.state === 'running' && t !== null && !t.ended;
    const word = t?.word ?? '';
    const revealed = t?.revealed ?? 0;
    const drawer = t?.drawer ?? null;
    const isDrawer = running && receiver === drawer;
    const mayGuess =
      running &&
      t !== null &&
      t.members.includes(receiver) &&
      receiver !== t.drawer &&
      !t.solved.includes(receiver);
    return {
      status: this.state === 'ended' ? 'ended' : 'running',
      turnNumber: this.currentTurnNumber(),
      totalTurns: this.turnOrder.length,
      turnOrder: [...this.turnOrder],
      drawer: running ? drawer : null,
      // R30: the drawer sees the full word; every other receiver sees the
      // underscore mask (revealed letters at random positions, R22).
      word: isDrawer ? word : '',
      mask: isDrawer ? '' : maskFromPlan(word, t?.revealPlan ?? [], revealed),
      revealed,
      solved: t?.solved ? [...t.solved] : [],
      mayGuess,
      feed: t?.feed ? [...t.feed] : [],
      scores: this.scoreboard(),
      remainingSec: running && t ? Math.max(0, Math.ceil((t.deadlineMs - nowMs) / 1000)) : 0,
    };
  }

  // ---------------------------------------------------------------- internals

  /** Join-order × rounds drawer schedule (R21): [r0,r1,…,r0,r1,…]. */
  private buildSchedule(seats: readonly GamePlayer[]): string[] {
    const out: string[] = [];
    const total = this.config.rounds * seats.length;
    for (let i = 0; i < total; i += 1) out.push(seats[i % seats.length]?.socketId ?? '');
    return out;
  }

  private activeTurn(): ActiveTurn | null {
    return this.state === 'running' && this.turn !== null && !this.turn.ended ? this.turn : null;
  }

  private normalizePlayers(players: readonly GamePlayer[]): GamePlayer[] {
    if (!Array.isArray(players)) return [];
    const seen = new Set<string>();
    const out: GamePlayer[] = [];
    for (const p of players) {
      if (
        p !== null &&
        typeof p === 'object' &&
        typeof p.socketId === 'string' &&
        p.socketId !== '' &&
        !seen.has(p.socketId)
      ) {
        seen.add(p.socketId);
        out.push({ socketId: p.socketId, name: typeof p.name === 'string' ? p.name : '' });
      }
    }
    return out;
  }

  private beginTurn(seats: readonly GamePlayer[], index: number, nowMs: number): void {
    const scheduled = this.turnOrder[index] ?? '';
    // Edge: the scheduled seat may have left the room — fall back to the first
    // current member (the plan does not test this; documented).
    const drawer = seats.some((p) => p.socketId === scheduled)
      ? scheduled
      : (seats[0]?.socketId ?? '');
    this.turnIndex = index;
    const roundTimeMs = this.config.roundTimeMs;
    const turnNumber = index + 1;
    const word = this.dealer.nextWord() ?? '';
    this.turn = {
      turnNumber,
      drawer,
      word,
      startMs: nowMs,
      deadlineMs: nowMs + roundTimeMs,
      revealed: 0,
      // R22/R30: a fresh random reveal order per turn (seed derived from the
      // game seed + turn index, so replays and later turns differ).
      revealPlan: revealOrder(charLen(word), this.config.seed + index + 1),
      lastSec: Math.floor(roundTimeMs / 1000) + 1, // first tick emits the full seconds
      members: seats.map((p) => p.socketId),
      names: new Map(seats.map((p) => [p.socketId, p.name])),
      solved: [],
      points: {},
      feed: [],
      ended: false,
    };
  }

  private startedInfo(): TurnStartedBase {
    const t = this.turn;
    if (!t) throw new Error('no active turn');
    return {
      turnNumber: t.turnNumber,
      totalTurns: this.turnOrder.length,
      turnOrder: [...this.turnOrder],
      drawer: t.drawer,
    };
  }

  /** End the current turn EXACTLY ONCE (R25) and build its R27 payload. */
  private endTurn(): TurnEndedInfo {
    const t = this.turn;
    if (!t) throw new Error('no active turn');
    t.ended = true;
    return {
      word: t.word,
      solvers: [...t.solved],
      points: { ...t.points },
      scores: this.scoreboard(),
      // The scheduled next drawer (turnOrder is join order × rounds, R21);
      // null when this was the game's last turn.
      nextDrawer: this.turnOrder[this.turnIndex + 1] ?? null,
    };
  }

  /** Cumulative scores in join order (R28): current roster first. */
  private scoreboard(): ScoreboardRow[] {
    const order = this.turn?.members ?? this.roster.map((p) => p.socketId);
    const names = this.turn?.names ?? new Map(this.roster.map((p) => [p.socketId, p.name]));
    const rows: ScoreboardRow[] = [];
    const seen = new Set<string>();
    for (const id of order) {
      if (seen.has(id)) continue;
      seen.add(id);
      rows.push({ socketId: id, name: names.get(id) ?? '', score: this.scores.get(id) ?? 0 });
    }
    // Scoring players who left this turn's roster — stable socket-id order.
    for (const id of [...this.scores.keys()].sort()) {
      if (seen.has(id)) continue;
      seen.add(id);
      rows.push({ socketId: id, name: '', score: this.scores.get(id) ?? 0 });
    }
    return rows;
  }

  /** Join-order rank for tie-breaking (lower = earlier joiner). */
  private rankOf(socketId: string): number {
    const i = this.roster.findIndex((p) => p.socketId === socketId);
    if (i !== -1) return i;
    const members = this.turn?.members ?? [];
    const j = members.indexOf(socketId);
    return j !== -1 ? 1_000_000 + j : 2_000_000;
  }
}
