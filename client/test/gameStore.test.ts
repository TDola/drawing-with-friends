// T29 — tests for client/src/stores/gameStore.ts (R22, R26–R28, R31).
import { describe, expect, it } from '@jest/globals';
import type { GameView, GuessFeedEntry, ScoreboardRow } from '../../shared/src/protocol.ts';
import type { GameSocket } from '../src/composables/useSocket.ts';
import {
  createInitialGameState,
  reduceGame,
  stateFromGameView,
  useGame,
} from '../src/stores/gameStore.ts';

const ME = 'me';
const OTHER = 'other';

function turnStarted(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    turnNumber: 1,
    totalTurns: 6,
    turnOrder: [ME, OTHER, ME, OTHER, ME, OTHER],
    drawer: ME,
    word: 'banana',
    mask: '',
    ...overrides,
  };
}

describe('reduceGame: turn:started (R21, R27, R30)', () => {
  it('sets the turn metadata and resets the per-turn fields', () => {
    let s = createInitialGameState();
    s = reduceGame(s, 'guess:made', { socketId: OTHER, name: 'X', guess: 'nope' });
    s = reduceGame(s, 'guess:accepted', { points: 55, solved: true });
    s = reduceGame(s, 'word:revealed', { count: 2, mask: 'ba' });

    const next = reduceGame(s, 'turn:started', turnStarted({ turnNumber: 2, drawer: OTHER, word: '' }));
    expect(next.status).toBe('running');
    expect(next.turnNumber).toBe(2);
    expect(next.drawer).toBe(OTHER);
    expect(next.word).toBe(''); // guesser: nothing known yet (R30)
    expect(next.mask).toBe(''); // guesser: no skeleton until the server sends one
    expect(next.revealed).toBe(0);
    expect(next.solved).toEqual([]);
    expect(next.feed).toEqual([]);
    expect(next.lastTurn).toBeNull();
    expect(next.lastCorrect).toBeNull();
  });

  it('the drawer keeps the full word from the personalized event', () => {
    const s = reduceGame(createInitialGameState(), 'turn:started', turnStarted({ word: 'banana' }));
    expect(s.word).toBe('banana');
    expect(s.mask).toBe(''); // the drawer never needs a skeleton
  });

  it('a guesser gets the all-underscore skeleton from the first moment', () => {
    const s = reduceGame(
      createInitialGameState(),
      'turn:started',
      turnStarted({ drawer: OTHER, word: '', mask: '______' }),
    );
    expect(s.word).toBe('');
    expect(s.mask).toBe('______'); // the word length is known up front (C5)
  });
});

describe('reduceGame: word:revealed (R22, R30)', () => {
  it('replaces the guesser mask on every reveal tick (random positions)', () => {
    let s = reduceGame(
      createInitialGameState(),
      'turn:started',
      turnStarted({ drawer: OTHER, word: '', mask: '______' }),
    );
    s = reduceGame(s, 'word:revealed', { count: 1, mask: '_b____' });
    expect(s.mask).toBe('_b____');
    expect(s.revealed).toBe(1);
    s = reduceGame(s, 'word:revealed', { count: 2, mask: '_b_a__' });
    expect(s.mask).toBe('_b_a__');
    expect(s.revealed).toBe(2);
    // the guesser's `word` view stays empty — the mask IS the guesser view
    expect(s.word).toBe('');
  });

  it('never touches the drawer\u2019s full word', () => {
    let s = reduceGame(createInitialGameState(), 'turn:started', turnStarted({ word: 'banana' }));
    s = reduceGame(s, 'word:revealed', { count: 1, mask: 'b_____' });
    expect(s.word).toBe('banana');
    expect(s.revealed).toBe(1);
  });
});

describe('reduceGame: turn:timeleft (R31)', () => {
  it('tracks the authoritative remaining seconds', () => {
    let s = createInitialGameState();
    s = reduceGame(s, 'turn:timeleft', 10);
    expect(s.remainingSec).toBe(10);
    s = reduceGame(s, 'turn:timeleft', 5);
    expect(s.remainingSec).toBe(5);
    // non-numbers are ignored
    expect(reduceGame(s, 'turn:timeleft', '5')).toBe(s);
    expect(reduceGame(s, 'turn:timeleft', NaN)).toBe(s);
  });
});

describe('reduceGame: guess:made (R26)', () => {
  it('appends wrong-guess feed entries, newest last, cap 20', () => {
    let s = createInitialGameState();
    for (let i = 0; i < 23; i += 1) {
      s = reduceGame(s, 'guess:made', { socketId: OTHER, name: 'X', guess: `g${i}` });
    }
    expect(s.feed).toHaveLength(20);
    expect(s.feed[0]?.guess).toBe('g3'); // oldest dropped
    expect(s.feed[19]?.guess).toBe('g22'); // newest last
  });

  it('ignores malformed entries', () => {
    const s = createInitialGameState();
    expect(reduceGame(s, 'guess:made', { name: 'no id' })).toBe(s);
    expect(reduceGame(s, 'guess:made', 'nope')).toBe(s);
  });
});

describe('reduceGame: guess:accepted (R26, C5)', () => {
  it('stores my private points for the "got it! +N" banner', () => {
    const s = reduceGame(createInitialGameState(), 'guess:accepted', { points: 600, solved: true });
    expect(s.lastCorrect).toEqual({ points: 600 });
  });

  it('ignores malformed payloads', () => {
    const s = createInitialGameState();
    expect(reduceGame(s, 'guess:accepted', { solved: true })).toBe(s);
    expect(reduceGame(s, 'guess:accepted', null)).toBe(s);
  });
});

describe('reduceGame: turn:ended (R27, R28, C6)', () => {
  it('sets the overlay, solvers and cumulative scores; word becomes public', () => {
    let s = reduceGame(createInitialGameState(), 'turn:started', turnStarted({ drawer: ME, word: 'banana' }));
    const scores: ScoreboardRow[] = [
      { socketId: ME, name: 'Me', score: 0 },
      { socketId: OTHER, name: 'X', score: 600 },
    ];
    s = reduceGame(s, 'turn:ended', {
      word: 'banana',
      solvers: [OTHER],
      points: { [OTHER]: 600 },
      scores,
      nextDrawer: OTHER,
    });
    expect(s.lastTurn).toEqual({
      word: 'banana',
      solvers: [OTHER],
      points: { [OTHER]: 600 },
      nextDrawer: OTHER,
    });
    expect(s.solved).toEqual([OTHER]);
    expect(s.scores).toEqual(scores);
    expect(s.word).toBe('banana');
  });

  it('tolerates a missing nextDrawer (defensive: null)', () => {
    let s = reduceGame(createInitialGameState(), 'turn:started', turnStarted());
    s = reduceGame(s, 'turn:ended', {
      word: 'banana',
      solvers: [],
      points: {},
      scores: [],
    });
    expect(s.lastTurn?.nextDrawer).toBeNull();
  });

  it('ignores malformed payloads', () => {
    const s = createInitialGameState();
    expect(reduceGame(s, 'turn:ended', { word: 'banana' })).toBe(s);
    expect(reduceGame(s, 'turn:ended', 42)).toBe(s);
  });
});

describe('reduceGame: game:ended (R27, R28)', () => {
  it('ends the game with the final scoreboard and clears the turn overlay', () => {
    let s = reduceGame(createInitialGameState(), 'turn:started', turnStarted());
    s = reduceGame(s, 'turn:ended', {
      word: 'banana',
      solvers: [OTHER],
      points: { [OTHER]: 600 },
      scores: [{ socketId: OTHER, name: 'X', score: 600 }],
    });
    const board: ScoreboardRow[] = [
      { socketId: OTHER, name: 'X', score: 600 },
      { socketId: ME, name: 'Me', score: 0 },
    ];
    const over = reduceGame(s, 'game:ended', board);
    expect(over.status).toBe('ended');
    expect(over.finalScoreboard).toEqual(board);
    expect(over.lastTurn).toBeNull();
    expect(over.drawer).toBeNull();
    expect(over.remainingSec).toBe(0);
  });

  it('ignores malformed payloads', () => {
    const s = createInitialGameState();
    expect(reduceGame(s, 'game:ended', 'oops')).toBe(s);
    expect(reduceGame(s, 'game:ended', { rows: [] })).toBe(s);
  });
});

describe('reduceGame: safety', () => {
  it('unknown events are a no-op (same reference)', () => {
    const s = createInitialGameState();
    expect(reduceGame(s, 'stroke:begin', { id: 'x' })).toBe(s);
    expect(reduceGame(s, 'no-such-event', { anything: 1 })).toBe(s);
    expect(reduceGame(s, '', undefined)).toBe(s);
  });

  it('never throws on hostile payloads for ANY event', () => {
    const s = createInitialGameState();
    const hostile: unknown[] = [undefined, null, 42, 'x', [], {}, NaN, Infinity];
    for (const p of hostile) {
      for (const e of [
        'turn:started',
        'word:revealed',
        'turn:timeleft',
        'guess:made',
        'guess:accepted',
        'turn:ended',
        'game:ended',
      ]) {
        const out = reduceGame(s, e, p);
        expect(out).toBeDefined();
      }
    }
  });
});

describe('useGame (reactive wrapper)', () => {
  class FakeSocket {
    private listeners = new Map<string, Array<(payload: unknown) => void>>();

    on(event: string, fn: (payload: unknown) => void): this {
      const list = this.listeners.get(event) ?? [];
      list.push(fn);
      this.listeners.set(event, list);
      return this;
    }

    off(event: string, fn: (payload: unknown) => void): this {
      const list = this.listeners.get(event) ?? [];
      const at = list.indexOf(fn);
      if (at >= 0) list.splice(at, 1);
      this.listeners.set(event, list);
      return this;
    }

    count(event: string): number {
      return this.listeners.get(event)?.length ?? 0;
    }

    emit(event: string, payload: unknown): void {
      for (const fn of [...(this.listeners.get(event) ?? [])]) fn(payload);
    }
  }

  function asGame(socket: FakeSocket): GameSocket {
    return socket as unknown as GameSocket;
  }

  it('applies server events through the socket', () => {
    const game = useGame();
    const socket = new FakeSocket();
    game.attach(asGame(socket));

    socket.emit('turn:started', {
      turnNumber: 1,
      totalTurns: 2,
      turnOrder: ['a', 'b'],
      drawer: 'a',
      word: 'banana',
    });
    expect(game.state.value.status).toBe('running');
    expect(game.state.value.word).toBe('banana');

    socket.emit('turn:timeleft', 9);
    expect(game.state.value.remainingSec).toBe(9);

    socket.emit('guess:made', { socketId: 'b', name: 'B', guess: 'nope' });
    expect(game.state.value.feed).toHaveLength(1);

    socket.emit('game:ended', [{ socketId: 'a', name: 'A', score: 0 }]);
    expect(game.state.value.status).toBe('ended');
    expect(game.state.value.finalScoreboard).toHaveLength(1);
  });

  it('set() restores a snapshot, reset() clears it, detach() unsubscribes', () => {
    const game = useGame();
    const socket = new FakeSocket();
    game.attach(asGame(socket));
    expect(socket.count('turn:started')).toBe(1);
    expect(socket.count('game:ended')).toBe(1);

    game.set({
      status: 'running',
      turnNumber: 2,
      totalTurns: 2,
      turnOrder: ['a', 'b'],
      drawer: 'b',
      word: 'cd',
      mask: '',
      revealed: 2,
      solved: [],
      mayGuess: true,
      feed: [],
      scores: [],
      remainingSec: 30,
    });
    expect(game.state.value.turnNumber).toBe(2);
    expect(game.state.value.drawer).toBe('b');

    game.reset();
    expect(game.state.value).toEqual(createInitialGameState());

    game.detach();
    expect(socket.count('turn:started')).toBe(0);
    expect(socket.count('guess:accepted')).toBe(0);

    // re-attaching after detach registers exactly one listener per event
    game.attach(asGame(socket));
    expect(socket.count('turn:started')).toBe(1);
    game.detach();
  });

  it('ignores malformed events without corrupting the state', () => {
    const game = useGame();
    const socket = new FakeSocket();
    game.attach(asGame(socket));
    socket.emit('turn:started', 'junk');
    socket.emit('word:revealed', 42);
    expect(game.state.value).toEqual(createInitialGameState());
    game.detach();
  });
});

describe('stateFromGameView (snapshot restore, R22/R29/R30)', () => {
  it('restores a mid-turn snapshot for a guesser (spectator flags included)', () => {
    const feed: GuessFeedEntry[] = [{ socketId: ME, name: 'Me', guess: 'nope' }];
    const view: GameView = {
      status: 'running',
      turnNumber: 3,
      totalTurns: 6,
      turnOrder: [ME, OTHER, ME, OTHER, ME, OTHER],
      drawer: OTHER,
      word: '', // guesser: no full word (R30) — the mask is the view
      mask: 'ba', // revealed letters at random positions, `_` holes
      revealed: 2,
      solved: [],
      mayGuess: false, // spectator (R29)
      feed,
      scores: [
        { socketId: ME, name: 'Me', score: 0 },
        { socketId: OTHER, name: 'X', score: 600 },
      ],
      remainingSec: 41,
    };
    const s = stateFromGameView(view);
    expect(s.status).toBe('running');
    expect(s.turnNumber).toBe(3);
    expect(s.drawer).toBe(OTHER);
    expect(s.word).toBe('');
    expect(s.mask).toBe('ba');
    expect(s.revealed).toBe(2);
    expect(s.feed).toEqual(feed);
    expect(s.scores).toEqual(view.scores);
    expect(s.remainingSec).toBe(41);
    expect(s.lastTurn).toBeNull();
    expect(s.finalScoreboard).toBeNull();
  });

  it('restores an ended game with the final scoreboard', () => {
    const view: GameView = {
      status: 'ended',
      turnNumber: 6,
      totalTurns: 6,
      turnOrder: [ME, OTHER],
      drawer: null,
      word: '',
      mask: '',
      revealed: 0,
      solved: [],
      mayGuess: false,
      feed: [],
      scores: [{ socketId: ME, name: 'Me', score: 300 }],
      remainingSec: 0,
    };
    const s = stateFromGameView(view);
    expect(s.status).toBe('ended');
    expect(s.finalScoreboard).toEqual([{ socketId: ME, name: 'Me', score: 300 }]);
  });

  it('null / malformed views give the initial state (never throws)', () => {
    expect(stateFromGameView(null)).toEqual(createInitialGameState());
    expect(stateFromGameView(undefined)).toEqual(createInitialGameState());
    expect(stateFromGameView({} as GameView)).toEqual(createInitialGameState());
    expect(stateFromGameView('junk' as unknown as GameView)).toEqual(createInitialGameState());
  });
});
