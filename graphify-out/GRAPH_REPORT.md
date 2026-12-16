# Graph Report - drawing-with-friends  (2026-12-16)

## Corpus Check
- 26 files · ~5,292 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 3 file(s) not represented in the graph (top: (none) 2, .example 1)

## Summary
- 180 nodes · 208 edges · 14 communities (12 shown, 2 thin omitted)
- Extraction: 98% EXTRACTED · 2% INFERRED · 0% AMBIGUOUS · INFERRED: 5 edges (avg confidence: 0.95)
- Token cost: 0 input · 0 output

## Community Hubs (Navigation)
- package.json
- client/package.json
- server/package.json
- compilerOptions
- Plan — Drawing With Friends
- app.ts
- scripts
- compilerOptions
- AGENTS.md — Drawing With Friends (root)
- server/tsconfig.json
- AGENTS.md — client/
- AGENTS.md — server/
- docs/AGENTS.md

## God Nodes (most connected - your core abstractions)
1. `compilerOptions` - 15 edges
2. `scripts` - 12 edges
3. `Plan — Drawing With Friends` - 9 edges
4. `compilerOptions` - 6 edges
5. `scripts` - 5 edges
6. `ServerToClientEvents` - 5 edges
7. `ClientToServerEvents` - 5 edges
8. `AGENTS.md — Drawing With Friends (root)` - 5 edges
9. `AGENTS.md — client/` - 5 edges
10. `AGENTS.md — server/` - 5 edges

## Surprising Connections (you probably didn't know these)
- `Phase 1 — Join flow (server serves client, rooms, identity)` --references--> `formatRoomCode()`  [INFERRED]
  docs/plan.md → client/src/composables/formatRoomCode.ts
- `Conventions` --references--> `ServerToClientEvents`  [INFERRED]
  server/AGENTS.md → shared/src/protocol.ts
- `Conventions` --references--> `ClientToServerEvents`  [INFERRED]
  server/AGENTS.md → shared/src/protocol.ts
- `AGENTS.md — shared/` --references--> `ServerToClientEvents`  [INFERRED]
  shared/AGENTS.md → shared/src/protocol.ts
- `AGENTS.md — shared/` --references--> `ClientToServerEvents`  [INFERRED]
  shared/AGENTS.md → shared/src/protocol.ts

## Import Cycles
- None detected.

## Communities (14 total, 2 thin omitted)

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

### Community 4 - "Plan — Drawing With Friends"
Cohesion: 0.14
Nodes (12): formatRoomCode(), Definition of done (every phase), Explicitly out of scope (don't build unless asked), Phase 0 — Foundation (done / verify), Phase 1 — Join flow (server serves client, rooms, identity), Phase 2 — Shared drawing (the "with friends" part), Phase 3 — Game round (draw-and-guess), Phase 4 — Hardening & polish (+4 more)

### Community 5 - "app.ts"
Cohesion: 0.22
Nodes (8): Conventions, App, createApp(), { http }, port, AGENTS.md — shared/, ClientToServerEvents, ServerToClientEvents

### Community 6 - "scripts"
Cohesion: 0.17
Nodes (12): scripts, build, check, dev, dev:client, dev:server, lint, lint:fix (+4 more)

### Community 7 - "compilerOptions"
Cohesion: 0.20
Nodes (9): compilerOptions, jsx, lib, module, moduleResolution, types, extends, include (+1 more)

### Community 8 - "AGENTS.md — Drawing With Friends (root)"
Cohesion: 0.25
Nodes (6): AGENTS.md — Drawing With Friends (root), Commands (run from repo root), Hard rules, Layout, Version notes (for humans and agents), Drawing With Friends

### Community 9 - "server/tsconfig.json"
Cohesion: 0.25
Nodes (7): compilerOptions, erasableSyntaxOnly, rewriteRelativeImportExtensions, types, extends, include, ../tsconfig.base.json

### Community 10 - "AGENTS.md — client/"
Cohesion: 0.33
Nodes (5): AGENTS.md — client/, Commands, Rules, Structure, Testing

### Community 11 - "AGENTS.md — server/"
Cohesion: 0.40
Nodes (4): AGENTS.md — server/, Native TypeScript rules (Node strips types; it does not transform code), Structure, Tests

## Knowledge Gaps
- **2 isolated node(s):** `../tsconfig.base.json`, `../tsconfig.base.json`
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 95 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **2 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `@jest/globals` connect `Plan — Drawing With Friends` to `package.json`, `app.ts`?**
  _High betweenness centrality (0.182) - this node is a cross-community bridge._
- **What connects `../tsconfig.base.json`, `../tsconfig.base.json` to the rest of the system?**
  _2 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `package.json` be split into smaller, more focused modules?**
  _Cohesion score 0.08235294117647059 - nodes in this community are weakly interconnected._
- **Why does `scripts` connect `scripts` to `package.json`?**
  _High betweenness centrality (0.064) - this node is a cross-community bridge._
- **Should `client/package.json` be split into smaller, more focused modules?**
  _Cohesion score 0.08620689655172414 - nodes in this community are weakly interconnected._
- **Should `server/package.json` be split into smaller, more focused modules?**
  _Cohesion score 0.13970588235294118 - nodes in this community are weakly interconnected._
- **Should `compilerOptions` be split into smaller, more focused modules?**
  _Cohesion score 0.125 - nodes in this community are weakly interconnected._