// Pure host-seat logic (R5). No Socket.IO imports: the handler layer (T07)
// validates wire input and delegates here.
import { compareSecret } from '../util/codes.ts';
import type { Room } from './roomStore.ts';

export type ClaimResult =
  | { ok: true; room: Room; /** Previous holder's socketId, if any (displacement). */ displaced: string | null }
  | { ok: false; reason: 'not-in-room' | 'wrong-key' };

/**
 * Claim the host seat by presenting the correct host key (R5).
 *
 * - The claimant must hold a seat in this room.
 * - The key is compared constant-time (T02); wrong key → guest, state
 *   unchanged, NEVER blocks the caller (the denial is a notice, not a wall).
 * - A claim always succeeds for a correct key: it displaces the current
 *   holder (refresh/disconnect re-claim case). Claiming again with the
 *   correct key is a no-op displacement (displaced === socketId).
 * - The key never appears in any result; only socketIds.
 */
export function claimHost(room: Room, socketId: string, key: unknown): ClaimResult {
  if (typeof socketId !== 'string' || socketId.length === 0) {
    return { ok: false, reason: 'not-in-room' };
  }
  if (!room.players.some((p) => p.socketId === socketId)) {
    return { ok: false, reason: 'not-in-room' };
  }
  if (typeof key !== 'string' || !compareSecret(key, room.hostKey)) {
    return { ok: false, reason: 'wrong-key' };
  }
  const displaced = room.hostHolderSocketId;
  room.hostHolderSocketId = socketId;
  return { ok: true, room, displaced };
}

/**
 * Release the host seat if `socketId` currently holds it (e.g. on leave).
 * Returns true when the seat was held and is now free.
 */
export function releaseHost(room: Room, socketId: string): boolean {
  if (typeof socketId !== 'string' || room.hostHolderSocketId !== socketId) {
    return false;
  }
  room.hostHolderSocketId = null;
  return true;
}

/** True when `socketId` currently holds the host seat. */
export function isHost(room: Room, socketId: unknown): boolean {
  return (
    typeof socketId === 'string' &&
    room.hostHolderSocketId !== null &&
    room.hostHolderSocketId === socketId
  );
}
