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

/** One room seat as exposed to clients. The host key is NEVER included (R5). */
export interface Player {
  /** The player's Socket.IO connection id (their identity for this session). */
  socketId: string;
  /** Display name, 3–24 chars (R3). */
  name: string;
  /** Avatar as 64×64 data URL (png/jpeg/webp), or `null` for the initials fallback (R6). */
  avatar: string | null;
  /** Whether this seat currently holds the host seat (R5). */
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

/** `room:join` (R8). `hostKey`/`avatar` are optional; a bad key or avatar never blocks joining. */
export interface RoomJoinPayload {
  /**
   * Room code (4–6 unambiguous chars) to join — `''` means CREATE: the
   * server generates the code (the client's "create room" flow). A
   * well-formed code with no matching room is denied (`room-not-found`),
   * so a mistyped code never creates a ghost room. Re-joining your own
   * room is idempotent (fresh snapshot, R7).
   */
  code: string;
  name: string;
  hostKey?: string;
  /** 64×64 data URL (png/jpeg/webp, ≤16 KB), optional. */
  avatar?: string;
}

/** `host:claim` (R8, R5): present the host key to take the host seat. */
export interface HostClaimPayload {
  hostKey: string;
}

/** `avatar:set` (R8, R6): change my avatar while in the room. */
export interface AvatarSetPayload {
  avatar: string;
}

// ---------------------------------------------------------------------------
// Results & reasons
// ---------------------------------------------------------------------------

/** Why a join was denied (R3, R8). Wrong host key is NOT a denial reason (R5).
 * Rooms have no seat cap (R3), so there is no 'room-full' reason. */
export type RoomJoinDeniedReason =
  | 'bad-code'
  | 'room-not-found'
  | 'already-in-room'
  | 'bad-name';

/** Ack of `room:join`: full snapshot on success, reason on denial (R7, R8). */
export type RoomJoinResult =
  | { ok: true; state: RoomState; hostKeyClaimed: boolean }
  | { ok: false; reason: RoomJoinDeniedReason };

/** Why a host claim was denied (R5): visible notice, never a join/seat block. */
export type HostClaimDeniedReason = 'not-in-room' | 'wrong-key';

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
  'host:claim': (payload: HostClaimPayload) => void;
  'avatar:set': (payload: AvatarSetPayload) => void;
}

/** Server → client events (R8). */
export interface ServerToClientEvents {
  /** Denied `room:join` (visible notice; the socket is not disconnected). */
  'room:join:denied': (reason: RoomJoinDeniedReason) => void;
  /** Authoritative room snapshot (e.g. after host-seat changes). */
  'room:state': (state: RoomState) => void;
  /** Broadcast: a new seat joined the room. */
  'player:joined': (player: Player) => void;
  /** Broadcast: a seat left the room (identified by socket id). */
  'player:left': (socketId: string) => void;
  /** Host seat granted to the claimer; previous holder (if any) is displaced (R5). */
  'host:claimed': (player: Player) => void;
  /** Own socket only: host claim denied with a visible-notice reason (R5). */
  'host:claim:denied': (reason: HostClaimDeniedReason) => void;
  /** Own socket only: avatar change was rejected; seat and old avatar kept (R6). */
  'avatar:set:denied': (reason: AvatarSetDeniedReason) => void;
  /** Broadcast: a player's avatar changed. */
  'avatar:updated': (player: Player) => void;
}
