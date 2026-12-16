# AGENTS.md — shared/

The single source of truth for the client/server contract.

- **Type-only.** Files here must contain only `interface`/`type` declarations — no runtime code, no enums, no imports of packages. This keeps them importable by both Node type stripping and Vite.
- Import with `import type { ... } from '../../shared/src/protocol.ts'` (relative path, `.ts` extension). It is intentionally not an npm workspace.
- `src/protocol.ts`: `ClientToServerEvents` and `ServerToClientEvents` for Socket.IO. Add an event here **before** implementing it on either side. Name events `domain:action` (e.g. `stroke:add`).
- Define payload shapes as named interfaces. Changing a payload is a breaking change for both sides: update both and their tests in the same change.
- Shared runtime validation is NOT done here; validators live in `server/` (authoritative).
