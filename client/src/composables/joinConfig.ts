// Join configuration (T08) — client-side mode detection and join-form
// persistence, per plan R2 and R4.
//
// R2 — two client modes:
//   - `served`: the page was delivered over http(s) — either by the game
//     server itself (`SERVE_CLIENT=1`) or by the Vite dev server whose
//     proxy forwards `/socket.io` to it. Same origin ⇒ connect with `io()`.
//   - `standalone`: any other situation (e.g. the built client opened via
//     `file://` or hosted on an origin with no game server behind it).
//     The user must supply a host URL, which we validate and persist.
//
// R4 — there is NO host key / shared secret. We persist exactly three
// things: the host URL (standalone), the player name, and the room code.
//
// Everything here is a pure(-ish) function over injectable inputs
// (`LocationLike`, `StorageLike`) so it is unit-testable in jsdom without
// touching the real `window` or `localStorage`.

import { formatRoomCode } from './formatRoomCode.ts';

/** The two client modes (R2). */
export type ClientMode = 'served' | 'standalone';

/**
 * Structural subset of `window.location` we actually use. Fields are
 * optional so synthetic locations can be passed in tests.
 */
export interface LocationLike {
  readonly protocol?: string;
  readonly hostname?: string;
  readonly port?: string;
  readonly href?: string;
}

/** Minimal localStorage-like interface (browsers and jsdom both satisfy it). */
export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

const SERVED_PROTOCOLS = new Set(['http:', 'https:']);

const HOST_URL_MAX_LEN = 2048;

/** localStorage keys. NOTE (R4): there is deliberately NO host-key entry. */
export const JOIN_PREFS_KEYS = {
  hostUrl: 'dwf.hostUrl',
  name: 'dwf.name',
  code: 'dwf.code',
} as const;

/** Persisted join configuration. All fields optional-ish by design. */
export interface JoinPrefs {
  hostUrl: string | null;
  name: string;
  code: string;
}

/** Partial patch for {@link writeJoinPrefs}. */
export interface JoinPrefsPatch {
  hostUrl?: string | null;
  name?: string;
  code?: string;
}

/**
 * Player-name bounds, mirrored from the server (R3: 3–24 chars). The server
 * is the authority; this is client-side feedback only.
 */
export const NAME_MIN_LEN = 3;
export const NAME_MAX_LEN = 24;

/**
 * Decide the client mode from the current location (R2).
 *
 * Heuristic: a page delivered over `http:`/`https:` is treated as *served* —
 * in this project the client is only ever served that way by the game server
 * (`SERVE_CLIENT=1`) or the Vite dev server (which proxies `/socket.io`).
 * Anything else (`file:`, `data:`, missing protocol, non-browser contexts)
 * is *standalone* and must be given a host URL.
 */
export function detectMode(location: LocationLike = globalThisLocation()): ClientMode {
  const protocol =
    typeof location?.protocol === 'string' ? location.protocol.toLowerCase() : '';
  return SERVED_PROTOCOLS.has(protocol) ? 'served' : 'standalone';
}

/**
 * True when `value` is a usable absolute http(s) URL for a game server
 * (R2 standalone mode). Rejects relative URLs, other protocols, and
 * non-strings. Never throws.
 */
export function isValidHostUrl(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (trimmed.length === 0 || trimmed.length > HOST_URL_MAX_LEN) return false;
  try {
    const url = new URL(trimmed);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return false;
    if (url.hostname === '') return false;
    return true;
  } catch {
    return false;
  }
}

/** True when `name` is a valid player name (R3: 3–24 chars). Never throws. */
export function isValidPlayerName(name: unknown): name is string {
  return typeof name === 'string' && name.length >= NAME_MIN_LEN && name.length <= NAME_MAX_LEN;
}

/**
 * Read the persisted join config from `storage` (R2, R4, R7 — the same
 * code+name are reused for re-join). Garbage entries are coerced to safe
 * defaults instead of being surfaced: a stored host URL is only accepted if
 * it is still a valid URL, and the code is normalized (trim + upper-case).
 */
export function readJoinPrefs(storage: StorageLike): JoinPrefs {
  const hostUrl = storage.getItem(JOIN_PREFS_KEYS.hostUrl);
  const name = storage.getItem(JOIN_PREFS_KEYS.name);
  const code = storage.getItem(JOIN_PREFS_KEYS.code);
  return {
    hostUrl: typeof hostUrl === 'string' && isValidHostUrl(hostUrl) ? hostUrl : null,
    name: typeof name === 'string' ? name : '',
    code: typeof code === 'string' ? formatRoomCode(code) : '',
  };
}

/**
 * Persist a partial join config to `storage`.
 *
 * - `hostUrl`: null/empty/invalid ⇒ the entry is REMOVED; otherwise the
 *   trimmed URL is stored (R2).
 * - `name`: empty ⇒ removed; otherwise stored as-is (server re-validates, R3).
 * - `code`: normalized via {@link formatRoomCode}; empty ⇒ removed (R7).
 *
 * Untouched keys are left alone.
 */
export function writeJoinPrefs(storage: StorageLike, patch: JoinPrefsPatch): void {
  if (patch.hostUrl !== undefined) {
    const hostUrl = patch.hostUrl === null ? '' : patch.hostUrl.trim();
    if (hostUrl === '' || !isValidHostUrl(hostUrl)) {
      storage.removeItem(JOIN_PREFS_KEYS.hostUrl);
    } else {
      storage.setItem(JOIN_PREFS_KEYS.hostUrl, hostUrl);
    }
  }
  if (patch.name !== undefined) {
    if (patch.name === '') {
      storage.removeItem(JOIN_PREFS_KEYS.name);
    } else {
      storage.setItem(JOIN_PREFS_KEYS.name, patch.name);
    }
  }
  if (patch.code !== undefined) {
    const code = formatRoomCode(patch.code);
    if (code === '') {
      storage.removeItem(JOIN_PREFS_KEYS.code);
    } else {
      storage.setItem(JOIN_PREFS_KEYS.code, code);
    }
  }
}

/**
 * Read the persisted join config from the real browser localStorage.
 * In environments without a usable storage (non-browser tests, private
 * browsing that throws), falls back to empty defaults — never throws.
 */
export function loadJoinPrefs(): JoinPrefs {
  const storage = browserStorage();
  return storage === null ? { hostUrl: null, name: '', code: '' } : readJoinPrefs(storage);
}

/**
 * Persist a partial join config to the real browser localStorage.
 * No-op when no usable storage exists. Never throws.
 */
export function saveJoinPrefs(patch: JoinPrefsPatch): void {
  const storage = browserStorage();
  if (storage !== null) {
    writeJoinPrefs(storage, patch);
  }
}

/** The real browser localStorage, or null when unavailable/broken. */
function browserStorage(): StorageLike | null {
  try {
    const candidate = globalThis.localStorage;
    if (
      candidate !== null &&
      typeof candidate.getItem === 'function' &&
      typeof candidate.setItem === 'function' &&
      typeof candidate.removeItem === 'function'
    ) {
      return candidate;
    }
  } catch {
    // Access can throw in some private-browsing modes; treat as absent.
  }
  return null;
}

/** `window.location` when present (browser/jsdom), else an empty location. */
function globalThisLocation(): LocationLike {
  const candidate = globalThis.location;
  return typeof candidate === 'object' && candidate !== null
    ? (candidate as unknown as LocationLike)
    : {};
}
