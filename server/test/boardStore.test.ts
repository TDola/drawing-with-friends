// T15: BoardStore — per-room ordered primitive list, caps, overflow, clear.
import { describe, expect, it } from '@jest/globals';
import type { BoardPoint } from '../../shared/src/protocol.ts';
import { BoardStore, MAX_POINTS_PER_STROKE, MAX_PRIMITIVES } from '../src/board/boardStore.ts';

function points(n: number): BoardPoint[] {
  const out: BoardPoint[] = [];
  for (let i = 0; i < n; i += 1) {
    out.push([i / 100, (i * 3) / 100]);
  }
  return out;
}

const COLOR = '#ff0000';
const SEED: BoardPoint = [0.5, 0.5];

function fillToCap(store: BoardStore, code: string, upTo: number): void {
  let i = 0;
  while (store.size(code) < upTo) {
    const res = store.fill(code, SEED, COLOR);
    expect(res.ok).toBe(true);
    i += 1;
    if (i > upTo + 10) break; // safety: never loop forever
  }
}

describe('appendStroke (R9, R10, R11)', () => {
  it('assigns a server id and keeps the points', () => {
    const store = new BoardStore();
    const res = store.appendStroke('K7TP', 's1', {
      color: COLOR,
      width: 0.2,
      tool: 'pen',
      points: points(3),
    });
    expect(res).toMatchObject({ ok: true, overflow: 0 });
    if (res.ok) {
      expect(typeof res.id).toBe('string');
      expect(res.id.length).toBeGreaterThan(0);
    }
    // In-flight strokes are NOT yet part of the snapshot list.
    expect(store.snapshot('K7TP')).toHaveLength(0);
  });

  it('ids are unique per stroke', () => {
    const store = new BoardStore();
    const a = store.appendStroke('K7TP', 's1', { color: COLOR, width: 0.1, tool: 'pen', points: points(1) });
    const b = store.appendStroke('K7TP', 's1', { color: COLOR, width: 0.1, tool: 'pen', points: points(1) });
    expect(a.ok && b.ok).toBe(true);
    if (a.ok && b.ok) {
      expect(a.id).not.toBe(b.id);
    }
  });

  it('rejects an empty first batch', () => {
    const store = new BoardStore();
    const res = store.appendStroke('K7TP', 's1', { color: COLOR, width: 0.1, tool: 'pen', points: [] });
    expect(res).toEqual({ ok: false, reason: 'too-many-points' });
  });

  it('rejects a first batch over the 1000-point cap (R11)', () => {
    const store = new BoardStore();
    const res = store.appendStroke('K7TP', 's1', {
      color: COLOR,
      width: 0.1,
      tool: 'pen',
      points: points(MAX_POINTS_PER_STROKE + 1),
    });
    expect(res).toEqual({ ok: false, reason: 'too-many-points' });
    expect(store.snapshot('K7TP')).toHaveLength(0);
  });

  it('accepts a first batch exactly at the cap', () => {
    const store = new BoardStore();
    const res = store.appendStroke('K7TP', 's1', {
      color: COLOR,
      width: 0.1,
      tool: 'pen',
      points: points(MAX_POINTS_PER_STROKE),
    });
    expect(res.ok).toBe(true);
  });
});

describe('appendPoints (R10 batched, R11 per-stroke cap)', () => {
  it('appends to the in-flight stroke', () => {
    const store = new BoardStore();
    const begin = store.appendStroke('K7TP', 's1', { color: COLOR, width: 0.1, tool: 'pen', points: points(2) });
    expect(begin.ok).toBe(true);
    if (!begin.ok) return;
    const res = store.appendPoints('K7TP', begin.id, points(3));
    expect(res).toEqual({ ok: true, accepted: 3, dropped: 0 });
  });

  it('unknown stroke id → unknown-stroke', () => {
    const store = new BoardStore();
    expect(store.appendPoints('K7TP', 'nope', points(1))).toEqual({ ok: false, reason: 'unknown-stroke' });
  });

  it('non-array points → rejected, never throws', () => {
    const store = new BoardStore();
    const begin = store.appendStroke('K7TP', 's1', { color: COLOR, width: 0.1, tool: 'pen', points: points(1) });
    expect(begin.ok).toBe(true);
    if (!begin.ok) return;
    expect(store.appendPoints('K7TP', begin.id, 'garbage')).toEqual({ ok: false, reason: 'too-many-points' });
    expect(store.appendPoints('K7TP', begin.id, null)).toEqual({ ok: false, reason: 'too-many-points' });
    expect(store.appendPoints('K7TP', begin.id, [[0, 'x']] as unknown)).toEqual({
      ok: false,
      reason: 'too-many-points',
    });
  });

  it('drops points beyond the 1000 cap and reports them (R11)', () => {
    const store = new BoardStore();
    const begin = store.appendStroke('K7TP', 's1', {
      color: COLOR,
      width: 0.1,
      tool: 'pen',
      points: points(MAX_POINTS_PER_STROKE - 5),
    });
    expect(begin.ok).toBe(true);
    if (!begin.ok) return;
    const res = store.appendPoints('K7TP', begin.id, points(10));
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.accepted).toBe(5);
      expect(res.dropped).toBe(5);
    }
  });

  it('accepts nothing once a stroke is at the cap', () => {
    const store = new BoardStore();
    const begin = store.appendStroke('K7TP', 's1', {
      color: COLOR,
      width: 0.1,
      tool: 'pen',
      points: points(MAX_POINTS_PER_STROKE),
    });
    expect(begin.ok).toBe(true);
    if (!begin.ok) return;
    const res = store.appendPoints('K7TP', begin.id, points(1));
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.accepted).toBe(0);
      expect(res.dropped).toBe(1);
    }
  });
});

describe('endStroke (R9 order, R11 cap)', () => {
  it('moves the stroke into the ordered list', () => {
    const store = new BoardStore();
    const a = store.appendStroke('K7TP', 's1', { color: '#111111', width: 0.1, tool: 'pen', points: points(1) });
    const b = store.appendStroke('K7TP', 's1', { color: '#222222', width: 0.2, tool: 'eraser', points: points(2) });
    expect(a.ok && b.ok).toBe(true);
    if (!a.ok || !b.ok) return;
    expect(store.endStroke('K7TP', a.id)).toEqual({ ok: true, overflow: 0 });
    expect(store.endStroke('K7TP', b.id)).toEqual({ ok: true, overflow: 0 });

    const snap = store.snapshot('K7TP');
    expect(snap).toHaveLength(2);
    expect(snap[0]).toMatchObject({ id: a.id, color: '#111111', tool: 'pen' });
    const first = snap[0];
    if (first !== undefined && 'points' in first) {
      expect(first.points).toHaveLength(1);
    }
    expect(snap[1]).toMatchObject({ id: b.id, color: '#222222', tool: 'eraser' });
  });

  it('unknown id → unknown-stroke', () => {
    const store = new BoardStore();
    expect(store.endStroke('K7TP', 'nope')).toEqual({ ok: false, reason: 'unknown-stroke' });
  });

  it('ending the same id twice → unknown-stroke the second time', () => {
    const store = new BoardStore();
    const a = store.appendStroke('K7TP', 's1', { color: COLOR, width: 0.1, tool: 'pen', points: points(1) });
    expect(a.ok).toBe(true);
    if (!a.ok) return;
    expect(store.endStroke('K7TP', a.id).ok).toBe(true);
    expect(store.endStroke('K7TP', a.id)).toEqual({ ok: false, reason: 'unknown-stroke' });
  });

  it('interleaves strokes and fills in draw order (R9)', () => {
    const store = new BoardStore();
    const a = store.appendStroke('K7TP', 's1', { color: '#111111', width: 0.1, tool: 'pen', points: points(1) });
    expect(a.ok).toBe(true);
    if (!a.ok) return;
    expect(store.endStroke('K7TP', a.id).ok).toBe(true);
    const f = store.fill('K7TP', SEED, '#333333');
    expect(f.ok).toBe(true);
    const b = store.appendStroke('K7TP', 's1', { color: '#444444', width: 0.1, tool: 'pen', points: points(1) });
    expect(b.ok).toBe(true);
    if (!b.ok) return;
    expect(store.endStroke('K7TP', b.id).ok).toBe(true);

    const snap = store.snapshot('K7TP');
    expect(snap.map((p) => p.id)).toEqual([a.id, (f.ok ? f.op.id : ''), b.id]);
    expect(snap[1]).toMatchObject({ seedPoint: [0.5, 0.5], color: '#333333' });
  });
});

describe('fill (R13, R11)', () => {
  it('appends a FillOp with a server id', () => {
    const store = new BoardStore();
    const res = store.fill('K7TP', SEED, COLOR);
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.op.id).toMatch(/^\w+/);
      expect(res.op.seedPoint).toEqual([0.5, 0.5]);
      expect(res.op.color).toBe(COLOR);
      expect(res.overflow).toBe(0);
    }
    expect(store.snapshot('K7TP')).toHaveLength(1);
  });

  it('rejects a malformed seed point', () => {
    const store = new BoardStore();
    expect(store.fill('K7TP', 'nope' as unknown as BoardPoint, COLOR)).toEqual({ ok: false, reason: 'invalid-seed' });
    expect(store.fill('K7TP', [0.1] as unknown as BoardPoint, COLOR)).toEqual({ ok: false, reason: 'invalid-seed' });
    expect(store.fill('K7TP', [0.1, 'x'] as unknown as BoardPoint, COLOR)).toEqual({ ok: false, reason: 'invalid-seed' });
  });
});

describe('caps & overflow (R11)', () => {
  it('drops the OLDEST primitives beyond 500 and reports the count', () => {
    const store = new BoardStore();
    fillToCap(store, 'K7TP', MAX_PRIMITIVES);
    expect(store.size('K7TP')).toBe(MAX_PRIMITIVES);

    const res = store.fill('K7TP', SEED, COLOR);
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.overflow).toBe(1);
    }
    expect(store.size('K7TP')).toBe(MAX_PRIMITIVES);
  });

  it('overflow drop order: the first-appended fill is the one dropped', () => {
    const store = new BoardStore();
    const first = store.fill('K7TP', [0.1, 0.1], '#111111');
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    fillToCap(store, 'K7TP', MAX_PRIMITIVES);
    const res = store.fill('K7TP', [0.9, 0.9], '#222222');
    expect(res.ok).toBe(true);

    const snap = store.snapshot('K7TP');
    expect(snap).toHaveLength(MAX_PRIMITIVES);
    expect(snap.some((p) => p.id === first.op.id)).toBe(false); // oldest dropped
    if (res.ok) {
      expect(snap[snap.length - 1]?.id).toBe(res.op.id); // newest kept
    }
  });

  it('stroke endings that push over the cap also drop oldest', () => {
    const store = new BoardStore();
    fillToCap(store, 'K7TP', MAX_PRIMITIVES - 2);
    const a = store.appendStroke('K7TP', 's1', { color: COLOR, width: 0.1, tool: 'pen', points: points(1) });
    const b = store.appendStroke('K7TP', 's1', { color: COLOR, width: 0.1, tool: 'pen', points: points(1) });
    const c = store.appendStroke('K7TP', 's1', { color: COLOR, width: 0.1, tool: 'pen', points: points(1) });
    expect(a.ok && b.ok && c.ok).toBe(true);
    if (!a.ok || !b.ok || !c.ok) return;

    const first = store.endStroke('K7TP', a.id);
    expect(first.ok).toBe(true);
    if (first.ok) {
      expect(first.overflow).toBe(0);
    }
    const second = store.endStroke('K7TP', b.id);
    expect(second.ok).toBe(true);
    if (second.ok) {
      expect(second.overflow).toBe(0);
    }
    const third = store.endStroke('K7TP', c.id);
    expect(third.ok).toBe(true);
    if (third.ok) {
      expect(third.overflow).toBe(1); // one oldest fill dropped
    }
    expect(store.size('K7TP')).toBe(MAX_PRIMITIVES);
    expect(store.snapshot('K7TP').some((p) => p.id === a.id)).toBe(true);
  });

  it('rooms are independent: caps apply per room', () => {
    const store = new BoardStore();
    fillToCap(store, 'AAAA', MAX_PRIMITIVES);
    const res = store.fill('BBBB', SEED, COLOR);
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.overflow).toBe(0);
    }
    expect(store.size('BBBB')).toBe(1);
    expect(store.size('AAAA')).toBe(MAX_PRIMITIVES);
  });

  it('room codes are case-insensitive', () => {
    const store = new BoardStore();
    const res = store.fill('k7tp', SEED, COLOR);
    expect(res.ok).toBe(true);
    expect(store.snapshot('K7TP')).toHaveLength(1);
  });
});

describe('clear (R17 surface; host-gating is the handler)', () => {
  it('empties the list and in-flight strokes', () => {
    const store = new BoardStore();
    fillToCap(store, 'K7TP', 3);
    const a = store.appendStroke('K7TP', 's1', { color: COLOR, width: 0.1, tool: 'pen', points: points(1) });
    expect(a.ok).toBe(true);
    const res = store.clear('K7TP');
    expect(res).toEqual({ ok: true, cleared: 4 });
    expect(store.snapshot('K7TP')).toHaveLength(0);
    if (a.ok) {
      expect(store.endStroke('K7TP', a.id)).toEqual({ ok: false, reason: 'unknown-stroke' });
    }
  });

  it('clearing a board with nothing on it is a no-op success', () => {
    const store = new BoardStore();
    expect(store.clear('K7TP')).toEqual({ ok: true, cleared: 0 });
    expect(store.clear('NEVER-USED')).toEqual({ ok: true, cleared: 0 });
  });
});

describe('releaseSocket / remove (housekeeping)', () => {
  it('drops only the given socket\'s in-flight strokes', () => {
    const store = new BoardStore();
    const a = store.appendStroke('K7TP', 's1', { color: COLOR, width: 0.1, tool: 'pen', points: points(1) });
    const b = store.appendStroke('K7TP', 's2', { color: COLOR, width: 0.1, tool: 'pen', points: points(1) });
    expect(a.ok && b.ok).toBe(true);
    expect(store.releaseSocket('K7TP', 's1')).toEqual({ ok: true, released: 1 });
    expect(store.releaseSocket('K7TP', 's1')).toEqual({ ok: true, released: 0 });
    if (b.ok) {
      expect(store.endStroke('K7TP', b.id).ok).toBe(true);
    }
    if (a.ok) {
      expect(store.endStroke('K7TP', a.id)).toEqual({ ok: false, reason: 'unknown-stroke' });
    }
  });

  it('remove drops the whole board (room closed)', () => {
    const store = new BoardStore();
    fillToCap(store, 'K7TP', 5);
    store.remove('k7tp');
    expect(store.snapshot('K7TP')).toHaveLength(0);
    expect(store.size('K7TP')).toBe(0);
  });
});

describe('snapshot (R12)', () => {
  it('returns a defensive copy: mutating it does not touch the store', () => {
    const store = new BoardStore();
    fillToCap(store, 'K7TP', 2);
    const snap = store.snapshot('K7TP');
    snap.push({ id: 'ghost', seedPoint: [0, 0], color: COLOR });
    snap.length = 0;
    expect(store.snapshot('K7TP')).toHaveLength(2);
  });

  it('empty board → []', () => {
    const store = new BoardStore();
    expect(store.snapshot('K7TP')).toEqual([]);
  });
});
