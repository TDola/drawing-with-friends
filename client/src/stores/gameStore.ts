// T29 — Game store: one authoritative client-side game view (R22, R26–R28, R31).
//
// `reduceGame(state, event, payload)` is a PURE, defensive reducer: it folds the
// R27/R31 server events into a plain `GameState` and NEVER throws — unknown
// events and malformed payloads return the state unchanged. This mirrors the
// `useRoomState` lobby reducer (T13) and keeps the `.vue` screens thin.
//
// The reactive wrapper `useGame` owns attach/detach of the socket listeners so
// components only render `state`.
//
// Identity note: the reducer is identity-agnostic (it never needs "my" socket
// id). The drawer's full word arrives in `turn:started.word` (R30); a
// guesser's view lives in `state.mask` — the server sends it as an
// underscore skeleton in `turn:started.mask` and keeps it up to date via
// `word:revealed.mask` (revealed letters at RANDOM positions, R22/R30). My
// own solved state / points arrive via the private `guess:accepted` and are
// kept as `lastCorrect` (the C5 "got it! +N" banner).

import { shallowRef, type Ref } from 'vue';
import type {
  GameView,
  GuessFeedEntry,
  ScoreboardRow,
  TurnEndedInfo,
  TurnStartedInfo,
  WordRevealedInfo,
} from '../../../shared/src/protocol.ts';
import type { GameSocket } from '../composables/useSocket.ts';

/** The turn-end overlay payload (C6): word, who solved, points, next drawer. */
export interface LastTurn {
  word: string;
  solvers: string[];
  points: Record<string, number>;
  /** The scheduled next drawer (socket id), null on the game's last turn. */
  nextDrawer: string | null;
}

export type GameStatus = 'idle' | 'running' | 'ended';

export interface GameState {
  status: GameStatus;
  /** 1-based index of the current (or last) turn. */
  turnNumber: number;
  totalTurns: number;
  /** Ordered drawer socket ids for the whole game (R21). */
  turnOrder: string[];
  /** Current drawer (socket id), null when none/ended. */
  drawer: string | null;
  /** The word AS I KNOW IT: full word for the drawer, '' for guessers (R30). */
  word: string;
  /**
   * The guessers' skeleton: revealed letters at RANDOM positions with `_`
   * holes for the hidden ones (R22/R30). '' for the drawer / idle.
   */
  mask: string;
  /** Letters revealed so far (R22). */
  revealed: number;
  /** Players who solved the current turn (socket ids). */
  solved: string[];
  /** Wrong-guess feed, newest last, cap 20 (R26). */
  feed: GuessFeedEntry[];
  /** Cumulative scores, join order (R28). */
  scores: ScoreboardRow[];
  /** Authoritative remaining seconds (R31); the client may interpolate. */
  remainingSec: number;
  /** The turn-end overlay (C6); non-null ⇒ show it. Cleared by next turn / game over. */
  lastTurn: LastTurn | null;
  /** My most-recent correct guess (C5 "got it! +N"); null when none this turn. */
  lastCorrect: { points: number } | null;
  /** Final scoreboard (game:ended); null until the game is over. */
  finalScoreboard: ScoreboardRow[] | null;
}

const FEED_CAP = 20;

export function createInitialGameState(): GameState {
  return {
    status: 'idle',
    turnNumber: 0,
    totalTurns: 0,
    turnOrder: [],
    drawer: null,
    word: '',
    mask: '',
    revealed: 0,
    solved: [],
    feed: [],
    scores: [],
    remainingSec: 0,
    lastTurn: null,
    lastCorrect: null,
    finalScoreboard: null,
  };
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function asString(v: unknown): string {
  return typeof v === 'string' ? v : '';
}

function asInt(v: unknown): number {
  return typeof v === 'number' && Number.isFinite(v) ? Math.floor(v) : 0;
}

function asStringArray(v: unknown): string[] {
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
}

function asFeed(v: unknown): GuessFeedEntry[] {
  if (!Array.isArray(v)) return [];
  const out: GuessFeedEntry[] = [];
  for (const e of v) {
    if (isRecord(e) && typeof e['socketId'] === 'string') {
      out.push({
        socketId: e['socketId'],
        name: asString(e['name']),
        guess: asString(e['guess']),
      });
    }
  }
  return out;
}

function asScores(v: unknown): ScoreboardRow[] {
  if (!Array.isArray(v)) return [];
  const out: ScoreboardRow[] = [];
  for (const r of v) {
    if (isRecord(r) && typeof r['socketId'] === 'string') {
      out.push({
        socketId: r['socketId'],
        name: asString(r['name']),
        score: asInt(r['score']),
      });
    }
  }
  return out;
}

function asPointsMap(v: unknown): Record<string, number> {
  if (!isRecord(v)) return {};
  const out: Record<string, number> = {};
  for (const [k, val] of Object.entries(v)) {
    if (typeof val === 'number' && Number.isFinite(val)) out[k] = val;
  }
  return out;
}

function isTurnStarted(v: unknown): v is TurnStartedInfo {
  return (
    isRecord(v) &&
    typeof v['turnNumber'] === 'number' &&
    typeof v['totalTurns'] === 'number' &&
    Array.isArray(v['turnOrder']) &&
    typeof v['drawer'] === 'string'
  );
}

function isWordRevealed(v: unknown): v is WordRevealedInfo {
  return isRecord(v) && typeof v['count'] === 'number' && typeof v['mask'] === 'string';
}

function isTurnEnded(v: unknown): v is TurnEndedInfo {
  return (
    isRecord(v) &&
    typeof v['word'] === 'string' &&
    Array.isArray(v['solvers']) &&
    isRecord(v['points']) &&
    Array.isArray(v['scores'])
  );
}

/**
 * Pure game reducer (R22, R26–R28, R31).
 *
 * Guarantees:
 * - never throws for ANY `event`/`payload` shape;
 * - unknown events → the SAME state object is returned (no-op);
 * - malformed payloads → the state is unchanged for that event;
 * - every recognized event returns a NEW object (immutable).
 */
export function reduceGame(state: GameState, event: string, payload: unknown): GameState {
  switch (event) {
    case 'turn:started': {
      if (!isTurnStarted(payload)) return state;
      return {
        ...state,
        status: 'running',
        turnNumber: asInt(payload.turnNumber),
        totalTurns: asInt(payload.totalTurns),
        turnOrder: asStringArray(payload.turnOrder),
        drawer: asString(payload.drawer) || null,
        // R30: my word view (full for the drawer, '' for a guesser) and the
        // guesser skeleton (all underscores — the word length is known up front).
        word: asString(payload.word),
        mask: asString(payload.mask),
        revealed: 0,
        solved: [],
        feed: [],
        scores: state.scores,
        remainingSec: state.remainingSec,
        lastTurn: null, // hide the previous turn-end overlay (C6)
        lastCorrect: null,
        finalScoreboard: null,
      };
    }

    case 'word:revealed': {
      if (!isWordRevealed(payload)) return state;
      const count = asInt(payload.count);
      // The server sends the full guesser mask (revealed letters at RANDOM
      // positions, `_` holes) — replace, never merge (the drawer's `word`
      // is a separate field and is never touched here).
      return { ...state, revealed: count, mask: asString(payload.mask) };
    }

    case 'turn:timeleft': {
      if (typeof payload !== 'number' || !Number.isFinite(payload)) return state;
      return { ...state, remainingSec: Math.max(0, Math.floor(payload)) };
    }

    case 'guess:made': {
      if (!isRecord(payload) || typeof payload['socketId'] !== 'string') return state;
      const entry: GuessFeedEntry = {
        socketId: payload['socketId'],
        name: asString(payload['name']),
        guess: asString(payload['guess']),
      };
      // R26: wrong-only feed, cap the last 20 (newest last).
      const feed = [...state.feed, entry].slice(-FEED_CAP);
      return { ...state, feed };
    }

    case 'guess:accepted': {
      // Private (own socket only, R26): my correct guess + points (C5 banner).
      if (!isRecord(payload) || typeof payload['points'] !== 'number') return state;
      return { ...state, lastCorrect: { points: asInt(payload.points) } };
    }

    case 'turn:ended': {
      if (!isTurnEnded(payload)) return state;
      const nextDrawer =
        typeof payload['nextDrawer'] === 'string' && payload['nextDrawer'] !== ''
          ? (payload['nextDrawer'] as string)
          : null;
      return {
        ...state,
        // The word is public once the turn ends (C6 overlay shows it).
        word: asString(payload.word),
        solved: asStringArray(payload.solvers),
        scores: asScores(payload.scores),
        lastTurn: {
          word: asString(payload.word),
          solvers: asStringArray(payload.solvers),
          points: asPointsMap(payload.points),
          nextDrawer,
        },
      };
    }

    case 'game:ended': {
      if (!Array.isArray(payload)) return state;
      return {
        ...state,
        status: 'ended',
        drawer: null,
        remainingSec: 0,
        lastTurn: null, // the game-over scoreboard replaces the turn overlay
        finalScoreboard: asScores(payload),
      };
    }

    default:
      // Unknown event: no-op (defensive).
      return state;
  }
}

/**
 * Restore a full client game view from the (receiver-personalized) join
 * snapshot `GameView` (R22, R29, R30). `null` → the initial (idle) state.
 */
export function stateFromGameView(view: GameView | null | undefined): GameState {
  const base = createInitialGameState();
  if (view === null || view === undefined || !isRecord(view)) return base;
  // A well-formed view always carries a valid status (protocol); anything
  // else is malformed → the initial state, not a half-built one.
  if (view['status'] !== 'running' && view['status'] !== 'ended') return base;

  const scores = asScores(view['scores']);
  return {
    ...base,
    status: view['status'] === 'ended' ? 'ended' : 'running',
    turnNumber: asInt(view['turnNumber']),
    totalTurns: asInt(view['totalTurns']),
    turnOrder: asStringArray(view['turnOrder']),
    drawer: typeof view['drawer'] === 'string' && view['drawer'] !== '' ? view['drawer'] : null,
    word: asString(view['word']),
    mask: asString(view['mask']),
    revealed: asInt(view['revealed']),
    solved: asStringArray(view['solved']),
    feed: asFeed(view['feed']),
    scores,
    remainingSec: asInt(view['remainingSec']),
    lastTurn: null,
    lastCorrect: null,
    finalScoreboard: view['status'] === 'ended' ? scores : null,
  };
}

// ---------------------------------------------------------------------------
// Reactive wrapper
// ---------------------------------------------------------------------------

const GAME_EVENTS = [
  'turn:started',
  'word:revealed',
  'turn:timeleft',
  'guess:made',
  'guess:accepted',
  'turn:ended',
  'game:ended',
] as const;

export interface UseGame {
  readonly state: Ref<GameState>;
  /** Replace the whole view from a join snapshot (`RoomState.game`). */
  set(view: GameView | null | undefined): void;
  /** Apply one server event by name (used by attach; exposed for tests). */
  apply(event: string, payload: unknown): void;
  /** Back to the initial (idle) state. */
  reset(): void;
  attach(socket: GameSocket): void;
  detach(): void;
}

/**
 * Reactive game view. `shallowRef` is deliberate: every update REPLACES the
 * whole state (immutable reducer semantics), so deep reactivity is wasted —
 * and same-reference no-ops stay observable (no pointless re-render).
 */
export function useGame(): UseGame {
  const state = shallowRef<GameState>(createInitialGameState());
  const cleanups: Array<() => void> = [];

  function detach(): void {
    while (cleanups.length > 0) {
      cleanups.pop()?.();
    }
  }

  function apply(event: string, payload: unknown): void {
    state.value = reduceGame(state.value, event, payload);
  }

  function attach(socket: GameSocket): void {
    detach();
    for (const event of GAME_EVENTS) {
      const handler = (payload: unknown): void => apply(event, payload);
      socket.on(event, handler);
      cleanups.push(() => socket.off(event, handler));
    }
  }

  return {
    state,
    set(view: GameView | null | undefined): void {
      state.value = stateFromGameView(view);
    },
    apply,
    reset(): void {
      state.value = createInitialGameState();
    },
    attach,
    detach,
  };
}
