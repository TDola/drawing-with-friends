import { createServer, type Server as HttpServer } from 'node:http';
import express from 'express';
import { Server as SocketServer } from 'socket.io';
import type { ClientToServerEvents, ServerToClientEvents } from '../../shared/src/protocol.ts';

export interface App {
  http: HttpServer;
  io: SocketServer<ClientToServerEvents, ServerToClientEvents>;
}

/** Builds (but does not start) the HTTP + Socket.IO server. Keeps listen() out for testability. */
export function createApp(options: { clientOrigin: string }): App {
  const app = express();
  app.disable('x-powered-by');
  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  const http = createServer(app);
  const io = new SocketServer<ClientToServerEvents, ServerToClientEvents>(http, {
    cors: { origin: options.clientOrigin.split(',') },
  });
  return { http, io };
}
