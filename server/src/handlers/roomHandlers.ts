// Socket.IO handler layer for Phase-1 rooms (R1, R5, R7, R8).
//
// Thin by design: validates hostile wire input, delegates to the pure
// modules (T02–T05), emits the R8 events. Handlers never throw on bad
// input — malformed payloads are rejected and ignored.
//
// v4 server API: custom events are handled per socket, so everything is
// registered inside `io.on('connection')` (namespace-level `io.on('custom')`
// is NOT supported).
//
// `room:join` semantics (one event, both flows — see protocol.ts):
// - `code: ''`       → CREATE: server generates a random 4-char code (R7).
// - `code: <4-6ch>`  → JOIN that room; well-formed but unknown →
//                      `room-not-found` (a typo never creates a ghost room).
// - Idempotent: re-joining the SAME room returns a fresh snapshot (R7).
// - Rooms have NO seat cap (R3): a 30-person department joins fine, and
//  players can (re-)join mid-game (T28 snapshot).
// - A wrong host key or invalid avatar NEVER blocks joining (R5, R6):
//   the seat is kept and the denial is emitted as a visible notice.
import type { Server as IoServer, Socket } from 'socket.io';
import type {
  ClientToServerEvents,
  Player,
  RoomJoinDeniedReason,
  RoomJoinResult,
  RoomState,
  ServerToClientEvents,
} from '../../../shared/src/protocol.ts';
import { validateAvatar } from '../rooms/avatar.ts';
import { claimHost } from '../rooms/hostSeat.ts';
import type { Room, RoomStore } from '../rooms/roomStore.ts';

type Io = IoServer<ClientToServerEvents, ServerToClientEvents>;
type RoomSocket = Socket<ClientToServerEvents, ServerToClientEvents>;

/** True for plain objects (payloads); rejects null, arrays, primitives. */
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Map a stored seat to the wire `Player` shape (R8): `isHost` from the room, key never. */
function toPlayer(room: Room, socketId: string): Player | undefined {
  const seat = room.players.find((p) => p.socketId === socketId);
  if (seat === undefined) {
    return undefined;
  }
  return {
    socketId: seat.socketId,
    name: seat.name,
    avatar: seat.avatar,
    isHost: room.hostHolderSocketId === seat.socketId,
    joinedAt: seat.joinedAt,
  };
}

/** Authoritative full snapshot (R7): every seat, in join order. */
function toState(room: Room): RoomState {
  return {
    code: room.code,
    players: room.players
      .map((p) => toPlayer(room, p.socketId))
      .filter((p): p is Player => p !== undefined),
  };
}

/** Fold the store's internal reasons into the wire denial reasons (R8). */
function mapJoinFailure(
  reason: 'not-found' | 'already-in-room' | 'bad-name' | 'bad-socket',
): RoomJoinDeniedReason {
  switch (reason) {
    case 'not-found':
      return 'room-not-found';
    case 'bad-name':
      return 'bad-name';
    case 'already-in-room':
    case 'bad-socket':
      // Defensive: the caller is always seated in a real room here.
      return 'already-in-room';
  }
}

/** Ack the denial and emit the same-socket notice (R8). */
function rejectJoin(
  socket: RoomSocket,
  ack: (result: RoomJoinResult) => void,
  reason: RoomJoinDeniedReason,
): void {
  socket.emit('room:join:denied', reason);
  ack({ ok: false, reason });
}

/**
 * Register the Phase-1 room handlers on `io`.
 * `hostKey` is the server's single host key (T02/R4) stamped onto new rooms.
 */
export function registerRoomHandlers(io: Io, store: RoomStore, hostKey: string): void {
  io.on('connection', (socket: RoomSocket) => {
    // ---------------------------------------------------------------- join
    socket.on('room:join', (payload: unknown, ack?: (result: RoomJoinResult) => void) => {
      // Hostile/legacy clients may omit the ack callback; never call it blindly.
      const safeAck: (result: RoomJoinResult) => void =
        typeof ack === 'function' ? ack : () => {};

      const record = isRecord(payload) ? payload : {};
      const code = record['code'];
      const name = record['name'];
      const presentedKey = record['hostKey'];
      const presentedAvatar = record['avatar'];

      // Code: '' (create) or a well-formed 4–6 char code (join). (R3)
      // Room codes are case-insensitive (R3): validate the normalized form.
      if (typeof code !== 'string' || (code !== '' && !store.isValidCode(code.toUpperCase()))) {
        return rejectJoin(socket, safeAck, 'bad-code');
      }
      if (!store.isValidName(name)) {
        return rejectJoin(socket, safeAck, 'bad-name');
      }

      const current = store.roomOfSocket(socket.id);
      const normalizedCode = code === '' ? null : code.toUpperCase();
      // One seat per socket (R3): no second room while already seated.
      if (current !== undefined && (normalizedCode === null || current.code !== normalizedCode)) {
        return rejectJoin(socket, safeAck, 'already-in-room');
      }

      let room: Room;
      let isNewSeat = true;

      if (normalizedCode === null) {
        // CREATE flow: server picks the random code (R7, R8).
        const created = store.createRoom({ hostKey });
        if (!created.ok) {
          // Effectively unreachable (5 random 4-char attempts).
          return rejectJoin(socket, safeAck, 'bad-code');
        }
        room = created.room;
      } else if (current !== undefined) {
        room = current; // idempotent re-join of the same room (R7)
        isNewSeat = false;
      } else {
        const existing = store.getRoom(code);
        if (existing === undefined) {
          return rejectJoin(socket, safeAck, 'room-not-found');
        }
        room = existing;
      }

      const joined = store.joinRoom(room.code, name, socket.id);
      if (!joined.ok) {
        return rejectJoin(socket, safeAck, mapJoinFailure(joined.reason));
      }

      socket.join(room.code);

      // Avatar (R6): validated (T04); a bad avatar keeps the seat, no avatar.
      if (presentedAvatar !== undefined) {
        const avatarCheck = validateAvatar(presentedAvatar);
        if (avatarCheck.ok) {
          store.setAvatar(socket.id, avatarCheck.dataUrl);
        } else {
          socket.emit('avatar:set:denied', 'invalid');
        }
      }

      // Host key (R5): correct → claim the seat now; wrong → guest + notice.
      let hostKeyClaimed = false;
      if (presentedKey !== undefined) {
        const claim = claimHost(room, socket.id, presentedKey);
        if (claim.ok) {
          hostKeyClaimed = true;
        } else {
          socket.emit('host:claim:denied', claim.reason);
        }
      }

      // Computed AFTER avatar/host changes so `isHost`/`avatar` are final.
      const self = toPlayer(room, socket.id);
      if (self === undefined) {
        // Defensive: joinRoom just added this seat.
        return rejectJoin(socket, safeAck, 'bad-name');
      }

      // Broadcasts reflect the final seat state. `socket.broadcast` targets
      // the room members EXCEPT the joiner (v4 has no except-socket; the
      // joiner's own state arrives via the ack, which is authoritative, R7).
      if (isNewSeat) {
        socket.broadcast.to(room.code).emit('player:joined', self);
      }
      if (hostKeyClaimed) {
        io.to(room.code).emit('host:claimed', self);
      }
      if (isNewSeat || hostKeyClaimed) {
        socket.broadcast.to(room.code).emit('room:state', toState(room));
      }

      safeAck({ ok: true, state: toState(room), hostKeyClaimed });
    });

    // --------------------------------------------------------------- claim
    socket.on('host:claim', (payload: unknown) => {
      const presentedKey = isRecord(payload) ? payload['hostKey'] : undefined;
      const room = store.roomOfSocket(socket.id);
      if (room === undefined) {
        socket.emit('host:claim:denied', 'not-in-room');
        return;
      }
      const claim = claimHost(room, socket.id, presentedKey);
      if (!claim.ok) {
        socket.emit('host:claim:denied', claim.reason);
        return;
      }
      const holder = toPlayer(room, socket.id);
      if (holder === undefined) {
        return; // Defensive: claimHost just verified membership.
      }
      // Displaced holders (if any) learn their new role from the snapshot.
      io.to(room.code).emit('host:claimed', holder);
      io.to(room.code).emit('room:state', toState(room));
    });

    // -------------------------------------------------------------- avatar
    socket.on('avatar:set', (payload: unknown) => {
      const room = store.roomOfSocket(socket.id);
      if (room === undefined) {
        return; // Not seated: nothing to change; stay silent.
      }
      const presented = isRecord(payload) ? payload['avatar'] : undefined;
      const check = validateAvatar(presented);
      if (!check.ok) {
        // Seat and old avatar are kept (R6); this is a visible notice.
        socket.emit('avatar:set:denied', 'invalid');
        return;
      }
      store.setAvatar(socket.id, check.dataUrl);
      const updated = toPlayer(room, socket.id);
      if (updated !== undefined) {
        io.to(room.code).emit('avatar:updated', updated);
      }
    });

    // ------------------------------------------------------------ disconnect
    socket.on('disconnect', () => {
      const left = store.leaveRoom(socket.id);
      if (!left.ok || left.left === null) {
        return; // Was not seated (or the room closed with it).
      }
      const room = left.left;
      io.to(room.code).emit('player:left', socket.id);
      // Snapshot keeps `isHost` consistent when the leaver held the seat.
      io.to(room.code).emit('room:state', toState(room));
    });
  });
}
