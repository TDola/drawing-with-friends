/**
 * Socket.IO event contract shared by server and client.
 * TYPE-ONLY: no runtime code, so both Node's type stripping and Vite can import it.
 * Import with `import type { ... } from '../../shared/src/protocol.ts'`.
 *
 * Phase 1: identity & rooms (plan R3–R8). Naming: `domain:action`.
 */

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
}

/** Server → client events (R8). */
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
}
