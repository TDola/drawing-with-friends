<!-- eslint-disable vue/multi-word-component-names -- reason: task T13 specifies components/Lobby.vue -->
<script setup lang="ts">
// T13 (C2, R4, R5, R6): the lobby.
//
// Thin by design — all logic lives in tested .ts modules:
//   - row formatting / initials / host detection: lib/playerList.ts
//   - live snapshot updates from R8 events: composables/useRoomState.ts
//     (owned by App.vue, passed in as a plain `state` prop here)
//
// - Room code, prominent: it IS the sharing mechanism (C2); a best-effort
//   "Copy" button (the code stays visible on screen either way).
// - Live player list: avatar (data URL) or initials fallback + name (R6).
// - Host banner "You are the host ✦" from the `isHost` snapshot (R4/R5) —
//   no re-claim UI, and no start form here (that is C3 / T32): the host's
//   "Start game" button just tells the app to go to the `start` view.
// - Peer names are untrusted: rendered as plain text only (C8, no v-html).
import { computed, ref } from 'vue';
import type { RoomState } from '../../../shared/src/protocol.ts';
import {
  HOST_BANNER,
  copyRoomCode,
  myIsHost,
  playerRows,
} from '../lib/playerList.ts';

const props = defineProps<{
  /** Current authoritative snapshot (null before the join ack settles). */
  state: RoomState | null;
  /** This socket's id — used for the "self" mark and host check. */
  mySocketId: string;
}>();

const emit = defineEmits<{
  /** Host wants to start the game → app goes to the `start` view (C3, T32). */
  start: [];
  /** Leave the room (any seat). */
  leave: [];
}>();

// ------------------------------------------------------------------- derived
const rows = computed(() => playerRows(props.state, props.mySocketId));
const isHost = computed(() => myIsHost(props.state, props.mySocketId));
const code = computed(() => (props.state !== null ? props.state.code : ''));

// ------------------------------------------------------------------- copy
const copied = ref(false);
const copying = ref(false);

async function copyCode(): Promise<void> {
  if (copying.value || code.value === '') return;
  copying.value = true;
  const ok = await copyRoomCode(code.value);
  copying.value = false;
  if (ok) {
    copied.value = true;
    // Undo the "Copied!" state after a beat so the button can be reused.
    window.setTimeout(() => {
      copied.value = false;
    }, 1500);
  }
}
</script>

<template>
  <section
    v-if="state !== null"
    class="lobby"
    aria-label="Lobby"
  >
    <div class="lobby__code-card">
      <p class="lobby__label">
        Room code — share it with your friends
      </p>
      <div class="lobby__code-row">
        <p class="lobby__code">
          {{ code }}
        </p>
        <button
          type="button"
          class="btn"
          :disabled="copying || code === ''"
          @click="copyCode"
        >
          {{ copied ? 'Copied!' : 'Copy' }}
        </button>
      </div>
    </div>

    <p
      v-if="isHost"
      class="lobby__host"
      role="status"
    >
      {{ HOST_BANNER }}
    </p>

    <ul
      class="lobby__players"
      aria-label="Players in this room"
    >
      <li
        v-for="row in rows"
        :key="row.key"
        class="lobby__player"
        :class="{ 'lobby__player--self': row.isSelf }"
      >
        <img
          v-if="row.avatar !== null"
          :src="row.avatar"
          class="lobby__avatar"
          alt=""
          width="40"
          height="40"
        >
        <span
          v-else
          class="lobby__avatar lobby__avatar--initials"
          aria-hidden="true"
        >
          {{ row.initials }}
        </span>
        <span class="lobby__name">{{ row.name }}</span>
        <span
          v-if="row.isSelf"
          class="lobby__tag"
        >
          (you)
        </span>
        <span
          v-if="row.isHost"
          class="lobby__star"
          aria-hidden="true"
        >
          ✦
        </span>
      </li>
    </ul>
    <p
      v-if="rows.length === 0"
      class="muted"
    >
      Waiting for players…
    </p>

    <div class="lobby__actions">
      <button
        v-if="isHost"
        type="button"
        class="btn btn--primary"
        @click="emit('start')"
      >
        Start game
      </button>
      <button
        type="button"
        class="btn"
        @click="emit('leave')"
      >
        Leave room
      </button>
    </div>
  </section>
</template>

<style scoped>
.lobby {
  display: flex;
  flex-direction: column;
  gap: 1rem;
}
.lobby__code-card {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  padding: 1rem;
  border: 1px solid var(--border, #d0d5dd);
  border-radius: 10px;
}
.lobby__label {
  margin: 0;
  color: var(--muted, #6b7280);
}
.lobby__code-row {
  display: flex;
  align-items: center;
  gap: 1rem;
}
.lobby__code {
  font-size: 3rem;
  font-weight: 700;
  letter-spacing: 0.35em;
  margin: 0;
}
.lobby__host {
  margin: 0;
  font-weight: 600;
}
.lobby__players {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}
.lobby__player {
  display: flex;
  align-items: center;
  gap: 0.6rem;
  padding: 0.4rem 0.6rem;
  border-radius: 8px;
  background: var(--panel, rgba(127, 127, 127, 0.08));
}
.lobby__player--self {
  outline: 2px solid var(--accent, #4f7cff);
}
.lobby__avatar {
  width: 40px;
  height: 40px;
  border-radius: 50%;
  object-fit: cover;
  flex: none;
}
.lobby__avatar--initials {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: var(--accent, #4f7cff);
  color: #fff;
  font-weight: 700;
}
.lobby__name {
  font-weight: 500;
  overflow-wrap: anywhere;
}
.lobby__tag {
  color: var(--muted, #6b7280);
}
.lobby__star {
  margin-left: auto;
}
.lobby__actions {
  display: flex;
  gap: 0.5rem;
}
</style>
