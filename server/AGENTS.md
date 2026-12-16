# AGENTS.md — server/

Node backend using **native TypeScript** (Node type stripping, no compile step) with Express 5 and Socket.IO 4.

## Native TypeScript rules (Node strips types; it does not transform code)
- Run with `node src/index.ts`. `npm run dev` uses `node --watch`.
- **Imports of local files must include the `.ts` extension**: `import { x } from './x.ts'`.
- **Erasable syntax only** (enforced by `erasableSyntaxOnly`): NO `enum`, NO `namespace`, NO constructor parameter properties (`constructor(private x: T)`), NO `import x = require()`. Use `as const` objects / union types instead of enums; declare fields explicitly in classes.
- **Type-only imports must use `import type`** (or `import { type X }`) — enforced by `verbatimModuleSyntax` and ESLint.
- ES modules only (`"type": "module"`). No `require`, no `__dirname` (use `import.meta.dirname`).
- Type-check with `npm run typecheck` (tsc, `noEmit`). Node itself does not type-check.
- Node does not strip types inside `node_modules` — never import TS from installed packages.

## Structure
```
src/index.ts   process entry: reads env, calls createApp(), listen(). Keep tiny.
src/app.ts     createApp(): builds Express + http + Socket.IO. No listen() here (testability).
test/          Jest tests (`*.test.ts`)
```
Add game logic as pure modules under `src/` (e.g. `src/rooms/`, `src/game/`) with Socket.IO handlers as a thin layer that validates input and delegates to them. Pure logic is easy to unit test; handlers get integration tests with `socket.io-client` (a devDependency-free alternative: test the pure logic directly).

## Conventions
- Typed sockets: use `ClientToServerEvents` / `ServerToClientEvents` from `../../shared/src/protocol.ts`. Add new events there first.
- Config via `process.env`, with safe defaults; document in `/.env.example`.
- CORS origin comes from `CLIENT_ORIGIN`; never use `*`.
- Validate and size-limit every incoming payload (strokes, names, room codes). Reject and ignore malformed input; never throw from a socket handler on bad input.
- Log with `console` sparingly; never log user-supplied content verbatim or personal data.
- Keep server state in memory behind a small interface so a store can be swapped later.

## Tests
- `npm test` from repo root. Jest + ts-jest in ESM mode. Import `describe/it/expect` from `@jest/globals`.
- Listen on port `0` in tests; always close servers/sockets in `afterAll`.

## Starting/stopping the server
- The port may already be taken by a server left behind by a previous (crashed) agent — **you have permission to kill it** before starting your own. Check for a listener on the port first and kill the stale process rather than failing.
- **Never leave a running server behind.** Any server you start must be killed before the session ends: track its PID, kill it, and verify the port is free. No orphaned `node` processes or `--watch` watchers.
- In tests, always close servers/sockets in `afterAll` so `npm test` doesn't hang with orphaned child processes.
