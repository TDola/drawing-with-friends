# Tasks — drawing-with-friends

Work order for AI agents. `docs/plan.md` is the normative spec; each task lists the requirement IDs (R/C) it implements. Root + folder `AGENTS.md` always apply.

## Rules for EVERY task

1. Do ONE task at a time, in order. Pick the next unchecked task.
2. Read: root `AGENTS.md`, the folder `AGENTS.md` you touch, and the plan sections your refs point to.
3. All logic goes in `.ts` modules (server modules, client composables/stores/lib). `.vue` files stay thin — they are DOM, exempt from unit tests; the `.ts` behind them is not.
4. Tests: Jest, synthetic data, no network except localhost port 0. **≥80% coverage (lines/functions/branches) on every file the task adds or modifies** — verify with `npm run coverage` (added in T01).
5. `npm run check` MUST pass before the task is marked done.
6. No new runtime dependencies. No `any`. Protocol events added to `shared/src/protocol.ts` first.
7. **Graphify**: before broad file searching, check `graphify-out/GRAPH_REPORT.md` (read it first if present). After any code change, if `graphify-out/` exists, check freshness (`graphify-out/needs_update`) and run `graphify update .` if stale.
8. When done: tick the box below, keep it one-line accurate. Update `.env.example`/README if the task says so.

Legend: `S` = server, `C` = client, `SH` = shared protocol, `DOC` = docs.

---

## Setup

- [x] **T01 — Coverage gate.** `SH`-n/a. Add `coverage` script to root `package.json` (`jest --coverage`) and thresholds (80 lines/functions/branches) + `collectCoverageFrom` in `jest.config.mjs`, EXCLUDING `**/*.vue`, `node_modules`, `dist`. No feature code. Tests: existing suite passes under coverage. Done: `npm run coverage` green.

## Phase 1 — Identity & rooms

- [x] **T02 — Codes (S).** `server/src/util/codes.ts`: `generateCode(len)` (unambiguous alphabet, no `0/O/1/I`, `node:crypto`). Refs R3. Tests: alphabet/length, two codes differ. Done: `npm run check` green. (Spec tweak 2026-12-16: host key removed from plan — `compareSecret` deleted with it.)
- [x] **T03 — Room store (S).** `server/src/rooms/roomStore.ts`: pure `RoomStore` class (create/join/leave/presence/setAvatar, case-insensitive codes, NO seat cap (R3, 30+ players), one seat per socket, empty-room close, host = creator, host passes to oldest member on leave (R5)). Tests: happy paths + every reject case (bad code, taken code, bad name, cross-room dup socket, not-in-room; 30-seat join accepted). Done: `npm run check` green. (Tweaked 2026-12-16 for creator-as-host.)
- [x] **T04 — Avatar validation (S).** `server/src/rooms/avatar.ts`: `validateAvatar(dataUrl)` (data URL, png/jpeg/webp only, ≤16 KB → `{ok}` or `{ok:false, reason}`), `initialsFromName(name)`. Refs R6. Tests: each mime, oversized, non-data-URL, garbage, empty. Done: 97.8% stmts / 94.3% branches / 100% funcs on avatar.ts (strict `data:<mime>;base64,<b64>` contract, decoded-size check with a cheap length bound so hostile multi-MB strings are rejected without a Buffer; 23 tests).
- [x] **T05 — Host seat logic (S).** `server/src/rooms/hostSeat.ts`: pure `transferHost(room, leavingSocketId)` (oldest remaining member per R5; null when room empty), `isHost(room, socketId)` — no key, no secrets. Refs R4, R5. Tests: creator holds seat, handover on leave to oldest member, empty room → null, non-host leave is a no-op. Done: `npm run check` green. (Tweaked 2026-12-16: key-based `claimHost` replaced by creator-as-host.)
- [x] **T06 — Phase-1 protocol (SH).** Extend `shared/src/protocol.ts`: `Player`, `RoomState`, join/avatar event maps per R8. Refs R3–R8. No runtime code; typecheck is the test. Done: type-only `shared/src/protocol.ts` — `Player` (socketId/name/avatar/isHost/joinedAt), `RoomState` (code+players), `RoomJoinPayload` (code/name/avatar) + `RoomJoinResult` (ack{state} | reason), `AvatarSetPayload`; `ClientToServerEvents` (`room:join` ack, `avatar:set`) and `ServerToClientEvents` (`room:join:denied`, `room:state`, `player:joined/left`, `avatar:set:denied`, `avatar:updated`); `npm run check` + coverage green. (Tweaked 2026-12-16: host-key fields and `host:claim*` events removed.)
- [x] **T07 — Server wiring: rooms over sockets (S).** `server/src/handlers/roomHandlers.ts` (thin: validate name 3–24, code format, avatar via T04, delegate T3/T5, emit R8 events; v4-style per-socket listeners under `io.on('connection')`). `room:join` does create (`code: ''` → server-generated code, creator is host per R4) and join (unknown code → `room-not-found`; typo never makes a ghost room); idempotent re-join = fresh snapshot (R7). No seat cap (R3, 30+ players). Wire into `app.ts` (+ optional static `client/dist` when `SERVE_CLIENT=1`). Tests: socket.io-client integration on port 0 — create/join/presence, all denial reasons, host = creator, host handover on disconnect, 30-seat room, bad inputs never crash the server (incl. no-ack emits); close all sockets in `afterAll`. Done: `npm run check` + coverage green. (Tweaked 2026-12-16: `HOST_KEY` boot-time key, `host:claim` handler and `hostKeyClaimed` ack removed.)
- [ ] **T08 — Join config (C).** `client/src/composables/joinConfig.ts`: `detectMode(location)` (served vs standalone), `isValidHostUrl`, localStorage read/write (host URL, name, code — NO host key, see R4), all pure-ish fns testable in jsdom. Refs R2, R4. Tests: localhost/127.0.0.1/other hostnames, URL validation, persistence round-trip.
- [ ] **T09 — useSocket (C).** `client/src/composables/useSocket.ts`: build typed socket to served/standalone target (T08), expose `connect/disconnect/socket/status`. Refs R2. Tests: pure option-building fn covered; live-socket connect test against a port-0 test server.
- [ ] **T10 — App view state machine (C).** `client/src/composables/useAppView.ts`: `home → lobby → game → (start) → game`, allowed transitions, current view ref. Refs C1–C6. Tests: full transition matrix incl. illegal ones.
- [ ] **T11 — Join screens (C, DOM).** `client/src/components/JoinHome.vue` (create: name → shows generated room code; join: code + name; both with optional avatar paste/file, NO host-key field; mode from T08) + `AvatarPicker.vue` (paste + file browse; canvas call thin, logic in T12). Refs C1, R4, R6. Exempt from unit tests — keep logic out.
- [ ] **T12 — Avatar image budget (C).** `client/src/lib/avatarImage.ts`: pure `downscalePlan(w,h,target,maxBytes)` (contain-fit steps, quality ladder) + thin `imageToDataUrl(file, plan)` canvas wrapper. Refs R6. Tests: the plan fn (aspect fit, byte-budget steps, min size floor).
- [ ] **T13 — Lobby (C, DOM).** `client/src/components/Lobby.vue`: room code (prominent, easy to share), live player list (avatar/initials + name), host banner "You are the host ✦" (from `isHost` snapshot, no re-claim UI), start button (host only). List row formatting helpers in `client/src/lib/playerList.ts` (tested). Refs C2, R4, R5, R6.

## Phase 2 — Shared drawing

- [ ] **T14 — Board protocol (SH).** `shared/src/protocol.ts`: `Stroke`, `FillOp`, board events per R10. Refs R9–R17.
- [ ] **T15 — Board store (S).** `server/src/board/boardStore.ts`: per-room ordered `Stroke|FillOp` list; caps 500 primitives / 1000 points per stroke; overflow → drop oldest + `board:overflow` notify; `append/fill/clear/snapshot`. Refs R9, R11, R12. Tests: caps, overflow drop order, snapshot content, clear.
- [ ] **T16 — Board handlers (S).** `server/src/handlers/boardHandlers.ts`: validate every stroke/fill payload (types, ranges 0..1, color hex, tool union, batch size) — reject+ignore, never throw; broadcast R10 events; host-gate `board:clear`. Refs R10, R11, R17. Tests: 2 socket clients — live stroke both see, fill both see, malformed payloads rejected, clear non-host denied.
- [ ] **T17 — Canvas math (C).** `client/src/lib/canvasMath.ts`: `normalize/denormalize` point ↔ 0..1, `thinPoints(points, maxDist)` — pure. Refs R9. Tests: round-trip, degenerate sizes, thinning keeps endpoints.
- [ ] **T18 — Flood fill (C).** `client/src/lib/floodFill.ts`: pure `floodFill(pixels, w, h, seedX, seedY, fillColor, tolerance)` over `Uint8ClampedArray`, returns changed count/region. Refs R13. Plus `docs/decisions/0001-flood-fill-primitives.md` (why seed+color, not pixels; anti-alias caveat). Tests: solid box, tolerance band, multi-region, out-of-range seed → no-op, no leak between regions.
- [ ] **T19 — Palette (C).** `client/src/lib/palette.ts`: exactly 12 distinct valid hex swatches + `isValidSwatch`. Refs R16. Tests: count, uniqueness, format.
- [ ] **T20 — useCanvas (C).** `client/src/composables/useCanvas.ts`: pointer → normalized point batches → socket; remote event queue → render ops (incremental stroke, fill = re-render list + flood via T18); tool/size/colour local state (T19). Refs R10, R13, R15, R16. Tests: event→op pipeline with a fake socket, tool switching, batch flush.
- [ ] **T21 — Board UI (C, DOM).** `client/src/components/CanvasBoard.vue` + `Toolbar.vue` (pen/fill/eraser, 3 sizes, 12 swatches, host clear button). Refs C4/C5 canvas, C7. Exempt — keep logic in T20/T19.

## Phase 3 — Game

- [ ] **T22 — Game protocol (SH).** `shared/src/protocol.ts`: game config types, R27 events, `turn:timeleft`. Refs R18–R31.
- [ ] **T23 — Words (S).** `server/src/game/words.ts`: `parseWordList(raw)` (R19) + `checkWordSufficiency(wordCount, playerCount, rounds)` (R20) — pure. Refs R19, R20. Tests: commas, mixed delims, diacritics, dupes, >30 chars, cap 50, empty; sufficiency exact/short/ok.
- [ ] **T24 — Scoring & compare (S).** `server/src/game/scoring.ts`: `pointsFromRemainingMs(ms)` = `Math.round(ms/10)` floored at 0; `normalizeGuess(s)` (trim, lowercase, strip diacritics). Refs R23, R24. Tests: 34 ms gap → 3–4 pt difference, same ms → equal, 1 ms → 0, negative → 0, diacritic compare.
- [ ] **T25 — Reveal & clock (S).** `server/src/game/reveal.ts`: `lettersVisibleAt(elapsedMs, totalMs, len)`, tick interval fn, `timeleftTicks(totalMs)` — pure. Refs R22, R31. Tests: monotonic, starts 0 (or 1 — document), ends full, no double-emit at boundary, tick cadence math.
- [ ] **T26 — Word dealer (S).** `server/src/game/dealer.ts`: seeded shuffle, `nextWord()` no-repeat until exhausted then cycle, `remainingCount`. Refs R21. Tests: deterministic seed, no repeats, cycle after exhaustion, empty list guard.
- [ ] **T27 — Turn machine (S).** `server/src/game/turnMachine.ts`: pure state machine — `startTurn`, `applyGuess` (T23/T24 rules: non-drawer, solved lock, case/diacritic compare, private correct ack data), `endTurn` (ALL solved OR timeout, exactly once), `nextTurn` (join order × rounds), `gameOver` + scoreboard (T28 cumulative). Refs R18, R21, R23–R26, R28, R29. Tests: turn ends on last-solve and on timeout (not both), drawer rejected, solved player rejected, per-player scores, rounds×players total turns, mid-turn spectator flag.
- [ ] **T28 — Game engine wiring (S).** `server/src/game/engine.ts` + handlers: host-gated `game:start` (validate rounds 1–10, roundTime 10–300, words via T23; sufficiency warn in ack; start-anyway → dealer cycle per R20), server-clock timer (reveal ticks + `turn:timeleft` every 1 s + timeout), emit R27/R31 events, feed cap 20 (`guess:made` wrong-only), join snapshot mid-turn (reveal count, solved set, feed, scores, board). Refs R18, R22, R27, R29, R30, R31. Tests: socket.io-client integration — full 2-turn game with fake/short clock: reveal cadence, private correct ack vs public wrong feed, timeout end, scores exact, late joiner snapshot.
- [ ] **T29 — gameStore (C).** `client/src/stores/gameStore.ts`: pure `reduceGame(state, event)` for every R27/R31 event + reactive wrapper; scores/solved/feed/turn metadata. Refs R22, R26–R28, R31. Tests: reducer for each event type, snapshot restore, unknown-event safety.
- [ ] **T30 — Start form logic (C).** `client/src/lib/startConfig.ts`: validate words/rounds/roundTime, live parse feedback strings, sufficiency warning text, "start anyway" state — pure. Refs R18–R20. Tests: valid/invalid combos, warning text content, prefill after play-again.
- [ ] **T31 — Turn display helpers (C).** `client/src/lib/turnDisplay.ts`: `maskWord(word, revealedCount)` (letters + blank boxes), `formatClock(sec)` (mm:ss), `isUrgent(remainingSec)` (R31 last-5 flash rule). Refs R22, R31. Tests: mask at 0/mid/full, clock formatting, urgent boundary 5/4/0.
- [ ] **T32 — Start screen (C, DOM).** `client/src/components/StartGame.vue` per C3, all logic from T30. Non-host waiting state.
- [ ] **T33 — Game views (C, DOM).** `client/src/components/GameView.vue` (drawer: word banner + big countdown + canvas; guesser: masked word + **big countdown + red-border flash when `isUrgent`**, guess box behavior per C5, wrong-guess feed, side list with scores/drawer/solved marks). Logic from T29/T31. Plain text only — no `v-html`.
- [ ] **T34 — End overlays (C, DOM).** `TurnEndOverlay.vue` + `GameOver.vue` (scoreboard sorted desc, ties keep name order — pure helper `rankScoreboard(rows)` in `client/src/lib/scoreboard.ts`, tested; host "play again" → C3 with previous settings prefilled). Refs C6, R28.
- [ ] **T35 — Reconnect (C).** `client/src/composables/useReconnect.ts`: disconnect → "reconnecting" state, on reconnect re-join with stored code+name, snapshot re-sync (host seat re-derived from `isHost` — no key), room-gone → lobby. Refs R4, R5, R7. Tests: state transitions with a fake socket; live test with server kill/respawn on port 0.

## Phase 4 — Hardening

- [ ] **T36 — Docs.** README quick-start (host on LAN, create a room and share the generated room code, join from browser, standalone join with URL prompt, `0.0.0.0` bind note, internet-play = host exposes port — out of scope). `.env.example` complete. Refs R1, R2, R4.
- [ ] **T37 — Final gate.** `npm run check` + `npm run coverage` (≥80% all tracked files), no `any`, no new runtime deps, all plan R/C items ticked off or explicitly deferred in the task notes. Update graphify if `graphify-out/` exists.
