# AGENTS.md — Drawing With Friends (root)

Multiplayer drawing game. npm workspaces monorepo: `server/` (Node, native TypeScript, Express + Socket.IO), `client/` (Vue 3 + Vite + TypeScript), `shared/` (type-only Socket.IO contract).
Read this file first, then the `AGENTS.md` in the folder you are working in. Nested files override this one.

## Commands (run from repo root)
| Task | Command |
|---|---|
| Install | `npm install` |
| Dev (server + client) | `npm run dev` |
| Lint | `npm run lint` (`lint:fix` to autofix) |
| Typecheck | `npm run typecheck` |
| Tests | `npm test` |
| Everything | `npm run check` — **must pass before you say work is done** |

## Hard rules
1. **Runtime dependencies are limited to**: `express`, `socket.io` (server); `vue`, `socket.io-client` (client). Do NOT add any other runtime package (no lodash, uuid, zod, pinia, vue-router, axios, helmet, cors, etc.). Use Node/browser built-ins (`node:crypto` `randomUUID`, `fetch`, etc.). If you believe a new package is required, stop and ask the user.
2. **No build step on the server.** Node runs `.ts` directly via type stripping (see `server/AGENTS.md`). Never add ts-node, tsx, babel, or a compile step for server code.
3. **TypeScript strict everywhere.** No `any`, no `@ts-ignore` (use `@ts-expect-error` with a reason only if unavoidable).
4. **Every change gets a test** (Jest, `npm test`). Tests use synthetic data only.
5. **Treat all client input as hostile.** Validate every Socket.IO payload on the server (type, size, range) before using it. Never trust client-sent identity, room membership, or turn order.
6. **No secrets in code or git.** Config comes from env vars; document new ones in `.env.example`.
7. Don't edit `package.json` versions by hand or run `npm audit fix --force`; ask first.
8. Keep changes small and in the folder you own. Don't refactor unrelated files.

## Layout
```
server/   Node backend            -> server/AGENTS.md
client/   Vue 3 frontend          -> client/AGENTS.md
shared/   Socket.IO event types   -> shared/AGENTS.md
docs/     Design notes            -> docs/AGENTS.md
```

## Version notes (for humans and agents)
- TypeScript is pinned to **6.0.x** on purpose: `typescript-eslint` and `ts-jest` do not yet support TS 7. Don't bump it until both do.
- `@vue/vue3-jest` only supports Jest 29, so Vue SFC (`.vue`) component tests are NOT set up. Test logic in plain `.ts` modules (composables, stores, helpers) and keep `.vue` files thin.
- Required Node: 26 (`.nvmrc`, `engines`). Anything using only Node 24+ features also works on older dev machines.
