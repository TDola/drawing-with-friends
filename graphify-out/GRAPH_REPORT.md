# Graph Report - drawing-with-friends  (2026-12-16)

## Corpus Check
- 34 files · ~10,845 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 3 file(s) not represented in the graph (top: (none) 2, .example 1)

## Summary
- 253 nodes · 327 edges · 18 communities (15 shown, 3 thin omitted)
- Extraction: 94% EXTRACTED · 6% INFERRED · 0% AMBIGUOUS · INFERRED: 18 edges (avg confidence: 0.92)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `2ca79a02`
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
- avatar.ts
- docs/AGENTS.md
- PLAN — drawing-with-friends (normative spec)
- RoomStore
- AGENTS.md — server/
- formatRoomCode.test.ts

## God Nodes (most connected - your core abstractions)
1. `compilerOptions` - 15 edges
2. `RoomStore` - 13 edges
3. `scripts` - 13 edges
4. `Phase 1 — Identity & rooms` - 10 edges
5. `AGENTS.md — Drawing With Friends (root)` - 9 edges
6. `PLAN — drawing-with-friends (normative spec)` - 8 edges
7. `@jest/globals` - 8 edges
8. `Tasks — drawing-with-friends` - 7 edges
9. `ClientToServerEvents` - 6 edges
10. `ServerToClientEvents` - 6 edges

## Surprising Connections (you probably didn't know these)
- `Phase 1 — Identity & rooms` --references--> `Player`  [INFERRED]
  docs/tasks.md → shared/src/protocol.ts
- `Phase 1 — Identity & rooms` --references--> `RoomState`  [INFERRED]
  docs/tasks.md → shared/src/protocol.ts
- `Phase 1 — Identity & rooms` --references--> `RoomJoinPayload`  [INFERRED]
  docs/tasks.md → shared/src/protocol.ts
- `Phase 1 — Identity & rooms` --references--> `HostClaimPayload`  [INFERRED]
  docs/tasks.md → shared/src/protocol.ts
- `Phase 1 — Identity & rooms` --references--> `AvatarSetPayload`  [INFERRED]
  docs/tasks.md → shared/src/protocol.ts

## Import Cycles
- None detected.

## Communities (18 total, 3 thin omitted)

### Community 0 - "package.json"
Cohesion: 0.08
Nodes (33): description, devDependencies, eslint@^10.17.0, @eslint/js@^10.0.1, eslint-plugin-vue@^10.13.0, globals@^17.15.0, jest@^30.5.2, npm-run-all2@^9.1.0 (+25 more)

### Community 1 - "client/package.json"
Cohesion: 0.09
Nodes (24): dependencies, socket.io-client@^4.8.4, vue@^3.5.47, devDependencies, jest-environment-jsdom@^30.5.2, vite@^8.4.4, @vitejs/plugin-vue@^6.1.1, vue-tsc@^3.4.2 (+16 more)

### Community 2 - "server/package.json"
Cohesion: 0.14
Nodes (16): express, socket.io, @types/express, dependencies, express@^5.3.0, socket.io@^4.8.4, devDependencies, @types/express@^5.0.6 (+8 more)

### Community 3 - "compilerOptions"
Cohesion: 0.12
Nodes (15): compilerOptions, allowImportingTsExtensions, esModuleInterop, exactOptionalPropertyTypes, isolatedModules, module, moduleResolution, noEmit (+7 more)

### Community 4 - "roomStore.ts"
Cohesion: 0.12
Nodes (22): @jest/globals@^30.5.2, @jest/globals, claimHost(), ClaimResult, isHost(), releaseHost(), ALPHABET, AvatarResult (+14 more)

### Community 5 - "protocol.ts"
Cohesion: 0.09
Nodes (24): Phase 1 — Identity & rooms, Phase 2 — Shared drawing, Phase 3 — Game, Phase 4 — Hardening, Rules for EVERY task, Setup, Tasks — drawing-with-friends, Conventions (+16 more)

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

### Community 11 - "avatar.ts"
Cohesion: 0.23
Nodes (8): ALLOWED_MIMES, AvatarValidationReason, AvatarValidationResult, DataUrlParts, initialsFromName(), MAX_AVATAR_BYTES, parseDataUrl(), validateAvatar()

### Community 14 - "PLAN — drawing-with-friends (normative spec)"
Cohesion: 0.22
Nodes (8): 1. Invariants (apply to every feature), 2. Topology & identity, 3. Board (shared drawing), 4. Game, 5. Client screens, 6. Non-goals (do not build unless asked), 7. Definition of done (per task, see `docs/tasks.md`), PLAN — drawing-with-friends (normative spec)

### Community 15 - "RoomStore"
Cohesion: 0.31
Nodes (3): RoomStore, freshRoom(), createRoom()

### Community 16 - "AGENTS.md — server/"
Cohesion: 0.33
Nodes (5): AGENTS.md — server/, Native TypeScript rules (Node strips types; it does not transform code), Starting/stopping the server, Structure, Tests

## Knowledge Gaps
- **2 isolated node(s):** `../tsconfig.base.json`, `../tsconfig.base.json`
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 128 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **3 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `@jest/globals` connect `roomStore.ts` to `package.json`, `formatRoomCode.test.ts`, `avatar.ts`, `protocol.ts`?**
  _High betweenness centrality (0.238) - this node is a cross-community bridge._
- **Are the 9 inferred relationships involving `Phase 1 — Identity & rooms` (e.g. with `RoomStore` and `AvatarSetPayload`) actually correct?**
  _`Phase 1 — Identity & rooms` has 9 INFERRED edges - model-reasoned connections that need verification._
- **What connects `../tsconfig.base.json`, `../tsconfig.base.json` to the rest of the system?**
  _2 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `package.json` be split into smaller, more focused modules?**
  _Cohesion score 0.08235294117647059 - nodes in this community are weakly interconnected._
- **Why does `RoomStore` connect `RoomStore` to `roomStore.ts`, `protocol.ts`?**
  _High betweenness centrality (0.090) - this node is a cross-community bridge._
- **Should `client/package.json` be split into smaller, more focused modules?**
  _Cohesion score 0.08620689655172414 - nodes in this community are weakly interconnected._
- **Why does `Phase 1 — Identity & rooms` connect `protocol.ts` to `RoomStore`?**
  _High betweenness centrality (0.078) - this node is a cross-community bridge._