import { afterEach, describe, expect, it } from '@jest/globals';
import {
  AVATAR_MAX_BYTES,
  AVATAR_TARGET,
  downscalePlan,
  estimateDataUrlBytes,
  imageToDataUrl,
} from '../src/lib/avatarImage.ts';
import type { DownscalePlan, DownscaleStep } from '../src/lib/avatarImage.ts';

describe('downscalePlan (R6, T12)', () => {
  it('contain-fits landscape into the target square, preserving aspect', () => {
    const plan = downscalePlan(200, 100);
    expect(plan[0]).toEqual({ width: 64, height: 32, mime: 'image/png', quality: 1 });
  });

  it('contain-fits portrait into the target square, preserving aspect', () => {
    const plan = downscalePlan(100, 200);
    expect(plan[0]).toEqual({ width: 32, height: 64, mime: 'image/png', quality: 1 });
  });

  it('keeps square sources at their size (no up-scaling)', () => {
    expect(downscalePlan(64, 64)[0]?.width).toBe(64);
    expect(downscalePlan(64, 64)[0]?.height).toBe(64);
  });

  it('never up-scales small sources', () => {
    const first = downscalePlan(32, 16)[0];
    expect(first).toBeDefined();
    if (first === undefined) return;
    expect(first.width).toBe(32);
    expect(first.height).toBe(16);
  });

  it('starts each tier with lossless PNG, then a decreasing JPEG quality ladder', () => {
    const plan = downscalePlan(400, 400);
    expect(plan.length).toBeGreaterThan(1);
    const firstTier = plan.filter((s) => s.width === 64 && s.height === 64);
    expect(firstTier[0]?.mime).toBe('image/png');
    expect(firstTier[0]?.quality).toBe(1);
    const jpeg = firstTier.filter((s) => s.mime === 'image/jpeg');
    expect(jpeg.length).toBeGreaterThanOrEqual(2);
    for (let i = 1; i < jpeg.length; i += 1) {
      expect(jpeg[i]?.quality ?? 1).toBeLessThan(jpeg[i - 1]?.quality ?? 1);
    }
  });

  it('respects a custom target size', () => {
    const first = downscalePlan(800, 400, 32)[0];
    expect(first).toEqual({ width: 32, height: 16, mime: 'image/png', quality: 1 });
  });

  it('adds smaller size tiers when the byte budget is tight (byte-budget steps)', () => {
    const loose = downscalePlan(400, 400, 64, 16 * 1024);
    const tight = downscalePlan(400, 400, 64, 500);
    expect(tight.length).toBeGreaterThan(loose.length);
    // Every tight step is at or below the contain-fit size.
    for (const step of tight) {
      expect(step.width).toBeLessThanOrEqual(64);
      expect(step.height).toBeLessThanOrEqual(64);
    }
    // The last tight step is strictly smaller than the first.
    const first = loose[0] as DownscaleStep;
    const last = tight[tight.length - 1] as DownscaleStep;
    expect(last.width * last.height).toBeLessThan(first.width * first.height);
  });

  it('size tiers are non-increasing across the plan', () => {
    const plan = downscalePlan(1000, 500, 64, 50);
    let prevArea = Infinity;
    for (const step of plan) {
      expect(step.width * step.height).toBeLessThanOrEqual(prevArea);
      prevArea = step.width * step.height;
    }
  });

  it('respects the min-size floor: terminates with dims ≥ 1 and ≤ 8 under a hostile budget', () => {
    const plan = downscalePlan(1200, 900, 64, 1);
    expect(plan.length).toBeGreaterThan(0);
    for (const step of plan) {
      expect(step.width).toBeGreaterThanOrEqual(1);
      expect(step.height).toBeGreaterThanOrEqual(1);
    }
    const last = plan[plan.length - 1] as DownscaleStep;
    expect(last.width).toBeLessThanOrEqual(8);
    expect(last.height).toBeLessThanOrEqual(8);
  });

  it('yields a single safe step for degenerate source sizes', () => {
    for (const [w, h] of [
      [0, 10],
      [10, 0],
      [-5, 10],
      [10, -5],
      [NaN, 10],
      [10, Infinity],
    ] as const) {
      expect(downscalePlan(w, h)).toEqual([{ width: AVATAR_TARGET, height: AVATAR_TARGET, mime: 'image/png', quality: 1 }]);
    }
  });

  it('never leaves a plan empty and always emits valid step shapes', () => {
    const plan = downscalePlan(33, 7, 64, AVATAR_MAX_BYTES);
    expect(plan.length).toBeGreaterThan(0);
    for (const step of plan) {
      expect(Number.isInteger(step.width)).toBe(true);
      expect(Number.isInteger(step.height)).toBe(true);
      expect(['image/png', 'image/jpeg']).toContain(step.mime);
      expect(step.quality).toBeGreaterThanOrEqual(0);
      expect(step.quality).toBeLessThanOrEqual(1);
    }
  });
});

describe('estimateDataUrlBytes (R6, T12)', () => {
  it('computes decoded size for strict base64 payloads', () => {
    expect(estimateDataUrlBytes('data:image/png;base64,AAAA')).toBe(3);
    expect(estimateDataUrlBytes('data:image/png;base64,AA==')).toBe(1);
    expect(estimateDataUrlBytes('data:image/png;base64,AAA=')).toBe(2);
  });

  it('ignores whitespace in the payload and strips padding correctly', () => {
    // 'AA AA' strips to 4 base64 chars → 3 bytes.
    expect(estimateDataUrlBytes('data:image/png;base64,AA AA')).toBe(3);
  });

  it('returns 0 for non-data-URL, missing comma, empty payload, or non-string', () => {
    expect(estimateDataUrlBytes('http://example.com/x.png')).toBe(0);
    expect(estimateDataUrlBytes('data:image/png')).toBe(0);
    expect(estimateDataUrlBytes('data:image/png;base64,')).toBe(0);
    expect(estimateDataUrlBytes(null)).toBe(0);
    expect(estimateDataUrlBytes(42)).toBe(0);
  });
});

describe('imageToDataUrl (R6, T12)', () => {
  const plan: DownscalePlan = [
    { width: 64, height: 64, mime: 'image/png', quality: 1 },
    { width: 64, height: 64, mime: 'image/jpeg', quality: 0.5 },
    { width: 32, height: 32, mime: 'image/jpeg', quality: 0.3 },
  ];
  const file = new File(['fake'], 'avatar.png', { type: 'image/png' });
  const img = { width: 300, height: 100 } as unknown as HTMLImageElement;

  function b64(nBytes: number): string {
    // Approximate: 3 source bytes → 4 b64 chars (with padding).
    const chars = Math.ceil(nBytes / 3) * 4;
    let s = '';
    for (let i = 0; i < chars; i += 1) s += 'A';
    const pad = (3 - (nBytes % 3)) % 3;
    if (pad > 0) s = s.slice(0, chars - pad) + '='.repeat(pad);
    return s;
  }

  it('returns the first step whose output fits the budget', async () => {
    const small = `data:image/png;base64,${b64(100)}`;
    const result = await imageToDataUrl(file, plan, {
      loadImage: async () => img,
      renderStep: () => small,
    });
    expect(result).toEqual({ ok: true, dataUrl: small, step: plan[0], overBudget: false });
  });

  it('falls through to a later step when earlier outputs exceed the budget', async () => {
    const big = `data:image/jpeg;base64,${b64(20 * 1024)}`;
    const fit = `data:image/jpeg;base64,${b64(500)}`;
    const seen: DownscaleStep[] = [];
    const result = await imageToDataUrl(file, plan, {
      loadImage: async () => img,
      renderStep: (_img, step) => {
        seen.push(step);
        return step === plan[2] ? fit : big;
      },
    });
    expect(result).toEqual({ ok: true, dataUrl: fit, step: plan[2], overBudget: false });
    expect(seen).toHaveLength(3);
  });

  it('returns the last attempt with overBudget when nothing fits (server stays the authority)', async () => {
    const big = `data:image/jpeg;base64,${b64(20 * 1024)}`;
    const result = await imageToDataUrl(file, plan, {
      loadImage: async () => img,
      renderStep: () => big,
    });
    expect(result).toEqual({ ok: true, dataUrl: big, step: plan[2], overBudget: true });
  });

  it('reports load-failed when the image cannot be loaded', async () => {
    const result = await imageToDataUrl(file, plan, {
      loadImage: async () => {
        throw new Error('decode failed');
      },
    });
    expect(result).toEqual({ ok: false, reason: 'load-failed' });
  });

  it('reports empty-plan for an empty plan', async () => {
    const result = await imageToDataUrl(file, [], { loadImage: async () => img });
    expect(result).toEqual({ ok: false, reason: 'empty-plan' });
  });

  it('reports no-canvas when a render produces no output', async () => {
    const result = await imageToDataUrl(file, plan, {
      loadImage: async () => img,
      renderStep: () => '',
    });
    expect(result).toEqual({ ok: false, reason: 'no-canvas' });
  });

  it('treats a throwing renderer as no-canvas', async () => {
    const result = await imageToDataUrl(file, plan, {
      loadImage: async () => img,
      renderStep: () => {
        throw new Error('canvas exploded');
      },
    });
    expect(result).toEqual({ ok: false, reason: 'no-canvas' });
  });

  it('derives the default plan from the image natural size when no plan is given', async () => {
    const seen: DownscaleStep[] = [];
    const small = `data:image/png;base64,${b64(100)}`;
    await imageToDataUrl(file, null, {
      loadImage: async () => img,
      renderStep: (_img, step) => {
        seen.push(step);
        return small;
      },
    });
    // 300×100 → contain-fit into 64: scale 64/300 → 64×21.
    expect(seen[0]).toEqual({ width: 64, height: 21, mime: 'image/png', quality: 1 });
  });

  it('respects an explicit smaller byte budget from deps', async () => {
    const big = `data:image/png;base64,${b64(10 * 1024)}`;
    const result = await imageToDataUrl(file, plan, {
      loadImage: async () => img,
      renderStep: () => big,
      maxBytes: 4096,
    });
    expect(result).toEqual({ ok: true, dataUrl: big, step: plan[2], overBudget: true });
  });
});

describe('imageToDataUrl default DOM pipeline (jsdom stubs, R6)', () => {
  const origImage = global.Image;
  const origFileReader = global.FileReader;
  const origGetContext = HTMLCanvasElement.prototype.getContext;
  const origToDataURL = HTMLCanvasElement.prototype.toDataURL;
  const file = new File(['fake'], 'avatar.png', { type: 'image/png' });
  const bigUrl = `data:image/png;base64,${'A'.repeat(27308)}`; // ≈ 20.5 KB → over budget
  const smallUrl = 'data:image/jpeg;base64,AAAA'; // 3 bytes → fits

  class FakeImage {
    width = 300;
    height = 100;
    onload: (() => void) | null = null;
    onerror: (() => void) | null = null;
    mode: 'ok' | 'error' = 'ok';
    private _src = '';
    get src(): string {
      return this._src;
    }
    set src(value: string) {
      this._src = value;
      queueMicrotask(() => {
        if (this.mode === 'error' && this.onerror !== null) {
          this.onerror();
        } else if (this.onload !== null) {
          this.onload();
        }
      });
    }
  }

  class FakeFileReader {
    onload: (() => void) | null = null;
    onerror: (() => void) | null = null;
    result: unknown = null;
    fail = false;
    lastFile: File | null = null;
    readAsDataURL(file: File): void {
      this.lastFile = file;
      queueMicrotask(() => {
        if (this.fail) {
          if (this.onerror !== null) this.onerror();
          return;
        }
        if (this.result === null) this.result = 'data:image/png;base64,AAAA';
        if (this.onload !== null) this.onload();
      });
    }
  }

  function fakeImage(mode: 'ok' | 'error'): void {
    class Instance extends FakeImage {
      constructor() {
        super();
        this.mode = mode;
      }
    }
    global.Image = Instance as unknown as typeof Image;
  }

  function fakeReader(opts: { fail?: boolean; result?: unknown } = {}): void {
    class Instance extends FakeFileReader {
      constructor() {
        super();
        this.fail = opts.fail ?? false;
        this.result = opts.result ?? null;
      }
    }
    global.FileReader = Instance as unknown as typeof FileReader;
  }

  function stubCanvas(
    drawImage: (() => void) | null,
    toDataURL: (mime: string | undefined) => string,
  ): void {
    const ctx: Record<string, unknown> = { drawImage: drawImage ?? ((): void => {}) };
    (HTMLCanvasElement.prototype as unknown as { getContext(kind: string): unknown }).getContext =
      (kind: string) => (kind === '2d' ? ctx : null);
    (HTMLCanvasElement.prototype as unknown as {
      toDataURL(mime?: string, quality?: number): string;
    }).toDataURL = (mime?: string) => toDataURL(mime);
  }

  afterEach(() => {
    global.Image = origImage;
    global.FileReader = origFileReader;
    HTMLCanvasElement.prototype.getContext = origGetContext;
    HTMLCanvasElement.prototype.toDataURL = origToDataURL;
  });

  it('loads the file, draws to canvas, and stops at the first step that fits the budget', async () => {
    fakeImage('ok');
    fakeReader();
    const drawCalls: unknown[] = [];
    const mimes: string[] = [];
    stubCanvas(
      (...args: unknown[]) => {
        drawCalls.push(args);
      },
      (mime) => {
        mimes.push(mime ?? '');
        return mime === 'image/png' ? bigUrl : smallUrl;
      },
    );

    const result = await imageToDataUrl(file);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.overBudget).toBe(false);
      // 300×100 → 64×21 contain fit; png overran the budget, jpeg q0.8 fit.
      expect(result.step).toEqual({ width: 64, height: 21, mime: 'image/jpeg', quality: 0.8 });
      expect(result.dataUrl).toBe(smallUrl);
    }
    expect(drawCalls[0]).toEqual([expect.anything(), 0, 0, 64, 21]);
    expect(mimes).toEqual(['image/png', 'image/jpeg']);
  });

  it('reports no-canvas when the 2d context is unavailable (jsdom default)', async () => {
    fakeImage('ok');
    fakeReader();
    // getContext left unpatched → jsdom returns null → defaultRender yields ''
    const result = await imageToDataUrl(file);
    expect(result).toEqual({ ok: false, reason: 'no-canvas' });
  });

  it('reports load-failed when the image decode fails', async () => {
    fakeImage('error');
    fakeReader();
    const result = await imageToDataUrl(file);
    expect(result).toEqual({ ok: false, reason: 'load-failed' });
  });

  it('reports load-failed when the file read fails', async () => {
    fakeImage('ok');
    fakeReader({ fail: true });
    const result = await imageToDataUrl(file);
    expect(result).toEqual({ ok: false, reason: 'load-failed' });
  });

  it('reports load-failed when the reader yields a non-string result', async () => {
    fakeImage('ok');
    fakeReader({ result: 123 });
    const result = await imageToDataUrl(file);
    expect(result).toEqual({ ok: false, reason: 'load-failed' });
  });
});
