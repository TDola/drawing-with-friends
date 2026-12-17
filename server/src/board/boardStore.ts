// Pure per-room board store (R9, R11, R12). No Socket.IO imports: the
// handler layer (T16) validates wire input and delegates here.
//
// Invariants:
// - per-room ordered `Stroke | FillOp` list, in draw order (R9);
// - ≤500 primitives per room; ≤1000 points per stroke (R11);
// - overflow drops the OLDEST primitives and reports how many, so the
//   handler can broadcast `board:overflow` (R11);
// - ids are server-assigned (R9) — clients never mint ids;
// - snapshots are defensive copies (R12): mutating them cannot touch the store.
import { randomUUID } from 'node:crypto';
import type { BoardPoint, BoardPrimitive, BrushTool, FillOp, Stroke } from '../../../shared/src/protocol.ts';

/** Max primitives (strokes + fills) kept per room (R11). */
export const MAX_PRIMITIVES = 500;
/** Max points per stroke (R11). */
export const MAX_POINTS_PER_STROKE = 1000;

/** An in-flight stroke, not yet part of the room's ordered list. */
interface InflightStroke {
  stroke: Stroke;
  ownerSocketId: string;
}

/** The mutable per-room board. */
interface RoomBoard {
  code: string;
  /** Finished primitives in draw order (R9). */
  primitives: BoardPrimitive[];
  /** Strokes currently being drawn, keyed by server-assigned id. */
  inflight: Map<string, InflightStroke>;
}

export type AppendStrokeResult =
  | { ok: true; id: string; overflow: number }
  | { ok: false; reason: 'too-many-points' };

export type AppendPointsResult =
  | { ok: true; accepted: number; dropped: number }
  | { ok: false; reason: 'unknown-stroke' | 'too-many-points' };

export type EndStrokeResult =
  | { ok: true; overflow: number }
  | { ok: false; reason: 'unknown-stroke' };

export type FillResult =
  | { ok: true; op: FillOp; overflow: number }
  | { ok: false; reason: 'invalid-seed' };

export type ClearResult = { ok: true; cleared: number };

export type ReleaseResult =
  | { ok: true; released: number }
  | { ok: false; reason: 'not-found' };

function isPointArray(value: unknown): value is BoardPoint[] {
  return (
    Array.isArray(value) &&
    value.every(
      (p) =>
        Array.isArray(p) &&
        p.length === 2 &&
        typeof p[0] === 'number' &&
        typeof p[1] === 'number',
    )
  );
}

/**
 * In-memory board store, keyed by (uppercase) room code.
 * Concurrency model: single process, synchronous methods — no locks needed.
 */
export class BoardStore {
  private boards = new Map<string, RoomBoard>();

  private boardFor(code: string): RoomBoard | undefined {
    return this.boards.get(code.toUpperCase());
  }

  private boardAt(code: string): RoomBoard {
    let board = this.boardFor(code);
    if (board === undefined) {
      board = { code: code.toUpperCase(), primitives: [], inflight: new Map() };
      this.boards.set(board.code, board);
    }
    return board;
  }

  /**
   * Start a new stroke (R10 `stroke:begin`). Returns the server-assigned id (R9).
   * A first batch over the 1000-point cap is rejected outright (R11).
   */
  appendStroke(
    code: string,
    socketId: string,
    options: { color: string; width: number; tool: BrushTool; points: BoardPoint[] },
  ): AppendStrokeResult {
    if (!isPointArray(options.points) || options.points.length === 0) {
      return { ok: false, reason: 'too-many-points' };
    }
    if (options.points.length > MAX_POINTS_PER_STROKE) {
      return { ok: false, reason: 'too-many-points' };
    }
    const board = this.boardAt(code);
    const id = randomUUID();
    board.inflight.set(id, {
      stroke: {
        id,
        points: [...options.points],
        color: options.color,
        width: options.width,
        tool: options.tool,
      },
      ownerSocketId: socketId,
    });
    return { ok: true, id, overflow: 0 };
  }

  /**
   * Append a batched point chunk to an in-flight stroke (R10 `stroke:point`).
   * Points beyond the 1000 cap are DROPPED (the stroke stays usable; R11) —
   * the caller decides whether to notice.
   */
  appendPoints(code: string, strokeId: string, points: unknown): AppendPointsResult {
    const board = this.boardFor(code);
    const inflight = board?.inflight.get(strokeId);
    if (inflight === undefined) {
      return { ok: false, reason: 'unknown-stroke' };
    }
    if (!isPointArray(points)) {
      return { ok: false, reason: 'too-many-points' };
    }
    const headroom = Math.max(0, MAX_POINTS_PER_STROKE - inflight.stroke.points.length);
    const accepted = points.slice(0, headroom);
    inflight.stroke.points.push(...accepted);
    return { ok: true, accepted: accepted.length, dropped: points.length - accepted.length };
  }

  /**
   * Finish a stroke (R10 `stroke:end`): move it into the ordered list (R9),
   * dropping the oldest primitives to hold the 500 cap (R11).
   */
  endStroke(code: string, strokeId: string): EndStrokeResult {
    const board = this.boardFor(code);
    const inflight = board?.inflight.get(strokeId);
    if (inflight === undefined) {
      return { ok: false, reason: 'unknown-stroke' };
    }
    const room = this.boardAt(code);
    room.inflight.delete(strokeId);
    if (inflight.stroke.points.length === 0) {
      // Degenerate (no points ever accepted): don't pollute the list.
      return { ok: true, overflow: 0 };
    }
    room.primitives.push(inflight.stroke);
    return { ok: true, overflow: this.enforceCap(room) };
  }

  /**
   * Apply a fill (R10 `fill:apply`, R13): append the FillOp (seed+color) to
   * the ordered list, dropping the oldest primitives to hold the cap (R11).
   */
  fill(code: string, seedPoint: BoardPoint, color: string): FillResult {
    if (
      !Array.isArray(seedPoint) ||
      seedPoint.length !== 2 ||
      typeof seedPoint[0] !== 'number' ||
      typeof seedPoint[1] !== 'number'
    ) {
      return { ok: false, reason: 'invalid-seed' };
    }
    const board = this.boardAt(code);
    const op: FillOp = { id: randomUUID(), seedPoint: [seedPoint[0], seedPoint[1]], color };
    board.primitives.push(op);
    const overflow = this.enforceCap(board);
    return { ok: true, op, overflow };
  }

  /**
   * Clear the board (R17, host-gated by the handler): removes ALL primitives
   * AND every in-flight stroke (a mid-draw clear leaves nothing on the board).
   * Idempotent: a room that never had a board clears to zero.
   */
  clear(code: string): ClearResult {
    const board = this.boardAt(code);
    const cleared = board.primitives.length + board.inflight.size;
    board.primitives = [];
    board.inflight.clear();
    return { ok: true, cleared };
  }

  /**
   * Drop every in-flight stroke owned by a socket (e.g. on disconnect) so
   * abandoned strokes never linger.
   */
  releaseSocket(code: string, socketId: string): ReleaseResult {
    const board = this.boardFor(code);
    if (board === undefined) {
      return { ok: false, reason: 'not-found' };
    }
    let released = 0;
    for (const [id, inflight] of board.inflight) {
      if (inflight.ownerSocketId === socketId) {
        board.inflight.delete(id);
        released += 1;
      }
    }
    return { ok: true, released };
  }

  /** Defensive copy of the ordered primitive list (R12 join snapshots). */
  snapshot(code: string): BoardPrimitive[] {
    const board = this.boardFor(code);
    return board === undefined ? [] : [...board.primitives];
  }

  /** Number of finished primitives currently stored. */
  size(code: string): number {
    return this.boardFor(code)?.primitives.length ?? 0;
  }

  /** Remove a room's board (when the room closes, R3). */
  remove(code: string): void {
    this.boards.delete(code.toUpperCase());
  }

  /** Drop the OLDEST primitives until the room is back under the cap (R11). */
  private enforceCap(board: RoomBoard): number {
    const excess = board.primitives.length - MAX_PRIMITIVES;
    if (excess <= 0) {
      return 0;
    }
    board.primitives.splice(0, excess);
    return excess;
  }
}
