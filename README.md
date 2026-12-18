# Drawing With Friends

Scaffold for a multiplayer drawing game. No game logic yet.

- Backend: Node 26 native TypeScript, Express 5, Socket.IO 4
- Frontend: Vue 3, Vite, TypeScript
- Quality: Jest (ts-jest), ESLint (flat config), `tsc`/`vue-tsc`

```powershell
npm install
npm run dev      # server :9090, client :5173
npm run serve    # production mode: built client + server on one port (:9090)
npm run check    # lint + typecheck + tests
```

Agents/contributors: start with [AGENTS.md](AGENTS.md).
