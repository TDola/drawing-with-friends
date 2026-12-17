// T09: one typed socket composable that hides the two client modes (R2).
//
// - `served`: the page is delivered by the game server (or the Vite dev
//   proxy), so we connect same-origin with `io()`.
// - `standalone`: the page lives on another origin (or `file:`) and needs
//   an explicit host URL. The URL is validated by T08 (`isValidHostUrl`)
//   and persisted in localStorage; we only READ it here (R7).
//
// Lifecycle is explicit: sockets are created with `autoConnect: false` and
// `reconnection: false`, so `connect()`/`disconnect()` (and later T35's
// re-join policy) own when the wire is actually opened.
//
// Everything environment-touching (`mode`, `hostUrl`, the socket factory)
// is injectable, so the pure parts are unit-testable in isolation and one
// test does a live connection against a port-0 server.

import { ref, type Ref } from 'vue';
import { io, type Socket } from 'socket.io-client';
import type {
  ClientToServerEvents,
  ServerToClientEvents,
} from '../../../shared/src/protocol.ts';
import {
  detectMode,
  isValidHostUrl,
  loadJoinPrefs,
  type ClientMode,
} from './joinConfig.ts';

/** A socket typed with this app's protocol. */
export type GameSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

export type SocketStatus = 'disconnected' | 'connecting' | 'connected';

/** Where a socket should connect (R2), resolved from mode + host URL. */
export interface SocketTarget {
  readonly mode: ClientMode;
  /** The URL to connect to; `undefined` means same-origin (served mode). */
  readonly url: string | undefined;
  /** `false` when a standalone client has no valid host URL — `connect()` is a no-op. */
  readonly ok: boolean;
}

/**
 * Resolve the connection target from the client mode and the configured
 * host URL (R2). Pure: served mode always wins over the host URL (the
 * page came from the game server, so same-origin is authoritative);
 * standalone mode REQUIRES a valid absolute http(s) URL.
 */
export function resolveSocketTarget(mode: ClientMode, hostUrl: string | null): SocketTarget {
  if (mode === 'served') {
    return { mode, url: undefined, ok: true };
  }
  if (hostUrl !== null && isValidHostUrl(hostUrl)) {
    return { mode, url: hostUrl.trim(), ok: true };
  }
  return { mode, url: undefined, ok: false };
}

/** socket.io options for app-managed sockets (T09 owns the lifecycle). */
export const SOCKET_OPTIONS = {
  autoConnect: false, // we call connect() explicitly
  reconnection: false, // re-join policy is explicit (T35, R7)
  forceNew: true, // never silently reuse a socket from a previous session
} as const;

/** Injectables for tests; all optional in production. */
export interface UseSocketDeps {
  /** Override the detected mode (default: `detectMode()`). */
  mode?: ClientMode;
  /** Override the host URL (default: the persisted join prefs, R2/R7). */
  hostUrl?: string | null;
  /** Override the socket factory (default: real `socket.io-client`). */
  ioImpl?: typeof io;
}

export interface UseSocket {
  /** The live socket, or `null` when there is no valid target to connect to. */
  readonly socket: GameSocket | null;
  /** Reactive connection status. */
  readonly status: Ref<SocketStatus>;
  /** The resolved target (useful for UI error messages, e.g. standalone w/o URL). */
  readonly target: SocketTarget;
  /**
   * Start connecting. Idempotent: a socket that is already connected or
   * connecting is left alone. Returns `false` when it did not start
   * (already active, or no valid target) — `true` on a fresh attempt.
   */
  connect(): boolean;
  /** Disconnect when connected/connecting; safe to call at any time. */
  disconnect(): void;
}

/**
 * Create the app's single typed socket for the current client mode (R2).
 * The socket exists immediately (typed, event-ready) but does NOT open a
 * connection until `connect()` is called.
 */
export function useSocket(deps: UseSocketDeps = {}): UseSocket {
  const mode = deps.mode ?? detectMode();
  const hostUrl = deps.hostUrl ?? loadJoinPrefs().hostUrl;
  const target = resolveSocketTarget(mode, hostUrl);
  const status = ref<SocketStatus>('disconnected');

  if (!target.ok) {
    // Standalone with no usable host URL: nowhere to connect to. The UI
    // must ask the user for a URL (T11) and call useSocket again.
    return {
      socket: null,
      status,
      target,
      connect: () => false,
      disconnect: () => {
        /* nothing to do */
      },
    };
  }

  const factory = deps.ioImpl ?? io;
  const socket = factory(target.url, SOCKET_OPTIONS) as GameSocket;

  socket.on('connect', () => {
    status.value = 'connected';
  });
  // A failed connect attempt (refused port, bad URL, ...) reports
  // `connect_error`; the socket does NOT always follow it with
  // `disconnect`, so we settle the status here.
  socket.on('connect_error', () => {
    status.value = 'disconnected';
  });
  socket.on('disconnect', () => {
    status.value = 'disconnected';
  });

  return {
    socket,
    status,
    target,
    connect(): boolean {
      if (socket.connected || socket.active) {
        return false;
      }
      status.value = 'connecting';
      socket.connect();
      return true;
    },
    disconnect(): void {
      if (socket.connected || socket.active) {
        socket.disconnect();
      }
    },
  };
}
