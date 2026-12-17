// T13 (C2, R4/R5/R6/R7): one authoritative room state for the app.
//
// The join ack carries a full snapshot (R7); afterwards the lobby must
// stay live from the R8 broadcast events:
//   - `room:state`    → full snapshot (authoritative, e.g. after host handover)
//   - `player:joined` → add seat (dedup by socket id)
//   - `player:left`   → remove seat
//   - `avatar:updated`→ replace seat's avatar
//
// `applyLobbyEvent` is a pure, defensive reducer (unknown events and
// malformed payloads never throw and never corrupt the state); the
// reactive wrapper `useRoomState` owns attach/detach of the socket
// listeners so the thin .vue screens only render.

import { shallowRef, type Ref } from 'vue';
import type { Player, RoomState } from '../../../shared/src/protocol.ts';
import { isPlayer } from '../lib/playerList.ts';
import type { GameSocket } from './useSocket.ts';

/** Shape guard for a full room snapshot (defensive). */
export function isRoomState(state: unknown): state is RoomState {
  if (typeof state !== 'object' || state === null) return false;
  const q = state as Record<string, unknown>;
  return (
    typeof q.code === 'string' &&
    Array.isArray(q.players) &&
    q.players.every(isPlayer) &&
    Array.isArray(q.board) // R12: the snapshot always carries the board list
  );
}

/** Seats in join order (stable: `joinedAt`, then socket id). */
function byJoinOrder(players: Player[]): Player[] {
  return [...players].sort(
    (a, b) =>
      a.joinedAt - b.joinedAt ||
      (a.socketId < b.socketId ? -1 : a.socketId > b.socketId ? 1 : 0),
  );
}

/**
 * Apply one lobby broadcast event to the current room state (pure).
 *
 * Guarantees:
 * - never throws on any `payload` shape (malformed → state unchanged);
 * - unknown events → state unchanged;
 * - `room:state` replaces the state wholesale (authoritative, R7);
 * - `player:joined` dedups by socket id and restores join order;
 * - `player:left` / `avatar:updated` for unknown seats are no-ops.
 */
export function applyLobbyEvent(
  state: RoomState | null,
  event: string,
  payload: unknown,
): RoomState | null {
  switch (event) {
    case 'room:state':
      return isRoomState(payload) ? payload : state;
    case 'player:joined': {
      if (state === null || !isPlayer(payload)) return state;
      if (state.players.some((p) => p.socketId === payload.socketId)) return state;
      return { ...state, players: byJoinOrder([...state.players, payload]) };
    }
    case 'player:left': {
      if (state === null || typeof payload !== 'string') return state;
      if (!state.players.some((p) => p.socketId === payload)) return state;
      return { ...state, players: state.players.filter((p) => p.socketId !== payload) };
    }
    case 'avatar:updated': {
      if (state === null || !isPlayer(payload)) return state;
      if (!state.players.some((p) => p.socketId === payload.socketId)) return state;
      return {
        ...state,
        players: state.players.map((p) =>
          p.socketId === payload.socketId ? payload : p,
        ),
      };
    }
    default:
      return state;
  }
}

/** Reactive room state for the app session. */
export interface UseRoomState {
  /** Current snapshot, or `null` before joining / after leaving. */
  readonly state: Ref<RoomState | null>;
  /** Adopt a full snapshot (e.g. the join ack, R7). */
  set(snapshot: RoomState): void;
  /** Subscribe to lobby events on the socket (idempotent: re-attach detaches first). */
  attach(socket: GameSocket): void;
  /** Remove all lobby-event listeners added by {@link attach}. */
  detach(): void;
  /** Forget the snapshot (room left). */
  clear(): void;
}

/**
 * Own the app's single room state (T13). `initial` may be the join-ack
 * snapshot or `null` for a fresh session.
 *
 * `shallowRef` is deliberate: every update replaces the WHOLE snapshot
 * (immutable reducer semantics), so deep reactivity is wasted work — and
 * same-reference no-ops stay observable (no pointless re-render).
 */
export function useRoomState(initial: RoomState | null = null): UseRoomState {
  const state = shallowRef<RoomState | null>(initial);
  const cleanups: Array<() => void> = [];

  function detach(): void {
    while (cleanups.length > 0) {
      cleanups.pop()?.();
    }
  }

  function apply(event: string, payload: unknown): void {
    state.value = applyLobbyEvent(state.value, event, payload);
  }

  function attach(socket: GameSocket): void {
    detach();
    const onState = (payload: RoomState) => apply('room:state', payload);
    socket.on('room:state', onState);
    cleanups.push(() => socket.off('room:state', onState));

    const onJoined = (player: Player) => apply('player:joined', player);
    socket.on('player:joined', onJoined);
    cleanups.push(() => socket.off('player:joined', onJoined));

    const onLeft = (socketId: string) => apply('player:left', socketId);
    socket.on('player:left', onLeft);
    cleanups.push(() => socket.off('player:left', onLeft));

    const onAvatar = (player: Player) => apply('avatar:updated', player);
    socket.on('avatar:updated', onAvatar);
    cleanups.push(() => socket.off('avatar:updated', onAvatar));
  }

  return {
    state,
    set(snapshot: RoomState): void {
      state.value = snapshot;
    },
    attach,
    detach,
    clear(): void {
      state.value = null;
    },
  };
}
