// T10: tests for the app view state machine (C1–C6).
//
// Covers the FULL 4×4 transition matrix (legal + illegal moves), the pure
// `transition()` helper, and the reactive `useAppView()` wrapper.
import { describe, expect, it } from '@jest/globals';
import {
  canTransition,
  transition,
  useAppView,
  VIEW_TRANSITIONS,
  type AppView,
} from '../src/composables/useAppView.ts';

const VIEWS: readonly AppView[] = ['home', 'lobby', 'start', 'game'];

// Expected full matrix: row = from, col = to.
const EXPECTED: Record<AppView, Record<AppView, boolean>> = {
  home: { home: true, lobby: true, start: false, game: false },
  lobby: { home: false, lobby: true, start: true, game: true },
  start: { home: false, lobby: true, start: true, game: true },
  game: { home: false, lobby: true, start: true, game: true },
};

describe('canTransition — full 4×4 matrix', () => {
  for (const from of VIEWS) {
    for (const to of VIEWS) {
      const want = EXPECTED[from][to];
      const label =
        want ? `allows ${from} → ${to}` : `rejects ${from} → ${to}`;
      it(label, () => {
        expect(canTransition(from, to)).toBe(want);
      });
    }
  }
});

describe('transition (pure)', () => {
  it('returns the target view on legal moves', () => {
    expect(transition('home', 'lobby')).toBe('lobby');
    expect(transition('lobby', 'start')).toBe('start');
    // A game starting while a non-host sits in the lobby flips them straight
    // into the game view (R27 turn:started).
    expect(transition('lobby', 'game')).toBe('game');
    expect(transition('start', 'game')).toBe('game');
    expect(transition('start', 'lobby')).toBe('lobby');
    expect(transition('game', 'start')).toBe('start');
    expect(transition('game', 'lobby')).toBe('lobby');
  });

  it('is a same-view no-op (idempotent)', () => {
    for (const v of VIEWS) expect(transition(v, v)).toBe(v);
  });

  it('returns null on illegal moves', () => {
    expect(transition('home', 'game')).toBeNull();
    expect(transition('home', 'start')).toBeNull();
    expect(transition('lobby', 'home')).toBeNull();
    expect(transition('start', 'home')).toBeNull();
    expect(transition('game', 'home')).toBeNull();
  });
});

describe('useAppView', () => {
  it('starts at home by default', () => {
    const app = useAppView();
    expect(app.view.value).toBe('home');
  });

  it('honours an explicit initial view', () => {
    expect(useAppView('lobby').view.value).toBe('lobby');
    expect(useAppView('game').view.value).toBe('game');
  });

  it('walks the happy path home → lobby → start → game (C1–C5)', () => {
    const app = useAppView();
    expect(app.go('lobby')).toBe(true);
    expect(app.go('start')).toBe(true);
    expect(app.go('game')).toBe(true);
    expect(app.view.value).toBe('game');
  });

  it('supports play-again: game → start → game (C6)', () => {
    const app = useAppView('game');
    expect(app.go('start')).toBe(true);
    expect(app.go('game')).toBe(true);
    expect(app.view.value).toBe('game');
  });

  it('rejects illegal moves and leaves the view unchanged', () => {
    const app = useAppView();
    expect(app.go('game')).toBe(false);
    expect(app.go('start')).toBe(false);
    expect(app.view.value).toBe('home');

    app.go('lobby');
    // lobby → game is legal (a game starting flips lobby viewers in, R27);
    // lobby → home is not.
    expect(app.go('game')).toBe(true);
    expect(app.view.value).toBe('game');
    expect(app.go('home')).toBe(false);
    expect(app.view.value).toBe('game');
  });

  it('can() mirrors legality without mutating', () => {
    const app = useAppView();
    expect(app.can('home')).toBe(true);
    expect(app.can('lobby')).toBe(true);
    expect(app.can('start')).toBe(false);
    expect(app.can('game')).toBe(false);
    expect(app.view.value).toBe('home');

    const game = useAppView('game');
    expect(game.can('start')).toBe(true);
    expect(game.can('lobby')).toBe(true);
    expect(game.can('home')).toBe(false);
  });

  it('allows same-view go() as a no-op', () => {
    const app = useAppView('lobby');
    expect(app.go('lobby')).toBe(true);
    expect(app.view.value).toBe('lobby');
  });

  it('reset() returns home from any view', () => {
    for (const v of VIEWS) {
      const app = useAppView(v);
      app.reset();
      expect(app.view.value).toBe('home');
    }
  });
});

describe('VIEW_TRANSITIONS is fully enumerated (sanity)', () => {
  it('has exactly one entry per view', () => {
    expect(Object.keys(VIEW_TRANSITIONS).sort()).toEqual([...VIEWS].sort());
  });

  it('every listed target is a real view', () => {
    for (const targets of Object.values(VIEW_TRANSITIONS)) {
      for (const t of targets) expect(VIEWS).toContain(t);
    }
  });
});
