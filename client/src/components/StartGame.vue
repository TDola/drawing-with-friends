<!-- eslint-disable vue/multi-word-component-names -- reason: task T32 specifies components/StartGame.vue -->
<script setup lang="ts">
// T32 (C3, R18–R20): the start screen.
//
// Thin by design — ALL logic comes from tested .ts modules:
//   - lib/startConfig.ts (T30): live parse feedback, rounds/roundTime
//     validation, the R20 sufficiency warning + "start anyway" state;
//   - shared protocol: the `game:start` ack (T28 server).
//
// - Host: words textarea with LIVE parse feedback ("N words found" +
//   rejected entries), rounds (1–10), roundTime (10–300 s), a live
//   sufficiency warning with explicit "start anyway" (R20/C3).
// - Non-host: "waiting for the host" (C3).
// - Peer/host text is rendered as plain text only (C8, no v-html).

import { computed, ref } from 'vue';
import type {
  GameStartPayload,
  GameStartResult,
  RoomState,
} from '../../../shared/src/protocol.ts';
import {
  DEFAULT_ROUND_SECONDS,
  DEFAULT_ROUNDS,
  MAX_ROUND_SECONDS,
  MAX_ROUNDS,
  MIN_ROUND_SECONDS,
  MIN_ROUNDS,
  canStartAnyway,
  parseWordsFeedback,
  sufficiencyWarning,
  validateStartConfig,
  type GameSettings,
} from '../lib/startConfig.ts';

/**
 * The app provides this: it owns the socket and performs the `game:start`
 * ack. A plain function type (no socket.io private members) — safe as a prop,
 * and keeps the socket call in the app's .ts layer (thin .vue, tested .ts).
 */
type StartGameFn = (config: GameStartPayload) => Promise<GameStartResult>;

const props = defineProps<{
  /** The live room snapshot (player count feeds the R20 sufficiency check). */
  state: RoomState | null;
  /** This socket's id (host check is via `state.players[].isHost`). */
  mySocketId: string;
  /** C6 "play again": previous settings to prefill (T34). */
  initial: GameSettings | null;
  /** App-provided `game:start` sender (ack-gated). */
  start: StartGameFn;
}>();

const emit = defineEmits<{
  /** `game:start` succeeded (or the game was already running) → game view. */
  started: [];
  /** Cancel back to the lobby (C3). */
  cancel: [];
}>();

// ------------------------------------------------------------------- form
const isHost = computed(
  () =>
    props.state !== null &&
    props.state.players.some((p) => p.socketId === props.mySocketId && p.isHost),
);

const playerCount = computed(() => (props.state === null ? 0 : props.state.players.length));

const words = ref(props.initial?.words ?? '');
const rounds = ref<number | null>(props.initial?.rounds ?? DEFAULT_ROUNDS);
const roundTime = ref<number | null>(props.initial?.roundTime ?? DEFAULT_ROUND_SECONDS);

// Live, pure derivations (T30) — recomputed on every keystroke (C3).
const feedback = computed(() => parseWordsFeedback(words.value));
const validation = computed(() =>
  validateStartConfig({
    words: words.value,
    rounds: rounds.value,
    roundTime: roundTime.value,
    players: playerCount.value,
  }),
);
const warning = computed(() =>
  sufficiencyWarning(feedback.value.words.length, playerCount.value, rounds.value),
);
const startAnyway = computed(() => canStartAnyway(warning.value));

const canSubmit = computed(() => validation.value.ok && !starting.value);

// --------------------------------------------------------------- submit
const starting = ref(false);
const startError = ref<string | null>(null);

async function onStart(): Promise<void> {
  if (!canSubmit.value) return;
  starting.value = true;
  startError.value = null;
  try {
    const res = await props.start({
      words: words.value,
      rounds: rounds.value as number,
      roundTime: roundTime.value as number,
      force: startAnyway.value, // R20: explicit "start anyway" when short
    });

    if (res.ok) {
      emit('started');
      return;
    }
    if (res.reason === 'game-running') {
      // A game is already running — join it (host clicked from the lobby).
      emit('started');
      return;
    }
    if (res.reason === 'insufficient-words') {
      // The live warning already shows the exact shortfall (R20); this mostly
      // guards a race where the room grew after the host read the warning.
      const w = res.warning;
      startError.value = `${w.need} words needed, ${w.have} found — ${w.shortfall} short. You can still start; words will then repeat.`;
      return;
    }
    if (res.reason === 'invalid') {
      startError.value = res.error;
      return;
    }
    startError.value = 'Only the host can start the game.';
  } finally {
    starting.value = false;
  }
}
</script>

<template>
  <section
    class="startgame"
    aria-label="Start game"
  >
    <template v-if="isHost">
      <h2>
        Start the game
      </h2>

      <label class="field">
        <span class="field__label">
          Words (one per line, or comma-separated)
        </span>
        <textarea
          v-model="words"
          class="field__textarea"
          rows="5"
          placeholder="cat&#10;dog&#10;pirate ship"
        />
        <span
          class="field__hint"
          role="status"
        >
          {{ feedback.text }}
        </span>
        <ul
          v-if="feedback.rejected.length > 0"
          class="startgame__rejected"
          aria-label="Rejected words"
        >
          <li
            v-for="(r, i) in feedback.rejected"
            :key="`${r.value}-${i}`"
          >
            "{{ r.value }}" — {{ r.reason }}
          </li>
        </ul>
        <span
          v-if="validation.wordsError !== null"
          class="field__error"
        >
          {{ validation.wordsError }}
        </span>
      </label>

      <div class="startgame__row">
        <label class="field">
          <span class="field__label">
            Rounds ({{ MIN_ROUNDS }}–{{ MAX_ROUNDS }})
          </span>
          <input
            v-model.number="rounds"
            type="number"
            class="field__input"
            :min="MIN_ROUNDS"
            :max="MAX_ROUNDS"
            step="1"
          >
          <span
            v-if="validation.roundsError !== null"
            class="field__error"
          >
            {{ validation.roundsError }}
          </span>
        </label>

        <label class="field">
          <span class="field__label">
            Round time, seconds ({{ MIN_ROUND_SECONDS }}–{{ MAX_ROUND_SECONDS }})
          </span>
          <input
            v-model.number="roundTime"
            type="number"
            class="field__input"
            :min="MIN_ROUND_SECONDS"
            :max="MAX_ROUND_SECONDS"
            step="1"
          >
          <span
            v-if="validation.roundTimeError !== null"
            class="field__error"
          >
            {{ validation.roundTimeError }}
          </span>
        </label>
      </div>

      <!-- R20: live sufficiency warning with EXACT shortfall + start anyway. -->
      <p
        v-if="warning !== null"
        class="startgame__warning"
        role="alert"
      >
        {{ warning.text }}
      </p>

      <p
        v-if="startError !== null"
        class="startgame__error"
        role="alert"
      >
        {{ startError }}
      </p>

      <div class="startgame__actions">
        <button
          type="button"
          class="btn btn--primary"
          :disabled="!canSubmit"
          @click="onStart"
        >
          {{ starting ? 'Starting…' : startAnyway ? 'Start anyway' : 'Start game' }}
        </button>
        <button
          type="button"
          class="btn"
          @click="emit('cancel')"
        >
          Back to lobby
        </button>
      </div>
    </template>

    <template v-else>
      <h2>
        Waiting for the host
      </h2>
      <p class="muted">
        The host starts the game. Sit tight — the round will begin here.
      </p>
      <div class="startgame__actions">
        <button
          type="button"
          class="btn"
          @click="emit('cancel')"
        >
          Back to lobby
        </button>
      </div>
    </template>
  </section>
</template>

<style scoped>
.startgame {
  display: flex;
  flex-direction: column;
  gap: 1rem;
  max-width: 34rem;
}
.startgame__row {
  display: flex;
  gap: 1rem;
  flex-wrap: wrap;
}
.field {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
  flex: 1 1 12rem;
}
.field__label {
  font-weight: 600;
}
.field__textarea,
.field__input {
  font: inherit;
  padding: 0.5rem 0.6rem;
  border: 1px solid var(--border, #d0d5dd);
  border-radius: 8px;
  background: transparent;
  color: inherit;
}
.field__hint {
  color: var(--muted, #6b7280);
}
.field__error {
  color: var(--danger, #d64545);
}
.startgame__rejected {
  margin: 0;
  padding-left: 1.1rem;
  color: var(--muted, #6b7280);
}
.startgame__warning {
  margin: 0;
  padding: 0.6rem 0.8rem;
  border: 1px solid var(--warning, #b7791f);
  border-radius: 8px;
}
.startgame__error {
  margin: 0;
  color: var(--danger, #d64545);
}
.startgame__actions {
  display: flex;
  gap: 0.5rem;
}
</style>
