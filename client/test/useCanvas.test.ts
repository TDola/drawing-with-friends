// T20: useCanvas — pointer→socket batching, socket→render pipeline, tool state.
import { describe, expect, it } from '@jest/globals';
import type { StrokeBeginResult } from '../../shared/src/protocol.ts';
import { BRUSH_SIZES, useCanvas, type CanvasLike, type UseCanvasDeps } from '../src/composables/useCanvas.ts';
import { PALETTE } from '../src/lib/palette.ts';
import type { GameSocket } from '../src/composables/useSocket.ts';

// ---------------------------------------------------------------------------
// Fakes
// ---------------------------------------------------------------------------

class FakeSocket {
  private listeners = new Map<string, Array<(payload: unknown) => void>>();
  emissions: Array<{ event: string; payload: unknown }> = [];
  ackQueue: Array<StrokeBeginResult> = [];
  offCalls: string[] = [];

  on(event: string, fn: (payload: unknown) => void): this {
    const list = this.listeners.get(event) ?? [];
    list.push(fn);
    this.listeners.set(event, list);
    return this;
  }

  off(event: string, fn: (payload: unknown) => void): this {
    const list = this.listeners.get(event);
    if (list !== undefined) {
      this.listeners.set(event, list.filter((f) => f !== fn));
    }
    this.offCalls.push(event);
    return this;
  }

  emit(event: string, payload: unknown): this {
    this.emissions.push({ event, payload });
    return this;
  }

  emitWithAck(event: string, payload: unknown): Promise<StrokeBeginResult> {
    this.emissions.push({ event, payload });
    const result = this.ackQueue.shift() ?? { ok: true, id: `ack-${this.emissions.length}` };
    return Promise.resolve(result);
  }

  /** Deliver a server→client event to every attached listener. */
  server(event: string, payload: unknown = undefined): void {
    for (const fn of this.listeners.get(event) ?? []) {
      fn(payload);
    }
  }
}

interface PointerEventLike {
  clientX: number;
  clientY: number;
  preventDefault(): void;
}

function makeCtx(width: number, height: number) {
  const buffer = new Uint8ClampedArray(width * height * 4);
  const calls: string[] = [];
  let putCount = 0;
  const ctx = {
    buffer,
    calls,
    get putCount() {
      return putCount;
    },
    lineWidth: 0,
    lineCap: '',
    lineJoin: '',
    strokeStyle: '',
    fillStyle: '',
    globalCompositeOperation: '',
    beginPath(): void {
      calls.push('beginPath');
    },
    closePath(): void {
      calls.push('closePath');
    },
    moveTo(x: number, y: number): void {
      calls.push(`moveTo:${x},${y}`);
    },
    lineTo(x: number, y: number): void {
      calls.push(`lineTo:${x},${y}`);
    },
    stroke(): void {
      calls.push('stroke');
    },
    fill(): void {
      calls.push('fill');
    },
    rect(...a: number[]): void {
      calls.push(`rect:${a.join(',')}`);
    },
    clearRect(x: number, y: number, w: number, h: number): void {
      calls.push(`clearRect:${x},${y},${w},${h}`);
    },
    getImageData(_x: number, _y: number, w: number, h: number) {
      return { data: buffer, width: w, height: h };
    },
    putImageData(): void {
      putCount += 1;
    },
  };
  return ctx;
}

function makeCanvas(width = 200, height = 100) {
  const ctx = makeCtx(width, height);
  const listeners = new Map<string, Array<(event: PointerEventLike) => void>>();
  return {
    ctx,
    width,
    height,
    get buffer() {
      return ctx.buffer;
    },
    get calls() {
      return ctx.calls;
    },
    get putCount() {
      return ctx.putCount;
    },
    listeners,
    getBoundingClientRect(): { left: number; top: number } {
      return { left: 0, top: 0 };
    },
    addEventListener(type: string, fn: (event: PointerEventLike) => void): void {
      const list = listeners.get(type) ?? [];
      list.push(fn);
      listeners.set(type, list);
    },
    removeEventListener(type: string, fn: (event: PointerEventLike) => void): void {
      const list = listeners.get(type);
      if (list !== undefined) {
        listeners.set(type, list.filter((f) => f !== fn));
      }
    },
    getContext(kind: string): unknown {
      return kind === '2d' ? ctx : null;
    },
  } as unknown as TestCanvas;
}

type TestCanvas = CanvasLike & {
  buffer: Uint8ClampedArray;
  calls: string[];
  putCount: number;
  listeners: Map<string, Array<(event: PointerEventLike) => void>>;
};

function dispatch(canvas: TestCanvas, type: string, x: number, y: number): void {
  const event: PointerEventLike = { clientX: x, clientY: y, preventDefault(): void { /* record nothing */ } };
  for (const fn of canvas.listeners.get(type) ?? []) {
    fn(event);
  }
}

interface Scheduler {
  schedule(fn: () => void, ms: number): number;
  cancel(id: number): void;
  run(): void;
  pending(): number;
}

function makeScheduler(): Scheduler {
  const timers = new Map<number, () => void>();
  let nextId = 1;
  return {
    schedule(fn: () => void, ms: number): number { void ms;
      void ms; // the fake never waits; the delay is irrelevant to the tests
      const id = nextId;
      nextId += 1;
      timers.set(id, fn);
      return id;
    },
    cancel(id: number): void {
      timers.delete(id);
    },
    run(): void {
      for (const fn of [...timers.values()]) {
        fn();
      }
      timers.clear();
    },
    pending(): number {
      return timers.size;
    },
  };
}

function setup(opts: { maxBatch?: number } = {}) {
  const socket = new FakeSocket();
  const canvas = makeCanvas() as unknown as TestCanvas;
  const scheduler = makeScheduler();
  const deps: UseCanvasDeps = {
    schedule: (fn, ms) => scheduler.schedule(fn, ms),
    cancel: (id) => scheduler.cancel(id as number),
  };
  if (opts.maxBatch !== undefined) {
    deps.maxBatch = opts.maxBatch;
  }
  const board = useCanvas(deps);
  board.attachSocket(socket as unknown as GameSocket);
  board.attachCanvas(canvas);
  return { socket, canvas, scheduler, board };
}

// ---------------------------------------------------------------------------
// Local UI state (R15, R16)
// ---------------------------------------------------------------------------

describe('local tool/size/colour state (R15, R16)', () => {
  it('defaults to pen with a valid size and swatch', () => {
    const { board } = setup();
    expect(board.tool.value).toBe('pen');
    expect(BRUSH_SIZES).toContain(board.width.value);
    expect(PALETTE).toContain(board.color.value);
  });

  it('exposes exactly 3 brush sizes and 12 swatches', () => {
    const { board } = setup();
    expect(board.BRUSH_SIZES).toHaveLength(3);
    expect(board.PALETTE).toHaveLength(12);
  });

  it('setTool switches tools and ignores garbage', () => {
    const { board } = setup();
    board.setTool('eraser');
    expect(board.tool.value).toBe('eraser');
    board.setTool('fill');
    expect(board.tool.value).toBe('fill');
    board.setTool('laser' as never);
    expect(board.tool.value).toBe('fill');
  });

  it('setWidth only accepts valid indices', () => {
    const { board } = setup();
    board.setWidth(2);
    expect(board.width.value).toBe(BRUSH_SIZES[2]);
    board.setWidth(99);
    expect(board.width.value).toBe(BRUSH_SIZES[2]);
  });

  it('setColor accepts palette swatches, rejects arbitrary hex (R16)', () => {
    const { board } = setup();
    expect(board.setColor('#1e88e5')).toBe(true);
    expect(board.color.value).toBe('#1e88e5');
    expect(board.setColor('#123456')).toBe(false);
    expect(board.color.value).toBe('#1e88e5');
    expect(board.setColor('red')).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Pointer → socket (R9 normalized, R10 batched)
// ---------------------------------------------------------------------------

describe('pointer → socket batching (R9, R10)', () => {
  it('pen: down→begin (server id), moves→one batched point event, up→end', async () => {
    const { socket, canvas, scheduler, board } = setup({ maxBatch: 8 });
    board.setTool('pen');
    board.setColor('#e53935');

    dispatch(canvas, 'pointerdown', 0, 0);
    await Promise.resolve(); // let the begin ack resolve
    const begin = socket.emissions.find((e) => e.event === 'stroke:begin');
    expect(begin).toBeDefined();
    expect(begin?.payload).toMatchObject({ color: '#e53935', tool: 'pen' });
    expect((begin?.payload as { points: unknown[] }).points).toEqual([[0, 0]]);

    dispatch(canvas, 'pointermove', 25, 25);
    dispatch(canvas, 'pointermove', 50, 50);
    dispatch(canvas, 'pointermove', 75, 75);
    expect(scheduler.pending()).toBe(1); // one scheduled flush
    scheduler.run();

    const pointEvents = socket.emissions.filter((e) => e.event === 'stroke:point');
    expect(pointEvents).toHaveLength(1);
    const payload = pointEvents[0]?.payload as { id: string; points: unknown[] };
    expect(payload.points).toEqual([
      [0.125, 0.25],
      [0.25, 0.5],
      [0.375, 0.75],
    ]);

    dispatch(canvas, 'pointerup', 100, 100);
    const end = socket.emissions.find((e) => e.event === 'stroke:end');
    expect(end?.payload).toEqual({ id: payload.id });
  });

  it('flushes immediately once the batch reaches maxBatch', async () => {
    const { socket, canvas, scheduler, board } = setup({ maxBatch: 2 });
    board.setTool('pen');

    dispatch(canvas, 'pointerdown', 0, 0);
    await Promise.resolve(); // let the begin ack resolve
    dispatch(canvas, 'pointermove', 10, 10);
    dispatch(canvas, 'pointermove', 20, 20); // hits maxBatch → immediate flush
    const pointEvents = socket.emissions.filter((e) => e.event === 'stroke:point');
    expect(pointEvents).toHaveLength(1);
    expect(scheduler.pending()).toBe(0);
  });

  it('fill tool: down→fill:apply (seed+color), no stroke', async () => {
    const { socket, canvas, board } = setup();
    board.setTool('fill');
    board.setColor('#43a047');

    dispatch(canvas, 'pointerdown', 50, 25);
    dispatch(canvas, 'pointermove', 60, 30);
    dispatch(canvas, 'pointerup', 60, 30);
    await Promise.resolve();

    expect(socket.emissions.some((e) => e.event === 'stroke:begin')).toBe(false);
    const fill = socket.emissions.find((e) => e.event === 'fill:apply');
    expect(fill?.payload).toEqual({ seedPoint: [0.25, 0.25], color: '#43a047' });
  });

  it('eraser strokes are tagged as eraser (R14)', async () => {
    const { socket, canvas, board } = setup();
    board.setTool('eraser');
    dispatch(canvas, 'pointerdown', 10, 10);
    await Promise.resolve();
    const begin = socket.emissions.find((e) => e.event === 'stroke:begin');
    expect((begin?.payload as { tool: string }).tool).toBe('eraser');
  });

  it('normalizes against the DISPLAYED size, not the buffer size (CSS scaling)', async () => {
    const socket = new FakeSocket();
    // Buffer is 200×100 but the element is displayed at 100×50 CSS px:
    // pointer coords must divide by the displayed rect, otherwise every
    // stroke lands compressed toward the top-left.
    const listeners = new Map<string, Array<(event: PointerEventLike) => void>>();
    const canvas = {
      width: 200,
      height: 100,
      listeners,
      getBoundingClientRect(): { left: number; top: number; width: number; height: number } {
        return { left: 10, top: 20, width: 100, height: 50 };
      },
      addEventListener(type: string, fn: (event: PointerEventLike) => void): void {
        const list = listeners.get(type) ?? [];
        list.push(fn);
        listeners.set(type, list);
      },
      removeEventListener(type: string, fn: (event: PointerEventLike) => void): void {
        listeners.set(type, (listeners.get(type) ?? []).filter((f) => f !== fn));
      },
      getContext(): null {
        return null;
      },
    } as unknown as TestCanvas;
    const board = useCanvas();
    board.attachSocket(socket as unknown as GameSocket);
    board.attachCanvas(canvas);
    board.setTool('pen');

    // (60, 45) client = (50, 25) inside the displayed box = its centre.
    dispatch(canvas, 'pointerdown', 60, 45);
    await Promise.resolve();
    const begin = socket.emissions.find((e) => e.event === 'stroke:begin');
    expect((begin?.payload as { points: unknown[] }).points).toEqual([[0.5, 0.5]]);
    board.detach();
  });

  it('does not draw moves before a stroke has started', () => {
    const { socket, canvas, board } = setup();
    board.setTool('pen');
    dispatch(canvas, 'pointermove', 10, 10);
    expect(socket.emissions.filter((e) => e.event === 'stroke:point')).toHaveLength(0);
  });
});

// ---------------------------------------------------------------------------
// Socket → render pipeline (R10, R13)
// ---------------------------------------------------------------------------

describe('socket → render ops', () => {
  it('renders a remote stroke incrementally', () => {
    const { socket, canvas, board } = setup();
    socket.server('stroke:begin', { id: 's1', color: '#ff0000', width: 0.2, tool: 'pen' });
    expect(board.boardState.value.inflight.has('s1')).toBe(true);

    socket.server('stroke:point', {
      id: 's1',
      points: [
        [0.1, 0.1],
        [0.2, 0.2],
      ],
    });
    expect(canvas.calls).toContain('moveTo:20,10'); // 0.1 × (200,100)
    expect(canvas.calls).toContain('lineTo:40,20');
    expect(canvas.calls).toContain('stroke');

    socket.server('stroke:end', 's1');
    expect(board.boardState.value.primitives).toHaveLength(1);
    expect(board.boardState.value.inflight.has('s1')).toBe(false);
  });

  it('applies a remote fill (flood) and keeps the FillOp in the list (R13)', () => {
    const { socket, canvas } = setup();
    // seed the buffer red so the flood has a region
    for (let i = 0; i < canvas.width * canvas.height; i += 1) {
      canvas.buffer[i * 4] = 255;
      canvas.buffer[i * 4 + 3] = 255;
    }
    socket.server('fill:apply', { id: 'f1', seedPoint: [0.5, 0.5], color: '#00ff00' });
    expect(canvas.putCount).toBe(1);
  });

  it('clears on board:cleared (R17)', () => {
    const { socket, canvas, board } = setup();
    socket.server('fill:apply', { id: 'f1', seedPoint: [0.5, 0.5], color: '#00ff00' });
    expect(board.boardState.value.primitives).toHaveLength(1);

    socket.server('board:cleared');
    expect(canvas.calls[canvas.calls.length - 1]).toBe('clearRect:0,0,200,100');
    expect(board.boardState.value.primitives).toHaveLength(0);
  });

  it('trims oldest primitives on board:overflow (R11) and re-renders', () => {
    const { socket, canvas, board } = setup();
    socket.server('fill:apply', { id: 'f1', seedPoint: [0.1, 0.1], color: '#00ff00' });
    socket.server('fill:apply', { id: 'f2', seedPoint: [0.2, 0.2], color: '#00ff00' });
    socket.server('fill:apply', { id: 'f3', seedPoint: [0.3, 0.3], color: '#00ff00' });
    expect(board.boardState.value.primitives).toHaveLength(3);

    socket.server('board:overflow', { droppedCount: 1, total: 2 });
    expect(board.boardState.value.primitives.map((p) => p.id)).toEqual(['f2', 'f3']);
    expect(canvas.calls).toContain('clearRect:0,0,200,100'); // re-rendered
  });

  it('adopts a fresh snapshot and re-renders (R12)', () => {
    const { canvas, board } = setup();
    board.adopt([
      { id: 's1', points: [[0.5, 0.5]], color: '#ff0000', width: 0.2, tool: 'pen' },
    ]);
    expect(board.boardState.value.primitives).toHaveLength(1);
    expect(canvas.calls).toContain('clearRect:0,0,200,100');
  });

  it('malformed remote payloads never throw and never corrupt state', () => {
    const { socket, board } = setup();
    const before = board.boardState.value;
    expect(() => {
      socket.server('stroke:begin', null);
      socket.server('stroke:point', { id: 'ghost', points: [[0.5, 0.5]] });
      socket.server('stroke:end', 42);
      socket.server('fill:apply', 'garbage');
      socket.server('board:overflow', { droppedCount: -1 });
      socket.server('mystery:event', { anything: true });
    }).not.toThrow();
    expect(board.boardState.value).toBe(before);
  });

  it('detach removes socket + canvas listeners and stops drawing', () => {
    const { socket, canvas, board } = setup();
    socket.server('stroke:begin', { id: 's1', color: '#ff0000', width: 0.2, tool: 'pen' });
    expect(canvas.calls).toHaveLength(0);

    board.detach();
    expect(socket.offCalls.length).toBeGreaterThanOrEqual(6);
    expect(canvas.listeners.get('pointerdown') ?? []).toHaveLength(0);

    socket.server('stroke:point', { id: 's1', points: [[0.1, 0.1]] });
    expect(canvas.calls).toHaveLength(0);
  });

  it('a rejected stroke:begin ack disables further point/end events', async () => {
    const { socket, canvas, board } = setup();
    board.setTool('pen');
    socket.ackQueue.push({ ok: false, reason: 'invalid' });

    dispatch(canvas, 'pointerdown', 10, 10);
    await Promise.resolve();
    dispatch(canvas, 'pointermove', 20, 20);
    dispatch(canvas, 'pointerup', 30, 30);
    await Promise.resolve();

    expect(socket.emissions.some((e) => e.event === 'stroke:point')).toBe(false);
    expect(socket.emissions.some((e) => e.event === 'stroke:end')).toBe(false);
  });
});

describe('degraded environments (never throw)', () => {
  it('updates state without a canvas; redraw is a no-op', () => {
    const socket = new FakeSocket();
    const board = useCanvas();
    board.attachSocket(socket as unknown as GameSocket);
    // No attachCanvas at all.
    socket.server('stroke:begin', { id: 's1', color: '#ff0000', width: 0.2, tool: 'pen' });
    socket.server('stroke:point', { id: 's1', points: [[0.1, 0.1]] });
    socket.server('stroke:end', 's1');
    expect(board.boardState.value.primitives).toHaveLength(1);
    expect(() => board.redraw()).not.toThrow();
    expect(() => board.adopt([])).not.toThrow();
    board.detach();
  });

  it('a canvas without a 2d context renders nothing but keeps state', () => {
    const socket = new FakeSocket();
    const bareCanvas = {
      width: 100,
      height: 50,
      listeners: new Map<string, Array<(event: { clientX: number; clientY: number }) => void>>(),
      getBoundingClientRect(): { left: number; top: number } {
        return { left: 0, top: 0 };
      },
      addEventListener(): void {
        /* nothing */
      },
      removeEventListener(): void {
        /* nothing */
      },
      getContext(): null {
        return null;
      },
    };
    const board = useCanvas();
    board.attachSocket(socket as unknown as GameSocket);
    board.attachCanvas(bareCanvas);
    socket.server('stroke:begin', { id: 's1', color: '#ff0000', width: 0.2, tool: 'pen' });
    socket.server('stroke:point', { id: 's1', points: [[0.5, 0.5]] });
    socket.server('stroke:end', 's1');
    socket.server('fill:apply', { id: 'f1', seedPoint: [0.5, 0.5], color: '#00ff00' });
    expect(board.boardState.value.primitives).toHaveLength(2);
    board.detach();
  });

  it('pointer events without a socket are ignored (no crash, no emits)', () => {
    const canvas = makeCanvas() as unknown as TestCanvas;
    const board = useCanvas();
    board.attachCanvas(canvas);
    board.setTool('pen');
    expect(() => {
      dispatch(canvas, 'pointerdown', 10, 10);
      dispatch(canvas, 'pointermove', 20, 20);
      dispatch(canvas, 'pointerup', 30, 30);
    }).not.toThrow();
    board.detach();
  });

  it('canvas errors during render never propagate', () => {
    const socket = new FakeSocket();
    const canvas = makeCanvas() as unknown as TestCanvas;
    const board = useCanvas();
    board.attachSocket(socket as unknown as GameSocket);
    board.attachCanvas(canvas);
    // Replace the 2d context with a throwing one.
    const throwingCtx = {
      beginPath(): void {
        /* ok */
      },
      closePath(): void {
        /* ok */
      },
      moveTo(): void {
        /* ok */
      },
      lineTo(): void {
        /* ok */
      },
      stroke(): never {
        throw new Error('canvas exploded');
      },
      fill(): void {
        /* ok */
      },
      rect(): void {
        /* ok */
      },
      clearRect(): void {
        /* ok */
      },
      lineWidth: 0,
      lineCap: '',
      lineJoin: '',
      strokeStyle: '',
      fillStyle: '',
      globalCompositeOperation: '',
      getImageData(): never {
        throw new Error('no pixels');
      },
      putImageData(): void {
        /* ok */
      },
    };
    (canvas as unknown as { getContext: (k: string) => unknown }).getContext = (k: string) => (k === '2d' ? throwingCtx : null);
    board.attachCanvas(canvas); // re-attach to pick up the throwing context

    expect(() => {
      socket.server('stroke:begin', { id: 's1', color: '#ff0000', width: 0.2, tool: 'pen' });
      socket.server('stroke:point', { id: 's1', points: [[0.5, 0.5]] });
      socket.server('stroke:end', 's1');
      socket.server('fill:apply', { id: 'f1', seedPoint: [0.5, 0.5], color: '#00ff00' });
      board.redraw();
    }).not.toThrow();
    // State stayed consistent despite the canvas failure.
    expect(board.boardState.value.primitives).toHaveLength(2);
    board.detach();
  });
});
