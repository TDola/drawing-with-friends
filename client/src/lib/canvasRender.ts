// T20: pure canvas render helpers (R13, R14, R15).
//
// No DOM imports: everything targets minimal structural interfaces that a
// real `CanvasRenderingContext2D` satisfies — so tests can use a recording
// fake (jsdom has no canvas 2D implementation).

import type { BoardPoint, BoardPrimitive, FillOp, Stroke } from '../../../shared/src/protocol.ts';
import { denormalize, type PixelPoint } from './canvasMath.ts';
import { floodFill } from './floodFill.ts';

/** The strokeable subset of CanvasRenderingContext2D we rely on. */
export interface StrokeableContext {
  beginPath(): void;
  closePath(): void;
  moveTo(x: number, y: number): void;
  lineTo(x: number, y: number): void;
  stroke(): void;
  fill(): void;
  rect(x: number, y: number, w: number, h: number): void;
  clearRect(x: number, y: number, w: number, h: number): void;
  lineWidth: number;
  lineCap: string;
  lineJoin: string;
  strokeStyle: string;
  fillStyle: string;
  globalCompositeOperation: string;
}

/** The image subset of CanvasRenderingContext2D needed for flood fill (R13). */
export interface ImageCanvas {
  getImageData(x: number, y: number, w: number, h: number): {
    data: Uint8ClampedArray;
    width: number;
    height: number;
  };
  putImageData(image: { data: Uint8ClampedArray; width: number; height: number }, dx: number, dy: number): void;
}

/**
 * Normalized brush width (0..1, R15) → device pixels, relative to the
 * canvas's smaller dimension. Clamped to ≥1 px.
 */
export function widthToPx(width: number, canvasW: number, canvasH: number): number {
  const s = Math.min(
    Number.isFinite(canvasW) && canvasW > 0 ? canvasW : 1,
    Number.isFinite(canvasH) && canvasH > 0 ? canvasH : 1,
  );
  const w = Number.isFinite(width) && width > 0 ? width : 0.02;
  return Math.max(1, Math.round(w * s));
}

/** `#rrggbb` → [r, g, b]; null when not a valid 6-digit hex. */
export function hexToRgb(hex: string): [number, number, number] | null {
  if (typeof hex !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(hex)) {
    return null;
  }
  return [
    parseInt(hex.slice(1, 3), 16),
    parseInt(hex.slice(3, 5), 16),
    parseInt(hex.slice(5, 7), 16),
  ];
}

/**
 * Paint one polyline stroke (R14: eraser uses `destination-out`).
 * A single point is drawn as a zero-length dash so it remains visible.
 */
export function paintStroke(
  ctx: StrokeableContext,
  stroke: { color: string; width: number; tool: 'pen' | 'eraser' },
  points: readonly PixelPoint[],
): void {
  if (points.length === 0) {
    return;
  }
  ctx.globalCompositeOperation = stroke.tool === 'eraser' ? 'destination-out' : 'source-over';
  ctx.strokeStyle = stroke.color;
  ctx.fillStyle = stroke.color;
  ctx.lineWidth = Math.max(1, stroke.width);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  const first = points[0];
  if (first === undefined) {
    return;
  }
  ctx.moveTo(first.x, first.y);
  if (points.length === 1) {
    ctx.lineTo(first.x + 0.01, first.y); // visible dot
  } else {
    for (let i = 1; i < points.length; i += 1) {
      const p = points[i];
      if (p !== undefined) {
        ctx.lineTo(p.x, p.y);
      }
    }
  }
  ctx.stroke();
  ctx.globalCompositeOperation = 'source-over';
}

/**
 * Flood a fill op (R13): render the current board, flood from the
 * denormalized seed, and write the pixels back. Returns the pixel count
 * filled (0 when the seed is already the fill color or the buffer is bad).
 */
export function floodRender(
  image: ImageCanvas,
  fill: Pick<FillOp, 'seedPoint' | 'color'>,
  canvasW: number,
  canvasH: number,
  tolerance = 32,
): number {
  if (canvasW <= 0 || canvasH <= 0) {
    return 0;
  }
  const rgb = hexToRgb(fill.color);
  if (rgb === null) {
    return 0;
  }
  const seed = denormalize(fill.seedPoint, canvasW, canvasH);
  const img = image.getImageData(0, 0, canvasW, canvasH);
  const result = floodFill(img.data, img.width, img.height, seed.x, seed.y, rgb, tolerance);
  if (result.changed > 0) {
    image.putImageData(img, 0, 0);
  }
  return result.changed;
}

/**
 * Render the WHOLE board list (late joiners, re-render after a fill).
 * Strokes are drawn in order; fills flood over whatever was drawn so far.
 */
export function renderBoard(
  ctx: StrokeableContext,
  list: readonly BoardPrimitive[],
  canvasW: number,
  canvasH: number,
  image?: ImageCanvas | null,
): number {
  ctx.clearRect(0, 0, canvasW, canvasH);
  let fills = 0;
  for (const primitive of list) {
    if ('points' in primitive) {
      const stroke = primitive as Stroke;
      const pixelPoints = stroke.points.map((p: BoardPoint) => denormalize(p, canvasW, canvasH));
      paintStroke(ctx, stroke, pixelPoints);
    } else if (image !== null && image !== undefined) {
      fills += floodRender(image, primitive as FillOp, canvasW, canvasH);
    }
  }
  return fills;
}
