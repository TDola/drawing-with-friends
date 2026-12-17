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
}
