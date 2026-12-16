# AGENTS.md — client/

Vue 3 (Composition API, `<script setup lang="ts">`) + Vite + TypeScript. Talks to the server through `socket.io-client`.

## Rules
- Only runtime deps: `vue`, `socket.io-client`. **No** vue-router, pinia, axios, UI kits, or utility libs. Use `reactive`/`ref` modules for state and a simple `ref`-based view switch for navigation.
- Always `<script setup lang="ts">`. No Options API, no `any`.
- Use `import type` for types. Local TS imports in `.ts` files include extensions (`./x.ts`); `.vue` imports include `.vue`.
- Connect to Socket.IO at same-origin (`io()`); Vite proxies `/socket.io` and `/api` to the server in dev (see `vite.config.ts`). Don't hardcode server URLs.
- Type the socket with `Socket<ServerToClientEvents, ClientToServerEvents>` from `../../shared/src/protocol.ts`.
- Never trust or render server/peer text as HTML (`v-html` is forbidden). Treat other players' names and messages as untrusted.

## Structure
```
index.html
vite.config.ts
src/main.ts           app bootstrap
src/App.vue           root component (keep thin)
src/components/       presentational .vue components
src/composables/      logic in plain .ts (useSocket, useCanvas, ...) — TEST THESE
src/stores/           shared reactive state as plain .ts modules
test/                 Jest tests (`*.test.ts`), jsdom environment
```

## Testing
- Jest + ts-jest + jsdom. **`.vue` files cannot be unit-tested yet** (`@vue/vue3-jest` doesn't support Jest 30). Put logic in `.ts` composables/stores and test those; keep components thin.
- Canvas 2D is not implemented in jsdom: keep drawing math (coordinate transforms, stroke simplification) in pure functions.

## Commands
`npm run dev -w client` · `npm run build -w client` · `npm run typecheck -w client` (or use the root scripts).
