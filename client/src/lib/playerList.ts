// T13 (C2): pure formatting helpers for the lobby player list.
//
// The lobby shows: the room code (prominent — it IS the sharing mechanism),
// a live player list (avatar + name, initials fallback, R6), and the host
// banner "You are the host ✦" derived from the `isHost` snapshot flag
// (R4/R5 — there is no re-claim UI). All row formatting lives here so the
// .vue component stays thin (plan invariant: logic in tested .ts).
//
// Player names are UNTRUSTED text (other sockets) — these helpers never
// interpret them as HTML; the UI renders them as plain text (C8).

import type { Player, RoomState } from '../../../shared/src/protocol.ts';

/** One formatted row in the lobby player list (C2). */
export interface PlayerRow {
  /** Stable row key (the player's socket id). */
  key: string;
  /** Display name, rendered as plain text (C8). */
  name: string;
  /** Fallback initial(s) shown when `avatar` is null (R6). */
  initials: string;
  /** Avatar data URL, or `null` for the initials fallback (R6). */
  avatar: string | null;
  /** Host seat flag, straight from the snapshot (R4/R5). */
  isHost: boolean;
  /** Whether this seat belongs to the local player. */
  isSelf: boolean;
}

/** Host banner copy (C2: "You are the host ✦"). */
export const HOST_BANNER = 'You are the host ✦';

/**
 * Initials fallback for a player name (R6): up to two leading letters, one
 * from the first and one from the last word. Pure and defensive: empty,
 * whitespace-only, or non-string input yields '?' instead of throwing.
 * Multibyte-safe (works per code point, not per UTF-16 unit).
 */
export function initialsFromName(name: string): string {
  if (typeof name !== 'string') return '?';
  const words = name
    .trim()
    .split(/\s+/)
    .filter((w) => w.length > 0);
  const first = words[0];
  if (first === undefined || first.length === 0) return '?';
  const firstChar = Array.from(first)[0];
  if (firstChar === undefined) return '?';
  if (words.length === 1) return firstChar.toUpperCase();
  const last = words[words.length - 1];
  const lastChar = last !== undefined ? Array.from(last)[0] : undefined;
  if (lastChar === undefined) return firstChar.toUpperCase();
  return `${firstChar.toUpperCase()}${lastChar.toUpperCase()}`;
}

/** Shape guard for a `Player` snapshot entry (defensive; the server is the authority). */
export function isPlayer(player: unknown): player is Player {
  if (typeof player !== 'object' || player === null) return false;
  const q = player as Record<string, unknown>;
  return (
    typeof q.socketId === 'string' &&
    typeof q.name === 'string' &&
    (q.avatar === null || typeof q.avatar === 'string') &&
    typeof q.isHost === 'boolean' &&
    typeof q.joinedAt === 'number'
  );
}

/** Format a single seat as a lobby row. `player` must be a snapshot entry. */
export function playerRow(player: Player, mySocketId: string): PlayerRow {
  return {
    key: player.socketId,
    name: player.name,
    initials: initialsFromName(player.name),
    avatar: player.avatar,
    isHost: player.isHost,
    isSelf: player.socketId === mySocketId,
  };
}

/**
 * Format a room snapshot as lobby rows in join order (C2). Defensive:
 * a null snapshot or malformed entries are skipped rather than thrown on.
 */
export function playerRows(state: RoomState | null, mySocketId: string): PlayerRow[] {
  if (typeof state !== 'object' || state === null) return [];
  const players = Array.isArray(state.players) ? state.players.filter(isPlayer) : [];
  const sorted = [...players].sort(
    (a, b) =>
      a.joinedAt - b.joinedAt ||
      (a.socketId < b.socketId ? -1 : a.socketId > b.socketId ? 1 : 0),
  );
  return sorted.map((p) => playerRow(p, mySocketId));
}

/**
 * Does the local seat hold the host seat? (R4/R5) — read from the
 * authoritative `isHost` flags in the snapshot; there is no client-side
 * re-claim logic. Null snapshot → false.
 */
export function myIsHost(state: RoomState | null, mySocketId: string): boolean {
  if (typeof state !== 'object' || state === null) return false;
  const players = Array.isArray(state.players) ? state.players : [];
  return players.some(
    (p) => isPlayer(p) && p.socketId === mySocketId && p.isHost === true,
  );
}

/** A minimal clipboard interface (injected in tests; navigator in browsers). */
export interface ClipboardLike {
  writeText(text: string): Promise<void>;
}

/**
 * Copy the room code to the clipboard (C2: "easy to share"). Returns
 * `true` on success, `false` when the clipboard is unavailable or refuses —
 * the code stays visible on screen either way, so this is best-effort.
 * Never throws.
 */
export async function copyRoomCode(
  code: string,
  clipboard: ClipboardLike = defaultClipboard(),
): Promise<boolean> {
  try {
    await clipboard.writeText(code);
    return true;
  } catch {
    return false;
  }
}

/**
 * The real browser clipboard, or a shim that always rejects when one is
 * unavailable (non-browser tests, privacy modes) — `copyRoomCode` then
 * simply reports failure instead of throwing.
 */
function defaultClipboard(): ClipboardLike {
  try {
    const candidate = globalThis.navigator?.clipboard;
    if (candidate !== null && typeof candidate.writeText === 'function') {
      return candidate;
    }
  } catch {
    // Access can throw in some non-browser contexts; treat as absent.
  }
  return {
    writeText: async () => {
      throw new Error('clipboard unavailable');
    },
  };
}
