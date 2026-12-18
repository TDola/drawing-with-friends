# PLAN — drawing-with-friends (normative spec)

Audience: AI agents. This is the WHAT. Task order and slicing: `docs/tasks.md`. Working rules: root `AGENTS.md` + folder `AGENTS.md`. Requirement IDs (R/C) are stable and are referenced by tasks. MUST = hard requirement.

## 1. Invariants (apply to every feature)

1. Single authoritative server. All state (rooms, board, game) lives server-side, in memory behind a small interface.
2. All client traffic is Socket.IO over WebSocket. No P2P, no REST for game state.
3. No client clocks: timers, word reveal, scores, turn ends are computed on the server.
4. Every client renders the identical shared state (primitive list, room state, game state). Any divergence is a bug.
5. All client input is hostile: validate every payload (type/size/range) server-side; never throw to the socket on bad input.
6. Runtime deps frozen: server `express`+`socket.io`; client `vue`+`socket.io-client`. No new runtime packages.
7. Server = native TS: local imports with `.ts`, erasable syntax only, `import type`.
8. No `any`, no `@ts-ignore`.
9. Protocol-first: new events land in `shared/src/protocol.ts` before server/client code.
10. Vue rule: ALL logic in `.ts` (composables/stores/lib), `.vue` files thin. `.vue` (DOM) is exempt from unit tests; the `.ts` behind it is not.
11. Every task: unit tests, ≥80% coverage on files it adds (see `tasks.md` T01), `npm run check` green.

## 2. Topology & identity

- R1: Server MUST run on any machine and serve the built client at `/` when `SERVE_CLIENT=1`. Dev mode: Vite proxies (no static serving).
- R2: Two client modes. **Served** (same-origin): no URL prompt, connect `io()`. **Standalone** (any other origin): require host URL, validate as URL, persist in `localStorage`, connect `io(hostUrl)`. One `useSocket` composable hides the difference.
- R3: Rooms: code = 4–6 chars from unambiguous alphabet (no `0/O/1/I`); multiple rooms per server; **no seat cap** (a room must comfortably hold 30+ players and accept joins mid-game); one seat per socket; name 3–24 chars.
- R4: Host = creator. The player who CREATES a room is its host, automatically. There is NO shared secret: any player may start a room (unlimited rooms per server, R3) and become its host. No host key, no `host:claim` event, no `HOST_KEY` env var.
- R5: Host continuity: one host at a time. When the host leaves or disconnects, the seat passes to the OLDEST remaining member (join order); room empty → room closes (R3). `room:state` exposes `isHost` per player — that is the only host signal. Host-gated actions (board clear R17, `game:start` R18) check `isHost` server-side.
- R6: Avatar: optional at join, changeable in lobby. Client downscales to 64×64 data URL (png/jpeg/webp). Server validates mime + ≤16 KB, else reject (keep seat, no avatar). In-memory only. Never logged. Initials fallback for display.
- R7: Reconnect: same code+name from `localStorage` re-joins; join always returns a full authoritative snapshot; room gone → back to lobby.
- R8: Events (Phase 1): `room:join`(code,name,avatar?) → ack{state} | `room:join:denied`; `avatar:set` → `avatar:updated`; broadcasts `player:joined`, `player:left`, and `room:state` whenever membership or the host seat changes (host handover is visible via `isHost` in the snapshot — no dedicated claim events).

## 3. Board (shared drawing)

- R9: Primitives: `Stroke { id, points:[n,n][] (0..1), color, width, tool: 'pen'|'eraser' }` and `FillOp { id, seedPoint:[n,n], color }`. Per-room ordered list. IDs server-assigned.
- R10: Live streaming events: `stroke:begin`, `stroke:point` (batched), `stroke:end`, `fill:apply`, `board:cleared`.
- R11: Caps: ≤500 primitives per room, ≤1000 points per stroke. Overflow → drop oldest + notify room (document which).
- R12: Join snapshot MUST include the full primitive list (late joiner sees the board).
- R13: Fill = flood fill stored as `FillOp` (seed+color), NOT pixels. Each client renders the shared list then floods from the denormalized seed. Same list ⇒ same region; anti-alias edge mismatches accepted (record decision in `docs/decisions/`).
- R14: Eraser = stroke primitive rendered with `destination-out`.
- R15: Tools: pen, fill, eraser + 3 brush sizes. Tool/size/colour are local UI state only.
- R16: Colours: exactly 12 fixed swatches, one-click, no colour-picker control, no picker library. Defined in one module; test asserts 12 distinct valid hex values.
- R17: Clear board is host-gated (host seat).

## 4. Game

- R18: `game:start` (host-gated) carries: raw words string, `rounds` (int 1–10, default 3), `roundTime` (int seconds 10–300, default 60). Reject out-of-range with a clear error.
- R19: Word parse: split on commas/newlines, trim, drop empties, case-insensitive dedupe, keep 2–30 chars, cap 50, min 1; report per-entry rejections.
- R20: Sufficiency: full game needs `rounds × players` unique words. Server checks at start, client checks live in the start form; BOTH warn the host with the exact shortfall. Host may still start → words then cycle (record decision).
- R21: Deal: words random, never repeated until exhausted (then cycle). Drawer order = join order, fixed per round. 1 round = every player draws once. Total turns = `rounds × players`.
- R22: Reveal: drawer sees full word. Guessers see the word at top of screen as an underscore skeleton (one `_` per letter from the very start, so the length is known), with letters filling in at RANDOM positions one at a time, cadence = `roundTime / word.length`, server-ticked (`word:revealed(count, mask)` — the mask carries revealed letters + `_` holes). Reveal state included in join snapshots.
- R23: Guess rules: non-drawer only; 2–30 chars; case- AND diacritics-insensitive compare; solved players rejected.
- R24: Scoring: `points = Math.round(remainingMs / 10)` (= 100 × seconds, hundredths precision). `remainingMs` captured server-side at packet processing. Floor at 0. Ties (same ms) → equal points, fine.
- R25: Turn ends when ALL non-drawers solved OR clock hits zero. Exactly one end per turn. The server HOLDS the ended turn for a moment (`turnEndHoldMs`, default 3 s) before starting the next one, so the turn-end overlay can sit and announce the next drawer; every turn start also wipes the board (fresh canvas per turn).
- R26: Feed: ONLY wrong guesses broadcast (`guess:made`), cap last 20, in join snapshots. Correct guesses are PRIVATE: `guess:accepted` to that socket (points, solved).
- R27: Events: `turn:started`(turnOrder, currentDrawer, turnNumber, totalTurns, mask), `word:revealed(count, mask)`, `guess:made`, `guess:accepted`, `turn:ended`(word, solvers, points, nextDrawer), `game:ended`(final scoreboard).
- R28: Scores: per-player cumulative across turns, included in `turn:ended`/`game:ended` and snapshots; displayed next to each avatar in the side list.
- R29: Mid-turn join = spectator; wait at next turn boundary (document exact behavior).
- R30: The word list is never broadcast whole; only the current word (drawer) / the underscore mask with randomly revealed letters (guessers) leave the server.
- R31: Timer: MUST be shown large and always visible during a turn, counting down in real time. Server ticks `turn:timeleft(remainingSec)` every second (authoritative; client may interpolate between ticks for smoothness; `turn:ended` is the authoritative stop). During the **last 5 seconds** the guess box MUST flash with a red border (toggle every second, driven by remaining time — pure helper `isUrgent(remainingSec)` → `remainingSec <= 5 && remainingSec > 0`).

## 5. Client screens

- C1: Home: mode detect (R2); create room (name + optional avatar paste/file) → server returns the room code to share, creator is host; or join (code + name + optional avatar).
- C2: Lobby: room code (prominent — it IS the sharing mechanism), live player list (avatar+name, initials fallback), host banner "You are the host ✦".
- C3: Start (host only): optional game name, words textarea with live parse feedback ("N words found" / rejected entries), rounds input (1–10), roundTime input (10–300), live sufficiency warning (R20) with explicit "start anyway"; non-hosts see "waiting for host".
- C4: Game drawer view: full word banner, countdown, canvas, tools.
- C5: Game guesser view: underscore skeleton top (one `_` per letter from turn start; letters fill in at random positions, R22), **large real-time countdown (R31)**, guess box (Enter submits, stays focused, rapid wrong guesses OK; on correct → lock + local "got it! +N" banner; **red border flashing in the last 5 s, R31**), canvas, wrong-guess feed (avatar+name+guess, dimmed), side list (avatar+name+live score, current drawer marked, solved ✓).
- C6: Turn-end overlay (word, who solved, points, next player) → next turn (the overlay sits for the server's turn-end hold, R25). Game-over scoreboard + host "play again" (back to C3, previous settings pre-filled).
- C7: Toolbar: pen/fill/eraser + 3 sizes + 12-swatch palette (R15/R16).
- C8: All user/peer text rendered as plain text. `v-html` forbidden.

## 6. Non-goals (do not build unless asked)

Accounts, persistence, replay, file uploads to server, emojis/stickers, sound, i18n, cloud hosting, kick player, P2P, mobile-specific input beyond pointer events.

## 7. Definition of done (per task, see `docs/tasks.md`)

`npm run check` green · ≥80% coverage on new/changed files · protocol-first · pure logic in `.ts` with tests · `.env.example`/README updated when config/behavior changes · decisions recorded in `docs/decisions/`.
