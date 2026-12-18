# Drawing With Friends

A multiplayer drawing game (sketch-and-guess) for the browser. One player draws, the others guess — points are awarded by how fast they guess. Works on a LAN with no account, no host key, and no build server beyond this repo.

- Backend: Node 26 native TypeScript, Express 5, Socket.IO 4
- Frontend: Vue 3, Vite, TypeScript
- Quality: Jest (ts-jest), ESLint (flat config), `tsc`/`vue-tsc`

## Quick start (development)

Requires **Node 26** (see `.nvmrc`). From the repo root:

```powershell
npm install
npm run dev      # server on :9090, Vite dev server on :5173
```

Open `http://localhost:5173` on each machine/browser tab you want to play with, create a room, and share the room code it shows you. The Vite dev server proxies `/socket.io` to the game server, so the client mode is *served* and no URL prompt appears.

### Play on your LAN

The server listens on all interfaces (Node's default — effectively a `0.0.0.0` bind), so anyone on the same network can join:

1. Find the host machine's LAN address, e.g. `ipconfig` (Windows) / `ip addr` (Linux) → `192.168.x.x`.
2. Point others at `http://<host-LAN-ip>:9090` — with `npm run serve` below, or have them run the dev client locally and use **standalone join** (see below).
3. Allow port **9090** through the host machine's firewall if prompted.

### Play on your LAN (production mode, one port)

```powershell
npm run build     # builds client/dist
npm run serve     # server serves the built client at / on :9090
```

Everyone opens `http://<host-LAN-ip>:9090` — the served page connects same-origin (`io()`), so there is no host-URL prompt.

## Two ways to join (R2)

- **Served** — the page is delivered by the game server (`npm run serve`) or the Vite dev proxy (`npm run dev`). The client connects same-origin automatically.
- **Standalone** — the client page lives somewhere the game server doesn't serve it from (e.g. you open the built `client/dist` via `file://`, or host the static client elsewhere). The join screen asks for the **host URL** (e.g. `http://192.168.1.5:9090`); it is validated and persisted in `localStorage`, so you only enter it once.

There is **no host key and no shared secret** (R4): whoever creates a room becomes its host, automatically. Any player can create any number of rooms.

## Playing

1. **Create a room** — enter a player name (3–24 chars), optionally paste/drop an avatar image, and click *Create room*. The server generates a short **room code** — share it with everyone.
2. **Join a room** — enter the room code and your name (and optional avatar). Everyone joining the same code lands in the same lobby.
3. The host clicks **Start** in the lobby, pastes the word list (comma- or newline-separated, 2–30 chars each, up to 50), picks the number of rounds and round time, and starts. If there aren't enough words for every player to draw every round, the game warns — you can still start, and words will repeat.
4. Drawers draw on the canvas; guessers type guesses (Enter to submit). Points scale with how quickly you guess. A scoreboard decides the winner.

Reconnecting is automatic: if the server drops, the client re-joins with the stored code + name and re-syncs the room state.

## Configuration

All configuration is via environment variables (there are none in code or git):

| Variable | Default | Meaning |
|---|---|---|
| `PORT` | `9090` | Port the server listens on (on all interfaces). |
| `CLIENT_ORIGIN` | `http://localhost:5173` | Allowed browser origin for Socket.IO CORS. Set to your client's origin if it is served from elsewhere; no wildcard in production. |
| `SERVE_CLIENT` | *(empty)* | `1` = the server serves the built client (`client/dist`) at `/` (see `npm run serve`). Leave empty in dev — the Vite proxy handles it. |

A ready-to-use `.env.example` is provided. In PowerShell/cmd, `npm run serve` sets sane defaults for all three (any env var you set beforehand wins); in Git Bash use e.g. `PORT=9191 npm run serve`.

## Playing over the internet — out of scope

The server is meant for LAN play. Exposing it to the internet would mean the host forwards a public port (plus TLS, rate limiting, etc.) — deliberately **out of scope** for this project.

## Development

```powershell
npm run lint        # ESLint
npm run typecheck   # tsc + vue-tsc
npm test            # Jest (unit + integration)
npm run coverage    # coverage gates: ≥80% on tracked files
npm run check       # everything above — must pass before calling work done
```

Layout: `server/` (backend), `client/` (frontend), `shared/` (type-only Socket.IO contract), `docs/` (design notes: `plan.md` is the normative spec, `tasks.md` the task list). See the per-folder `AGENTS.md` files for contributor/agent rules.
