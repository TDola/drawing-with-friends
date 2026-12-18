import { createServer, type Server as HttpServer } from 'node:http';
import express from 'express';
import { Server as SocketServer } from 'socket.io';
import type { ClientToServerEvents, ServerToClientEvents } from '../../shared/src/protocol.ts';
import { BoardStore } from './board/boardStore.ts';
import { GameEngines, type GameEnginesOptions } from './game/engine.ts';
import { registerBoardHandlers } from './handlers/boardHandlers.ts';
import { registerGameHandlers } from './handlers/gameHandlers.ts';
import { registerRoomHandlers } from './handlers/roomHandlers.ts';
import { RoomStore } from './rooms/roomStore.ts';

export interface AppOptions {
  clientOrigin: string;
  /** When set (R1, `SERVE_CLIENT=1`), the built client is served from this dir at `/`. */
  clientDistDir?: string;
  /** Inject the game clock / tick interval (tests; defaults: Date.now, 1000 ms). */
  gameOptions?: GameEnginesOptions;
}

export interface App {
  http: HttpServer;
  io: SocketServer<ClientToServerEvents, ServerToClientEvents>;
  store: RoomStore;
  board: BoardStore;
  engines: GameEngines;
}

/** Builds (but does not start) the HTTP + Socket.IO server. Keeps listen() out for testability. */
export function createApp(options: AppOptions): App {
  const app = express();
  app.disable('x-powered-by');
  if (options.clientDistDir !== undefined) {
    app.use(express.static(options.clientDistDir));
  }
  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  const http = createServer(app);
  const io = new SocketServer<ClientToServerEvents, ServerToClientEvents>(http, {
    cors: { origin: options.clientOrigin.split(',') },
  });
  const store = new RoomStore();
  const board = new BoardStore();
  // Every turn start wipes the canvas: clear the room's board and tell the
  // room (the existing `board:cleared` broadcast; the client pipeline
  // re-renders the now-empty board list).
  const onTurnStarted = (code: string): void => {
    board.clear(code);
    io.to(code).emit('board:cleared');
  };
  const engines = new GameEngines(io, store, { ...options.gameOptions, onTurnStarted });
  registerBoardHandlers(io, store, board);
  registerRoomHandlers(io, store, board, engines);
  registerGameHandlers(io, store, engines);
  return { http, io, store, board, engines };
}
