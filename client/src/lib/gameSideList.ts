// T33 (C5): pure helpers for the game side list + guess box state.
//
// The C5 side list merges three sources the store/snapshot already provide:
//   - room players  → avatar + name (R6); join order (R28);
//   - game scores   → live cumulative score (R28);
//   - current turn  → who is drawing (mark) + who solved this turn (✓).
// All row building lives here (pure + defensive) so the .vue stays thin and
// untrusted names/avatars render as plain text / data URLs only (C8, R6).
//
// The guess box state (C5) folds the store's turn status into a small
// decision object so the .vue just binds — and it is unit-testable.

import { initialsFromName } from './playerList.ts';
import { isUrgent } from './turnDisplay.ts';

/** One formatted row in the C5 side list. */
export interface SideRow {
  /** Stable row key (the player's socket id). */
  key: string;
  /** Display name — rendered as plain text (C8). */
  name: string;
  /** Avatar data URL, or `null` for the initials fallback (R6). */
  avatar: string | null;
  /** Fallback initials (R6). */
  initials: string;
  /** Live cumulative score (R28); 0 when not yet scored. */
  score: number;
  /** This seat is the current drawer (C5 "current drawer marked"). */
  isDrawer: boolean;
  /** This seat solved the current turn (C5 "solved ✓"). */
  isSolved: boolean;
  /** This seat is the local player. */
  isSelf: boolean;
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/**
 * Build the C5 side list. `players` is the room snapshot list (join order);
 * `scores` the cumulative scoreboard (R28); `drawer`/`solved` the current
 * turn facts. Defensive: malformed entries are skipped, never thrown on.
 *
 * Order = join order (players order). A score for a socket with no player
 * entry is still shown (defensive) — appended after the players, in score
 * list order.
 */
export function sideRows(
  players: unknown,
  scores: unknown,
  drawer: string | null,
  solved: unknown,
  mySocketId: string,
): SideRow[] {
  const scoreById = new Map<string, number>();
  if (Array.isArray(scores)) {
    for (const s of scores) {
      if (isRecord(s) && typeof s['socketId'] === 'string' && typeof s['score'] === 'number') {
        scoreById.set(s['socketId'], s['score']);
      }
    }
  }
  const solvedSet = new Set<string>();
  if (Array.isArray(solved)) {
    for (const id of solved) if (typeof id === 'string') solvedSet.add(id);
  }

  const rows: SideRow[] = [];
  const seen = new Set<string>();
  const push = (socketId: string, name: string, avatar: string | null): void => {
    if (seen.has(socketId)) return;
    seen.add(socketId);
    rows.push({
      key: socketId,
      name,
      avatar,
      initials: initialsFromName(name),
      score: scoreById.get(socketId) ?? 0,
      isDrawer: drawer === socketId,
      isSolved: solvedSet.has(socketId),
      isSelf: socketId === mySocketId,
    });
  };

  if (Array.isArray(players)) {
    for (const p of players) {
      if (!isRecord(p) || typeof p['socketId'] !== 'string') continue;
      const name = typeof p['name'] === 'string' ? p['name'] : '';
      const avatar = p['avatar'] === null ? null : typeof p['avatar'] === 'string' ? p['avatar'] : null;
      push(p['socketId'], name, avatar);
    }
  }
  // Defensive: scores for sockets absent from the player list (shouldn't happen).
  if (Array.isArray(scores)) {
    for (const s of scores) {
      if (!isRecord(s) || typeof s['socketId'] !== 'string') continue;
      const name = typeof s['name'] === 'string' ? s['name'] : '';
      push(s['socketId'], name, null);
    }
  }
  return rows;
}

/** One formatted row in the C5 wrong-guess feed. */
export interface FeedRow {
  /** Stable row key (socket id + index). */
  key: string;
  name: string;
  guess: string;
  /** Avatar data URL (joined from the room list) or `null`. */
  avatar: string | null;
  /** Fallback initials (R6). */
  initials: string;
  /** Whether this wrong guess was mine (subtle emphasis). */
  isSelf: boolean;
}

/**
 * C5 wrong-guess feed rows: `GuessFeedEntry[]` (name + guess) joined with the
 * room players for the avatar (newest last, as the store keeps them).
 * Defensive: malformed entries skipped.
 */
export function feedRows(
  feed: unknown,
  players: unknown,
  mySocketId: string,
): FeedRow[] {
  const avatarById = new Map<string, string | null>();
  if (Array.isArray(players)) {
    for (const p of players) {
      if (isRecord(p) && typeof p['socketId'] === 'string') {
        const avatar = p['avatar'] === null ? null : typeof p['avatar'] === 'string' ? p['avatar'] : null;
        avatarById.set(p['socketId'], avatar);
      }
    }
  }
  const rows: FeedRow[] = [];
  if (Array.isArray(feed)) {
    feed.forEach((e, i) => {
      if (!isRecord(e) || typeof e['socketId'] !== 'string') return;
      const socketId = e['socketId'];
      const name = typeof e['name'] === 'string' ? e['name'] : '';
      const guess = typeof e['guess'] === 'string' ? e['guess'] : '';
      const avatar = avatarById.has(socketId) ? (avatarById.get(socketId) ?? null) : null;
      rows.push({
        key: `${socketId}-${i}`,
        name,
        guess,
        avatar,
        initials: initialsFromName(name),
        isSelf: socketId === mySocketId,
      });
    });
  }
  return rows;
}

/** Inputs to the C5 guess-box decision (from the game store state). */
export interface GuessBoxInput {
  status: 'idle' | 'running' | 'ended';
  isDrawer: boolean;
  /** My correct-guess this turn (store `lastCorrect`); null when none. */
  lastCorrect: { points: number } | null;
  remainingSec: number;
}

/** The C5 guess-box decision object the .vue binds to. */
export interface GuessBox {
  /** May type + submit (running, not the drawer, not already solved). */
  canGuess: boolean;
  /** Locked: I solved this turn (input disabled). */
  locked: boolean;
  /** Last-5-seconds urgency (R31) — drives the red-border flash. */
  urgent: boolean;
  /** The "got it! +N" banner text, or `null` when not shown. */
  banner: string | null;
  /** Whether the turn is still active for this seat (affects input focus). */
  active: boolean;
}

/**
 * C5 guess box: runnable when running + non-drawer + not-yet-solved; locked
 * (with the "got it! +N" banner) once I solve; urgent (red flash) in the last
 * 5 seconds. Pure and defensive.
 */
export function guessBox(input: GuessBoxInput): GuessBox {
  const running = input.status === 'running';
  const solved = input.lastCorrect !== null;
  const locked = running && !input.isDrawer && solved;
  const canGuess = running && !input.isDrawer && !solved;
  const points = input.lastCorrect;
  const banner = locked && points !== null ? `got it! +${points.points}` : null;
  return {
    canGuess,
    locked,
    urgent: isUrgent(input.remainingSec),
    banner,
    active: running,
  };
}
