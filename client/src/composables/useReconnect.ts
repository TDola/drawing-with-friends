// T35 — Reconnect (C, R4, R5, R7).
//
// R7: on a dropped connection the client re-joins with the SAME code+name it
// read from `localStorage` (there is NO host key / secret — R4). The join ack
// always carries a full authoritative snapshot (R7), so the client simply
// re-syncs from it; the host seat is re-derived from `isHost` in that
// snapshot (R5) — there is no client-side host logic. If the room is gone
// (`room-not-found`) the client goes back to the home/lobby flow.
//
// The pure state machine (`reduceReconnect`) and the decision helper are
// unit-tested with a fake socket (the established client test pattern — live
// servers live in the server project, where R7 re-join idempotency is already
// covered). `useReconnect` is a thin reactive wrapper that drives the machine
// from socket `disconnect`/`connect` events and performs the re-join.

import { shallowRef, type Ref } from 'vue';
import type { RoomState } from '../../../shared/src/protocol.ts';
import type { GameSocket } from './useSocket.ts';

/** The reconnect lifecycle phases (R7). */
export type ReconnectPhase =
  | 'steady' // connected & in the room (or not in a room) — nothing to do
  | 'reconnecting' // in a room, connection lost — (re)connecting / awaiting re-join
  | 'rejoined' // re-join ok → the session is re-synced; resume the room
  | 'room-gone' // room not found → back to the home/lobby flow
  | 'denied' // re-join denied for another reason → home/lobby flow
  | 'aborted'; // the user gave up / left the room

export interface ReconnectState {
  phase: ReconnectPhase;
  /** How many re-connection attempts have been made (diagnostics/limits). */
  attempts: number;
}

/** Events that drive the machine (all defensive; unknown → no-op). */
export type ReconnectEvent =
  | { type: 'socket-lost'; inRoom: boolean }
  | { type: 'socket-restored' }
  | { type: 'rejoin-ok' }
  | { type: 'rejoin-room-gone' }
  | { type: 'rejoin-denied' }
  | { type: 'abort' }
  | { type: 'reset' };

export function createReconnectState(): ReconnectState {
  return { phase: 'steady', attempts: 0 };
}

/**
 * Pure reconnect state machine. Guarantees:
 * - never throws for any event shape;
 * - re-join results only apply while `reconnecting` (stale events are no-ops);
 * - a `socket-lost` outside a room is a no-op (nothing to reconnect to);
 * - every applied event returns a NEW object (immutable).
 */
export function reduceReconnect(state: ReconnectState, event: ReconnectEvent): ReconnectState {
  switch (event.type) {
    case 'socket-lost':
      if (state.phase !== 'steady' || !event.inRoom) return state;
      return { phase: 'reconnecting', attempts: state.attempts + 1 };

    case 'socket-restored':
      // The wire is back; the wrapper now attempts the re-join. Only advance
      // if we were actually trying to come back.
      if (state.phase !== 'reconnecting') return state;
      return { ...state, attempts: state.attempts + 1 };

    case 'rejoin-ok':
      if (state.phase !== 'reconnecting') return state;
      return { phase: 'rejoined', attempts: state.attempts };

    case 'rejoin-room-gone':
      if (state.phase !== 'reconnecting') return state;
      return { phase: 'room-gone', attempts: state.attempts };

    case 'rejoin-denied':
      if (state.phase !== 'reconnecting') return state;
      return { phase: 'denied', attempts: state.attempts };

    case 'abort':
      if (state.phase === 'aborted' || state.phase === 'steady') return state;
      return { phase: 'aborted', attempts: state.attempts };

    case 'reset':
      return createReconnectState();

    default:
      return state;
  }
}

/** The stored code+name used to re-join (R7). */
export interface StoredJoin {
  code: string;
  name: string;
}

/** A usable re-join needs a non-empty code AND a non-empty name (R7). */
export function storedJoinIsUsable(stored: StoredJoin | null | undefined): stored is StoredJoin {
  return (
    stored !== null &&
    stored !== undefined &&
    typeof stored.code === 'string' &&
    stored.code.trim() !== '' &&
    typeof stored.name === 'string' &&
    stored.name.trim() !== ''
  );
}

/**
 * Map a `room:join` re-join ack to the machine event + what the UI should do
 * (R7: ok → resume; room-not-found → home; anything else → home). Pure.
 */
export function classifyRejoin(ack: unknown): {
  event: ReconnectEvent;
  action: 'resume' | 'home';
} {
  if (
    typeof ack === 'object' &&
    ack !== null &&
    (ack as { ok?: unknown }).ok === true
  ) {
    return { event: { type: 'rejoin-ok' }, action: 'resume' };
  }
  const reason =
    typeof ack === 'object' && ack !== null ? (ack as { reason?: unknown }).reason : undefined;
  if (reason === 'room-not-found') {
    return { event: { type: 'rejoin-room-gone' }, action: 'home' };
  }
  return { event: { type: 'rejoin-denied' }, action: 'home' };
}

// ---------------------------------------------------------------------------
// Reactive wrapper
// ---------------------------------------------------------------------------

export interface UseReconnectDeps {
  /** The session socket (already connected at arm time). */
  socket: GameSocket;
  /** True when the client is currently inside a room (so a drop matters). */
  inRoom: () => boolean;
  /** The stored code+name to re-join with (R7), or null when absent. */
  stored: () => StoredJoin | null;
  /** Re-join succeeded: re-sync the session from the authoritative snapshot. */
  onRejoined: (socket: GameSocket, state: RoomState) => void;
  /** Room gone (or re-join failed): return to the home/lobby flow. */
  onHome: () => void;
  /** Injectable scheduler (tests drive retries deterministically). */
  schedule?: (fn: () => void, ms: number) => unknown;
  cancel?: (id: unknown) => void;
  /** Delay between re-connection attempts (ms). */
  retryDelayMs?: number;
}

export interface UseReconnect {
  readonly state: Ref<ReconnectState>;
  /** Subscribe to socket disconnect/connect and arm the retry loop. */
  start(): void;
  /** Stop listening and cancel any in-flight retries (room left / reset). */
  stop(): void;
  /** Current phase (convenience). */
  phase(): ReconnectPhase;
}

const DEFAULT_RETRY_DELAY_MS = 800;

/**
 * Arm re-join (R7) on a session socket. On `disconnect` (while in a room) it
 * repeatedly calls `socket.connect()`; on `connect` it re-joins with the
// stored code+name and routes the ack through `reduceReconnect` + callbacks.
 */
export function useReconnect(deps: UseReconnectDeps): UseReconnect {
  const schedule =
    deps.schedule ?? ((fn: () => void, ms: number): unknown => setTimeout(fn, ms));
  const cancel = deps.cancel ?? ((id: unknown): void => clearTimeout(id as ReturnType<typeof setTimeout>));
  const retryDelayMs = deps.retryDelayMs ?? DEFAULT_RETRY_DELAY_MS;

  const state = shallowRef<ReconnectState>(createReconnectState());
  let retryTimer: unknown = null;
  let running = false;

  function apply(event: ReconnectEvent): void {
    state.value = reduceReconnect(state.value, event);
  }

  function clearRetry(): void {
    if (retryTimer !== null) {
      cancel(retryTimer);
      retryTimer = null;
    }
  }

  function doRejoin(): void {
    clearRetry();
    const stored = deps.stored();
    if (!storedJoinIsUsable(stored)) {
      // Nothing to re-join with — treat as "can't come back".
      apply({ type: 'rejoin-denied' });
      deps.onHome();
      return;
    }
    void deps.socket
      .emitWithAck('room:join', { code: stored.code, name: stored.name })
      .then((ack: unknown) => {
        const { event, action } = classifyRejoin(ack);
        apply(event);
        if (action === 'resume') {
          // ok → full authoritative snapshot (R7); re-sync from it.
          const state = (ack as { ok?: unknown; state?: RoomState }).state;
          if (state !== null && state !== undefined) {
            deps.onRejoined(deps.socket, state);
          }
        } else {
          deps.onHome();
        }
      })
      .catch(() => {
        apply({ type: 'rejoin-denied' });
        deps.onHome();
      });
  }

  function onDisconnect(): void {
    if (!running) return;
    if (deps.inRoom()) {
      apply({ type: 'socket-lost', inRoom: true });
      scheduleNextAttempt();
    }
  }

  function onConnect(): void {
    if (!running) return;
    if (state.value.phase === 'reconnecting') {
      apply({ type: 'socket-restored' });
      doRejoin();
    }
  }

  function scheduleNextAttempt(): void {
    if (retryTimer !== null) return;
    retryTimer = schedule(() => {
      retryTimer = null;
      if (running && state.value.phase === 'reconnecting') {
        deps.socket.connect();
      }
    }, retryDelayMs);
  }

  return {
    state,
    phase: (): ReconnectPhase => state.value.phase,
    start(): void {
      if (running) return;
      running = true;
      deps.socket.on('disconnect', onDisconnect);
      deps.socket.on('connect', onConnect);
      // If the socket is ALREADY down when we arm, kick the loop now.
      if (!deps.socket.connected) {
        onDisconnect();
      }
    },
    stop(): void {
      running = false;
      clearRetry();
      deps.socket.off('disconnect', onDisconnect);
      deps.socket.off('connect', onConnect);
      apply({ type: 'reset' });
    },
  };
}
