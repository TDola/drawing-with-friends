# Graph Report - drawing-with-friends  (2026-12-17)

## Corpus Check
- 72 files · ~45,290 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 4 file(s) not represented in the graph (top: (none) 2, .example 1, .css 1)

## Summary
- 668 nodes · 1269 edges · 26 communities (22 shown, 4 thin omitted)
- Extraction: 92% EXTRACTED · 8% INFERRED · 0% AMBIGUOUS · INFERRED: 100 edges (avg confidence: 0.9)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `71687c14`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- package.json
- client/package.json
- server/package.json
- compilerOptions
- roomStore.ts
- protocol.ts
- scripts
- compilerOptions
- AGENTS.md — Drawing With Friends (root)
- server/tsconfig.json
- AGENTS.md — client/
- App.vue
- docs/AGENTS.md
- FakeSocket
- App.vue
- FakeSocket
- PLAN — drawing-with-friends (normative spec)
- joinConfig.ts
- avatarImage.ts
- useCanvas.ts
- boardHandlers.ts
- useCanvas.test.ts
- useCanvas
- boardOps.ts
- floodFill.ts

## God Nodes (most connected - your core abstractions)
1. `useCanvas()` - 26 edges
2. `@jest/globals` - 24 edges
3. `UseCanvas` - 22 edges
4. `Phase 1 — Identity & rooms` - 22 edges
5. `BoardStore` - 20 edges
6. `registerRoomHandlers()` - 19 edges
7. `Phase 2 — Shared drawing` - 19 edges
8. `registerBoardHandlers()` - 18 edges
9. `RoomStore` - 18 edges
10. `compilerOptions` - 15 edges

## Surprising Connections (you probably didn't know these)
- `Phase 1 — Identity & rooms` --references--> `AvatarSetPayload`  [INFERRED]
  docs/tasks.md → shared/src/protocol.ts
- `Phase 2 — Shared drawing` --references--> `isRoomState()`  [INFERRED]
  docs/tasks.md → client/src/composables/useRoomState.ts
- `Phase 2 — Shared drawing` --references--> `denormalize()`  [INFERRED]
  docs/tasks.md → client/src/lib/canvasMath.ts
- `Phase 2 — Shared drawing` --references--> `boardDistance()`  [INFERRED]
  docs/tasks.md → client/src/lib/canvasMath.ts
- `Phase 2 — Shared drawing` --references--> `thinPoints()`  [INFERRED]
  docs/tasks.md → client/src/lib/canvasMath.ts

## Import Cycles
- None detected.

## Communities (26 total, 4 thin omitted)

### Community 0 - "package.json"
Cohesion: 0.08
Nodes (34): description, devDependencies, eslint@^10.17.0, @eslint/js@^10.0.1, eslint-plugin-vue@^10.13.0, globals@^17.15.0, jest@^30.5.2, @jest/globals@^30.5.2 (+26 more)

### Community 1 - "client/package.json"
Cohesion: 0.11
Nodes (21): dependencies, socket.io-client@^4.8.4, vue@^3.5.47, devDependencies, jest-environment-jsdom@^30.5.2, vite@^8.4.4, @vitejs/plugin-vue@^6.1.1, vue-tsc@^3.4.2 (+13 more)

### Community 2 - "server/package.json"
Cohesion: 0.14
Nodes (16): express, socket.io, @types/express, dependencies, express@^5.3.0, socket.io@^4.8.4, devDependencies, @types/express@^5.0.6 (+8 more)

### Community 3 - "compilerOptions"
Cohesion: 0.12
Nodes (15): compilerOptions, allowImportingTsExtensions, esModuleInterop, exactOptionalPropertyTypes, isolatedModules, module, moduleResolution, noEmit (+7 more)

### Community 4 - "roomStore.ts"
Cohesion: 0.07
Nodes (36): @jest/globals, Io, isRecord(), mapJoinFailure(), registerRoomHandlers(), rejectJoin(), RoomSocket, toPlayer() (+28 more)

### Community 5 - "protocol.ts"
Cohesion: 0.05
Nodes (28): AGENTS.md — server/, Conventions, Native TypeScript rules (Node strips types; it does not transform code), Starting/stopping the server, Structure, Tests, App, AppOptions (+20 more)

### Community 6 - "scripts"
Cohesion: 0.15
Nodes (13): scripts, build, check, coverage, dev, dev:client, dev:server, lint (+5 more)

### Community 7 - "compilerOptions"
Cohesion: 0.20
Nodes (9): compilerOptions, jsx, lib, module, moduleResolution, types, extends, include (+1 more)

### Community 8 - "AGENTS.md — Drawing With Friends (root)"
Cohesion: 0.17
Nodes (10): AGENTS.md — Drawing With Friends (root), Commands (run from repo root), graphify, Hard rules, Layout, Planning docs (read before implementing), Running servers — process hygiene, Shell gotchas (Windows / Git Bash) (+2 more)

### Community 9 - "server/tsconfig.json"
Cohesion: 0.25
Nodes (7): compilerOptions, erasableSyntaxOnly, rewriteRelativeImportExtensions, types, extends, include, ../tsconfig.base.json

### Community 10 - "AGENTS.md — client/"
Cohesion: 0.33
Nodes (5): AGENTS.md — client/, Commands, Rules, Structure, Testing

### Community 11 - "App.vue"
Cohesion: 0.13
Nodes (14): mySocketId, room, socket, { view, go, reset }, AppView, canTransition(), transition(), UseAppView (+6 more)

### Community 15 - "App.vue"
Cohesion: 0.07
Nodes (37): code, copied, copyCode(), copying, emit, isHost, props, rows (+29 more)

### Community 17 - "PLAN — drawing-with-friends (normative spec)"
Cohesion: 0.12
Nodes (14): 1. Invariants (apply to every feature), 2. Topology & identity, 3. Board (shared drawing), 4. Game, 5. Client screens, 6. Non-goals (do not build unless asked), 7. Definition of done (per task, see `docs/tasks.md`), PLAN — drawing-with-friends (normative spec) (+6 more)

### Community 18 - "joinConfig.ts"
Cohesion: 0.07
Nodes (45): avatar, code, emit, error, fail(), Form, form, hostUrl (+37 more)

### Community 19 - "avatarImage.ts"
Cohesion: 0.08
Nodes (28): acceptFile(), busy, clear(), emit, fileInput, onFileChange(), onPaste(), props (+20 more)

### Community 20 - "useCanvas.ts"
Cohesion: 0.08
Nodes (28): props, emit, BOARD_EVENTS, BRUSH_SIZES, PointerLikeEvent, TimerId, Tool, UseCanvas (+20 more)

### Community 21 - "boardHandlers.ts"
Cohesion: 0.09
Nodes (29): BoardState, Phase 2 — Shared drawing, AppendPointsResult, AppendStrokeResult, BoardStore, ClearResult, EndStrokeResult, FillResult (+21 more)

### Community 22 - "useCanvas.test.ts"
Cohesion: 0.06
Nodes (11): CanvasLike, UseCanvasDeps, FakeSocket, makeCanvas(), makeCtx(), makeScheduler(), PointerEventLike, Scheduler (+3 more)

### Community 23 - "useCanvas"
Cohesion: 0.19
Nodes (20): useCanvas(), adopt(), attachCanvas(), attachSocket(), canvasSize(), clientToNormalized(), detach(), detachSocket() (+12 more)

### Community 24 - "boardOps.ts"
Cohesion: 0.17
Nodes (19): adoptSnapshot(), applyBoardEvent(), BoardUpdate, createBoardState(), isCoord(), isHexColor(), isPoint(), isPrimitive() (+11 more)

### Community 25 - "floodFill.ts"
Cohesion: 0.19
Nodes (11): clamp255(), FillResult, floodFill(), isValidColor(), isValidSeed(), isValidSize(), NOOP, Tolerance (+3 more)

## Knowledge Gaps
- **2 isolated node(s):** `../tsconfig.base.json`, `../tsconfig.base.json`
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 292 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **4 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `@jest/globals` connect `roomStore.ts` to `package.json`, `protocol.ts`, `App.vue`, `App.vue`, `joinConfig.ts`, `avatarImage.ts`, `useCanvas.ts`, `boardHandlers.ts`, `useCanvas.test.ts`, `boardOps.ts`, `floodFill.ts`?**
  _High betweenness centrality (0.268) - this node is a cross-community bridge._
- **Are the 8 inferred relationships involving `useCanvas()` (e.g. with `adopt()` and `attachCanvas()`) actually correct?**
  _`useCanvas()` has 8 INFERRED edges - model-reasoned connections that need verification._
- **What connects `../tsconfig.base.json`, `../tsconfig.base.json` to the rest of the system?**
  _2 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `package.json` be split into smaller, more focused modules?**
  _Cohesion score 0.07936507936507936 - nodes in this community are weakly interconnected._
- **Why does `vue` connect `App.vue` to `client/package.json`, `App.vue`, `joinConfig.ts`, `avatarImage.ts`, `useCanvas.ts`?**
  _High betweenness centrality (0.060) - this node is a cross-community bridge._
- **Are the 21 inferred relationships involving `Phase 1 — Identity & rooms` (e.g. with `formatRoomCode()` and `isValidHostUrl()`) actually correct?**
  _`Phase 1 — Identity & rooms` has 21 INFERRED edges - model-reasoned connections that need verification._
- **Should `client/package.json` be split into smaller, more focused modules?**
  _Cohesion score 0.1067193675889328 - nodes in this community are weakly interconnected._