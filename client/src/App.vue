<script setup lang="ts">
// T11 (C1): root component — thin view switch over the T10 state machine.
// Owns the live session (socket + room snapshot) so later screens
// (T13 lobby, T32/T33 game) can share one socket.
import { ref } from 'vue';
import type { RoomState } from '../../shared/src/protocol.ts';
import JoinHome from './components/JoinHome.vue';
import { useAppView } from './composables/useAppView.ts';
import type { GameSocket } from './composables/useSocket.ts';

// Destructured so `view` is a top-level ref binding (auto-unwrapped in the
// template); `go`/`reset` are the T10 state machine controls.
const { view, go, reset } = useAppView();
const session = ref<{ socket: GameSocket; state: RoomState } | null>(null);

function handleJoined(payload: { socket: GameSocket; state: RoomState }): void {
  if (!go('lobby')) {
    // Illegal transition (defensive): don't leak a connected socket.
    payload.socket.disconnect();
    return;
  }
  session.value = payload;
}

function leaveRoom(): void {
  session.value?.socket.disconnect();
  session.value = null;
  reset();
}
</script>

<template>
  <main class="app">
    <h1 class="app__title">
      Drawing With Friends
    </h1>

    <JoinHome
      v-if="view === 'home'"
      @joined="handleJoined"
    />

    <!-- Lobby placeholder (T13 replaces this with components/Lobby.vue).
         Shows the generated room code — it IS the sharing mechanism (C2). -->
    <section
      v-else-if="view === 'lobby' && session !== null"
      class="lobby"
    >
      <p class="lobby__label">
        Room code — share it with your friends:
      </p>
      <p class="lobby__code">
        {{ session.state.code }}
      </p>
      <p class="muted">
        Waiting for players — the full lobby arrives in T13.
      </p>
      <button
        type="button"
        class="btn"
        @click="leaveRoom"
      >
        Leave room
      </button>
    </section>

    <p
      v-else
      class="muted"
    >
      Something went wrong — reload to try again.
    </p>
  </main>
</template>

<style scoped>
.app__title {
  margin-top: 0;
}
.lobby {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  align-items: flex-start;
}
.lobby__code {
  font-size: 3rem;
  font-weight: 700;
  letter-spacing: 0.35em;
  margin: 0;
}
</style>
