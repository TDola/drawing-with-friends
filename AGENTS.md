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
| Coverage | `npm run coverage` — ≥80% on new/changed files (threshold set up in task T01) |
| Everything | `npm run check` — **must pass before you say work is done** |

## Shell gotchas (Windows / Git Bash)
- **Never use `>nul` or `2>nul` to discard output.** Git Bash does NOT treat `nul` as a Windows device name — it creates a literal junk file called `nul` in the repo (which is then hard to delete: `rm //./nul`). Use `/dev/null` (`2>/dev/null`) or `>/dev/null` instead.
- Similarly avoid `CON`, `PRN`, `AUX`, `COM1-9`, `LPT1-9` as redirect targets in bash; if one accidentally appears as a file, remove it with `rm //./<name>` (the `//./` prefix bypasses MS reserved-name handling).

## Running servers — process hygiene
- **Kill servers before starting**: a port may already be held by a server left running by a previous (possibly crashed) agent. If so, you have permission to kill that process. Never assume a crashed agent cleaned up after itself.
- **Clean up after yourself**: any server process you start (dev server, manual `node src/index.ts`, background test servers) must be killed before you finish. Confirm the process is actually dead and the port is free; don't leave orphaned `node` watchers or hung sockets behind.
- Track PIDs you start; verify termination (e.g. `taskkill /PID <pid>` on Windows, or check the port is released) rather than assuming it.

## Planning docs (read before implementing)

- `docs/plan.md` — the normative spec (AI-optimized; requirement IDs R-xx / C-xx). This is the source of truth for WHAT to build.
- `docs/tasks.md` — small, ordered, agent-sized tasks. Each task cites the plan requirement IDs it implements.
- Workflow: pick the next unchecked task in `docs/tasks.md` → read root + folder `AGENTS.md` and the cited plan sections → implement → unit tests with ≥80% coverage on files you add/change (verify with `npm run coverage`) → `npm run check` → tick the task box.
- `docs/decisions/` — decision records (the *why*). Add one when a task says so.

## graphify

- Before broad file searching, check `graphify-out/GRAPH_REPORT.md` and use it to navigate if present.
- **After any code change**: if `graphify-out/` exists, check freshness (`graphify-out/needs_update`) and run `graphify update .` if stale.

## Hard rules
1. **Runtime dependencies are limited to**: `express`, `socket.io` (server); `vue`, `socket.io-client` (client). Do NOT add any other runtime package (no lodash, uuid, zod, pinia, vue-router, axios, helmet, cors, etc.). Use Node/browser built-ins (`node:crypto` `randomUUID`, `fetch`, etc.). If you believe a new package is required, stop and ask the user.
2. **No build step on the server.** Node runs `.ts` directly via type stripping (see `server/AGENTS.md`). Never add ts-node, tsx, babel, or a compile step for server code.
3. **TypeScript strict everywhere.** No `any`, no `@ts-ignore` (use `@ts-expect-error` with a reason only if unavoidable).
4. **Every change gets a test** (Jest, `npm test`). Tests use synthetic data only.
5. **Treat all client input as hostile.** Validate every Socket.IO payload on the server (type, size, range) before using it. Never trust client-sent identity, room membership, or turn order.
6. **No secrets in code or git.** Config comes from env vars; document new ones in `.env.example`.
7. Don't edit `package.json` versions by hand or run `npm audit fix --force`; ask first.
8. Keep changes small and in the folder you own. Don't refactor unrelated files.
9. One task from `docs/tasks.md` per work session unless told otherwise; don't skip ahead in the task list.
10. **Process hygiene**: if a server is already running (e.g. left by a crashed agent) you may kill it, but any server/process you start yourself must be killed and cleaned up before you finish (see “Running servers — process hygiene”).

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
