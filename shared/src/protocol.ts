/**
 * Socket.IO event contract shared by server and client.
 * TYPE-ONLY: no runtime code, so both Node's type stripping and Vite can import it.
 * Import with `import type { ... } from '../../shared/src/protocol.ts'`.
 */

export interface ServerToClientEvents {
  // e.g. 'stroke:added': (stroke: Stroke) => void;
  'server:hello': (message: string) => void;
}

export interface ClientToServerEvents {
  // e.g. 'stroke:add': (stroke: Stroke) => void;
  'client:hello': (name: string) => void;
}
