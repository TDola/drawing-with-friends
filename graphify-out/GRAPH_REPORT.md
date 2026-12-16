# Graph Report - drawing-with-friends  (2026-12-16)

## Corpus Check
- 28 files · ~5,884 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 3 file(s) not represented in the graph (top: (none) 2, .example 1)

## Summary
- 196 nodes · 225 edges · 16 communities (14 shown, 2 thin omitted)
- Extraction: 98% EXTRACTED · 2% INFERRED · 0% AMBIGUOUS · INFERRED: 4 edges (avg confidence: 0.95)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `5fb13046`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- package.json
- client/package.json
- server/package.json
- compilerOptions
- @jest/globals
- app.ts
- scripts
- compilerOptions
- AGENTS.md — Drawing With Friends (root)
- server/tsconfig.json
- AGENTS.md — client/
- AGENTS.md — server/
- docs/AGENTS.md
- PLAN — drawing-with-friends (normative spec)
- Tasks — drawing-with-friends

## God Nodes (most connected - your core abstractions)
1. `compilerOptions` - 15 edges
2. `scripts` - 13 edges
3. `PLAN — drawing-with-friends (normative spec)` - 8 edges
4. `AGENTS.md — Drawing With Friends (root)` - 7 edges
5. `Tasks — drawing-with-friends` - 7 edges
6. `compilerOptions` - 6 edges
7. `scripts` - 5 edges
8. `@jest/globals` - 5 edges
9. `ServerToClientEvents` - 5 edges
10. `ClientToServerEvents` - 5 edges

## Surprising Connections (you probably didn't know these)
- `Conventions` --references--> `ServerToClientEvents`  [INFERRED]
  server/AGENTS.md → shared/src/protocol.ts
- `Conventions` --references--> `ClientToServerEvents`  [INFERRED]
  server/AGENTS.md → shared/src/protocol.ts
- `AGENTS.md — shared/` --references--> `ServerToClientEvents`  [INFERRED]
  shared/AGENTS.md → shared/src/protocol.ts
- `AGENTS.md — shared/` --references--> `ClientToServerEvents`  [INFERRED]
  shared/AGENTS.md → shared/src/protocol.ts
- `App` --references--> `ClientToServerEvents`  [EXTRACTED]
  server/src/app.ts → shared/src/protocol.ts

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

### Community 4 - "@jest/globals"
Cohesion: 0.25
Nodes (6): formatRoomCode(), @jest/globals@^30.5.2, @jest/globals, CODE_ALPHABET, compareSecret(), generateCode()

### Community 5 - "app.ts"
Cohesion: 0.22
Nodes (8): Conventions, App, createApp(), { http }, port, AGENTS.md — shared/, ClientToServerEvents, ServerToClientEvents

### Community 6 - "scripts"
Cohesion: 0.15
Nodes (13): scripts, build, check, coverage, dev, dev:client, dev:server, lint (+5 more)

### Community 7 - "compilerOptions"
Cohesion: 0.20
Nodes (9): compilerOptions, jsx, lib, module, moduleResolution, types, extends, include (+1 more)

### Community 8 - "AGENTS.md — Drawing With Friends (root)"
Cohesion: 0.20
Nodes (8): AGENTS.md — Drawing With Friends (root), Commands (run from repo root), graphify, Hard rules, Layout, Planning docs (read before implementing), Version notes (for humans and agents), Drawing With Friends

### Community 9 - "server/tsconfig.json"
Cohesion: 0.25
Nodes (7): compilerOptions, erasableSyntaxOnly, rewriteRelativeImportExtensions, types, extends, include, ../tsconfig.base.json

### Community 10 - "AGENTS.md — client/"
Cohesion: 0.33
Nodes (5): AGENTS.md — client/, Commands, Rules, Structure, Testing

### Community 11 - "AGENTS.md — server/"
Cohesion: 0.40
Nodes (4): AGENTS.md — server/, Native TypeScript rules (Node strips types; it does not transform code), Structure, Tests

### Community 14 - "PLAN — drawing-with-friends (normative spec)"
Cohesion: 0.22
Nodes (8): 1. Invariants (apply to every feature), 2. Topology & identity, 3. Board (shared drawing), 4. Game, 5. Client screens, 6. Non-goals (do not build unless asked), 7. Definition of done (per task, see `docs/tasks.md`), PLAN — drawing-with-friends (normative spec)

### Community 15 - "Tasks — drawing-with-friends"
Cohesion: 0.25
Nodes (7): Phase 1 — Identity & rooms, Phase 2 — Shared drawing, Phase 3 — Game, Phase 4 — Hardening, Rules for EVERY task, Setup, Tasks — drawing-with-friends

## Knowledge Gaps
- **2 isolated node(s):** `../tsconfig.base.json`, `../tsconfig.base.json`
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 106 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **2 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `@jest/globals` connect `@jest/globals` to `package.json`, `app.ts`?**
  _High betweenness centrality (0.139) - this node is a cross-community bridge._
- **What connects `../tsconfig.base.json`, `../tsconfig.base.json` to the rest of the system?**
  _2 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `package.json` be split into smaller, more focused modules?**
  _Cohesion score 0.08235294117647059 - nodes in this community are weakly interconnected._
- **Why does `scripts` connect `scripts` to `package.json`?**
  _High betweenness centrality (0.056) - this node is a cross-community bridge._
- **Should `client/package.json` be split into smaller, more focused modules?**
  _Cohesion score 0.08620689655172414 - nodes in this community are weakly interconnected._
- **Why does `devDependencies` connect `package.json` to `@jest/globals`?**
  _High betweenness centrality (0.037) - this node is a cross-community bridge._
- **Should `server/package.json` be split into smaller, more focused modules?**
  _Cohesion score 0.13970588235294118 - nodes in this community are weakly interconnected._