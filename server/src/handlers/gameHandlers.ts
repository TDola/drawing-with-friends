// Socket.IO handler layer for the game (R18–R31).
//
// Thin by design: validates hostile wire input, delegates to the GameEngines
// registry (T28) which drives the pure TurnMachine (T27). Handlers never throw
// on bad input — malformed payloads are rejected with a denial ack.
//
// Semantics:
// - `game:start` is host-gated (R18): non-hosts get a `not-host` ack.
// - `guess:submit` is ack-based (R26): correct → private `guess:accepted` +
//   `ok` ack; wrong → public `guess:made` + `wrong` ack; else denial ack.
import type { Server as IoServer, Socket } from 'socket.io';
import type {
  ClientToServerEvents,
  GameStartResult,
  GuessSubmitResult,
  ServerToClientEvents,
} from '../../../shared/src/protocol.ts';
import type { RoomStore } from '../rooms/roomStore.ts';
import type { GameEngines } from '../game/engine.ts';

type Io = IoServer<ClientToServerEvents, ServerToClientEvents>;
type GameSocket = Socket<ClientToServerEvents, ServerToClientEvents>;

/** Register the game handlers on `io`. */
export function registerGameHandlers(io: Io, rooms: RoomStore, games: GameEngines): void {
  io.on('connection', (socket: GameSocket) => {
    // ------------------------------------------------------------ game:start
    socket.on('game:start', (payload: unknown, ack?: (result: GameStartResult) => void) => {
      const safeAck: (result: GameStartResult) => void =
        typeof ack === 'function' ? ack : () => {};
      const room = rooms.roomOfSocket(socket.id);
      if (room === undefined) {
        return safeAck({ ok: false, reason: 'not-host' });
      }
      safeAck(games.startGame(room.code, socket.id, payload));
    });

    // ---------------------------------------------------------- guess:submit
    socket.on('guess:submit', (payload: unknown, ack?: (result: GuessSubmitResult) => void) => {
      const safeAck: (result: GuessSubmitResult) => void =
        typeof ack === 'function' ? ack : () => {};
      const room = rooms.roomOfSocket(socket.id);
      if (room === undefined) {
        return safeAck({ ok: false, reason: 'not-in-turn' });
      }
      const word =
        typeof payload === 'object' && payload !== null && !Array.isArray(payload)
          ? (payload as Record<string, unknown>)['word']
          : undefined;
      safeAck(games.guess(room.code, socket.id, word));
    });
  });
}
