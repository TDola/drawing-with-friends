# Graph Report - drawing-with-friends  (2026-12-16)

## Corpus Check
- 32 files · ~9,163 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 3 file(s) not represented in the graph (top: (none) 2, .example 1)

## Summary
- 235 nodes · 286 edges · 16 communities (14 shown, 2 thin omitted)
- Extraction: 98% EXTRACTED · 2% INFERRED · 0% AMBIGUOUS · INFERRED: 7 edges (avg confidence: 0.92)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `d9cbfd94`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- package.json
- client/package.json
- server/package.json
- compilerOptions
- roomStore.ts
- app.ts
- scripts
- compilerOptions
- AGENTS.md — Drawing With Friends (root)
- server/tsconfig.json
- AGENTS.md — client/
- avatar.ts
- docs/AGENTS.md
- PLAN — drawing-with-friends (normative spec)
- RoomStore

## God Nodes (most connected - your core abstractions)
1. `compilerOptions` - 15 edges
2. `scripts` - 13 edges
3. `RoomStore` - 11 edges
4. `AGENTS.md — Drawing With Friends (root)` - 8 edges
5. `PLAN — drawing-with-friends (normative spec)` - 8 edges
6. `Tasks — drawing-with-friends` - 7 edges
7. `@jest/globals` - 7 edges
8. `AGENTS.md — server/` - 6 edges
9. `compilerOptions` - 6 edges
10. `ClientToServerEvents` - 5 edges

## Surprising Connections (you probably didn't know these)
- `Phase 1 — Identity & rooms` --references--> `RoomStore`  [INFERRED]
  docs/tasks.md → server/src/rooms/roomStore.ts
- `Conventions` --references--> `ClientToServerEvents`  [INFERRED]
  server/AGENTS.md → shared/src/protocol.ts
- `Conventions` --references--> `ServerToClientEvents`  [INFERRED]
  server/AGENTS.md → shared/src/protocol.ts
- `AGENTS.md — shared/` --references--> `ClientToServerEvents`  [INFERRED]
  shared/AGENTS.md → shared/src/protocol.ts
- `AGENTS.md — shared/` --references--> `ServerToClientEvents`  [INFERRED]
  shared/AGENTS.md → shared/src/protocol.ts

## Import Cycles
- None detected.

## Communities (16 total, 2 thin omitted)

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
Nodes (19): formatRoomCode(), @jest/globals@^30.5.2, @jest/globals, ALPHABET, AvatarResult, CODE_MAX_LEN, CODE_MIN_LEN, CreateResult (+11 more)

### Community 5 - "app.ts"
Cohesion: 0.14
Nodes (13): AGENTS.md — server/, Conventions, Native TypeScript rules (Node strips types; it does not transform code), Starting/stopping the server, Structure, Tests, App, createApp() (+5 more)

### Community 6 - "scripts"
Cohesion: 0.15
Nodes (13): scripts, build, check, coverage, dev, dev:client, dev:server, lint (+5 more)

### Community 7 - "compilerOptions"
Cohesion: 0.20
Nodes (9): compilerOptions, jsx, lib, module, moduleResolution, types, extends, include (+1 more)

### Community 8 - "AGENTS.md — Drawing With Friends (root)"
Cohesion: 0.18
Nodes (9): AGENTS.md — Drawing With Friends (root), Commands (run from repo root), graphify, Hard rules, Layout, Planning docs (read before implementing), Running servers — process hygiene, Version notes (for humans and agents) (+1 more)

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
Cohesion: 0.14
Nodes (9): Phase 1 — Identity & rooms, Phase 2 — Shared drawing, Phase 3 — Game, Phase 4 — Hardening, Rules for EVERY task, Setup, Tasks — drawing-with-friends, RoomStore (+1 more)

## Knowledge Gaps
- **2 isolated node(s):** `../tsconfig.base.json`, `../tsconfig.base.json`
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 122 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **2 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `@jest/globals` connect `roomStore.ts` to `package.json`, `avatar.ts`, `app.ts`?**
  _High betweenness centrality (0.264) - this node is a cross-community bridge._
- **What connects `../tsconfig.base.json`, `../tsconfig.base.json` to the rest of the system?**
  _2 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `package.json` be split into smaller, more focused modules?**
  _Cohesion score 0.08235294117647059 - nodes in this community are weakly interconnected._
- **Why does `RoomStore` connect `RoomStore` to `roomStore.ts`?**
  _High betweenness centrality (0.071) - this node is a cross-community bridge._
- **Should `client/package.json` be split into smaller, more focused modules?**
  _Cohesion score 0.08620689655172414 - nodes in this community are weakly interconnected._
- **Why does `scripts` connect `scripts` to `package.json`?**
  _High betweenness centrality (0.059) - this node is a cross-community bridge._
- **Should `server/package.json` be split into smaller, more focused modules?**
  _Cohesion score 0.13970588235294118 - nodes in this community are weakly interconnected._