// T20: useCanvas — pointer → normalized point batches → socket (R10, R15, R16),
// and socket → render ops → canvas (R10, R13).
//
// Pure logic lives in lib/boardOps.ts (event → ops) and lib/canvasRender.ts
// (ops → canvas calls); this composable owns the Vue state and the I/O
// wiring (socket, pointer events, batch flushing). Tool/size/colour are
// local UI state only (R15).

import { ref, shallowRef, type Ref } from 'vue';
import type { BoardPoint, StrokeBeginResult } from '../../../shared/src/protocol.ts';
import { adoptSnapshot, applyBoardEvent, type BoardState, type RenderOp } from '../lib/boardOps.ts';
import { floodRender, paintStroke, renderBoard, widthToPx, type ImageCanvas, type StrokeableContext } from '../lib/canvasRender.ts';
import { denormalize, normalize, type PixelPoint } from '../lib/canvasMath.ts';
import { PALETTE, isValidSwatch } from '../lib/palette.ts';
import type { GameSocket } from './useSocket.ts';

/** R10 board events the client subscribes to. */
const BOARD_EVENTS = [
  'stroke:begin',
  'stroke:point',
  'stroke:end',
  'fill:apply',
  'board:cleared',
  'board:overflow',
] as const;

/** The 3 brush sizes (R15), normalized to (0, 1] of the canvas short side. */
export const BRUSH_SIZES: readonly number[] = [0.01, 0.025, 0.05];

/** Drawing tools (R15): fill is a click action, pen/eraser are strokes (R14). */
export type Tool = 'pen' | 'fill' | 'eraser';

/** Minimal pointer event surface (testable without real DOM events). */
interface PointerLikeEvent {
  clientX: number;
  clientY: number;
  preventDefault?(): void;
}

/** Minimal canvas element surface. */
export interface CanvasLike {
  width: number;
  height: number;
  getBoundingClientRect?(): { left: number; top: number; width?: number; height?: number };
  addEventListener(type: string, fn: (event: PointerLikeEvent) => void): void;
  removeEventListener(type: string, fn: (event: PointerLikeEvent) => void): void;
  getContext(kind: '2d'): unknown | null;
}

export interface UseCanvasDeps {
  /** Injectable scheduler so tests control the flush timer deterministically. */
  schedule?: (fn: () => void, ms: number) => TimerId;
  cancel?: (id: TimerId) => void;
  /** Flush a pending point batch after this long (ms). */
  flushMs?: number;
  /** Flush a pending point batch once it reaches this many points. */
  maxBatch?: number;
}

/** Opaque timer token (number in browser/Jest fakes, Timeout under Node types). */
export type TimerId = number | ReturnType<typeof setTimeout>;

export interface UseCanvas {
  /** Current tool (local UI state, R15). */
  tool: Ref<Tool>;
  /** Current normalized brush width (one of BRUSH_SIZES, R15). */
  width: Ref<number>;
  /** Current swatch (one of PALETTE, R16). */
  color: Ref<string>;
  setTool(tool: Tool): void;
  setWidth(index: number): void;
  setColor(value: string): boolean;
  /** Attach the drawing surface (pointer handlers + 2d context). */
  attachCanvas(canvas: CanvasLike | null): void;
  /** Subscribe to R10 board events on the socket (idempotent). */
  attachSocket(socket: GameSocket): void;
  /** Unsubscribe socket listeners and remove pointer handlers. */
  detach(): void;
  /** Adopt a fresh authoritative board (join snapshot / reconnect, R12). */
  adopt(board: readonly unknown[]): void;
  /** The client-side board mirror (exposed for tests and re-renders). */
  boardState: Readonly<Ref<BoardState>>;
  /** Re-render the whole board onto the attached canvas. */
  redraw(): void;
  PALETTE: readonly string[];
  BRUSH_SIZES: readonly number[];
}

const DEFAULT_FLUSH_MS = 32;
const DEFAULT_MAX_BATCH = 8;

/** Usable displayed dimension: prefer the rect, fall back to the buffer size. */
function displayedSize(rectSize: number | undefined, fallback: number): number {
  if (rectSize !== undefined && Number.isFinite(rectSize) && rectSize > 0) {
    return rectSize;
  }
  return fallback > 0 ? fallback : 1;
}

/**
 * Own the drawing surface + board state for a room (R10, R13, R15, R16).
 *
 * - Pointer input is normalized to 0..1 (R9) via the canvas bounding box
 *   and batched into `stroke:point` events (R10: batched).
 * - Remote board events flow through the pure `applyBoardEvent` pipeline;
 *   each resulting op is executed on the 2D context (fills re-flood, R13).
 * - Malformed payloads or a missing canvas never throw and never corrupt
 *   the board state.
 */
export function useCanvas(deps: UseCanvasDeps = {}): UseCanvas {
  const schedule: (fn: () => void, ms: number) => TimerId =
    deps.schedule ?? ((fn: () => void, ms: number) => setTimeout(fn, ms));
  const cancel: (id: TimerId) => void = deps.cancel ?? ((id: TimerId) => clearTimeout(id));
  const flushMs = deps.flushMs ?? DEFAULT_FLUSH_MS;
  const maxBatch = deps.maxBatch ?? DEFAULT_MAX_BATCH;

  const tool = ref<Tool>('pen');
  const width = ref<number>(BRUSH_SIZES[1] ?? 0.025);
  const color = ref<string>(PALETTE[2] ?? '#e53935');
  const boardState = shallowRef<BoardState>(adoptSnapshot([]).state);

  let canvas: CanvasLike | null = null;
  let ctx: (StrokeableContext & ImageCanvas) | null = null;
  const socketCleanups: Array<() => void> = [];
  const pointerCleanups: Array<() => void> = [];

  // In-flight local stroke (server-assigned id, R9).
  let pendingStrokeId: string | null = null;
  let pendingPoints: BoardPoint[] = [];
  let flushTimer: TimerId | null = null;

  function setToolValue(next: Tool): void {
    if (next === 'pen' || next === 'fill' || next === 'eraser') {
      tool.value = next;
    }
  }

  function setWidthByIndex(index: number): void {
    const value = BRUSH_SIZES[index];
    if (value !== undefined) {
      width.value = value;
    }
  }

  function setColorValue(value: string): boolean {
    if (isValidSwatch(value)) {
      color.value = value;
      return true;
    }
    return false;
  }

  function resolveContext(): (StrokeableContext & ImageCanvas) | null {
    if (canvas === null) {
      return null;
    }
    const raw = canvas.getContext('2d');
    if (raw === null || raw === undefined) {
      return null;
    }
    return raw as StrokeableContext & ImageCanvas;
  }

  function canvasSize(): { w: number; h: number } {
    const c = canvas;
    if (c === null) {
      return { w: 1, h: 1 };
    }
    return { w: c.width, h: c.height };
  }

  function clientToNormalized(event: PointerLikeEvent): BoardPoint | null {
    const c = canvas;
    if (c === null) {
      return null;
    }
    const box = c.getBoundingClientRect?.() ?? { left: 0, top: 0 };
    // Normalize against the DISPLAYED (CSS) size, not the buffer size: the
    // canvas is usually scaled by CSS (width: 100%), and dividing client
    // pixels by the buffer dimensions would compress every stroke toward
    // the top-left. Fall back to the buffer size when the rect is unusable.
    const w = displayedSize(box.width, c.width);
    const h = displayedSize(box.height, c.height);
    const pixel = { x: event.clientX - box.left, y: event.clientY - box.top };
    if (!Number.isFinite(pixel.x) || !Number.isFinite(pixel.y)) {
      return null;
    }
    return normalize(pixel, w, h);
  }

  function localPixel(point: BoardPoint): PixelPoint {
    const { w, h } = canvasSize();
    return denormalize(point, w, h);
  }

  function socket(): GameSocket | null {
    return socketRef;
  }
  let socketRef: GameSocket | null = null;

  function flushPendingPoints(): void {
    if (flushTimer !== null) {
      cancel(flushTimer);
      flushTimer = null;
    }
    const s = socket();
    const id = pendingStrokeId;
    if (s === null || id === null || pendingPoints.length === 0) {
      pendingPoints = [];
      return;
    }
    const batch = pendingPoints;
    pendingPoints = [];
    s.emit('stroke:point', { id, points: batch });
  }

  function maybeScheduleFlush(): void {
    if (flushTimer !== null) {
      return;
    }
    flushTimer = schedule(() => {
      flushTimer = null;
      flushPendingPoints();
    }, flushMs);
  }

  // ------------------------------------------------------------- render ops
  function executeOp(op: RenderOp): void {
    const c = ctx;
    if (c === null) {
      return;
    }
    const { w, h } = canvasSize();
    try {
      switch (op.type) {
        case 'begin':
          // Points arrive via 'points' ops; nothing to draw yet.
          break;
        case 'points': {
          const state = boardState.value;
          const stroke = state.inflight.get(op.id);
          if (stroke === undefined) {
            return;
          }
          const pixels = op.points.map((p) => localPixel(p));
          const pxWidth = widthToPx(stroke.width, w, h);
          paintStroke(c, { color: stroke.color, width: pxWidth, tool: stroke.tool }, pixels);
          break;
        }
        case 'end':
          break; // the stroke is fully drawn; the state machine moved it on
        case 'fill': {
          const painted = floodRender(c, op.op, w, h);
          if (painted === 0) {
            // Seed already the fill color (or bad input): keep the canvas.
            return;
          }
          break;
        }
        case 'clear':
          c.clearRect(0, 0, w, h);
          break;
        case 'trim':
          // Oldest primitives dropped (R11): the canvas already shows the
          // current board — re-render so the dropped work disappears.
          renderBoard(c, boardState.value.primitives, w, h, c);
          break;
      }
    } catch {
      // A canvas error must never take down the board state machine.
    }
  }

  function onBoardEvent(event: string): (payload: unknown) => void {
    return (payload: unknown): void => {
      const before = boardState.value;
      const update = applyBoardEvent(before, event, payload);
      if (update.state !== before) {
        boardState.value = update.state;
      }
      for (const op of update.ops) {
        executeOp(op);
      }
    };
  }

  // ------------------------------------------------------------- pointer I/O
  function onPointerDown(event: PointerLikeEvent): void {
    event.preventDefault?.();
    const point = clientToNormalized(event);
    if (point === null) {
      return;
    }
    const s = socket();
    if (s === null) {
      return;
    }

    if (tool.value === 'fill') {
      // Fill is a click: one FillOp (seed + color), R13.
      s.emit('fill:apply', { seedPoint: point, color: color.value });
      return;
    }

    // pen / eraser (R14): start a stroke, get the server id (R9).
    pendingStrokeId = null;
    pendingPoints = [];
    void s
      .emitWithAck('stroke:begin', {
        color: color.value,
        width: width.value,
        tool: tool.value === 'eraser' ? 'eraser' : 'pen',
        points: [point],
      })
      .then((result: StrokeBeginResult) => {
        if (result.ok && pendingStrokeId === null) {
          pendingStrokeId = result.id;
        }
      })
      .catch(() => {
        // Ack never resolved: the stroke can't continue; drop local state.
        pendingStrokeId = null;
        pendingPoints = [];
      });
  }

  function onPointerMove(event: PointerLikeEvent): void {
    if (pendingStrokeId === null) {
      return; // not drawing (or fill tool)
    }
    const point = clientToNormalized(event);
    if (point === null) {
      return;
    }
    pendingPoints.push(point);
    if (pendingPoints.length >= maxBatch) {
      flushPendingPoints();
    } else {
      maybeScheduleFlush();
    }
  }

  function endStroke(): void {
    flushPendingPoints();
    const id = pendingStrokeId;
    const s = socket();
    pendingStrokeId = null;
    if (id !== null && s !== null) {
      s.emit('stroke:end', { id });
    }
  }

  function onPointerUp(event: PointerLikeEvent): void {
    event.preventDefault?.();
    endStroke();
  }

  function attachCanvas(next: CanvasLike | null): void {
    // Remove old pointer handlers first (idempotent re-attach).
    for (const cleanup of pointerCleanups) {
      cleanup();
    }
    pointerCleanups.length = 0;

    canvas = next;
    ctx = next === null ? null : resolveContext();

    if (next === null) {
      return;
    }
    const handlers: Array<[string, (event: PointerLikeEvent) => void]> = [
      ['pointerdown', onPointerDown],
      ['pointermove', onPointerMove],
      ['pointerup', onPointerUp],
      ['pointercancel', onPointerUp],
      ['pointerleave', onPointerUp],
    ];
    for (const [type, handler] of handlers) {
      next.addEventListener(type, handler);
      pointerCleanups.push(() => next.removeEventListener(type, handler));
    }
  }

  function attachSocket(socket: GameSocket): void {
    socketRef = socket;
    detachSocket();
    for (const event of BOARD_EVENTS) {
      const handler = onBoardEvent(event);
      socket.on(event, handler);
      socketCleanups.push(() => socket.off(event, handler));
    }
  }

  function detachSocket(): void {
    for (const cleanup of socketCleanups) {
      cleanup();
    }
    socketCleanups.length = 0;
  }

  function detach(): void {
    endStroke();
    detachSocket();
    for (const cleanup of pointerCleanups) {
      cleanup();
    }
    pointerCleanups.length = 0;
    canvas = null;
    ctx = null;
  }

  function adopt(board: readonly unknown[]): void {
    boardState.value = adoptSnapshot(board).state;
    redraw();
  }

  function redraw(): void {
    const c = ctx;
    if (c === null) {
      return;
    }
    const { w, h } = canvasSize();
    try {
      renderBoard(c, boardState.value.primitives, w, h, c);
    } catch {
      // Ignore canvas errors; the board state stays authoritative.
    }
  }

  return {
    tool,
    width,
    color,
    setTool: setToolValue,
    setWidth: setWidthByIndex,
    setColor: setColorValue,
    attachCanvas,
    attachSocket,
    detach,
    adopt,
    boardState,
    redraw,
    PALETTE,
    BRUSH_SIZES,
  };
}
