// T18: floodFill — pure flood fill over an RGBA buffer (R13).
import { describe, expect, it } from '@jest/globals';
import { floodFill } from '../src/lib/floodFill.ts';

/** Make a w×h RGBA buffer filled with one color. */
function solid(w: number, h: number, rgb: readonly [number, number, number]): Uint8ClampedArray {
  const px = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i += 1) {
    px[i * 4] = rgb[0];
    px[i * 4 + 1] = rgb[1];
    px[i * 4 + 2] = rgb[2];
    px[i * 4 + 3] = 255;
  }
  return px;
}

function at(px: Uint8ClampedArray, w: number, x: number, y: number): [number, number, number, number] {
  return [px[(y * w + x) * 4] ?? 0, px[(y * w + x) * 4 + 1] ?? 0, px[(y * w + x) * 4 + 2] ?? 0, px[(y * w + x) * 4 + 3] ?? 0];
}

const RED: readonly [number, number, number] = [255, 0, 0];
const BLUE: readonly [number, number, number] = [0, 0, 255];

describe('solid box (R13)', () => {
  it('fills the whole solid box from any seed', () => {
    const px = solid(4, 4, RED);
    const res = floodFill(px, 4, 4, 1, 2, [0, 0, 255], 0);
    expect(res.changed).toBe(16);
    for (let y = 0; y < 4; y += 1) {
      for (let x = 0; x < 4; x += 1) {
        expect(at(px, 4, x, y)).toEqual([0, 0, 255, 255]);
      }
    }
  });

  it('reports the full bounding box', () => {
    const px = solid(5, 3, RED);
    const res = floodFill(px, 5, 3, 2, 1, BLUE, 0);
    expect(res).toMatchObject({ changed: 15, x0: 0, y0: 0, x1: 4, y1: 2 });
  });
});

describe('tolerance band (R13)', () => {
  it('fills pixels within tolerance of the seed, not those beyond', () => {
    // Horizontal gradient in the red channel: 100,120,150,200,255.
    const w = 5;
    const px = new Uint8ClampedArray(w * 1 * 4);
    const values = [100, 120, 150, 200, 255];
    for (let x = 0; x < w; x += 1) {
      px[x * 4] = values[x] ?? 0;
      px[x * 4 + 1] = 0;
      px[x * 4 + 2] = 0;
      px[x * 4 + 3] = 255;
    }
    const res = floodFill(px, w, 1, 0, 0, [10, 10, 10], 30);
    // 120 is within 30 of 100 (Δ20); 150 is not (Δ50).
    expect(res.changed).toBe(2);
    expect(at(px, w, 0, 0)[0]).toBe(10);
    expect(at(px, w, 1, 0)[0]).toBe(10);
    expect(at(px, w, 2, 0)[0]).toBe(150); // untouched
  });

  it('tolerance 0 fills only the exact seed color', () => {
    const w = 3;
    const px = new Uint8ClampedArray(w * 1 * 4);
    const values = [100, 100, 101];
    for (let x = 0; x < w; x += 1) {
      px[x * 4] = values[x] ?? 0;
      px[x * 4 + 3] = 255;
    }
    const res = floodFill(px, w, 1, 0, 0, [5, 5, 5], 0);
    expect(res.changed).toBe(2);
    expect(at(px, w, 2, 0)[0]).toBe(101); // untouched
  });
});

describe('multi-region (R13)', () => {
  it('fills only the region containing the seed', () => {
    // Left half red, right half green, touching along x=2.
    const w = 4;
    const h = 2;
    const px = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y += 1) {
      for (let x = 0; x < w; x += 1) {
        const base = (y * w + x) * 4;
        if (x < 2) {
          px[base] = 255; // red half
        } else {
          px[base + 1] = 255; // green half
        }
        px[base + 3] = 255;
      }
    }
    const res = floodFill(px, w, h, 0, 0, [10, 10, 10], 0);
    expect(res.changed).toBe(4); // only the red half
    expect(at(px, w, 3, 0)).toEqual([0, 255, 0, 255]); // green untouched
  });

  it('does not leak between regions separated by a different color', () => {
    // Red box, green 1-px ring, blue center — seeding red must stop at the ring.
    const w = 5;
    const h = 5;
    const px = solid(w, h, [0, 255, 0]); // green background
    // red frame at the border
    const red = (x: number, y: number): void => {
      px[(y * w + x) * 4] = 255;
      px[(y * w + x) * 4 + 1] = 0;
      px[(y * w + x) * 4 + 2] = 0;
    };
    for (let x = 0; x < w; x += 1) {
      red(x, 0);
      red(x, h - 1);
    }
    for (let y = 0; y < h; y += 1) {
      red(0, y);
      red(w - 1, y);
    }
    const res = floodFill(px, w, h, 0, 0, [10, 10, 10], 0);
    // 5×5 border = 5*4 − 4 = 16 pixels
    expect(res.changed).toBe(16);
    expect(at(px, w, 2, 2)).toEqual([0, 255, 0, 255]); // center green untouched
  });
});

describe('out-of-range / degenerate (never throws, no-op)', () => {
  it('rejects seeds outside the buffer', () => {
    const px = solid(4, 4, RED);
    const before = px.slice(0);
    const cases: Array<[number, number]> = [
      [-1, 0],
      [0, -1],
      [4, 0],
      [0, 4],
      [99, 99],
    ];
    for (const [sx, sy] of cases) {
      const res = floodFill(px, 4, 4, sx, sy, BLUE, 0);
      expect(res.changed).toBe(0);
    }
    expect(px.slice(0)).toEqual(before);
  });

  it('rejects non-finite seeds and degenerate sizes', () => {
    const px = solid(4, 4, RED);
    const before = px.slice(0);
    expect(floodFill(px, 4, 4, Number.NaN, 1, BLUE, 0).changed).toBe(0);
    expect(floodFill(px, 4, 4, Infinity, 1, BLUE, 0).changed).toBe(0);
    expect(floodFill(px, 0, 4, 0, 0, BLUE, 0).changed).toBe(0);
    expect(floodFill(px, 4, 0, 0, 0, BLUE, 0).changed).toBe(0);
    expect(floodFill(px, -1, -1, 0, 0, BLUE, 0).changed).toBe(0);
    expect(floodFill(px, 4, 4, 0, 0, [Number.NaN, 0, 0], 0).changed).toBe(0);
    expect(px.slice(0)).toEqual(before);
  });

  it('handles a buffer smaller than w·h without throwing', () => {
    const tiny = new Uint8ClampedArray(4); // 1 pixel
    expect(floodFill(tiny, 8, 8, 0, 0, BLUE, 0).changed).toBe(0);
  });
});

describe('seed already the fill color → no-op', () => {
  it('does nothing when the seed pixel is already the target', () => {
    const px = solid(3, 3, BLUE);
    const res = floodFill(px, 3, 3, 1, 1, BLUE, 50);
    expect(res.changed).toBe(0);
    expect(res.x1).toBe(-1);
  });
});

describe('connectivity', () => {
  it('uses 4-connectivity (diagonal-only does not connect)', () => {
    // Two red pixels touching only diagonally; rest green.
    const w = 3;
    const h = 3;
    const px = solid(w, h, [0, 255, 0]);
    const setRed = (x: number, y: number): void => {
      px[(y * w + x) * 4] = 255;
      px[(y * w + x) * 4 + 1] = 0;
      px[(y * w + x) * 4 + 2] = 0;
    };
    setRed(0, 0);
    setRed(1, 1); // diagonal neighbour of (0,0)
    const res = floodFill(px, w, h, 0, 0, [10, 10, 10], 0);
    expect(res.changed).toBe(1); // (1,1) NOT reached
    expect(at(px, w, 1, 1)).toEqual([255, 0, 0, 255]);
  });
});

describe('fill color + alpha', () => {
  it('writes rgb and a default alpha of 255', () => {
    const px = solid(2, 2, RED);
    floodFill(px, 2, 2, 0, 0, [1, 2, 3], 0);
    expect(at(px, 2, 0, 0)).toEqual([1, 2, 3, 255]);
  });

  it('honors an explicit alpha in the fill color', () => {
    const px = solid(2, 2, RED);
    floodFill(px, 2, 2, 0, 0, [1, 2, 3, 77], 0);
    expect(at(px, 2, 0, 0)).toEqual([1, 2, 3, 77]);
  });

  it('clamps out-of-range fill channels into 0..255', () => {
    const px = solid(2, 2, RED);
    floodFill(px, 2, 2, 0, 0, [-10, 300, 256], 0);
    expect(at(px, 2, 0, 0)).toEqual([0, 255, 255, 255]);
  });
});
