// T17: pure canvas coordinate math (R9). No DOM, no Vue — trivially testable.
//
// Board space is normalized: both coordinates in 0..1 (R9), so the same
// stroke renders correctly on any canvas size / aspect ratio. Pixel space
// is {x, y} in the local canvas's CSS pixels.

import type { BoardPoint } from '../../../shared/src/protocol.ts';

/** A point in local canvas pixel space. */
export interface PixelPoint {
  x: number;
  y: number;
}

/**
 * Normalize a pixel point to board space (0..1, R9).
 * Degenerate sizes (0 or negative) are clamped to 1 so the result is
 * always finite and in range.
 */
export function normalize(point: PixelPoint, width: number, height: number): BoardPoint {
  const w = Number.isFinite(width) && width > 0 ? width : 1;
  const h = Number.isFinite(height) && height > 0 ? height : 1;
  const x = Number.isFinite(point.x) ? point.x / w : 0;
  const y = Number.isFinite(point.y) ? point.y / h : 0;
  return [clamp01(x), clamp01(y)];
}

/**
 * Denormalize a board-space point (0..1) to local canvas pixels.
 * Non-finite inputs are treated as 0; degenerate sizes clamp to 1.
 */
export function denormalize(point: BoardPoint, width: number, height: number): PixelPoint {
  const w = Number.isFinite(width) && width > 0 ? width : 1;
  const h = Number.isFinite(height) && height > 0 ? height : 1;
  return {
    x: (clamp01(point[0] ?? 0)) * w,
    y: (clamp01(point[1] ?? 0)) * h,
  };
}

function clamp01(v: number): number {
  if (Number.isNaN(v)) {
    return 0;
  }
  return Math.min(1, Math.max(0, v));
}

/**
 * Distance between two board-space points (Euclidean, normalized space).
 * Used by `thinPoints`; both inputs must be board-space (0..1) points.
 */
export function boardDistance(a: BoardPoint, b: BoardPoint): number {
  const dx = (b[0] ?? 0) - (a[0] ?? 0);
  const dy = (b[1] ?? 0) - (a[1] ?? 0);
  return Math.hypot(dx, dy);
}

/**
 * Thin a normalized polyline to at most one point per `maxDist` (board-space
 * distance). The FIRST and LAST points are ALWAYS kept (endpoints, R9).
 *
 * - `points` empty → []; single point → that point;
 * - `maxDist` <= 0 or non-finite → a copy of `points` (no thinning);
 * - a point is kept when it is >= `maxDist` from the last kept point.
 *
 * Pure: never mutates its input.
 */
export function thinPoints(points: readonly BoardPoint[], maxDist: number): BoardPoint[] {
  if (points.length === 0) {
    return [];
  }
  if (points.length === 1) {
    const first = points[0];
    return first === undefined ? [] : [[first[0] ?? 0, first[1] ?? 0]];
  }
  if (!Number.isFinite(maxDist) || maxDist <= 0) {
    return points.map((p) => [p[0] ?? 0, p[1] ?? 0]);
  }

  const result: BoardPoint[] = [];
  let lastKept: BoardPoint | undefined;
  const lastIndex = points.length - 1;
  let index = -1;
  for (const raw of points) {
    index += 1;
    const point: BoardPoint = [raw[0] ?? 0, raw[1] ?? 0];
    if (lastKept === undefined || boardDistance(lastKept, point) >= maxDist || index === lastIndex) {
      result.push(point);
      lastKept = point;
    }
  }
  return result;
}
