// T11 (C1): user-facing copy for `room:join` denials (R8). Pure so it is
// unit-testable; the .vue screens that display it stay thin (plan invariant 10).

import type { RoomJoinDeniedReason } from '../../../shared/src/protocol.ts';

/** Human-readable message for each join denial reason (R8). Exhaustive. */
export function joinDeniedMessage(reason: RoomJoinDeniedReason): string {
  switch (reason) {
    case 'bad-code':
      return 'That room code is invalid — codes are 4–6 characters (no 0/O/1/I).';
    case 'room-not-found':
      return 'No room with that code exists. Double-check the code with your host.';
    case 'already-in-room':
      return 'You already joined a room — leave it before joining another.';
    case 'bad-name':
      return 'Player name must be 3–24 characters.';
  }
}
