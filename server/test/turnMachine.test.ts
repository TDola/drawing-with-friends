// T27 — tests for server/src/game/turnMachine.ts (R18, R21, R23–R26, R28, R29).

import { describe, expect, it } from '@jest/globals';

import { TurnMachine, type GamePlayer } from '../src/game/turnMachine.ts';

const A: GamePlayer = { socketId: 'a', name: 'Ada' };
const B: GamePlayer = { socketId: 'b', name: 'Ben' };
const C: GamePlayer = { socketId: 'c', name: 'Cid' };
const D: GamePlayer = { socketId: 'd', name: 'Dot' };

const WORDS = ['apple', 'banana', 'cherry', 'date', 'elder', 'fig'];
const ROUNDS = 2;
const ROUND_MS = 10_000;
const SEED = 42;
const T0 = 1_000_000;
const STEP = ROUND_MS * 2; // spacing between turns, so deadlines never overlap

/** 1-based turn start time. */
function startOf(n: number): number {
  return T0 + (n - 1) * STEP;
}
function deadlineOf(n: number): number {
  return startOf(n) + ROUND_MS;
}

function make(players: readonly GamePlayer[] = [A, B, C]): TurnMachine {
  const m = new TurnMachine(WORDS, { rounds: ROUNDS, roundTimeMs: ROUND_MS, seed: SEED });
  m.start(players, T0);
  return m;
}

/** End the current turn by timeout and start the next (returns null when over). */
function advance(m: TurnMachine, roster: readonly GamePlayer[], nextTurnNumber: number) {
  m.endTurnIfTimeout(deadlineOf(nextTurnNumber - 1));
  return m.nextTurn(roster, startOf(nextTurnNumber));
}

describe('turnMachine: start & turn:started (R21)', () => {
  it('starts with the first joiner as drawer and the full schedule', () => {
    const m = new TurnMachine(WORDS, { rounds: ROUNDS, roundTimeMs: ROUND_MS, seed: SEED });
    const info = m.start([A, B, C], T0);
    expect(info.turnNumber).toBe(1);
    expect(info.totalTurns).toBe(6); // rounds × players (R21)
    expect(info.turnOrder).toEqual(['a', 'b', 'c', 'a', 'b', 'c']);
    expect(info.drawer).toBe('a');
  });

  it('throws when started twice or with fewer than 2 players', () => {
    const m = make();
    expect(() => m.start([A, B], T0)).toThrow();
    expect(() => make([A])).toThrow();
    expect(() => new TurnMachine([], { rounds: 1, roundTimeMs: 10_000, seed: 1 })).toThrow();
  });
});

describe('turnMachine: reveal (R22)', () => {
  it('ticks one letter per cadence step, ends full, never re-emits', () => {
    // single known word (len 5) so the cadence (10000/5 = 2000 ms) is integral
    const m = new TurnMachine(['abcde'], { rounds: 1, roundTimeMs: ROUND_MS, seed: 1 });
    m.start([A, B], T0);
    const len = 5;
    const interval = ROUND_MS / len; // 2000

    // starts at 0 (documented): first tick at t≈0 emits nothing new (still 0)
    expect(m.tickReveal(T0)).toBeNull();
    expect(m.tickReveal(T0 + interval)).toBe(1);
    expect(m.tickReveal(T0 + interval * 2)).toBe(2);
    expect(m.tickReveal(T0 + interval * 3)).toBe(3);
    expect(m.tickReveal(T0 + interval * 4)).toBe(4);
    expect(m.tickReveal(T0 + ROUND_MS)).toBe(len);
    expect(m.tickReveal(T0 + 2 * ROUND_MS)).toBeNull(); // no double-emit
  });
});

describe('turnMachine: countdown (R31)', () => {
  it('emits whole seconds once each, full→1, and nothing at the boundary', () => {
    const m = make();
    expect(m.tickTimeleft(T0)).toBe(10);
    expect(m.tickTimeleft(T0 + 500)).toBeNull();
    expect(m.tickTimeleft(T0 + 1000)).toBe(9);
    expect(m.tickTimeleft(T0 + 5000)).toBe(5);
    expect(m.tickTimeleft(T0 + 9000)).toBe(1);
    expect(m.tickTimeleft(T0 + 9999)).toBeNull();
    expect(m.tickTimeleft(T0 + ROUND_MS)).toBeNull(); // no 0 — turn:ended stops it
  });
});

describe('turnMachine: guesses (R23, R26)', () => {
  it('drawer is rejected even with the right word', () => {
    const m = make();
    const r = m.guess('a', m.currentWord(), T0 + 1000);
    expect(r.ok).toBe(false);
    expect(r.reason).toBe('drawer');
  });

  it('rejects spectators (mid-turn joiners) — R29', () => {
    const m = make();
    const r = m.guess('d', m.currentWord(), T0 + 1000);
    expect(r.ok).toBe(false);
    expect(r.reason).toBe('not-in-turn');
  });

  it('rejects invalid guesses (length 2–30)', () => {
    const m = make();
    expect(m.guess('b', 'x', T0 + 1000).reason).toBe('invalid');
    expect(m.guess('b', 'y'.repeat(31), T0 + 1000).reason).toBe('invalid');
    expect(m.guess('b', 42, T0 + 1000).reason).toBe('invalid');
    expect(m.guess('b', '', T0 + 1000).reason).toBe('invalid');
  });

  it('wrong guesses go to the feed (cap 20, newest last) and deny', () => {
    const m = make();
    for (let i = 0; i < 22; i += 1) {
      const r = m.guess('b', `wrong${i}`, T0 + 1000);
      expect(r.ok).toBe(false);
      expect(r.reason).toBe('wrong');
    }
    const snap = m.snapshot('b', T0 + 1000);
    expect(snap.feed).toHaveLength(20);
    expect(snap.feed[0]?.guess).toBe('wrong2'); // oldest dropped
    expect(snap.feed[19]?.guess).toBe('wrong21'); // newest last
    expect(snap.feed[19]).toMatchObject({ socketId: 'b', name: 'Ben' });
  });

  it('correct guess: private points, solved lock, case-insensitive', () => {
    const m = make();
    const word = m.currentWord();
    const r = m.guess('b', `  ${word.toUpperCase()}  `, T0 + 4000);
    expect(r.ok).toBe(true);
    expect(r.reason).toBe('correct');
    expect(r.points).toBe(600); // 6000 ms / 10 (R24)
    expect(r.allSolved).toBe(false);
    expect(r.turnEnded).toBeNull();

    const again = m.guess('b', word, T0 + 4500);
    expect(again.ok).toBe(false);
    expect(again.reason).toBe('already-solved');
  });

  it('compares diacritic-insensitively: "Café" matches "cafe"', () => {
    const m = new TurnMachine(['cafe'], { rounds: 1, roundTimeMs: 10_000, seed: 1 });
    m.start([A, B], T0);
    const r = m.guess('b', 'Café', T0 + 1000);
    expect(r.ok).toBe(true);
    expect(r.reason).toBe('correct');
  });
});

describe('turnMachine: turn end (R25) — exactly once, either way', () => {
  it('ends on the LAST non-drawer solve; timeout after that is a no-op', () => {
    const m = make();
    m.guess('b', m.currentWord(), T0 + 4000); // 600 pts
    const r = m.guess('c', m.currentWord(), T0 + 9000); // 100 pts
    expect(r.ok).toBe(true);
    expect(r.allSolved).toBe(true);
    expect(r.turnEnded).not.toBeNull();
    expect(r.turnEnded).toMatchObject({
      word: m.currentWord(),
      solvers: ['b', 'c'],
      points: { b: 600, c: 100 },
    });
    // exactly once:
    expect(m.endTurnIfTimeout(deadlineOf(1))).toBeNull();
    expect(m.guess('b', m.currentWord(), deadlineOf(1))).toMatchObject({
      ok: false,
      reason: 'not-in-turn',
    });
  });

  it('ends on timeout with no solvers; a late solve is ignored', () => {
    const m = make();
    const ended = m.endTurnIfTimeout(deadlineOf(1));
    expect(ended).not.toBeNull();
    expect(ended).toMatchObject({ solvers: [], points: {} });
    expect(m.endTurnIfTimeout(deadlineOf(1) + STEP)).toBeNull(); // exactly once
    const late = m.guess('b', m.currentWord(), deadlineOf(1) + STEP);
    expect(late.ok).toBe(false);
    expect(late.reason).toBe('not-in-turn');
  });
});

describe('turnMachine: progression (R21, R28)', () => {
  it('plays rounds × players turns with the join-order drawer cycle', () => {
    const m = make();
    const roster = [A, B, C];
    const drawers = [m.snapshot('x', T0).drawer ?? ''];
    for (let n = 2; n <= 6; n += 1) {
      const next = advance(m, roster, n);
      expect(next).not.toBeNull();
      expect(next?.turnNumber).toBe(n);
      drawers.push(next?.drawer ?? '');
    }
    expect(drawers).toEqual(['a', 'b', 'c', 'a', 'b', 'c']);
    expect(advance(m, roster, 7)).toBeNull(); // over: rounds × players
    expect(m.phase()).toBe('ended');
  });

  it('scores are cumulative per player across turns (R28)', () => {
    const m = make();
    // turn 1: A draws; B +600 (6000ms left), C +100 (1000ms left)
    m.guess('b', m.currentWord(), T0 + 4000);
    m.guess('c', m.currentWord(), T0 + 9000); // ends turn 1 (all solved)
    // turn 2: B draws; A +400 (4000ms left), C +200 (2000ms left)
    const t2 = m.nextTurn([A, B, C], startOf(2));
    expect(t2?.drawer).toBe('b');
    m.guess('a', m.currentWord(), startOf(2) + 6000);
    m.guess('c', m.currentWord(), startOf(2) + 8000); // ends turn 2
    const byId = new Map(m.finalScoreboard().map((r) => [r.socketId, r.score]));
    expect(byId.get('a')).toBe(400);
    expect(byId.get('b')).toBe(600);
    expect(byId.get('c')).toBe(300); // 100 + 200
  });

  it('never repeats a word until exhausted (then cycles the SAME order)', () => {
    // start-anyway case (R20): fewer words than turns → the same order cycles
    const m = new TurnMachine(['red', 'blue'], { rounds: ROUNDS, roundTimeMs: ROUND_MS, seed: SEED });
    m.start([A, B, C], T0);
    const seen = [m.currentWord()];
    for (let n = 2; n <= 6; n += 1) {
      const next = advance(m, [A, B, C], n);
      if (next === null) break;
      seen.push(m.currentWord());
    }
    expect(seen).toHaveLength(6);
    expect(new Set(seen.slice(0, 2)).size).toBe(2); // no repeat within a cycle
    expect(seen).toEqual([seen[0], seen[1], seen[0], seen[1], seen[0], seen[1]]);
  });

  it('ends when every turn has played, then finalScoreboard is stable', () => {
    const m = make();
    let n = 2;
    while (m.phase() === 'running' && n < 20) {
      if (advance(m, [A, B, C], n) === null) break;
      n += 1;
    }
    expect(m.phase()).toBe('ended');
    expect(m.finalScoreboard()).toHaveLength(3);
    expect(m.finalScoreboard()).toEqual(m.finalScoreboard()); // idempotent
    expect(m.nextTurn([A, B, C], startOf(99))).toBeNull();
  });
});

describe('turnMachine: roster changes (R29 edge cases)', () => {
  it('ends the game if fewer than 2 players remain at a turn boundary', () => {
    const m = make();
    m.endTurnIfTimeout(deadlineOf(1));
    expect(m.nextTurn([A], startOf(2))).toBeNull(); // B and C left the room
    expect(m.phase()).toBe('ended');
  });

  it("keeps a leaver's score on the scoreboard", () => {
    const m = make();
    m.guess('b', m.currentWord(), T0 + 4000); // B +600
    m.guess('c', m.currentWord(), T0 + 9000); // C +100; turn 1 ends
    const t2 = m.nextTurn([A, C], startOf(2)); // B left the room
    expect(t2).not.toBeNull();
    const byId = new Map(m.snapshot('a', startOf(2)).scores.map((r) => [r.socketId, r.score]));
    expect(byId.get('b')).toBe(600);
    expect(byId.get('c')).toBe(100);
  });

  it('lets a late joiner guess from the next turn on (R29), with tie-break rank', () => {
    const m = make();
    m.endTurnIfTimeout(deadlineOf(1));
    m.nextTurn([A, B, C, D], startOf(2)); // D joined mid turn 1
    expect(m.snapshot('d', startOf(2)).mayGuess).toBe(true);
    // D and A tie on points → the tie-break rankOf() runs for a non-roster seat
    const at = startOf(2) + 1000;
    expect(m.guess('d', m.currentWord(), at).ok).toBe(true);
    expect(m.guess('a', m.currentWord(), at).ok).toBe(true);
    let board = m.finalScoreboard();
    expect(board[0]?.socketId === 'd' || board[0]?.socketId === 'a').toBe(true);
    expect(board[0]?.score).toBe(900);
    // D leaves before turn 3: the rank fallback deepens (neither roster nor members)
    m.endTurnIfTimeout(deadlineOf(2));
    expect(m.nextTurn([A, B, C], startOf(3))).not.toBeNull();
    board = m.finalScoreboard();
    expect(board.some((row) => row.socketId === 'd' && row.score === 900)).toBe(true);
  });
});

describe('turnMachine: snapshots (R22, R28, R29, R30)', () => {
  it('drawer sees the full word; guessers see the underscore mask (random positions)', () => {
    const m = new TurnMachine(['abcde'], { rounds: 1, roundTimeMs: ROUND_MS, seed: 1 });
    m.start([A, B], T0);
    const word = 'abcde';
    m.tickReveal(T0 + 4000); // 2 letters revealed
    expect(m.snapshot('a', T0 + 1000).word).toBe(word); // drawer: full word
    expect(m.snapshot('a', T0 + 1000).mask).toBe(''); // drawer: no skeleton
    const guesser = m.snapshot('b', T0 + 1000);
    expect(guesser.word).toBe(''); // guesser: no full word (R30)
    expect(guesser.revealed).toBe(2);
    // R22/R30: one slot per letter; exactly `revealed` letters are visible,
    // the rest are `_` holes — at RANDOM positions, not a prefix.
    expect(guesser.mask).toHaveLength(5);
    const visible = Array.from(guesser.mask).filter((ch) => ch !== '_');
    expect(visible).toHaveLength(2);
    for (const ch of visible) expect(word).toContain(ch);
    // the current mask matches what the engine emits on reveal ticks
    expect(m.currentMask()).toBe(guesser.mask);
  });

  it('endTurn reports the scheduled next drawer; null on the game’s last turn', () => {
    // 1 round × 2 players → schedule [a, b]: two turns, then the game is over.
    const m = new TurnMachine(WORDS, { rounds: 1, roundTimeMs: ROUND_MS, seed: SEED });
    m.start([A, B], T0);
    // turn 1 (drawer a) ends by timeout → next drawer is b
    const ended1 = m.endTurnIfTimeout(deadlineOf(1));
    expect(ended1?.nextDrawer).toBe('b');
    m.nextTurn([A, B], startOf(2));
    // the game's LAST turn announces no next drawer (game:ended follows)
    const ended2 = m.endTurnIfTimeout(deadlineOf(2));
    expect(ended2?.nextDrawer).toBeNull();
  });

  it('flags the spectator: mayGuess false for them, drawer, and solvers', () => {
    const m = make();
    expect(m.snapshot('d', T0 + 1000).mayGuess).toBe(false); // not a member
    expect(m.snapshot('b', T0 + 1000).mayGuess).toBe(true);
    expect(m.snapshot('a', T0 + 1000).mayGuess).toBe(false); // drawer
    m.guess('b', m.currentWord(), T0 + 1000);
    expect(m.snapshot('b', T0 + 1000).mayGuess).toBe(false); // solved
    expect(m.snapshot('b', T0 + 1000).solved).toEqual(['b']);
    expect(m.snapshot('c', T0 + 1000).mayGuess).toBe(true); // unsolved guesser
  });

  it('carries remainingSec, scores in join order, turn metadata', () => {
    const m = make();
    m.guess('b', m.currentWord(), T0 + 4000);
    const s = m.snapshot('c', T0 + 5000);
    expect(s.status).toBe('running');
    expect(s.turnNumber).toBe(1);
    expect(s.totalTurns).toBe(6);
    expect(s.turnOrder).toEqual(['a', 'b', 'c', 'a', 'b', 'c']);
    expect(s.drawer).toBe('a');
    expect(s.remainingSec).toBe(5); // 5000 ms left at T0+5000
    expect(s.scores).toEqual([
      { socketId: 'a', name: 'Ada', score: 0 },
      { socketId: 'b', name: 'Ben', score: 600 },
      { socketId: 'c', name: 'Cid', score: 0 },
    ]);
  });

  it('is deterministic for the same seed (same word order)', () => {
    const a = new TurnMachine(WORDS, { rounds: ROUNDS, roundTimeMs: ROUND_MS, seed: SEED });
    const b = new TurnMachine(WORDS, { rounds: ROUNDS, roundTimeMs: ROUND_MS, seed: SEED });
    a.start([A, B, C], T0);
    b.start([A, B, C], T0);
    const seqA: string[] = [];
    const seqB: string[] = [];
    for (let n = 1; n <= 6; n += 1) {
      seqA.push(a.currentWord());
      seqB.push(b.currentWord());
      if (n < 6) {
        advance(a, [A, B, C], n + 1);
        advance(b, [A, B, C], n + 1);
      }
    }
    expect(seqA).toEqual(seqB);
    expect(new Set(seqA).size).toBe(6); // 6 distinct words across the game
  });
});
