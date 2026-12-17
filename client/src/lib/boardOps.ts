// T20: pure board event → render-op pipeline (R10, R13).
//
// The composable (useCanvas) owns sockets and DOM; this module is the
// testable core: it keeps a defensive mirror of the room's ordered
// primitive list (R9/R12) and turns each R10 broadcast event into a
// small list of render ops the canvas layer executes.
//
// Guarantees: never throws on any `payload` shape; unknown events and
// malformed payloads leave the state unchanged (ops = []).

import type { BoardPoint, BoardPrimitive, BrushTool, FillOp, Stroke } from '../../../shared/src/protocol.ts';

/** A canvas-level instruction produced by {@link applyBoardEvent}. */
export type RenderOp =
  | { type: 'begin'; id: string; color: string; width: number; tool: BrushTool }
  | { type: 'points'; id: string; points: BoardPoint[] }
  | { type: 'end'; id: string }
  | { type: 'fill'; op: FillOp }
  | { type: 'clear' }
  | { type: 'trim'; dropped: number };

/** The client-side mirror of the room's board (R9 ordered list + in-flight). */
export interface BoardState {
  primitives: BoardPrimitive[];
  inflight: Map<string, Stroke>;
}

/** State after applying one event, plus the render ops to execute. */
export interface BoardUpdate {
  state: BoardState;
  ops: RenderOp[];
}

const NO_OPS: RenderOp[] = [];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;

function isCoord(value: unknown): boolean {
  return typeof value === 'number' && Number.isFinite(value);
}

function isHexColor(value: unknown): value is string {
  return typeof value === 'string' && HEX_COLOR.test(value);
}

function isPoint(value: unknown): boolean {
  return Array.isArray(value) && value.length === 2 && isCoord(value[0]) && isCoord(value[1]);
}

/** Defensive shape check for a primitive from a snapshot (R12). */
export function isPrimitive(value: unknown): value is BoardPrimitive {
  if (!isRecord(value) || typeof value['id'] !== 'string') {
    return false;
  }
  const q = value;
  if ('points' in q) {
    return (
      Array.isArray(q['points']) &&
      isHexColor(q['color']) &&
      typeof q['width'] === 'number' &&
      (q['tool'] === 'pen' || q['tool'] === 'eraser')
    );
  }
  return isHexColor(q['color']) && isPoint(q['seedPoint']);
}

/** Fresh state, optionally seeded from a join snapshot's board (R12). */
export function createBoardState(board: readonly unknown[] = []): BoardState {
  const primitives: BoardPrimitive[] = [];
  for (const entry of board) {
    if (isPrimitive(entry)) {
      primitives.push(entry);
    }
  }
  return { primitives, inflight: new Map() };
}

/**
 * Adopt a fresh authoritative board (join snapshot, R12 / reconnect R7):
 * the board is replaced wholesale and the canvas is told to clear + re-render.
 */
export function adoptSnapshot(board: unknown): BoardUpdate {
  const state = Array.isArray(board) ? createBoardState(board) : createBoardState();
  return { state, ops: [{ type: 'clear' }] };
}

/**
 * Apply one R10 broadcast event to the board state. Pure: returns a NEW
 * state (or the same reference when nothing changed) plus render ops.
 */
export function applyBoardEvent(state: BoardState, event: string, payload: unknown): BoardUpdate {
  switch (event) {
    case 'stroke:begin': {
      if (!isRecord(payload) || typeof payload['id'] !== 'string' || payload['id'] === '') {
        return { state, ops: NO_OPS };
      }
      const color = payload['color'];
      const width = payload['width'];
      const tool = payload['tool'];
      if (!isHexColor(color) || typeof width !== 'number' || (tool !== 'pen' && tool !== 'eraser')) {
        return { state, ops: NO_OPS };
      }
      const id = payload['id'];
      if (state.inflight.has(id)) {
        return { state, ops: NO_OPS }; // duplicate begin: ignore
      }
      const stroke: Stroke = { id, points: [], color, width, tool };
      const inflight = new Map(state.inflight);
      inflight.set(id, stroke);
      return {
        state: { ...state, inflight },
        ops: [{ type: 'begin', id, color, width, tool }],
      };
    }

    case 'stroke:point': {
      if (!isRecord(payload) || typeof payload['id'] !== 'string') {
        return { state, ops: NO_OPS };
      }
      const points = payload['points'];
      if (!Array.isArray(points) || points.length === 0) {
        return { state, ops: NO_OPS };
      }
      const clean: BoardPoint[] = [];
      for (const p of points) {
        if (isPoint(p)) {
          clean.push([p[0] as number, p[1] as number]);
        }
      }
      if (clean.length === 0) {
        return { state, ops: NO_OPS };
      }
      const inflight = new Map(state.inflight);
      const stroke = inflight.get(payload['id']);
      if (stroke === undefined) {
        return { state, ops: NO_OPS }; // points for an unknown stroke: ignore
      }
      const next: Stroke = { ...stroke, points: [...stroke.points, ...clean] };
      inflight.set(stroke.id, next);
      return {
        state: { ...state, inflight },
        ops: [{ type: 'points', id: stroke.id, points: clean }],
      };
    }

    case 'stroke:end': {
      const id = isRecord(payload) ? payload['id'] : typeof payload === 'string' ? payload : undefined;
      if (typeof id !== 'string') {
        return { state, ops: NO_OPS };
      }
      const stroke = state.inflight.get(id);
      if (stroke === undefined) {
        return { state, ops: NO_OPS };
      }
      const inflight = new Map(state.inflight);
      inflight.delete(id);
      const primitives = stroke.points.length === 0 ? state.primitives : [...state.primitives, stroke];
      return {
        state: { primitives, inflight },
        ops: [{ type: 'end', id }],
      };
    }

    case 'fill:apply': {
      if (!isRecord(payload) || typeof payload['id'] !== 'string') {
        return { state, ops: NO_OPS };
      }
      const color = payload['color'];
      const seedPoint = payload['seedPoint'];
      if (!isHexColor(color) || !isPoint(seedPoint)) {
        return { state, ops: NO_OPS };
      }
      const sp = seedPoint as BoardPoint;
      const op: FillOp = {
        id: payload['id'],
        color,
        seedPoint: [sp[0], sp[1]],
      };
      return {
        state: { ...state, primitives: [...state.primitives, op] },
        ops: [{ type: 'fill', op }],
      };
    }

    case 'board:cleared': {
      return {
        state: { primitives: [], inflight: new Map() },
        ops: [{ type: 'clear' }],
      };
    }

    case 'board:overflow': {
      const dropped = isRecord(payload) ? payload['droppedCount'] : undefined;
      if (typeof dropped !== 'number' || !Number.isInteger(dropped) || dropped <= 0) {
        return { state, ops: NO_OPS };
      }
      // The server drops the OLDEST primitives (R11) — mirror that trim.
      return {
        state: { ...state, primitives: state.primitives.slice(dropped) },
        ops: [{ type: 'trim', dropped }],
      };
    }

    default:
      // Unknown events (e.g. Phase-1 lobby events) never corrupt the board.
      return { state, ops: NO_OPS };
  }
}
