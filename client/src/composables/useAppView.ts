// T10: app view state machine (C1–C6).
//
// Four views:
//   home   — C1: mode detect, create or join (name / code / optional avatar)
//   lobby  — C2: room code, live player list, host banner
//   start  — C3: game config (host-only form; non-hosts see "waiting")
//   game   — C4/C5: drawer and guesser views
//
// The C6 overlays (turn-end, game-over) are OVERLAYS on the `game` view,
// not separate views — "play again" (C6/T34) is a `game → start`
// transition with the previous settings pre-filled.
//
// The transition matrix is pure and fully enumerated below, so it is
// trivially unit-testable; `useAppView` is a thin reactive wrapper.
// The thin .vue screens (T11/T13/T32/…) call `go()` and render from
// `view`.

import { ref, type Ref } from 'vue';

/** The four app views (C1–C5; C6 overlays live on `game`). */
export type AppView = 'home' | 'lobby' | 'start' | 'game';

/**
 * Allowed transitions, fully enumerated. Anything not listed is illegal.
 *
 * - `home → lobby`  join/create succeeded (C1)
 * - `lobby → start` host opens the start form (C3)
 * - `lobby → game`  a game started without this client opening the form
 *                   (non-host in the lobby when the host begins: R27)
 * - `start → game`  host confirmed the game config (C3 → C4/C5)
 * - `start → lobby` host cancelled back to the lobby (C3)
 * - `game → start`  play again after game over (C6 → C3, prefilled)
 * - `game → lobby`  room gone / fatal session loss (R7, T35)
 */
export const VIEW_TRANSITIONS: Record<AppView, readonly AppView[]> = {
  home: ['lobby'],
  lobby: ['start', 'game'],
  start: ['lobby', 'game'],
  game: ['start', 'lobby'],
};

/**
 * Is `from → to` a legal transition? A same-view "transition" is a legal
 * no-op (idempotent re-renders, repeated `go()` calls).
 */
export function canTransition(from: AppView, to: AppView): boolean {
  return from === to || VIEW_TRANSITIONS[from].includes(to);
}

/** Pure transition: the new view, or `null` when the move is illegal. */
export function transition(from: AppView, to: AppView): AppView | null {
  return canTransition(from, to) ? to : null;
}

export interface UseAppView {
  /** The current view (reactive). */
  view: Ref<AppView>;
  /** Would a `go(to)` from the current view be allowed? */
  can: (to: AppView) => boolean;
  /**
   * Attempt a transition. Returns `true` and updates `view` when legal
   * (including same-view no-ops); returns `false` and leaves `view`
   * unchanged when illegal.
   */
  go: (to: AppView) => boolean;
  /**
   * Escape hatch: force the view regardless of the transition matrix. Used by
   * reconnection (R7, T35 — re-join must land on the correct room view even
   * from an arbitrary prior view) and fatal resets.
   */
  goAny: (to: AppView) => void;
  /** Escape hatch: back to `home` from anywhere (startup, fatal error). */
  reset: () => void;
}

/** Reactive view holder starting at `initial` (default `home`). */
export function useAppView(initial: AppView = 'home'): UseAppView {
  const view = ref<AppView>(initial);

  const can = (to: AppView): boolean => canTransition(view.value, to);

  const go = (to: AppView): boolean => {
    if (!canTransition(view.value, to)) return false;
    view.value = to;
    return true;
  };

  const goAny = (to: AppView): void => {
    view.value = to;
  };

  const reset = (): void => {
    view.value = 'home';
  };

  return { view, can, go, goAny, reset };
}
