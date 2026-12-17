// Pure room presence store (R3). No Socket.IO imports: the handler layer
// (T07) validates wire input and delegates here.
import { CODE_ALPHABET, generateCode } from '../util/codes.ts';
import { transferHost } from './hostSeat.ts';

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

/** A room. `hostHolderSocketId` is the creator (R4) or the oldest member after handover (R5). */
export interface Room {
  code: string;
  /** Seats in join order. */
  players: RoomPlayer[];
  /** Socket holding the host seat, or null when the room is empty. */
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
      reason: 'not-found' | 'already-in-room' | 'bad-name' | 'bad-socket';
    };

export type LeaveResult =
  | { ok: true; left: Room | null; roomClosed: boolean }
  | { ok: false; reason: 'not-in-room' };

export type AvatarResult =
  | { ok: true; room: Room }
  | { ok: false; reason: 'not-in-room' };

/**
 * In-memory room store: create, join, leave, presence, NO seat cap
 * (R3: a room must comfortably hold 30+ people and accept mid-game
 * joins), one seat per socket, room lookup (R3).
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
   * Create a room and stamp `hostSocketId` (the creator) as its host (R4).
   * The creator is NOT seated here — call `joinRoom` next. When `code` is
   * omitted a random 4-char code is generated (regenerated on collision).
   */
  createRoom(options: { hostSocketId: string; code?: unknown }): CreateResult {
    if (typeof options.hostSocketId !== 'string' || options.hostSocketId.length === 0) {
      return { ok: false, reason: 'bad-code' };
    }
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
      players: [],
      hostHolderSocketId: options.hostSocketId, // creator is host (R4)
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

    room.players.push({ socketId, name, avatar: null, joinedAt: Date.now() });
    this.socketToRoom.set(socketId, room.code);
    return { ok: true, room };
  }

  /**
   * Leave: remove the socket's seat; hand over the host seat if held by
   * this socket (oldest remaining member, R5); delete the room when it
   * becomes empty.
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
    transferHost(room, socketId); // no-op unless the leaver held the seat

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
