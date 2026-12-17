<script setup lang="ts">
// T11 (C1) + T13 (C2): root component — thin view switch over the T10
// state machine. Owns the live session: the socket (T09) and the room
// snapshot (T13 useRoomState, kept live from R8 events) so later screens
// (T32/T33 game) can share the same socket and state.
import { computed, ref } from 'vue';
import type { RoomState } from '../../shared/src/protocol.ts';
import JoinHome from './components/JoinHome.vue';
import Lobby from './components/Lobby.vue';
import { useAppView } from './composables/useAppView.ts';
import type { GameSocket } from './composables/useSocket.ts';
import { useRoomState } from './composables/useRoomState.ts';

// Destructured so `view` is a top-level ref binding (auto-unwrapped in the
// template); `go`/`reset` are the T10 state machine controls.
const { view, go, reset } = useAppView();
const socket = ref<GameSocket | null>(null);
const room = useRoomState(null);
// Top-level ref binding so the template auto-unwraps it (and vue-tsc sees
// `RoomState | null`, not `Ref<...>`).
const roomState = room.state;
const mySocketId = computed(() => socket.value?.id ?? '');

function handleJoined(payload: { socket: GameSocket; state: RoomState }): void {
  if (!go('lobby')) {
    // Illegal transition (defensive): don't leak a connected socket.
    payload.socket.disconnect();
    return;
  }
  socket.value = payload.socket;
  // R7: the join ack snapshot is authoritative; R8 events keep it live.
  room.set(payload.state);
  room.attach(payload.socket);
}

function leaveRoom(): void {
  room.detach();
  room.clear();
  socket.value?.disconnect();
  socket.value = null;
  reset();
}

/** Host pressed "Start game" in the lobby → C3 start view (form is T32). */
function startGame(): void {
  go('start');
}

function backToLobby(): void {
  go('lobby');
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

    <!-- T13 (C2): lobby — room code, live player list, host banner, start.
         The socket + snapshot it renders live from R8 events is owned here. -->
    <Lobby
      v-else-if="view === 'lobby'"
      :state="roomState"
      :my-socket-id="mySocketId"
      @start="startGame"
      @leave="leaveRoom"
    />

    <!-- C3 placeholder: the start FORM (words/rounds/roundTime, T30/T32)
         replaces this once the game phase lands. -->
    <section
      v-else-if="view === 'start'"
      class="start"
    >
      <p class="muted">
        Start form arrives in T32.
      </p>
      <button
        type="button"
        class="btn"
        @click="backToLobby"
      >
        Back to lobby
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
.start {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  align-items: flex-start;
}
</style>
