// Pure host-seat logic (R4, R5). No Socket.IO imports: the handler layer
// (T07) validates wire input and delegates here.
//
// Host = the player who CREATED the room (R4). There is no shared secret
// and no claim event. When the host leaves, the seat passes to the OLDEST
// remaining member (join order, R5); an empty room has no host.
import type { Room } from './roomStore.ts';

/**
 * Hand over the host seat held by `socketId` (e.g. on leave/disconnect).
 * The leaver's seat is assumed to be REMOVED already (RoomStore filters it
 * out before calling this). The seat passes to the OLDEST remaining
 * member (join order, R5); returns the new holder's socketId, or null when
 * the room is empty. No-op (returns the current holder) when `socketId`
 * does not hold the seat.
 */
export function transferHost(room: Room, leavingSocketId: string): string | null {
  if (room.hostHolderSocketId !== leavingSocketId) {
    return room.hostHolderSocketId;
  }
  const oldest = room.players[0]; // players are kept in join order (R3)
  const next = oldest === undefined ? null : oldest.socketId;
  room.hostHolderSocketId = next;
  return next;
}

/** True when `socketId` currently holds the host seat. */
export function isHost(room: Room, socketId: unknown): boolean {
  return (
    typeof socketId === 'string' &&
    room.hostHolderSocketId !== null &&
    room.hostHolderSocketId === socketId
  );
}
