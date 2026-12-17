// T12 (R6): client-side avatar image budget.
//
// R6: the client downscales an avatar to a 64×64 data URL (png/jpeg/webp);
// the server validates mime + ≤16 KB and keeps the seat without an avatar
// when the check fails. The browser's `canvas.toDataURL` output size is
// not predictable, so the pure part here only COMPUTES an ordered candidate
// plan (contain-fit steps + quality ladder) and a DOM wrapper EXECUTES it,
// stopping at the first step whose encoded size fits the byte budget.
//
// Canvas 2D is not implemented in jsdom, so everything that can be pure is
// (plan generation, byte estimation, step selection); the actual draw is a
// thin wrapper with injectable `loadImage`/`renderStep` for tests.

/** Default downscale target in px (R6: 64×64 avatars). */
export const AVATAR_TARGET = 64;

/** Default byte budget: the server rejects avatars above 16 KB (R6). */
export const AVATAR_MAX_BYTES = 16 * 1024;

/** Smallest dimension a plan step may use; the plan never shrinks below this. */
const MIN_DIM = 8;

/** Each size tier after the first is 75% of the previous. */
const SIZE_SHRINK = 0.75;

/** JPEG quality ladder (best → worst) tried at each size tier. */
const JPEG_QUALITIES = [0.8, 0.65, 0.5, 0.35, 0.2] as const;

/** Estimated PNG bytes/px (lossless photo worst case, conservative). */
const PNG_BYTES_PER_PX = 1.1;

/** Estimated JPEG bytes/px at quality q ≈ 0.08 + 0.42·q (typical photos). */
const JPEG_BASE_BYTES_PER_PX = 0.08;
const JPEG_QUALITY_BYTES_PER_PX = 0.42;

/** One candidate encode: draw into width×height, export as mime at quality. */
export interface DownscaleStep {
  width: number;
  height: number;
  mime: string;
  /** 0..1; ignored for png (lossless). */
  quality: number;
}

/** Ordered candidate steps, best quality first. Always non-empty. */
export type DownscalePlan = readonly DownscaleStep[];

export type AvatarImageFailReason = 'load-failed' | 'no-canvas' | 'empty-plan';

export type AvatarImageResult =
  | { ok: true; dataUrl: string; step: DownscaleStep; overBudget: boolean }
  | { ok: false; reason: AvatarImageFailReason };

interface Size {
  width: number;
  height: number;
}

/**
 * Compute an ordered downscale plan for a w×h source image.
 *
 * Steps are best-first: the contain-fit size (PNG, then a JPEG quality
 * ladder), then smaller size tiers if the estimated encoded size of the
 * whole tier still exceeds `maxBytes`. Pure — no DOM, no canvas.
 *
 * Guarantees:
 * - never up-scales (scale ≤ 1), contain-fit preserves aspect ratio;
 * - every dimension is an integer ≥ 1 and ≥ MIN_DIM is never left behind
 *   without terminating (the plan always stops by MIN_DIM or fit size);
 * - degenerate w/h (non-finite, ≤ 0) yields a single safe target×target step.
 */
export function downscalePlan(
  w: number,
  h: number,
  target: number = AVATAR_TARGET,
  maxBytes: number = AVATAR_MAX_BYTES,
): DownscalePlan {
  const t = Number.isFinite(target) && target > 0 ? Math.max(1, Math.floor(target)) : AVATAR_TARGET;
  const budget = Number.isFinite(maxBytes) && maxBytes > 0 ? maxBytes : 0;

  if (!Number.isFinite(w) || !Number.isFinite(h) || w <= 0 || h <= 0) {
    return [{ width: t, height: t, mime: 'image/png', quality: 1 }];
  }

  let size = containFit(w, h, t);
  const steps: DownscaleStep[] = [];
  for (;;) {
    const tier = tierSteps(size);
    steps.push(...tier);
    const worst = estimatedBytes(tier[tier.length - 1] as DownscaleStep);
    if (worst <= budget) break;
    if (size.width <= MIN_DIM && size.height <= MIN_DIM) break; // min-size floor
    const next = shrink(size, SIZE_SHRINK);
    if (next.width === size.width && next.height === size.height) break; // no further shrink possible
    size = next;
  }
  return steps;
}

/** Contain-fit into a target square without up-scaling; dims ≥ 1. */
function containFit(w: number, h: number, target: number): Size {
  const scale = Math.min(target / w, target / h, 1);
  return {
    width: Math.max(1, Math.round(w * scale)),
    height: Math.max(1, Math.round(h * scale)),
  };
}

/** One tier: lossless PNG first, then the JPEG quality ladder. */
function tierSteps(size: Size): DownscaleStep[] {
  const steps: DownscaleStep[] = [{ width: size.width, height: size.height, mime: 'image/png', quality: 1 }];
  for (const quality of JPEG_QUALITIES) {
    steps.push({ width: size.width, height: size.height, mime: 'image/jpeg', quality });
  }
  return steps;
}

/** Shrink by a factor, floored to ≥ 1 px. */
function shrink(size: Size, factor: number): Size {
  return {
    width: Math.max(1, Math.floor(size.width * factor)),
    height: Math.max(1, Math.floor(size.height * factor)),
  };
}

/** Rough encoded-byte estimate used to decide when the plan can stop. */
function estimatedBytes(step: DownscaleStep): number {
  const pixels = step.width * step.height;
  if (step.mime === 'image/png') {
    return Math.ceil(pixels * PNG_BYTES_PER_PX);
  }
  return Math.ceil(pixels * (JPEG_BASE_BYTES_PER_PX + JPEG_QUALITY_BYTES_PER_PX * step.quality));
}

/**
 * Estimated decoded byte size of a base64 data URL.
 * Non-data-URL or empty payloads yield 0 (treated as fitting, then the
 * caller's sanity checks apply). Never throws.
 */
export function estimateDataUrlBytes(dataUrl: unknown): number {
  if (typeof dataUrl !== 'string') return 0;
  if (!dataUrl.startsWith('data:')) return 0;
  const comma = dataUrl.indexOf(',');
  if (comma === -1) return 0;
  const b64 = dataUrl.slice(comma + 1).replace(/[\t\r\n ]+/g, '');
  if (b64.length === 0) return 0;
  const pad = b64.endsWith('==') ? 2 : b64.endsWith('=') ? 1 : 0;
  const bytes = Math.floor((b64.length / 4) * 3) - pad;
  return Math.max(0, bytes);
}

/** Injectable DOM behaviour so jsdom tests can drive the pipeline. */
export interface AvatarImageDeps {
  /** Byte budget for `imageToDataUrl` (default AVATAR_MAX_BYTES). */
  maxBytes?: number;
  /** Load a file into a decoded image (default: FileReader + `new Image`). */
  loadImage?: (file: File) => Promise<HTMLImageElement>;
  /** Render one step to a data URL (default: offscreen canvas draw + toDataURL). */
  renderStep?: (img: HTMLImageElement, step: DownscaleStep) => string;
}

/**
 * Turn a File into a budgeted avatar data URL (R6).
 *
 * Walks `plan` (default: `downscalePlan` over the image's natural size and
 * the byte budget) in order and returns the first step whose encoded output
 * fits the budget. If no step fits, returns the last (smallest) attempt with
 * `overBudget: true` — the server remains the authority and rejects it
 * without dropping the seat (R6).
 */
export async function imageToDataUrl(
  file: File,
  plan: DownscalePlan | null = null,
  deps: AvatarImageDeps = {},
): Promise<AvatarImageResult> {
  const budget = deps.maxBytes !== undefined && deps.maxBytes > 0 ? deps.maxBytes : AVATAR_MAX_BYTES;

  let img: HTMLImageElement;
  try {
    img = deps.loadImage !== undefined ? await deps.loadImage(file) : await defaultLoadImage(file);
  } catch {
    return { ok: false, reason: 'load-failed' };
  }

  const effective: DownscalePlan = plan ?? downscalePlan(img.width, img.height, AVATAR_TARGET, budget);
  if (effective.length === 0) {
    return { ok: false, reason: 'empty-plan' };
  }

  const render: (im: HTMLImageElement, st: DownscaleStep) => string =
    deps.renderStep !== undefined ? deps.renderStep : defaultRender;

  let last: { dataUrl: string; step: DownscaleStep } | null = null;
  for (const step of effective) {
    const dataUrl = safeRender(render, img, step);
    if (typeof dataUrl !== 'string' || dataUrl.length === 0) {
      return { ok: false, reason: 'no-canvas' };
    }
    last = { dataUrl, step };
    if (estimateDataUrlBytes(dataUrl) <= budget) {
      return { ok: true, dataUrl, step, overBudget: false };
    }
  }

  if (last === null) {
    return { ok: false, reason: 'empty-plan' };
  }
  return { ok: true, dataUrl: last.dataUrl, step: last.step, overBudget: true };
}

/** FileReader → data URL → Image; rejects when the file or decode fails. */
function defaultLoadImage(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== 'string') {
        reject(new Error('file did not read to a data URL'));
        return;
      }
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('image failed to decode'));
      img.src = reader.result;
    };
    reader.onerror = () => reject(new Error('file read failed'));
    reader.readAsDataURL(file);
  });
}

/** Render that never throws: a failing renderer behaves as "no canvas". */
function safeRender(
  render: (img: HTMLImageElement, step: DownscaleStep) => string,
  img: HTMLImageElement,
  step: DownscaleStep,
): string {
  try {
    return render(img, step);
  } catch {
    return '';
  }
}

/** Draw into a step-sized canvas and export. '' when canvas 2D is unavailable. */
function defaultRender(img: HTMLImageElement, step: DownscaleStep): string {
  const canvas = document.createElement('canvas');
  canvas.width = step.width;
  canvas.height = step.height;
  const ctx = canvas.getContext('2d');
  if (ctx === null) {
    return '';
  }
  ctx.drawImage(img, 0, 0, step.width, step.height);
  if (step.mime === 'image/png' || step.quality >= 1) {
    return canvas.toDataURL(step.mime);
  }
  return canvas.toDataURL(step.mime, step.quality);
}
