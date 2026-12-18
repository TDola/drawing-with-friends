# Graph Report - drawing-with-friends  (2026-12-18)

## Corpus Check
- 102 files · ~76,125 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 4 file(s) not represented in the graph (top: (none) 2, .example 1, .css 1)

## Summary
- 1000 nodes · 2059 edges · 49 communities (42 shown, 7 thin omitted)
- Extraction: 91% EXTRACTED · 9% INFERRED · 0% AMBIGUOUS · INFERRED: 178 edges (avg confidence: 0.91)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `5066093b`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- package.json
- @jest/globals
- server/package.json
- compilerOptions
- roomStore.ts
- JoinHome.vue
- TurnMachine
- compilerOptions
- AGENTS.md — Drawing With Friends (root)
- server/tsconfig.json
- AGENTS.md — client/
- vue
- docs/AGENTS.md
- FakeSocket
- App.vue
- gameStore.ts
- Phase 3 — Game
- joinConfig.ts
- avatarImage.ts
- canvasRender.test.ts
- boardHandlers.ts
- useCanvas.test.ts
- useCanvas
- boardOps.ts
- boardHandlers.test.ts
- useReconnect.test.ts
- GameView.vue
- roomHandlers.ts
- App.vue
- app.ts
- engine.test.ts
- useCanvas.ts
- GameSocket
- roomHandlers.test.ts
- GameOver.vue
- avatar.ts
- ClientToServerEvents
- UseCanvas
- GameEngine
- canvasMath.ts
- useAppView.test.ts
- useSocket.ts
- words.ts
- RoomStore
- Drawing With Friends
- StrokeableContext
- GameEngines
- useGame

## God Nodes (most connected - your core abstractions)
1. `Phase 3 — Game` - 55 edges
2. `@jest/globals` - 36 edges
3. `TurnMachine` - 30 edges
4. `useCanvas()` - 28 edges
5. `UseCanvas` - 24 edges
6. `RoomStore` - 22 edges
7. `Phase 1 — Identity & rooms` - 22 edges
8. `BoardStore` - 21 edges
9. `registerRoomHandlers()` - 21 edges
10. `RoomState` - 20 edges

## Surprising Connections (you probably didn't know these)
- `Phase 3 — Game` --references--> `sendGameStart()`  [INFERRED]
  docs/tasks.md → client/src/App.vue
- `Phase 3 — Game` --references--> `clearBoard()`  [INFERRED]
  docs/tasks.md → client/src/App.vue
- `Phase 1 — Identity & rooms` --references--> `AvatarSetPayload`  [INFERRED]
  docs/tasks.md → shared/src/protocol.ts
- `Phase 3 — Game` --references--> `GuessSubmitPayload`  [INFERRED]
  docs/tasks.md → shared/src/protocol.ts
- `Phase 3 — Game` --references--> `teardownSession()`  [INFERRED]
  docs/tasks.md → client/src/App.vue

## Import Cycles
- None detected.

## Communities (49 total, 7 thin omitted)

### Community 0 - "package.json"
Cohesion: 0.05
Nodes (48): description, devDependencies, eslint@^10.17.0, @eslint/js@^10.0.1, eslint-plugin-vue@^10.13.0, globals@^17.15.0, jest@^30.5.2, @jest/globals@^30.5.2 (+40 more)

### Community 1 - "@jest/globals"
Cohesion: 0.06
Nodes (25): clamp255(), FillResult, floodFill(), isValidColor(), isValidSeed(), isValidSize(), NOOP, Tolerance (+17 more)

### Community 2 - "server/package.json"
Cohesion: 0.15
Nodes (14): express, @types/express, dependencies, express@^5.3.0, devDependencies, @types/express@^5.0.6, name, private (+6 more)

### Community 3 - "compilerOptions"
Cohesion: 0.12
Nodes (15): compilerOptions, allowImportingTsExtensions, esModuleInterop, exactOptionalPropertyTypes, isolatedModules, module, moduleResolution, noEmit (+7 more)

### Community 4 - "roomStore.ts"
Cohesion: 0.13
Nodes (16): isHost(), transferHost(), ALPHABET, AvatarResult, CODE_MAX_LEN, CODE_MIN_LEN, CreateResult, JoinResult (+8 more)

### Community 5 - "JoinHome.vue"
Cohesion: 0.12
Nodes (20): avatar, code, emit, error, fail(), Form, form, hostUrl (+12 more)

### Community 6 - "TurnMachine"
Cohesion: 0.06
Nodes (45): GameState, Bug-fix pass (2026-12-18, user-directed — outside the task list), Phase 3 — Game, Phase 4 — Hardening, Rules for EVERY task, Setup, Tasks — drawing-with-friends, createWordDealer() (+37 more)

### Community 7 - "compilerOptions"
Cohesion: 0.20
Nodes (9): compilerOptions, jsx, lib, module, moduleResolution, types, extends, include (+1 more)

### Community 8 - "AGENTS.md — Drawing With Friends (root)"
Cohesion: 0.20
Nodes (9): AGENTS.md — Drawing With Friends (root), Commands (run from repo root), graphify, Hard rules, Layout, Planning docs (read before implementing), Running servers — process hygiene, Shell gotchas (Windows / Git Bash) (+1 more)

### Community 9 - "server/tsconfig.json"
Cohesion: 0.25
Nodes (7): compilerOptions, erasableSyntaxOnly, rewriteRelativeImportExtensions, types, extends, include, ../tsconfig.base.json

### Community 10 - "AGENTS.md — client/"
Cohesion: 0.33
Nodes (5): AGENTS.md — client/, Commands, Rules, Structure, Testing

### Community 11 - "vue"
Cohesion: 0.12
Nodes (10): canvasEl, props, nextPlayer, props, SolverLine, solvers, word, *.vue (+2 more)

### Community 15 - "App.vue"
Cohesion: 0.06
Nodes (39): code, copied, copyCode(), copying, emit, isHost, props, rows (+31 more)

### Community 16 - "gameStore.ts"
Cohesion: 0.33
Nodes (15): asFeed(), asInt(), asPointsMap(), asScores(), asString(), asStringArray(), createInitialGameState(), GAME_EVENTS (+7 more)

### Community 17 - "Phase 3 — Game"
Cohesion: 0.09
Nodes (40): canSubmit, emit, feedback, isHost, onStart(), playerCount, props, rounds (+32 more)

### Community 18 - "joinConfig.ts"
Cohesion: 0.19
Nodes (15): browserStorage(), isValidHostUrl(), JOIN_PREFS_KEYS, JoinPrefs, JoinPrefsPatch, loadJoinPrefs(), LocationLike, NAME_MAX_LEN (+7 more)

### Community 19 - "avatarImage.ts"
Cohesion: 0.08
Nodes (28): acceptFile(), busy, clear(), emit, fileInput, onFileChange(), onPaste(), props (+20 more)

### Community 20 - "canvasRender.test.ts"
Cohesion: 0.18
Nodes (13): adopt(), canvasSize(), executeOp(), localPixel(), redraw(), floodRender(), hexToRgb(), ImageCanvas (+5 more)

### Community 21 - "boardHandlers.ts"
Cohesion: 0.09
Nodes (27): createApp(), AppendPointsResult, AppendStrokeResult, BoardStore, ClearResult, EndStrokeResult, FillResult, InflightStroke (+19 more)

### Community 22 - "useCanvas.test.ts"
Cohesion: 0.06
Nodes (11): CanvasLike, UseCanvasDeps, FakeSocket, makeCanvas(), makeCtx(), makeScheduler(), PointerEventLike, Scheduler (+3 more)

### Community 23 - "useCanvas"
Cohesion: 0.25
Nodes (15): useCanvas(), attachCanvas(), attachSocket(), clientToNormalized(), detach(), detachSocket(), endStroke(), flushPendingPoints() (+7 more)

### Community 24 - "boardOps.ts"
Cohesion: 0.33
Nodes (12): adoptSnapshot(), applyBoardEvent(), BoardUpdate, createBoardState(), isCoord(), isHexColor(), isPoint(), isPrimitive() (+4 more)

### Community 25 - "boardHandlers.test.ts"
Cohesion: 0.07
Nodes (23): 0001 — Flood fill is stored as primitives (seed + color), not pixels, Anti-alias caveat (accepted), Consequences, Decision, Why, 1. Invariants (apply to every feature), 2. Topology & identity, 3. Board (shared drawing) (+15 more)

### Community 26 - "useReconnect.test.ts"
Cohesion: 0.10
Nodes (22): classifyRejoin(), createReconnectState(), ReconnectEvent, ReconnectPhase, ReconnectState, reduceReconnect(), StoredJoin, storedJoinIsUsable() (+14 more)

### Community 27 - "GameView.vue"
Cohesion: 0.09
Nodes (33): box, canvasEl, ClearFn, clock, emit, feed, GuessFn, guessInput (+25 more)

### Community 28 - "roomHandlers.ts"
Cohesion: 0.33
Nodes (9): broadcastRoomState(), Io, isRecord(), mapJoinFailure(), registerRoomHandlers(), rejectJoin(), RoomSocket, toPlayer() (+1 more)

### Community 29 - "App.vue"
Cohesion: 0.10
Nodes (15): armReconnect(), board, clearBoard(), game, handleJoined(), lastSettings, leaveRoom(), myIsHost (+7 more)

### Community 30 - "app.ts"
Cohesion: 0.21
Nodes (8): socket.io, socket.io@^4.8.4, AppOptions, GameEnginesOptions, GameSocket, Io, registerGameHandlers(), GuessSubmitResult

### Community 31 - "engine.test.ts"
Cohesion: 0.11
Nodes (22): dependencies, socket.io-client@^4.8.4, vue@^3.5.47, devDependencies, jest-environment-jsdom@^30.5.2, vite@^8.4.4, @vitejs/plugin-vue@^6.1.1, vue-tsc@^3.4.2 (+14 more)

### Community 32 - "useCanvas.ts"
Cohesion: 0.18
Nodes (11): emit, BOARD_EVENTS, BRUSH_SIZES, displayedSize(), PointerLikeEvent, TimerId, Tool, setColorValue() (+3 more)

### Community 33 - "GameSocket"
Cohesion: 0.15
Nodes (4): GameSocket, UseGame, FakeSocket, GameView

### Community 34 - "roomHandlers.test.ts"
Cohesion: 0.11
Nodes (10): Conventions, App, RawEmitSocket, sockets, TypedSocket, AGENTS.md — shared/, ClientToServerEvents, RoomJoinPayload (+2 more)

### Community 35 - "GameOver.vue"
Cohesion: 0.24
Nodes (9): BoardRow, emit, props, rows, winner, isRecord(), placeLabel(), rankScoreboard() (+1 more)

### Community 36 - "avatar.ts"
Cohesion: 0.23
Nodes (8): ALLOWED_MIMES, AvatarValidationReason, AvatarValidationResult, DataUrlParts, initialsFromName(), MAX_AVATAR_BYTES, parseDataUrl(), validateAvatar()

### Community 37 - "ClientToServerEvents"
Cohesion: 0.33
Nodes (5): AGENTS.md — server/, Native TypeScript rules (Node strips types; it does not transform code), Starting/stopping the server, Structure, Tests

### Community 40 - "canvasMath.ts"
Cohesion: 0.33
Nodes (11): BoardState, boardDistance(), clamp01(), denormalize(), normalize(), PixelPoint, thinPoints(), Phase 2 — Shared drawing (+3 more)

### Community 41 - "useAppView.test.ts"
Cohesion: 0.38
Nodes (8): AppView, canTransition(), transition(), UseAppView, useAppView(), VIEW_TRANSITIONS, EXPECTED, VIEWS

### Community 42 - "useSocket.ts"
Cohesion: 0.21
Nodes (9): ClientMode, detectMode(), resolveSocketTarget(), SOCKET_OPTIONS, SocketStatus, SocketTarget, UseSocket, useSocket() (+1 more)

### Community 43 - "words.ts"
Cohesion: 0.18
Nodes (14): Io, isInt(), charLen(), checkWordSufficiency(), MAX_WORD_LEN, MAX_WORDS, MIN_WORD_LEN, parseWordList() (+6 more)

### Community 44 - "RoomStore"
Cohesion: 0.46
Nodes (3): RoomStore, freshRoom(), createRoom()

### Community 45 - "Drawing With Friends"
Cohesion: 0.20
Nodes (9): Configuration, Development, Drawing With Friends, Play on your LAN, Play on your LAN (production mode, one port), Playing, Playing over the internet — out of scope, Quick start (development) (+1 more)

### Community 48 - "useGame"
Cohesion: 0.83
Nodes (4): useGame(), apply(), attach(), detach()

## Knowledge Gaps
- **2 isolated node(s):** `../tsconfig.base.json`, `../tsconfig.base.json`
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 406 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **7 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `@jest/globals` connect `@jest/globals` to `package.json`, `roomStore.ts`, `JoinHome.vue`, `TurnMachine`, `App.vue`, `Phase 3 — Game`, `joinConfig.ts`, `avatarImage.ts`, `canvasRender.test.ts`, `boardHandlers.ts`, `useCanvas.test.ts`, `boardOps.ts`, `boardHandlers.test.ts`, `useReconnect.test.ts`, `GameView.vue`, `useCanvas.ts`, `GameSocket`, `roomHandlers.test.ts`, `GameOver.vue`, `avatar.ts`, `canvasMath.ts`, `useAppView.test.ts`, `useSocket.ts`, `words.ts`?**
  _High betweenness centrality (0.220) - this node is a cross-community bridge._
- **Are the 54 inferred relationships involving `Phase 3 — Game` (e.g. with `clearBoard()` and `sendGameStart()`) actually correct?**
  _`Phase 3 — Game` has 54 INFERRED edges - model-reasoned connections that need verification._
- **What connects `../tsconfig.base.json`, `../tsconfig.base.json` to the rest of the system?**
  _2 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `package.json` be split into smaller, more focused modules?**
  _Cohesion score 0.052244897959183675 - nodes in this community are weakly interconnected._
- **Why does `Phase 3 — Game` connect `TurnMachine` to `GameSocket`, `GameOver.vue`, `roomStore.ts`, `GameEngine`, `words.ts`, `App.vue`, `gameStore.ts`, `Phase 3 — Game`, `useGame`, `GameEngines`, `boardHandlers.ts`, `useCanvas`, `useReconnect.test.ts`, `GameView.vue`, `roomHandlers.ts`, `App.vue`, `app.ts`?**
  _High betweenness centrality (0.068) - this node is a cross-community bridge._
- **Are the 9 inferred relationships involving `useCanvas()` (e.g. with `adopt()` and `attachCanvas()`) actually correct?**
  _`useCanvas()` has 9 INFERRED edges - model-reasoned connections that need verification._
- **Should `@jest/globals` be split into smaller, more focused modules?**
  _Cohesion score 0.05758582502768549 - nodes in this community are weakly interconnected._