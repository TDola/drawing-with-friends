// T34 — tests for client/src/lib/scoreboard.ts (C6, R28).
import { describe, expect, it } from '@jest/globals';
import { placeLabel, rankScoreboard } from '../src/lib/scoreboard.ts';

const rows = [
  { socketId: 'a', name: 'Ann', score: 100 },
  { socketId: 'b', name: 'Ben', score: 300 },
  { socketId: 'c', name: 'Cy', score: 300 },
  { socketId: 'd', name: 'Dot', score: 50 },
];

describe('rankScoreboard (C6/R28: score desc, ties keep join order)', () => {
  it('sorts score descending', () => {
    const ranked = rankScoreboard(rows);
    expect(ranked.map((r) => r.score)).toEqual([300, 300, 100, 50]);
  });

  it('keeps the input (join) order for ties (stable sort)', () => {
    const ranked = rankScoreboard(rows);
    // b and c both have 300; input order was b then c → preserved.
    expect(ranked[0]?.socketId).toBe('b');
    expect(ranked[1]?.socketId).toBe('c');
    expect(ranked.map((r) => r.socketId)).toEqual(['b', 'c', 'a', 'd']);
  });

  it('is defensive: non-arrays → [], malformed rows skipped', () => {
    expect(rankScoreboard(null)).toEqual([]);
    expect(rankScoreboard('junk')).toEqual([]);
    expect(rankScoreboard(42)).toEqual([]);
    const mixed = rankScoreboard([null, { name: 'no id' }, { socketId: 'x', score: 'nope' }, rows[1]]);
    // b (300) sorts first; x has an invalid score → 0, sorts last.
    expect(mixed.map((r) => r.socketId)).toEqual(['b', 'x']);
    expect(mixed[1]).toMatchObject({ socketId: 'x', score: 0, name: '' });
  });
});

describe('placeLabel (C6 positions)', () => {
  it('ordinals for the top ranks and beyond', () => {
    expect(placeLabel(0)).toBe('1st');
    expect(placeLabel(1)).toBe('2nd');
    expect(placeLabel(2)).toBe('3rd');
    expect(placeLabel(3)).toBe('4th');
    expect(placeLabel(10)).toBe('11th');
  });

  it('is defensive on bad indices', () => {
    expect(placeLabel(-1)).toBe('');
    expect(placeLabel(NaN)).toBe('');
    expect(placeLabel(Infinity)).toBe('');
  });
});
