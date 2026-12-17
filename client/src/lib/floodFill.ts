// T18: pure flood fill over an RGBA pixel buffer (R13).
//
// Why flood fill over pixels here (see docs/decisions/0001-flood-fill-primitives.md):
// the shared board stores fills as FillOp { seedPoint, color } — NOT pixels.
// Each client renders the shared primitive list, then floods from the
// denormalized seed. Same list ⇒ same region (modulo anti-alias edges,
// which R13 explicitly accepts). This module is that local flood.
//
// Pure: mutates ONLY the provided `pixels` buffer (that IS the canvas
// back-buffer in production); everything else is returned by value.
// No DOM, no canvas API — testable under plain Node/jsdom.

/** Per-channel difference threshold (0–255) vs the SEED pixel color. */
export type Tolerance = number;

export interface FillResult {
  /** Number of pixels written (the region size). 0 ⇒ no-op. */
  changed: number;
  /** Bounding box of the filled region (inclusive); x1/y1 stay -1 when empty. */
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

const NOOP: FillResult = { changed: 0, x0: 0, y0: 0, x1: -1, y1: -1 };

/**
 * Flood fill from `(seedX, seedY)` over a w×h RGBA buffer (row-major,
 * 4 bytes per pixel) using 4-connectivity.
 *
 * A pixel joins the region when its R, G and B are each within `tolerance`
 * of the SEED pixel's channels (single seed-color threshold — classic
 * MS-Paint semantics; tolerance 0 means "exactly the seed color").
 * Matched pixels are overwritten with `fillColor` (alpha defaults to 255).
 *
 * Guarantees:
 * - never throws on any input shape;
 * - no-op (unchanged buffer) when the buffer is too small, the size is
 *   degenerate, the seed is out of range or non-finite, or the seed pixel
 *   is already the fill color;
 * - at most every pixel is visited once (O(w·h)).
 */
export function floodFill(
  pixels: Uint8ClampedArray,
  w: number,
  h: number,
  seedX: number,
  seedY: number,
  fillColor: readonly [number, number, number, number?],
  tolerance: Tolerance = 0,
): FillResult {
  if (!isValidSize(w, h) || !isValidSeed(seedX, seedY, w, h) || !isValidColor(fillColor)) {
    return NOOP;
  }
  if (!Number.isInteger(w) || pixels.length < w * h * 4) {
    return NOOP; // buffer too small for the claimed size: refuse rather than run wild
  }
  const tol = Number.isFinite(tolerance) ? Math.max(0, tolerance) : 0;
  const fx = Math.floor(seedX);
  const fy = Math.floor(seedY);

  const sr = pixels[(fy * w + fx) * 4] ?? 0;
  const sg = pixels[(fy * w + fx) * 4 + 1] ?? 0;
  const sb = pixels[(fy * w + fx) * 4 + 2] ?? 0;

  const fr = clamp255(fillColor[0] ?? 0);
  const fg = clamp255(fillColor[1] ?? 0);
  const fb = clamp255(fillColor[2] ?? 0);
  const fa = clamp255(fillColor[3] ?? 255);

  // Seed already filled → nothing to do (prevents pointless repaints).
  if (within(sr, fr, tol) && within(sg, fg, tol) && within(sb, fb, tol)) {
    return NOOP;
  }

  const total = w * h;
  const visited = new Uint8Array(total);
  const queue: number[] = [fy * w + fx];
  visited[fy * w + fx] = 1;

  let changed = 0;
  let x0 = fx;
  let y0 = fy;
  let x1 = fx;
  let y1 = fy;
  let head = 0;

  while (head < queue.length) {
    const index = queue[head] ?? 0;
    head += 1;
    const base = index * 4;
    const r = pixels[base] ?? 0;
    const g = pixels[base + 1] ?? 0;
    const b = pixels[base + 2] ?? 0;
    if (!(within(r, sr, tol) && within(g, sg, tol) && within(b, sb, tol))) {
      continue; // part of the visited set but not part of the region
    }

    pixels[base] = fr;
    pixels[base + 1] = fg;
    pixels[base + 2] = fb;
    pixels[base + 3] = fa;
    changed += 1;

    const x = index % w;
    const y = Math.floor(index / w);
    if (x < x0) x0 = x;
    if (y < y0) y0 = y;
    if (x > x1) x1 = x;
    if (y > y1) y1 = y;

    // 4-neighbours, bounds-checked.
    if (x > 0 && !visited[index - 1]) {
      visited[index - 1] = 1;
      queue.push(index - 1);
    }
    if (x + 1 < w && !visited[index + 1]) {
      visited[index + 1] = 1;
      queue.push(index + 1);
    }
    if (y > 0 && !visited[index - w]) {
      visited[index - w] = 1;
      queue.push(index - w);
    }
    if (y + 1 < h && !visited[index + w]) {
      visited[index + w] = 1;
      queue.push(index + w);
    }
  }

  return { changed, x0, y0, x1, y1 };
}

// ---------------------------------------------------------------------------

function isValidSize(w: number, h: number): boolean {
  return Number.isInteger(w) && Number.isInteger(h) && w > 0 && h > 0;
}

function isValidSeed(seedX: number, seedY: number, w: number, h: number): boolean {
  if (!Number.isFinite(seedX) || !Number.isFinite(seedY)) {
    return false;
  }
  const x = Math.floor(seedX);
  const y = Math.floor(seedY);
  return x >= 0 && y >= 0 && x < w && y < h;
}

function isValidColor(color: readonly [number, number, number, number?]): boolean {
  return (
    Array.isArray(color) &&
    color.length >= 3 &&
    (color[3] === undefined || Number.isFinite(color[3])) &&
    [color[0], color[1], color[2]].every((c) => c !== undefined && Number.isFinite(c as number))
  );
}

function clamp255(v: number): number {
  if (Number.isNaN(v)) {
    return 0;
  }
  return Math.min(255, Math.max(0, v));
}

function within(channel: number, seed: number, tolerance: number): boolean {
  return Math.abs(channel - seed) <= tolerance;
}
