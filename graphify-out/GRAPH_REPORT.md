# Graph Report - drawing-with-friends  (2026-12-17)

## Corpus Check
- 46 files · ~20,168 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 4 file(s) not represented in the graph (top: (none) 2, .example 1, .css 1)

## Summary
- 367 nodes · 609 edges · 20 communities (17 shown, 3 thin omitted)
- Extraction: 93% EXTRACTED · 7% INFERRED · 0% AMBIGUOUS · INFERRED: 43 edges (avg confidence: 0.91)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `06527ccb`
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
- avatar.ts
- useSocket.ts
- PLAN — drawing-with-friends (normative spec)
- joinConfig.ts
- AvatarPicker.vue

## God Nodes (most connected - your core abstractions)
1. `Phase 1 — Identity & rooms` - 21 edges
2. `RoomStore` - 17 edges
3. `registerRoomHandlers()` - 17 edges
4. `compilerOptions` - 15 edges
5. `@jest/globals` - 13 edges
6. `scripts` - 13 edges
7. `ClientToServerEvents` - 9 edges
8. `ServerToClientEvents` - 9 edges
9. `formatRoomCode()` - 9 edges
10. `isValidHostUrl()` - 9 edges

## Surprising Connections (you probably didn't know these)
- `Phase 1 — Identity & rooms` --references--> `AvatarSetPayload`  [INFERRED]
  docs/tasks.md → shared/src/protocol.ts
- `Phase 1 — Identity & rooms` --references--> `RoomStore`  [INFERRED]
  docs/tasks.md → server/src/rooms/roomStore.ts
- `Phase 1 — Identity & rooms` --references--> `ClientToServerEvents`  [INFERRED]
  docs/tasks.md → shared/src/protocol.ts
- `Phase 1 — Identity & rooms` --references--> `Player`  [INFERRED]
  docs/tasks.md → shared/src/protocol.ts
- `Phase 1 — Identity & rooms` --references--> `RoomJoinPayload`  [INFERRED]
  docs/tasks.md → shared/src/protocol.ts

## Import Cycles
- None detected.

## Communities (20 total, 3 thin omitted)

### Community 0 - "package.json"
Cohesion: 0.08
Nodes (33): description, devDependencies, eslint@^10.17.0, @eslint/js@^10.0.1, eslint-plugin-vue@^10.13.0, globals@^17.15.0, jest@^30.5.2, npm-run-all2@^9.1.0 (+25 more)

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
Cohesion: 0.09
Nodes (28): @jest/globals@^30.5.2, @jest/globals, Io, isRecord(), mapJoinFailure(), registerRoomHandlers(), rejectJoin(), RoomSocket (+20 more)

### Community 5 - "protocol.ts"
Cohesion: 0.06
Nodes (25): joinDeniedMessage(), AGENTS.md — server/, Conventions, Native TypeScript rules (Node strips types; it does not transform code), Starting/stopping the server, Structure, Tests, App (+17 more)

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
Cohesion: 0.14
Nodes (14): session, { view, go, reset }, AppView, canTransition(), transition(), UseAppView, useAppView(), VIEW_TRANSITIONS (+6 more)

### Community 15 - "avatar.ts"
Cohesion: 0.23
Nodes (8): ALLOWED_MIMES, AvatarValidationReason, AvatarValidationResult, DataUrlParts, initialsFromName(), MAX_AVATAR_BYTES, parseDataUrl(), validateAvatar()

### Community 16 - "useSocket.ts"
Cohesion: 0.22
Nodes (10): ClientMode, detectMode(), resolveSocketTarget(), SOCKET_OPTIONS, SocketStatus, SocketTarget, UseSocket, useSocket() (+2 more)

### Community 17 - "PLAN — drawing-with-friends (normative spec)"
Cohesion: 0.12
Nodes (15): 1. Invariants (apply to every feature), 2. Topology & identity, 3. Board (shared drawing), 4. Game, 5. Client screens, 6. Non-goals (do not build unless asked), 7. Definition of done (per task, see `docs/tasks.md`), PLAN — drawing-with-friends (normative spec) (+7 more)

### Community 18 - "joinConfig.ts"
Cohesion: 0.09
Nodes (35): avatar, code, emit, error, fail(), Form, form, hostUrl (+27 more)

### Community 19 - "AvatarPicker.vue"
Cohesion: 0.27
Nodes (9): acceptFile(), clear(), emit, fileInput, onFileChange(), onPaste(), props, readAsDataUrl() (+1 more)

## Knowledge Gaps
- **2 isolated node(s):** `../tsconfig.base.json`, `../tsconfig.base.json`
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 173 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **3 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `@jest/globals` connect `roomStore.ts` to `package.json`, `protocol.ts`, `App.vue`, `avatar.ts`, `useSocket.ts`, `joinConfig.ts`?**
  _High betweenness centrality (0.256) - this node is a cross-community bridge._
- **Are the 20 inferred relationships involving `Phase 1 — Identity & rooms` (e.g. with `formatRoomCode()` and `isValidHostUrl()`) actually correct?**
  _`Phase 1 — Identity & rooms` has 20 INFERRED edges - model-reasoned connections that need verification._
- **What connects `../tsconfig.base.json`, `../tsconfig.base.json` to the rest of the system?**
  _2 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `package.json` be split into smaller, more focused modules?**
  _Cohesion score 0.08235294117647059 - nodes in this community are weakly interconnected._
- **Why does `Phase 1 — Identity & rooms` connect `joinConfig.ts` to `PLAN — drawing-with-friends (normative spec)`, `App.vue`, `roomStore.ts`, `protocol.ts`?**
  _High betweenness centrality (0.088) - this node is a cross-community bridge._
- **Are the 8 inferred relationships involving `registerRoomHandlers()` (e.g. with `.createRoom()` and `.getRoom()`) actually correct?**
  _`registerRoomHandlers()` has 8 INFERRED edges - model-reasoned connections that need verification._
- **Should `client/package.json` be split into smaller, more focused modules?**
  _Cohesion score 0.1067193675889328 - nodes in this community are weakly interconnected._