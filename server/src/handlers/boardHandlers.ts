// Socket.IO handler layer for the shared board (R9–R13, R15–R17).
//
// Thin by design: validates hostile wire input, delegates to the pure
// BoardStore (T15), emits the R10 events. Handlers never throw on bad
// input — malformed payloads are rejected and ignored.
//
// v4 server API: custom events are handled per socket, so everything is
// registered inside `io.on('connection')`.
//
// Semantics:
// - only SEATED sockets may touch the board; a non-seated emit is ignored
//   (with an `invalid` ack where the event is ack-based).
// - `stroke:begin` ack carries the server-assigned id (R9) so the drawer
//   can reference the stroke in `stroke:point`/`stroke:end`.
// - `stroke:point` batches beyond the 1000-point cap are trimmed by the
//   store; only ACCEPTED points are broadcast (R10, R11).
// - `board:clear` is host-gated (R17): non-hosts get an `not-host` ack and
//   the board is untouched.
// - overflow past 500 primitives drops the OLDEST and broadcasts
//   `board:overflow` with the count (R11).
import type { Server as IoServer, Socket } from 'socket.io';
import type {
  BoardClearResult,
  BoardPoint,
  BrushTool,
  ClientToServerEvents,
  ServerToClientEvents,
  StrokeBeginResult,
} from '../../../shared/src/protocol.ts';
import { MAX_POINTS_PER_STROKE } from '../board/boardStore.ts';
import type { BoardStore } from '../board/boardStore.ts';
import type { RoomStore } from '../rooms/roomStore.ts';

type Io = IoServer<ClientToServerEvents, ServerToClientEvents>;
type BoardSocket = Socket<ClientToServerEvents, ServerToClientEvents>;

const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;

// ---------------------------------------------------------------------------
// Payload validation (hostile input: every field is checked, R9–R11)
// ---------------------------------------------------------------------------

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isCoord(value: unknown): boolean {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 1;
}

function isPoint(value: unknown): boolean {
  return Array.isArray(value) && value.length === 2 && isCoord(value[0]) && isCoord(value[1]);
}

function isValidColor(value: unknown): value is string {
  return typeof value === 'string' && HEX_COLOR.test(value);
}

function isValidWidth(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 && value <= 1;
}

function isValidTool(value: unknown): value is BrushTool {
  return value === 'pen' || value === 'eraser';
}

/** A non-empty point batch within the per-stroke cap, all coords in 0..1 (R9, R11). */
function isPointBatch(value: unknown): value is BoardPoint[] {
  return (
    Array.isArray(value) &&
    value.length >= 1 &&
    value.length <= MAX_POINTS_PER_STROKE &&
    value.every(isPoint)
  );
}

// ---------------------------------------------------------------------------
// Handlers
// ---------------------------------------------------------------------------

/** Register the board handlers on `io`. */
export function registerBoardHandlers(io: Io, rooms: RoomStore, board: BoardStore): void {
  io.on('connection', (socket: BoardSocket) => {
    /** The room this socket is seated in, or null (events are ignored). */
    function currentRoom() {
      return rooms.roomOfSocket(socket.id);
    }

    function emitOverflow(code: string, droppedCount: number, total: number): void {
      io.to(code).emit('board:overflow', { droppedCount, total });
    }

    // ----------------------------------------------------------- stroke:begin
    socket.on(
      'stroke:begin',
      (payload: unknown, ack?: (result: StrokeBeginResult) => void) => {
        const safeAck: (result: StrokeBeginResult) => void =
          typeof ack === 'function' ? ack : () => {};
        const room = currentRoom();
        if (room === undefined) {
          return safeAck({ ok: false, reason: 'invalid' });
        }

        const record = isRecord(payload) ? payload : {};
        const color = record['color'];
        const width = record['width'];
        const tool = record['tool'];
        const points = record['points'];

        if (!isValidColor(color) || !isValidWidth(width) || !isValidTool(tool) || !isPointBatch(points)) {
          return safeAck({ ok: false, reason: 'invalid' });
        }

        const result = board.appendStroke(room.code, socket.id, {
          color,
          width,
          tool,
          points: points as BoardPoint[],
        });
        if (!result.ok) {
          return safeAck({ ok: false, reason: 'invalid' });
        }

        io.to(room.code).emit('stroke:begin', {
          id: result.id,
          color,
          width,
          tool,
        });
        safeAck({ ok: true, id: result.id });
      },
    );

    // ----------------------------------------------------------- stroke:point
    socket.on('stroke:point', (payload: unknown) => {
      const room = currentRoom();
      if (room === undefined) {
        return;
      }
      const record = isRecord(payload) ? payload : {};
      const id = record['id'];
      const points = record['points'];
      if (typeof id !== 'string' || id.length === 0 || !isPointBatch(points)) {
        return; // reject + ignore (R10)
      }

      const result = board.appendPoints(room.code, id, points);
      if (!result.ok || result.accepted === 0) {
        return;
      }
      // Broadcast only the accepted slice (over-cap points are dropped, R11).
      io.to(room.code).emit('stroke:point', {
        id,
        points: (points as BoardPoint[]).slice(0, result.accepted),
      });
    });

    // ------------------------------------------------------------- stroke:end
    socket.on('stroke:end', (payload: unknown) => {
      const room = currentRoom();
      if (room === undefined) {
        return;
      }
      const id = isRecord(payload) ? payload['id'] : undefined;
      if (typeof id !== 'string' || id.length === 0) {
        return;
      }

      const result = board.endStroke(room.code, id);
      if (!result.ok) {
        return; // unknown stroke: reject + ignore
      }
      io.to(room.code).emit('stroke:end', id);
      if (result.overflow > 0) {
        emitOverflow(room.code, result.overflow, board.size(room.code));
      }
    });

    // ------------------------------------------------------------- fill:apply
    socket.on('fill:apply', (payload: unknown) => {
      const room = currentRoom();
      if (room === undefined) {
        return;
      }
      const record = isRecord(payload) ? payload : {};
      const seedPoint = record['seedPoint'];
      const color = record['color'];
      if (!isPoint(seedPoint) || !isValidColor(color)) {
        return; // reject + ignore
      }

      const result = board.fill(room.code, seedPoint as BoardPoint, color);
      if (!result.ok) {
        return;
      }
      io.to(room.code).emit('fill:apply', result.op);
      if (result.overflow > 0) {
        emitOverflow(room.code, result.overflow, board.size(room.code));
      }
    });

    // -------------------------------------------------------------- board:clear
    socket.on('board:clear', (ack?: (result: BoardClearResult) => void) => {
      const safeAck: (result: BoardClearResult) => void =
        typeof ack === 'function' ? ack : () => {};
      const room = currentRoom();
      if (room === undefined) {
        return safeAck({ ok: false, reason: 'not-host' });
      }
      // Host-gated (R17): `isHost` is derived from the room, never trusted.
      if (room.hostHolderSocketId !== socket.id) {
        return safeAck({ ok: false, reason: 'not-host' });
      }

      const result = board.clear(room.code);
      safeAck({ ok: true });
      if (result.cleared > 0) {
        io.to(room.code).emit('board:cleared');
      }
    });

    // ------------------------------------------------------------- disconnect
    socket.on('disconnect', () => {
      const room = currentRoom();
      if (room !== undefined) {
        // Abandoned in-flight strokes must not linger (R9/R11 hygiene).
        board.releaseSocket(room.code, socket.id);
      }
    });
  });
}
