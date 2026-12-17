// T17: canvasMath — normalize/denormalize round-trips, degenerate sizes, thinning.
import { describe, expect, it } from '@jest/globals';
import type { BoardPoint } from '../../shared/src/protocol.ts';
import { boardDistance, denormalize, normalize, thinPoints } from '../src/lib/canvasMath.ts';

describe('normalize / denormalize (R9)', () => {
  it('normalizes pixel space into 0..1 board space', () => {
    expect(normalize({ x: 0, y: 0 }, 100, 200)).toEqual([0, 0]);
    expect(normalize({ x: 50, y: 100 }, 100, 200)).toEqual([0.5, 0.5]);
    expect(normalize({ x: 100, y: 200 }, 100, 200)).toEqual([1, 1]);
  });

  it('denormalizes board space back to pixel space', () => {
    expect(denormalize([0, 0], 100, 200)).toEqual({ x: 0, y: 0 });
    expect(denormalize([0.5, 0.5], 100, 200)).toEqual({ x: 50, y: 100 });
    expect(denormalize([1, 1], 100, 200)).toEqual({ x: 100, y: 200 });
  });

  it('round-trips within floating point tolerance', () => {
    const w = 812;
    const h = 375;
    const samples: Array<[number, number]> = [
      [0, 0],
      [1, 99],
      [406, 187],
      [811, 374],
    ];
    for (const [px, py] of samples) {
      const back = denormalize(normalize({ x: px, y: py }, w, h), w, h);
      expect(Math.abs(back.x - px)).toBeLessThan(1e-9);
      expect(Math.abs(back.y - py)).toBeLessThan(1e-9);
    }
  });

  it('handles degenerate sizes (0 / negative / non-finite) without producing NaN', () => {
    const zero = normalize({ x: 5, y: 5 }, 0, 0);
    expect(zero.every((v) => Number.isFinite(v))).toBe(true);
    const neg = denormalize([0.5, 0.5], -100, 0);
    expect(neg).toEqual({ x: 0.5, y: 0.5 }); // sizes clamped to 1
    const nan = normalize({ x: Number.NaN, y: Infinity }, 100, 100);
    expect(nan).toEqual([0, 0]); // non-finite input coords → 0
  });

  it('clamps out-of-range pixel coordinates into 0..1', () => {
    expect(normalize({ x: -10, y: 300 }, 100, 200)).toEqual([0, 1]);
    expect(normalize({ x: 500, y: -5 }, 100, 200)).toEqual([1, 0]);
  });

  it('tolerates malformed board points (missing coords) as 0', () => {
    expect(denormalize([0.5] as unknown as BoardPoint, 100, 100)).toEqual({ x: 50, y: 0 });
    expect(denormalize([Number.NaN, 0.5] as BoardPoint, 100, 100)).toEqual({ x: 0, y: 50 });
  });
});

describe('boardDistance', () => {
  it('measures normalized-space distances', () => {
    expect(boardDistance([0, 0], [1, 0])).toBeCloseTo(1);
    expect(boardDistance([0.25, 0.25], [0.25, 0.25])).toBe(0);
    expect(boardDistance([0, 0], [0.6, 0.8])).toBeCloseTo(1);
  });
});

describe('thinPoints (R9 stroke thinning)', () => {
  const LINE: BoardPoint[] = Array.from({ length: 21 }, (_, i): BoardPoint => [i / 20, i / 20]);

  it('returns [] for empty input', () => {
    expect(thinPoints([], 0.1)).toEqual([]);
  });

  it('returns the single point for a single-point stroke (missing coords → 0)', () => {
    expect(thinPoints([[0.3, 0.7]], 0.1)).toEqual([[0.3, 0.7]]);
    expect(thinPoints([[0.3] as unknown as BoardPoint], 0.1)).toEqual([[0.3, 0]]);
  });

  it('keeps both endpoints even when they are closer than maxDist', () => {
    const close: BoardPoint[] = [
      [0.1, 0.1],
      [0.11, 0.11],
    ];
    const out = thinPoints(close, 0.5);
    expect(out).toHaveLength(2);
    expect(out[0]).toEqual([0.1, 0.1]);
    expect(out[1]).toEqual([0.11, 0.11]);
  });

  it('thins a dense line to spaced points, endpoints included', () => {
    const out = thinPoints(LINE, 0.1);
    expect(out.length).toBeGreaterThan(1);
    expect(out.length).toBeLessThan(LINE.length);
    expect(out[0]).toEqual([0, 0]);
    expect(out[out.length - 1]).toEqual([1, 1]);
    // Consecutive kept points are >= maxDist apart (except the forced tail).
    for (let i = 1; i + 1 < out.length; i += 1) {
      const a = out[i];
      const b = out[i + 1];
      if (a && b) {
        expect(boardDistance(a, b)).toBeGreaterThanOrEqual(0.1 - 1e-9);
      }
    }
  });

  it('maxDist <= 0 or non-finite → no thinning (copy)', () => {
    expect(thinPoints(LINE, 0)).toHaveLength(21);
    expect(thinPoints(LINE, -1)).toHaveLength(21);
    expect(thinPoints(LINE, Number.NaN)).toHaveLength(21);
    expect(thinPoints(LINE, Number.POSITIVE_INFINITY)).toHaveLength(21);
  });

  it('does not mutate its input (pure)', () => {
    const input: BoardPoint[] = [
      [0, 0],
      [0.5, 0.5],
      [1, 1],
    ];
    const frozen = JSON.stringify(input);
    const out = thinPoints(input, 0.1);
    out.push([9, 9]);
    const first = out[0];
    if (first !== undefined) {
      first[0] = 42;
    }
    expect(JSON.stringify(input)).toBe(frozen);
  });

  it('handles zero-distance duplicates gracefully', () => {
    const dupes: BoardPoint[] = [
      [0.5, 0.5],
      [0.5, 0.5],
      [0.5, 0.5],
      [0.9, 0.9],
    ];
    const out = thinPoints(dupes, 0.1);
    expect(out[0]).toEqual([0.5, 0.5]);
    expect(out[out.length - 1]).toEqual([0.9, 0.9]);
    expect(out.length).toBeLessThanOrEqual(2);
  });
});
