// T33 — tests for client/src/lib/gameSideList.ts (C5 side list + guess box).
import { describe, expect, it } from '@jest/globals';
import { feedRows, guessBox, sideRows } from '../src/lib/gameSideList.ts';

const ME = 'me';
const DRAWER = 'drawer';
const OTHER = 'other';

const players = [
  { socketId: ME, name: 'Me', avatar: null, isHost: false, joinedAt: 1 },
  { socketId: DRAWER, name: 'Dana', avatar: 'data:image/png;base64,AAA', isHost: true, joinedAt: 2 },
  { socketId: OTHER, name: 'Otto', avatar: null, isHost: false, joinedAt: 3 },
];

describe('sideRows (C5 side list)', () => {
  it('merges avatar/name (join order) + live scores + drawer/solved marks', () => {
    const scores = [
      { socketId: ME, name: 'Me', score: 120 },
      { socketId: DRAWER, name: 'Dana', score: 0 },
      { socketId: OTHER, name: 'Otto', score: 340 },
    ];
    const rows = sideRows(players, scores, DRAWER, [OTHER], ME);
    expect(rows.map((r) => r.key)).toEqual([ME, DRAWER, OTHER]); // join order
    expect(rows[0]).toMatchObject({ name: 'Me', score: 120, isDrawer: false, isSolved: false, isSelf: true, initials: 'M' });
    expect(rows[1]).toMatchObject({ name: 'Dana', avatar: 'data:image/png;base64,AAA', score: 0, isDrawer: true, isSolved: false });
    expect(rows[2]).toMatchObject({ name: 'Otto', score: 340, isDrawer: false, isSolved: true, initials: 'O' });
  });

  it('defaults missing scores to 0 and keeps the row', () => {
    const rows = sideRows(players, [{ socketId: OTHER, name: 'Otto', score: 5 }], null, [], ME);
    expect(rows.find((r) => r.key === ME)?.score).toBe(0);
    expect(rows.find((r) => r.key === OTHER)?.score).toBe(5);
  });

  it('includes score-only sockets defensively (not in players)', () => {
    const scores = [{ socketId: 'ghost', name: 'Ghost', score: 9 }];
    const rows = sideRows([], scores, null, [], ME);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ key: 'ghost', name: 'Ghost', score: 9, avatar: null });
  });

  it('is defensive on malformed input (never throws, skips junk)', () => {
    expect(sideRows(null, null, null, null, ME)).toEqual([]);
    expect(sideRows('junk', 42, null, 'nope', ME)).toEqual([]);
    const mixed = sideRows([null, { name: 'no id' }, players[0]], [{}], 'x', [1, 'x'], ME);
    expect(mixed.map((r) => r.key)).toEqual([ME]);
    expect(mixed[0]?.isSolved).toBe(false); // 'x' solved != me
  });
});

describe('feedRows (C5 wrong-guess feed)', () => {
  it('joins name+guess with the room avatar, newest last', () => {
    const feed = [
      { socketId: OTHER, name: 'Otto', guess: 'cat' },
      { socketId: ME, name: 'Me', guess: 'dog' },
    ];
    const rows = feedRows(feed, players, ME);
    expect(rows.map((r) => r.key)).toEqual([`${OTHER}-0`, `${ME}-1`]);
    expect(rows[0]).toMatchObject({ name: 'Otto', guess: 'cat', avatar: null, initials: 'O', isSelf: false });
    expect(rows[1]).toMatchObject({ name: 'Me', guess: 'dog', avatar: null, initials: 'M', isSelf: true });
  });

  it('is defensive on malformed input', () => {
    expect(feedRows(null, null, ME)).toEqual([]);
    expect(feedRows('junk', 42, ME)).toEqual([]);
    expect(feedRows([null, { name: 'no id' }], [], ME)).toEqual([]);
  });
});

describe('guessBox (C5 guess box behavior)', () => {
  const base = { status: 'running' as const, isDrawer: false, lastCorrect: null, remainingSec: 30 };

  it('a guesser may guess during a running turn', () => {
    const g = guessBox(base);
    expect(g.canGuess).toBe(true);
    expect(g.locked).toBe(false);
    expect(g.banner).toBeNull();
    expect(g.urgent).toBe(false);
    expect(g.active).toBe(true);
  });

  it('the drawer never guesses', () => {
    const g = guessBox({ ...base, isDrawer: true });
    expect(g.canGuess).toBe(false);
    expect(g.locked).toBe(false);
  });

  it('locks with the "got it! +N" banner once I solve (C5)', () => {
    const g = guessBox({ ...base, lastCorrect: { points: 600 } });
    expect(g.canGuess).toBe(false);
    expect(g.locked).toBe(true);
    expect(g.banner).toBe('got it! +600');
  });

  it('is urgent in the last 5 seconds (R31), not at 0 or 6', () => {
    expect(guessBox({ ...base, remainingSec: 5 }).urgent).toBe(true);
    expect(guessBox({ ...base, remainingSec: 1 }).urgent).toBe(true);
    expect(guessBox({ ...base, remainingSec: 0 }).urgent).toBe(false);
    expect(guessBox({ ...base, remainingSec: 6 }).urgent).toBe(false);
  });

  it('is inactive (not locked, no banner) when the turn is over', () => {
    const g = guessBox({ ...base, status: 'ended', lastCorrect: { points: 10 } });
    expect(g.active).toBe(false);
    expect(g.canGuess).toBe(false);
    expect(g.locked).toBe(false);
    expect(g.banner).toBeNull();
  });
});
