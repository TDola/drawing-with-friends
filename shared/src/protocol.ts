/**
 * Socket.IO event contract shared by server and client.
 * TYPE-ONLY: no runtime code, so both Node's type stripping and Vite can import it.
 * Import with `import type { ... } from '../../shared/src/protocol.ts'`.
 *
 * Phase 1: identity & rooms (plan R3–R8). Naming: `domain:action`.
 */

// ---------------------------------------------------------------------------
// Board primitives (R9, R14, R15)
// ---------------------------------------------------------------------------

/** A point in board space: both coordinates normalized to 0..1 (R9). */
export type BoardPoint = [number, number];

/** Draw tools (R15). Fill is a separate primitive kind (R13). */
export type BrushTool = 'pen' | 'eraser';

/**
 * A freehand stroke (R9, R14). `id` is SERVER-ASSIGNED (R9). Eraser strokes
 * are identical in shape and rendered with `destination-out` (R14).
 * `width` is normalized to (0, 1]; the client maps it to pixel size (R15).
 */
export interface Stroke {
  id: string;
  /** Ordered points, each [0..1, 0..1]; ≤1000 per stroke (R11). */
  points: BoardPoint[];
  /** `#RRGGBB` hex (one of the 12 palette swatches, R16). */
  color: string;
  /** Normalized brush width in (0, 1]. */
  width: number;
  tool: BrushTool;
}

/**
 * A flood fill, stored as seed + color — NOT pixels (R13). `id` is
 * SERVER-ASSIGNED (R9). Each client renders the shared primitive list, then
 * floods from the denormalized seed (same list ⇒ same region, R13).
 */
export interface FillOp {
  id: string;
  seedPoint: BoardPoint;
  color: string;
}

/** Any board primitive; per-room ordered list (R9). */
export type BoardPrimitive = Stroke | FillOp;

// ---------------------------------------------------------------------------
// Payload shapes
// ---------------------------------------------------------------------------

/** One room seat as exposed to clients. `isHost` is the only host signal (R5). */
export interface Player {
  /** The player's Socket.IO connection id (their identity for this session). */
  socketId: string;
  /** Display name, 3–24 chars (R3). */
  name: string;
  /** Avatar as 64×64 data URL (png/jpeg/webp), or `null` for the initials fallback (R6). */
  avatar: string | null;
  /** Whether this seat currently holds the host seat (creator, or oldest member after handover, R4/R5). */
  isHost: boolean;
  /** Server time (ms) the seat joined; preserves join/turn order (R3). */
  joinedAt: number;
}

/** Authoritative room snapshot. `room:state` always carries a full list (R7). */
export interface RoomState {
  code: string;
  /** Seats in join order. */
  players: Player[];
  /**
   * Full board primitive list in draw order (R12): the join snapshot MUST
   * include the complete list so a late joiner sees the board.
   */
  board: BoardPrimitive[];
  /**
   * Personalized game view for the receiver (R22, R29, R30): the drawer gets
   * the full word, everyone else the underscore mask; `null` when no game has
   * started in this room. Each receiver gets their OWN personalized snapshot.
   */
  game: GameView | null;
}

// ---------------------------------------------------------------------------
// Payloads: client → server
// ---------------------------------------------------------------------------

/** `room:join` (R8). `avatar` is optional; a bad avatar never blocks joining. */
export interface RoomJoinPayload {
  /**
   * Room code (4–6 unambiguous chars) to join — `''` means CREATE: the
   * server generates the code (the client's "create room" flow) and the
   * creator becomes the room's host (R4). A
   * well-formed code with no matching room is denied (`room-not-found`),
   * so a mistyped code never creates a ghost room. Re-joining your own
   * room is idempotent (fresh snapshot, R7).
   */
  code: string;
  name: string;
  /** 64×64 data URL (png/jpeg/webp, ≤16 KB), optional. */
  avatar?: string;
}

/** `avatar:set` (R8, R6): change my avatar while in the room. */
export interface AvatarSetPayload {
  avatar: string;
}

// ---------------------------------------------------------------------------
// Board payloads (R10, R11, R12, R15, R16, R17)
// ---------------------------------------------------------------------------

/**
 * `stroke:begin` (R10): start a new stroke. The server assigns the id (R9)
 * and returns it via ack so `stroke:point`/`stroke:end` can reference it.
 * `points` carries the initial point batch (1..1000, R11).
 */
export interface StrokeBeginPayload {
  color: string;
  width: number;
  tool: BrushTool;
  points: BoardPoint[];
}

/** Ack of `stroke:begin`: server-assigned id on success (R9). */
export type StrokeBeginResult =
  | { ok: true; id: string }
  | { ok: false; reason: 'invalid' };

/** `stroke:point` (R10): a batched chunk of points for an in-flight stroke. */
export interface StrokePointPayload {
  id: string;
  /** Batched points (R10); each [0..1, 0..1]. */
  points: BoardPoint[];
}

/** `stroke:end` (R10): finish an in-flight stroke. */
export interface StrokeEndPayload {
  id: string;
}

/** `fill:apply` (R10, R13): flood fill from a normalized seed point. */
export interface FillApplyPayload {
  seedPoint: BoardPoint;
  color: string;
}

/** `board:clear` (R17) ack: host-gated; non-hosts are denied (R5, R17). */
export type BoardClearResult =
  | { ok: true }
  | { ok: false; reason: 'not-host' };

/** `board:overflow` (R11): the oldest primitives were dropped to keep the cap. */
export interface BoardOverflowInfo {
  /** How many oldest primitives were dropped. */
  droppedCount: number;
  /** Primitive count in the room after the drop (≤500, R11). */
  total: number;
}

// ---------------------------------------------------------------------------
// Game (R18–R31)
// ---------------------------------------------------------------------------

/** `game:start` (R18, host-gated). Raw words are parsed server-side (R19). */
export interface GameStartPayload {
  /** Raw words list: split on commas/newlines, trim, dedupe, cap 50 (R19). */
  words: string;
  /** Rounds, integer 1–10, default 3 (R18). */
  rounds: number;
  /** Round time in seconds, integer 10–300, default 60 (R18). */
  roundTime: number;
  /** Set true when the host explicitly accepts the word shortfall and starts anyway (R20). */
  force?: boolean;
}

/**
 * R20 sufficiency, exact numbers so server and client warnings agree:
 * a full game needs `rounds × players` unique words (R20).
 */
export interface GameSufficiencyWarning {
  /** Parsed unique word count after the R19 rules. */
  have: number;
  /** Words needed for a full game: rounds × players (R20). */
  need: number;
  /** `need − have` (always > 0 in a warning). */
  shortfall: number;
}

/** Ack of `game:start`. */
export type GameStartResult =
  | { ok: true }
  | { ok: false; reason: 'not-host' }
  | { ok: false; reason: 'invalid'; error: string }
  | { ok: false; reason: 'insufficient-words'; warning: GameSufficiencyWarning }
  | { ok: false; reason: 'game-running' };

/** `guess:submit` (R23): 2–30 chars, non-drawer, case- and diacritic-insensitive. */
export interface GuessSubmitPayload {
  word: string;
}

/** Ack of `guess:submit`; on success the server ALSO emits private `guess:accepted` (R26). `wrong` = valid guess, wrong word (broadcast as `guess:made`, R26). */
export type GuessSubmitResult =
  | { ok: true; points: number; solved: true }
  | { ok: false; reason: 'invalid' | 'drawer' | 'already-solved' | 'not-in-turn' | 'wrong' };

/** R26 feed entry: ONLY wrong guesses are broadcast (newest last, cap 20). */
export interface GuessFeedEntry {
  socketId: string;
  /** Name at the time of the guess (kept for the feed; C5). */
  name: string;
  /** The submitted guess, as sent (R23). */
  guess: string;
}

/** R28 scoreboard row: cumulative score per player. */
export interface ScoreboardRow {
  socketId: string;
  name: string;
  score: number;
}

/** `turn:started` base payload (R27). */
export interface TurnStartedBase {
  /** 1-based index of the current turn. */
  turnNumber: number;
  /** Total turns in the game: rounds × players (R21). */
  totalTurns: number;
  /** Ordered drawer socket ids for the WHOLE game, join order per round (R21). */
  turnOrder: string[];
  /** The current drawer (socket id). */
  drawer: string;
}

/**
 * `turn:started` as RECEIVED — personalized per receiver (R30): the drawer
 * gets the full current word in `word`; every other receiver gets `word: ''`
 * plus an all-underscore `mask` (one `_` per letter, so guessers know the
 * word length from the first moment — letters fill in randomly via
 * `word:revealed`). Emitted socket-by-socket.
 */
export interface TurnStartedInfo extends TurnStartedBase {
  /** The receiver's word view (R30): full word for the drawer, `''` otherwise. */
  word: string;
  /** The guessers' skeleton: one `_` per letter (`''` for the drawer). */
  mask: string;
}

/** `word:revealed` (R22): reveal progress + the guessers' current mask (R30). */
export interface WordRevealedInfo {
  /** Letters revealed so far. */
  count: number;
  /**
   * The guessers' word view: revealed letters at RANDOM positions, `_` for
   * every hidden letter (R30). One code point per letter.
   */
  mask: string;
}

/** `turn:ended` (R27, R28). */
export interface TurnEndedInfo {
  /** The word of the turn (always known to everyone once the turn ends). */
  word: string;
  /** Solved this turn, in solve order (socket ids). */
  solvers: string[];
  /** Points earned this turn, socket id → points (solvers only; R24). */
  points: Record<string, number>;
  /** Cumulative scores after this turn (R28). */
  scores: ScoreboardRow[];
  /**
   * The NEXT drawer's socket id (scheduled seat), or `null` when this was the
   * last turn of the game. The server holds the turn-end state for a moment
   * before starting the next turn, so clients can announce who is up next.
   */
  nextDrawer: string | null;
}

/**
 * Receiver-personalized game view, included in join snapshots (R22, R29, R30).
 * The drawer sees the full `word`; every other receiver sees `word: ''` plus
 * the `mask` (revealed letters at random positions, `_` for hidden ones).
 * Never a whole word list (R30).
 */
export interface GameView {
  status: 'running' | 'ended';
  /** 1-based turn number (current turn when running, last turn when ended). */
  turnNumber: number;
  totalTurns: number;
  /** Ordered drawer socket ids for the whole game (R21). */
  turnOrder: string[];
  /** Current drawer when running (socket id), null when ended. */
  drawer: string | null;
  /** The receiver's word view: full word for the drawer, `''` for guessers (R30). */
  word: string;
  /** The guessers' skeleton (revealed letters + `_` holes); `''` for the drawer. */
  mask: string;
  /** How many letters revealed so far (R22). */
  revealed: number;
  /** Players who solved the current turn (socket ids). */
  solved: string[];
  /** Whether this receiver may guess in the current turn (spectators: false, R29). */
  mayGuess: boolean;
  /** Wrong-guess feed, newest last, cap 20 (R26). */
  feed: GuessFeedEntry[];
  /** Cumulative scores in join order (R28). */
  scores: ScoreboardRow[];
  /** Seconds remaining on the current turn at snapshot time (R31). */
  remainingSec: number;
}

// ---------------------------------------------------------------------------
// Results & reasons
// ---------------------------------------------------------------------------

/** Why a join was denied (R3, R8). Rooms have no seat cap (R3), so there is no 'room-full' reason.
 * (There is no host-key denial: hosts are creators, R4 — there is nothing to present.) */
export type RoomJoinDeniedReason =
  | 'bad-code'
  | 'room-not-found'
  | 'already-in-room'
  | 'bad-name';

/** Ack of `room:join`: full snapshot on success, reason on denial (R7, R8). */
export type RoomJoinResult =
  | { ok: true; state: RoomState }
  | { ok: false; reason: RoomJoinDeniedReason };

/** Why an avatar change was rejected (R6): seat is kept, avatar stays unchanged. */
export type AvatarSetDeniedReason = 'invalid';

// ---------------------------------------------------------------------------
// Socket.IO event maps
// ---------------------------------------------------------------------------

/**
 * Client → server events.
 * `room:join` is ack-based (reconnect snapshot, R7); denied joins also emit
 * `room:join:denied` on the same socket so the UI can show a notice.
 */
export interface ClientToServerEvents {
  'room:join': (payload: RoomJoinPayload, ack: (result: RoomJoinResult) => void) => void;
  'avatar:set': (payload: AvatarSetPayload) => void;
  /** Start a stroke; ack carries the server-assigned id (R9, R10). */
  'stroke:begin': (payload: StrokeBeginPayload, ack: (result: StrokeBeginResult) => void) => void;
  /** Batched points for an in-flight stroke (R10). */
  'stroke:point': (payload: StrokePointPayload) => void;
  /** Finish an in-flight stroke (R10). */
  'stroke:end': (payload: StrokeEndPayload) => void;
  /** Apply a flood fill (R10, R13). */
  'fill:apply': (payload: FillApplyPayload) => void;
  /** Clear the board — host-gated (R17); ack `not-host` for non-hosts. */
  'board:clear': (ack: (result: BoardClearResult) => void) => void;

  // ---- game (R18–R23, R26)
  /** Start the game — host-gated (R18); re-send with `force: true` to start despite a shortfall (R20). */
  'game:start': (payload: GameStartPayload, ack: (result: GameStartResult) => void) => void;
  /** Submit a guess (R23). Ack is the private correct/incorrect result (R26). */
  'guess:submit': (payload: GuessSubmitPayload, ack: (result: GuessSubmitResult) => void) => void;
}

/** Server → client events (R8, R10, R11). */
export interface ServerToClientEvents {
  /** Denied `room:join` (visible notice; the socket is not disconnected). */
  'room:join:denied': (reason: RoomJoinDeniedReason) => void;
  /** Authoritative room snapshot (e.g. after host handover, R5). */
  'room:state': (state: RoomState) => void;
  /** Broadcast: a new seat joined the room. */
  'player:joined': (player: Player) => void;
  /** Broadcast: a seat left the room (identified by socket id). */
  'player:left': (socketId: string) => void;
  /** Own socket only: avatar change was rejected; seat and old avatar kept (R6). */
  'avatar:set:denied': (reason: AvatarSetDeniedReason) => void;
  /** Broadcast: a player's avatar changed. */
  'avatar:updated': (player: Player) => void;

  // ---- board (R10)
  /** Broadcast: a new stroke started (meta only; points arrive via `stroke:point`). */
  'stroke:begin': (stroke: { id: string; color: string; width: number; tool: BrushTool }) => void;
  /** Broadcast: a batch of points for an in-flight stroke (R10, batched). */
  'stroke:point': (chunk: { id: string; points: BoardPoint[] }) => void;
  /** Broadcast: an in-flight stroke finished (the stroke is now part of the board list). */
  'stroke:end': (id: string) => void;
  /** Broadcast: a fill was applied; re-render the list, then flood from the seed (R13). */
  'fill:apply': (op: FillOp) => void;
  /** Broadcast: the host cleared the board (R17); the board list is now empty. */
  'board:cleared': () => void;
  /** Broadcast (R11): oldest primitives dropped to keep the 500 cap. */
  'board:overflow': (info: BoardOverflowInfo) => void;

  // ---- game (R22, R26–R28, R31)
  /** Broadcast: a turn started (R27). Personalized per receiver (R30). */
  'turn:started': (info: TurnStartedInfo) => void;
  /** Broadcast: reveal progressed (R22, server-ticked); `count` = letters revealed, `mask` = the guessers' underscore mask (R30). */
  'word:revealed': (info: WordRevealedInfo) => void;
  /** Broadcast (R31): authoritative countdown tick, every 1 s. */
  'turn:timeleft': (remainingSec: number) => void;
  /** Broadcast: a WRONG guess was submitted (R26 feed, cap 20). */
  'guess:made': (entry: GuessFeedEntry) => void;
  /** Own socket only (R26): the guess was correct (points, solved). */
  'guess:accepted': (result: { points: number; solved: true }) => void;
  /** Broadcast: the turn ended (R27, R28). */
  'turn:ended': (info: TurnEndedInfo) => void;
  /** Broadcast: the game ended; final scoreboard, highest first (R27, R28). */
  'game:ended': (scoreboard: ScoreboardRow[]) => void;
}
