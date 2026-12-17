// T20: canvasRender — pure render helpers with a recording fake context.
import { describe, expect, it } from '@jest/globals';
import {
  floodRender,
  hexToRgb,
  paintStroke,
  renderBoard,
  widthToPx,
  type ImageCanvas,
  type StrokeableContext,
} from '../src/lib/canvasRender.ts';
import type { BoardPrimitive } from '../../shared/src/protocol.ts';

export type FakeCtx = StrokeableContext & ImageCanvas & {
  calls: string[];
  buffer: Uint8ClampedArray;
  putCount: number;
};

/** A recording fake that satisfies both StrokeableContext and ImageCanvas. */
function makeFakeCanvas(width: number, height: number, seedRgba: number[] = []) {
  const buffer = new Uint8ClampedArray(width * height * 4);
  seedRgba.forEach((v, i) => {
    buffer[i] = v;
  });
  const calls: string[] = [];
  let putCount = 0;

  const ctx = {
    calls,
    buffer,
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
    rect(x: number, y: number, w: number, h: number): void {
      calls.push(`rect:${x},${y},${w},${h}`);
    },
    clearRect(x: number, y: number, w: number, h: number): void {
      calls.push(`clearRect:${x},${y},${w},${h}`);
    },
    getImageData(x: number, y: number, w: number, h: number) {
      return { data: buffer, width: w, height: h };
    },
    putImageData(image: { data: Uint8ClampedArray }): void {
      putCount += 1;
      // emulate writing the (already mutated) buffer back
      for (let i = 0; i < buffer.length; i += 1) {
        buffer[i] = image.data[i] ?? 0;
      }
    },
  } as FakeCtx;

  return ctx;
}

describe('widthToPx (R15)', () => {
  it('scales the normalized width by the smaller canvas dimension', () => {
    expect(widthToPx(0.05, 400, 200)).toBe(10);
    expect(widthToPx(0.025, 200, 400)).toBe(5);
    expect(widthToPx(0.01, 100, 100)).toBe(1);
  });

  it('clamps to ≥1 px and tolerates degenerate sizes', () => {
    expect(widthToPx(0.000001, 10, 10)).toBe(1);
    expect(widthToPx(0.05, 0, 0)).toBe(1);
    expect(widthToPx(Number.NaN, 100, 100)).toBe(2); // fallback 0.02 × 100
  });
});

describe('hexToRgb', () => {
  it('parses #rrggbb', () => {
    expect(hexToRgb('#ff00aa')).toEqual([255, 0, 170]);
    expect(hexToRgb('#000000')).toEqual([0, 0, 0]);
  });

  it('rejects malformed hex', () => {
    expect(hexToRgb('#ff00a')).toBeNull();
    expect(hexToRgb('ff00aa')).toBeNull();
    expect(hexToRgb('#GGGGGG')).toBeNull();
    expect(hexToRgb('')).toBeNull();
    expect(hexToRgb(42 as unknown as string)).toBeNull();
  });
});

describe('paintStroke (R14)', () => {
  it('draws a pen polyline', () => {
    const ctx = makeFakeCanvas(10, 10);
    paintStroke(ctx, { color: '#ff0000', width: 3, tool: 'pen' }, [
      { x: 0, y: 0 },
      { x: 5, y: 5 },
      { x: 10, y: 10 },
    ]);
    expect(ctx.calls).toEqual([
      'beginPath',
      'moveTo:0,0',
      'lineTo:5,5',
      'lineTo:10,10',
      'stroke',
    ]);
    expect(ctx.lineWidth).toBe(3);
    expect(ctx.strokeStyle).toBe('#ff0000');
  });

  it('uses destination-out for the eraser (R14) and restores compositing after', () => {
    const ctx = makeFakeCanvas(10, 10);
    paintStroke(ctx, { color: '#000000', width: 2, tool: 'eraser' }, [{ x: 1, y: 1 }, { x: 2, y: 2 }]);
    expect(ctx.globalCompositeOperation).toBe('source-over'); // restored
    expect(ctx.calls).toContain('stroke');
  });

  it('draws a single point as a visible dash', () => {
    const ctx = makeFakeCanvas(10, 10);
    paintStroke(ctx, { color: '#ff0000', width: 2, tool: 'pen' }, [{ x: 4, y: 4 }]);
    expect(ctx.calls).toContain('lineTo:4.01,4');
  });

  it('does nothing for an empty point list', () => {
    const ctx = makeFakeCanvas(10, 10);
    paintStroke(ctx, { color: '#ff0000', width: 2, tool: 'pen' }, []);
    expect(ctx.calls).toHaveLength(0);
  });
});

describe('floodRender (R13)', () => {
  function redCanvas(w: number, h: number): ReturnType<typeof makeFakeCanvas> {
    const rgba: number[] = [];
    for (let i = 0; i < w * h; i += 1) {
      rgba.push(255, 0, 0, 255);
    }
    return makeFakeCanvas(w, h, rgba);
  }

  it('floods from the denormalized seed and writes back', () => {
    const ctx = redCanvas(4, 4);
    const painted = floodRender(ctx, { seedPoint: [0.5, 0.5], color: '#0000ff' }, 4, 4);
    expect(painted).toBe(16);
    expect(ctx.putCount).toBe(1);
    // center pixel is now blue
    expect(Array.from(ctx.buffer.slice(12, 16))).toEqual([0, 0, 255, 255]);
  });

  it('returns 0 (no put) when the seed is already the fill color', () => {
    const rgba: number[] = [];
    for (let i = 0; i < 16; i += 1) {
      rgba.push(0, 0, 255, 255);
    }
    const ctx = makeFakeCanvas(4, 4, rgba);
    expect(floodRender(ctx, { seedPoint: [0.5, 0.5], color: '#0000ff' }, 4, 4)).toBe(0);
    expect(ctx.putCount).toBe(0);
  });

  it('returns 0 for a bad hex color', () => {
    const ctx = redCanvas(4, 4);
    expect(floodRender(ctx, { seedPoint: [0.5, 0.5], color: 'blue' }, 4, 4)).toBe(0);
    expect(ctx.putCount).toBe(0);
  });

  it('respects the tolerance argument', () => {
    // gradient red 100..160 across 3 px — tolerance 10 catches only the first two
    const rgba = [100, 0, 0, 255, 110, 0, 0, 255, 160, 0, 0, 255];
    const ctx = makeFakeCanvas(3, 1, rgba);
    expect(floodRender(ctx, { seedPoint: [0, 0], color: '#101010' }, 3, 1, 10)).toBe(2);
  });
});

describe('renderBoard (R9 order, R13 fills)', () => {
  it('clears, draws strokes in order, floods fills', () => {
    const ctx = makeFakeCanvas(8, 8);
    // seed the buffer red so the fill has something to flood
    for (let i = 0; i < 8 * 8; i += 1) {
      ctx.buffer[i * 4] = 255;
      ctx.buffer[i * 4 + 3] = 255;
    }
    const board: BoardPrimitive[] = [
      { id: 's1', points: [[0.1, 0.1], [0.2, 0.2]], color: '#ff0000', width: 0.05, tool: 'pen' },
      { id: 'f1', seedPoint: [0.5, 0.5], color: '#00ff00' },
      { id: 's2', points: [[0.3, 0.3]], color: '#0000ff', width: 0.01, tool: 'eraser' },
    ];
    const fills = renderBoard(ctx, board, 8, 8, ctx);
    expect(fills).toBe(64); // the fill flooded all 8×8 red pixels
    expect(ctx.calls[0]).toBe('clearRect:0,0,8,8');
    expect(ctx.calls).toContain('moveTo:0.8,0.8'); // 0.1 × 8
    expect(ctx.putCount).toBe(1); // one flood fill
  });

  it('skips fills when no image canvas is available', () => {
    const strokeOnly = makeFakeCanvas(4, 4);
    const board: BoardPrimitive[] = [{ id: 'f1', seedPoint: [0.5, 0.5], color: '#00ff00' }];
    expect(renderBoard(strokeOnly, board, 4, 4, null)).toBe(0);
  });

  it('handles an empty list (just clears)', () => {
    const ctx = makeFakeCanvas(4, 4);
    renderBoard(ctx, [], 4, 4, ctx);
    expect(ctx.calls).toEqual(['clearRect:0,0,4,4']);
  });
});
