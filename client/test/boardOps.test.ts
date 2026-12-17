// T20: boardOps — pure R10 event → render-op pipeline.
import { describe, expect, it } from '@jest/globals';
import {
  adoptSnapshot,
  applyBoardEvent,
  createBoardState,
  isPrimitive,
} from '../src/lib/boardOps.ts';

describe('createBoardState / adoptSnapshot (R12)', () => {
  it('keeps only well-formed primitives from a snapshot', () => {
    const board = [
      { id: 's1', points: [[0.1, 0.1]], color: '#111111', width: 0.2, tool: 'pen' },
      { id: 'f1', seedPoint: [0.5, 0.5], color: '#222222' },
      { id: 'bad', points: 'nope', color: '#111111', width: 0.2, tool: 'pen' },
      'garbage',
      null,
      { seedPoint: [0.5, 0.5], color: '#333333' }, // missing id
    ];
    const state = createBoardState(board);
    expect(state.primitives).toHaveLength(2);
    expect(state.inflight.size).toBe(0);
  });

  it('adoptSnapshot replaces the board and emits a clear op', () => {
    const before = createBoardState([
      { id: 'old', seedPoint: [0.1, 0.1], color: '#000000' },
    ]);
    const update = adoptSnapshot([
      { id: 'new', points: [[0, 0]], color: '#ffffff', width: 0.1, tool: 'eraser' },
    ]);
    expect(update.state).not.toBe(before);
    expect(update.state.primitives).toHaveLength(1);
    expect(update.ops).toEqual([{ type: 'clear' }]);
  });

  it('adoptSnapshot of a malformed board → empty board + clear', () => {
    const update = adoptSnapshot('garbage');
    expect(update.state.primitives).toHaveLength(0);
    expect(update.ops).toEqual([{ type: 'clear' }]);
  });

  it('isPrimitive guards shapes', () => {
    expect(isPrimitive({ id: 'x', points: [[0.5, 0.5]], color: '#000000', width: 0.1, tool: 'pen' })).toBe(true);
    expect(isPrimitive({ id: 'x', points: [[0.5, 0.5]], color: '#000000', width: 0.1, tool: 'laser' })).toBe(false);
    expect(isPrimitive({ id: 'x', seedPoint: [0.5, 0.5], color: '#000000' })).toBe(true);
    expect(isPrimitive({ id: 'x', seedPoint: [0.5], color: '#000000' })).toBe(false);
    expect(isPrimitive(null)).toBe(false);
    expect(isPrimitive([])).toBe(false);
  });
});

describe('applyBoardEvent — stroke:begin (R10)', () => {
  const state = () => createBoardState();

  it('tracks the in-flight stroke and emits a begin op', () => {
    const update = applyBoardEvent(state(), 'stroke:begin', {
      id: 's1',
      color: '#ff0000',
      width: 0.2,
      tool: 'pen',
    });
    expect(update.ops).toEqual([{ type: 'begin', id: 's1', color: '#ff0000', width: 0.2, tool: 'pen' }]);
    expect(update.state.inflight.has('s1')).toBe(true);
  });

  it('rejects malformed begins without changing state', () => {
    const base = state();
    for (const payload of [
      null,
      'begin',
      { id: 42, color: '#ff0000', width: 0.2, tool: 'pen' },
      { id: '', color: '#ff0000', width: 0.2, tool: 'pen' },
      { id: 's1', color: 'red', width: 0.2, tool: 'pen' },
      { id: 's1', color: '#ff0000', width: 'fat', tool: 'pen' },
      { id: 's1', color: '#ff0000', width: 0.2, tool: 'laser' },
    ]) {
      const update = applyBoardEvent(base, 'stroke:begin', payload);
      expect(update.state).toBe(base);
      expect(update.ops).toHaveLength(0);
    }
  });

  it('ignores a duplicate begin for the same id', () => {
    const started = applyBoardEvent(state(), 'stroke:begin', {
      id: 's1',
      color: '#ff0000',
      width: 0.2,
      tool: 'pen',
    });
    const dup = applyBoardEvent(started.state, 'stroke:begin', {
      id: 's1',
      color: '#ff0000',
      width: 0.2,
      tool: 'pen',
    });
    expect(dup.state).toBe(started.state);
    expect(dup.ops).toHaveLength(0);
  });
});

describe('applyBoardEvent — stroke:point (R10 batched)', () => {
  function withInflight() {
    const s = createBoardState();
    const begin = applyBoardEvent(s, 'stroke:begin', { id: 's1', color: '#ff0000', width: 0.2, tool: 'pen' });
    return begin.state;
  }

  it('appends valid points and emits a points op', () => {
    const update = applyBoardEvent(withInflight(), 'stroke:point', {
      id: 's1',
      points: [
        [0.1, 0.1],
        [0.2, 0.2],
      ],
    });
    expect(update.ops).toEqual([
      { type: 'points', id: 's1', points: [[0.1, 0.1], [0.2, 0.2]] },
    ]);
    const stroke = update.state.inflight.get('s1');
    expect(stroke?.points).toHaveLength(2);
  });

  it('filters out malformed points, keeps the good ones', () => {
    const update = applyBoardEvent(withInflight(), 'stroke:point', {
      id: 's1',
      points: [[0.1, 0.1], [0.1, 'x'], 'nope', [[0.2]]],
    });
    expect(update.ops[0]).toEqual({ type: 'points', id: 's1', points: [[0.1, 0.1]] });
  });

  it('ignores points for an unknown stroke id', () => {
    const base = createBoardState();
    const update = applyBoardEvent(base, 'stroke:point', { id: 'ghost', points: [[0.1, 0.1]] });
    expect(update.state).toBe(base);
    expect(update.ops).toHaveLength(0);
  });

  it('ignores empty / missing points', () => {
    const base = withInflight();
    expect(applyBoardEvent(base, 'stroke:point', { id: 's1', points: [] }).ops).toHaveLength(0);
    expect(applyBoardEvent(base, 'stroke:point', { id: 's1' }).ops).toHaveLength(0);
    expect(applyBoardEvent(base, 'stroke:point', null).ops).toHaveLength(0);
  });
});

describe('applyBoardEvent — stroke:end (R10)', () => {
  function started() {
    let s = createBoardState();
    s = applyBoardEvent(s, 'stroke:begin', { id: 's1', color: '#ff0000', width: 0.2, tool: 'pen' }).state;
    s = applyBoardEvent(s, 'stroke:point', { id: 's1', points: [[0.1, 0.1]] }).state;
    return s;
  }

  it('moves the stroke into the ordered list (R9)', () => {
    const update = applyBoardEvent(started(), 'stroke:end', { id: 's1' });
    expect(update.ops).toEqual([{ type: 'end', id: 's1' }]);
    expect(update.state.primitives).toHaveLength(1);
    expect(update.state.primitives[0]).toMatchObject({ id: 's1', points: [[0.1, 0.1]] });
    expect(update.state.inflight.has('s1')).toBe(false);
  });

  it('accepts a bare string id', () => {
    const update = applyBoardEvent(started(), 'stroke:end', 's1');
    expect(update.state.primitives).toHaveLength(1);
  });

  it('ignores ending an unknown stroke', () => {
    const base = createBoardState();
    const update = applyBoardEvent(base, 'stroke:end', { id: 'ghost' });
    expect(update.state).toBe(base);
    expect(update.ops).toHaveLength(0);
  });

  it('ignores garbage payloads', () => {
    const base = createBoardState();
    expect(applyBoardEvent(base, 'stroke:end', 42).ops).toHaveLength(0);
    expect(applyBoardEvent(base, 'stroke:end', null).ops).toHaveLength(0);
  });
});

describe('applyBoardEvent — fill:apply (R13)', () => {
  it('appends the FillOp and emits a fill op', () => {
    const update = applyBoardEvent(createBoardState(), 'fill:apply', {
      id: 'f1',
      seedPoint: [0.5, 0.5],
      color: '#00ff00',
    });
    expect(update.ops).toEqual([{ type: 'fill', op: { id: 'f1', seedPoint: [0.5, 0.5], color: '#00ff00' } }]);
    expect(update.state.primitives[0]).toMatchObject({ id: 'f1', seedPoint: [0.5, 0.5] });
  });

  it('rejects malformed fills', () => {
    const base = createBoardState();
    for (const payload of [
      null,
      { id: 1, seedPoint: [0.5, 0.5], color: '#00ff00' },
      { id: 'f1', seedPoint: [0.5], color: '#00ff00' },
      { id: 'f1', seedPoint: [0.5, 0.5], color: 'green' },
    ]) {
      const update = applyBoardEvent(base, 'fill:apply', payload);
      expect(update.state).toBe(base);
      expect(update.ops).toHaveLength(0);
    }
  });
});

describe('applyBoardEvent — board:cleared / board:overflow (R11, R17)', () => {
  it('board:cleared wipes state + in-flight and emits clear', () => {
    let s = createBoardState();
    s = applyBoardEvent(s, 'stroke:begin', { id: 's1', color: '#ff0000', width: 0.2, tool: 'pen' }).state;
    s = applyBoardEvent(s, 'fill:apply', { id: 'f1', seedPoint: [0.5, 0.5], color: '#00ff00' }).state;

    const update = applyBoardEvent(s, 'board:cleared', undefined);
    expect(update.ops).toEqual([{ type: 'clear' }]);
    expect(update.state.primitives).toHaveLength(0);
    expect(update.state.inflight.size).toBe(0);
  });

  it('board:overflow trims the OLDEST primitives (R11)', () => {
    const board = [1, 2, 3].map((n) => ({
      id: `f${n}`,
      seedPoint: [0.1 * n, 0.1 * n],
      color: '#00ff00',
    }));
    const s = createBoardState(board);
    const update = applyBoardEvent(s, 'board:overflow', { droppedCount: 2, total: 1 });
    expect(update.ops).toEqual([{ type: 'trim', dropped: 2 }]);
    expect(update.state.primitives.map((p) => p.id)).toEqual(['f3']);
  });

  it('board:overflow with a bad count is ignored', () => {
    const s = createBoardState();
    expect(applyBoardEvent(s, 'board:overflow', { droppedCount: 0, total: 0 }).ops).toHaveLength(0);
    expect(applyBoardEvent(s, 'board:overflow', { droppedCount: 'two' }).ops).toHaveLength(0);
    expect(applyBoardEvent(s, 'board:overflow', null).ops).toHaveLength(0);
  });

  it('unknown events never change the state', () => {
    const s = createBoardState();
    const update = applyBoardEvent(s, 'lobby:whatever', { anything: true });
    expect(update.state).toBe(s);
    expect(update.ops).toHaveLength(0);
  });
});
