<script setup lang="ts">
// T11 (C1, R2, R4, R6): home screen — create a room or join one.
// Thin by design: mode detection, URL/name/code validation, persistence
// (T08), the socket (T09) and the denial copy (lib/joinMessages.ts) all
// live in tested .ts modules; this component only wires them together.
//
// - Create: name + optional avatar → `room:join` with `code: ''` → the
//   server generates the code and the creator is host (R4).
// - Join: code + name + optional avatar → `room:join`.
// - Standalone mode (R2): the host URL is required, validated and persisted
//   BEFORE the socket is created; served mode ignores it.
// - NO host-key field (R4): there is nothing to enter.
import { computed, ref } from 'vue';
import type { RoomJoinPayload, RoomJoinResult, RoomState } from '../../../shared/src/protocol.ts';
import {
  detectMode,
  isValidHostUrl,
  isValidPlayerName,
  loadJoinPrefs,
  saveJoinPrefs,
} from '../composables/joinConfig.ts';
import { formatRoomCode } from '../composables/formatRoomCode.ts';
import { useSocket, type GameSocket } from '../composables/useSocket.ts';
import { joinDeniedMessage } from '../lib/joinMessages.ts';
import AvatarPicker from './AvatarPicker.vue';

const emit = defineEmits<{
  /** Join/create succeeded: hand the live socket + snapshot up to the app. */
  joined: [payload: { socket: GameSocket; state: RoomState }];
}>();

// ------------------------------------------------------------------- state
const mode = detectMode();
const prefs = loadJoinPrefs();

type Form = 'create' | 'join';
type Phase = 'idle' | 'connecting';

const form = ref<Form>('create');
const name = ref(prefs.name);
const code = ref(prefs.code);
const hostUrl = ref(prefs.hostUrl !== null ? prefs.hostUrl : '');
const avatar = ref<string | null>(null);
const phase = ref<Phase>('idle');
const error = ref('');
const notice = ref('');

const showHostUrl = computed(() => mode === 'standalone');
const submitting = computed(() => phase.value === 'connecting');

// --------------------------------------------------------------- validation
function fail(message: string): boolean {
  error.value = message;
  notice.value = '';
  phase.value = 'idle';
  return false;
}

function validate(): string | null {
  if (!isValidPlayerName(name.value.trim())) {
    return 'Player name must be 3–24 characters.';
  }
  if (form.value === 'join') {
    const normalized = formatRoomCode(code.value);
    if (normalized.length < 4 || normalized.length > 6) {
      return 'Room codes are 4–6 characters.';
    }
  }
  if (showHostUrl.value && !isValidHostUrl(hostUrl.value)) {
    return 'Enter the game server’s address, e.g. http://192.168.1.20:9090';
  }
  return null;
}

// ------------------------------------------------------------------- submit
function submit(): void {
  if (submitting.value) return;
  error.value = '';
  notice.value = '';

  const invalid = validate();
  if (invalid !== null) {
    fail(invalid);
    return;
  }

  const trimmedName = name.value.trim();
  const finalCode = form.value === 'create' ? '' : formatRoomCode(code.value);
  const url = showHostUrl.value ? hostUrl.value.trim() : null;

  // R2: persist the standalone host URL before connecting (reused on R7 re-join).
  if (showHostUrl.value) {
    saveJoinPrefs({ hostUrl: url });
  }

  const sock = useSocket({ mode, hostUrl: url });
  const socket = sock.socket;
  if (socket === null) {
    fail('No server to reach — check the host URL.');
    return;
  }

  // A bad avatar never blocks joining (R6) — surface the denial as a notice.
  socket.once('avatar:set:denied', () => {
    notice.value = 'Avatar rejected (wrong type or over 16 KB) — you still joined.';
  });

  socket.once('connect_error', () => {
    if (phase.value === 'connecting') {
      fail(
        showHostUrl.value
          ? `Could not reach ${url ?? 'the server'}. Check the address and that the server is running.`
          : 'Could not reach the server. Check that it is running.',
      );
    }
  });

  phase.value = 'connecting';
  if (!sock.connect()) {
    fail('Could not start the connection.');
    return;
  }

  socket.once('connect', () => {
    const payload: RoomJoinPayload = { code: finalCode, name: trimmedName };
    if (avatar.value !== null) {
      payload.avatar = avatar.value;
    }
    socket.emit('room:join', payload, (result: RoomJoinResult) => {
      if (phase.value !== 'connecting') return;
      if (result.ok) {
        // R7: store code+name for re-join; the code is the server's (create
        // flow generated it) — the user never types it there.
        saveJoinPrefs({ name: trimmedName, code: result.state.code });
        emit('joined', { socket, state: result.state });
      } else {
        fail(joinDeniedMessage(result.reason));
      }
    });
  });
}
</script>

<template>
  <section class="join-home">
    <div
      class="join-home__tabs"
      role="tablist"
      aria-label="Create or join"
    >
      <button
        type="button"
        role="tab"
        class="btn"
        :class="{ 'btn--active': form === 'create' }"
        @click="form = 'create'; error = ''"
      >
        Create room
      </button>
      <button
        type="button"
        role="tab"
        class="btn"
        :class="{ 'btn--active': form === 'join' }"
        @click="form = 'join'; error = ''"
      >
        Join room
      </button>
    </div>

    <form
      class="join-home__form"
      @submit.prevent="submit"
    >
      <label
        v-if="showHostUrl"
        class="field"
      >
        <span class="field__label">Game server address</span>
        <input
          v-model="hostUrl"
          type="text"
          inputmode="url"
          spellcheck="false"
          placeholder="http://192.168.1.20:9090"
          :disabled="submitting"
        >
      </label>

      <label class="field">
        <span class="field__label">Your name</span>
        <input
          v-model="name"
          type="text"
          minlength="3"
          maxlength="24"
          spellcheck="false"
          placeholder="3–24 characters"
          :disabled="submitting"
        >
      </label>

      <label
        v-if="form === 'join'"
        class="field"
      >
        <span class="field__label">Room code</span>
        <input
          v-model="code"
          type="text"
          spellcheck="false"
          placeholder="e.g. K7TP"
          class="field__code"
          :disabled="submitting"
        >
      </label>

      <div class="field">
        <span class="field__label">Avatar (optional)</span>
        <AvatarPicker v-model="avatar" />
      </div>

      <p
        v-if="error !== ''"
        class="notice notice--error"
        role="alert"
      >
        {{ error }}
      </p>
      <p
        v-else-if="notice !== ''"
        class="notice"
      >
        {{ notice }}
      </p>

      <button
        type="submit"
        class="btn btn--primary"
        :disabled="submitting"
      >
        {{ submitting ? 'Connecting…' : form === 'create' ? 'Create & enter' : 'Join' }}
      </button>
    </form>
  </section>
</template>

<style scoped>
.join-home {
  display: flex;
  flex-direction: column;
  gap: 1rem;
}
.join-home__tabs {
  display: flex;
  gap: 0.5rem;
}
.join-home__form {
  display: flex;
  flex-direction: column;
  gap: 0.9rem;
}
</style>
