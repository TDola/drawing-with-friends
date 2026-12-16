// Pure room presence store (R3). No Socket.IO imports: the handler layer
// (T07) validates wire input and delegates here.
import { CODE_ALPHABET, generateCode } from '../util/codes.ts';

/** Max seats per room (R3). */
export const MAX_SEATS = 8;
/** Name length bounds (R3). */
export const NAME_MIN_LEN = 3;
export const NAME_MAX_LEN = 24;
/** Code length bounds (R3). */
export const CODE_MIN_LEN = 4;
export const CODE_MAX_LEN = 6;

const ALPHABET = new Set<string>(CODE_ALPHABET);

/** A seat in a room. `joinedAt` preserves join order (used later for turn order). */
export interface RoomPlayer {
  socketId: string;
  name: string;
  avatar: string | null;
  joinedAt: number;
}

/** A room. `hostKey` is stamped at creation so host claiming (T05) stays pure. */
export interface Room {
  code: string;
  hostKey: string;
  /** Seats in join order. */
  players: RoomPlayer[];
  /** Socket holding the host seat, or null when unclaimed. */
  hostHolderSocketId: string | null;
  createdAt: number;
}

export type CreateResult =
  | { ok: true; room: Room }
  | { ok: false; reason: 'bad-code' | 'code-taken' };

export type JoinResult =
  | { ok: true; room: Room }
  | {
      ok: false;
      reason: 'not-found' | 'full' | 'already-in-room' | 'bad-name' | 'bad-socket';
    };

export type LeaveResult =
  | { ok: true; left: Room | null; roomClosed: boolean }
  | { ok: false; reason: 'not-in-room' };

export type AvatarResult =
  | { ok: true; room: Room }
  | { ok: false; reason: 'not-in-room' };

/**
 * In-memory room store: create, join, leave, presence, ≤8 seats,
 * one seat per socket, room lookup (R3).
 *
 * Concurrency model: single process, synchronous methods — no locks needed.
 */
export class RoomStore {
  private rooms = new Map<string, Room>();
  /** Reverse index socketId → room code (enforces one seat per socket). */
  private socketToRoom = new Map<string, string>();

  /** True when `code` is a 4–6 char string over the unambiguous alphabet. */
  isValidCode(code: unknown): code is string {
    if (typeof code !== 'string' || code.length < CODE_MIN_LEN || code.length > CODE_MAX_LEN) {
      return false;
    }
    for (const ch of code) {
      if (!ALPHABET.has(ch)) {
        return false;
      }
    }
    return true;
  }

  /** True when `name` is a string of 3–24 characters. */
  isValidName(name: unknown): name is string {
    return (
      typeof name === 'string' &&
      name.length >= NAME_MIN_LEN &&
      name.length <= NAME_MAX_LEN
    );
  }

  /**
   * Create a room. `hostKey` is the server's shared host key (T02), stamped
   * onto the room so T05 can compare without globals. When `code` is omitted
   * a random 4-char code is generated (regenerated on the rare collision).
   */
  createRoom(options: { hostKey: string; code?: unknown }): CreateResult {
    const supplied = options.code;
    let code: string | null = null;

    if (supplied !== undefined) {
      const normalized = typeof supplied === 'string' ? supplied.toUpperCase() : null;
      if (!this.isValidCode(normalized)) {
        return { ok: false, reason: 'bad-code' };
      }
      if (this.rooms.has(normalized)) {
        return { ok: false, reason: 'code-taken' };
      }
      code = normalized;
    } else {
      for (let attempt = 0; attempt < 5; attempt += 1) {
        const candidate = generateCode(4);
        if (!this.rooms.has(candidate)) {
          code = candidate;
          break;
        }
      }
      if (code === null) {
        return { ok: false, reason: 'code-taken' };
      }
    }

    const room: Room = {
      code,
      hostKey: options.hostKey,
      players: [],
      hostHolderSocketId: null,
      createdAt: Date.now(),
    };
    this.rooms.set(code, room);
    return { ok: true, room };
  }

  /** Case-insensitive room lookup. */
  getRoom(code: string): Room | undefined {
    return this.rooms.get(code.toUpperCase());
  }

  /** The room a socket is a member of, if any (presence). */
  roomOfSocket(socketId: string): Room | undefined {
    const code = this.socketToRoom.get(socketId);
    return code === undefined ? undefined : this.rooms.get(code);
  }

  /**
   * Join a room by code. Re-joining the SAME room is idempotent (no dup seat);
   * joining any OTHER room while already seated is rejected (one seat per socket).
   */
  joinRoom(code: string, name: string, socketId: string): JoinResult {
    if (!this.isValidName(name)) {
      return { ok: false, reason: 'bad-name' };
    }
    if (typeof socketId !== 'string' || socketId.length === 0) {
      return { ok: false, reason: 'bad-socket' };
    }

    const room = this.getRoom(code);
    if (room === undefined) {
      return { ok: false, reason: 'not-found' };
    }

    const existing = this.socketToRoom.get(socketId);
    if (existing !== undefined) {
      return existing === room.code
        ? { ok: true, room }
        : { ok: false, reason: 'already-in-room' };
    }

    if (room.players.length >= MAX_SEATS) {
      return { ok: false, reason: 'full' };
    }

    room.players.push({ socketId, name, avatar: null, joinedAt: Date.now() });
    this.socketToRoom.set(socketId, room.code);
    return { ok: true, room };
  }

  /**
   * Leave: remove the socket's seat; clear the host seat if held by this
   * socket; delete the room when it becomes empty.
   */
  leaveRoom(socketId: string): LeaveResult {
    const code = this.socketToRoom.get(socketId);
    if (code === undefined) {
      return { ok: false, reason: 'not-in-room' };
    }
    const room = this.rooms.get(code);
    if (room === undefined) {
      // Defensive: index drift should not happen; clean it up.
      this.socketToRoom.delete(socketId);
      return { ok: false, reason: 'not-in-room' };
    }

    room.players = room.players.filter((p) => p.socketId !== socketId);
    this.socketToRoom.delete(socketId);
    if (room.hostHolderSocketId === socketId) {
      room.hostHolderSocketId = null;
    }

    if (room.players.length === 0) {
      this.rooms.delete(room.code);
      return { ok: true, left: room, roomClosed: true };
    }
    return { ok: true, left: room, roomClosed: false };
  }

  /**
   * Store a validated avatar data URL (or null to clear) for a seated socket.
   * Content validation is T04's job; this only checks presence.
   */
  setAvatar(socketId: string, avatar: string | null): AvatarResult {
    const room = this.roomOfSocket(socketId);
    if (room === undefined) {
      return { ok: false, reason: 'not-in-room' };
    }
    const player = room.players.find((p) => p.socketId === socketId);
    if (player === undefined) {
      return { ok: false, reason: 'not-in-room' };
    }
    player.avatar = avatar;
    return { ok: true, room };
  }
}
