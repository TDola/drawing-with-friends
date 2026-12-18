<!-- eslint-disable vue/multi-word-component-names -- reason: task T33 specifies components/GameView.vue -->
<script setup lang="ts">
// T33 (C4, C5, R22, R30, R31): the in-game screen — drawer + guesser views.
//
// Thin by design — ALL logic lives in tested .ts modules:
//   - stores/gameStore.ts (T29): the authoritative turn state (word-as-I-know-
//     it, revealed, solved, feed, scores, remainingSec) — owned by the app.
//   - lib/turnDisplay.ts (T31): slotsFromMask / formatClock / isUrgent.
//   - lib/gameSideList.ts (T33): the C5 side list + wrong-guess feed +
//     guess-box decision.
//   - composables/useCanvas.ts (T20): the shared board (tool/size/colour).
//
// - Drawer (C4): the FULL word banner (R30), the large countdown (R31),
//   the canvas + tools (C7).
// - Guesser (C5): the underscore skeleton with letters filling in at RANDOM
//   positions (R22/R30, server-sent mask), the large real-time countdown
//   (R31), the guess box (Enter submits, stays focused, rapid wrong guesses
//   OK; on correct → lock + "got it! +N"; red-border flash in the last 5 s,
//   R31), the dimmed wrong-guess feed, and the side list
//   (avatar+name+live score, current drawer marked, solved ✓).
// - C8: all peer text is plain text (no v-html).
//
// The socket + game store + board are owned by the app session (App.vue);
// this component only renders state and calls the thin `guess`/`clear-board`
// callbacks (the socket.io `Socket` is never passed as a prop).

import { computed, onMounted, ref } from 'vue';
import type { RoomState } from '../../../shared/src/protocol.ts';
import type { UseCanvas } from '../composables/useCanvas.ts';
import type { GameState } from '../stores/gameStore.ts';
import { formatClock, slotsFromMask } from '../lib/turnDisplay.ts';
import { feedRows, guessBox, sideRows } from '../lib/gameSideList.ts';
import Toolbar from './Toolbar.vue';

type GuessFn = (word: string) => Promise<unknown>;
type ClearFn = () => Promise<unknown>;

const props = defineProps<{
  /** The live game state (T29). */
  state: GameState;
  /** The live room snapshot (players → avatar/name, C5 feed/side list). */
  room: RoomState | null;
  /** This socket's id (drawer check, self marks). */
  mySocketId: string;
  /** The shared canvas board (T20); the app attached it to the socket. */
  board: UseCanvas;
  /** Host seat (C7 "Clear board" is host-only, R17). */
  isHost: boolean;
  /** App-provided `guess:submit` sender (ack-gated). */
  guess: GuessFn;
  /** App-provided `board:clear` sender (host-gated). */
  clearBoard: ClearFn;
}>();

const emit = defineEmits<{
  /** Leave the room (any seat). */
  leave: [];
}>();

// ------------------------------------------------------------- derived view
const isDrawer = computed(() => props.state.drawer === props.mySocketId);
// R30: the server sends the guesser mask (revealed letters at random
// positions, `_` holes) — one slot per letter, blanks for hidden ones.
const wordSlots = computed(() => slotsFromMask(props.state.mask));
const clock = computed(() => formatClock(props.state.remainingSec));
const box = computed(() =>
  guessBox({
    status: props.state.status,
    isDrawer: isDrawer.value,
    lastCorrect: props.state.lastCorrect,
    remainingSec: props.state.remainingSec,
  }),
);
const side = computed(() =>
  sideRows(
    props.room?.players ?? [],
    props.state.scores,
    props.state.drawer,
    props.state.solved,
    props.mySocketId,
  ),
);
const feed = computed(() =>
  feedRows(props.state.feed, props.room?.players ?? [], props.mySocketId),
);
const turnLabel = computed(() =>
  props.state.totalTurns > 0
    ? `Turn ${props.state.turnNumber} of ${props.state.totalTurns}`
    : '',
);

// -------------------------------------------------------------- canvas I/O
// Template refs MUST be `ref()` bindings: a plain `let` is never populated by
// Vue (the ref stays null → no pointer handlers → no drawing).
const canvasEl = ref<HTMLCanvasElement | null>(null);
onMounted(() => {
  // The app session OWNS the socket → board attachment (T33 App.vue) and does
  // full cleanup on room leave. Here we only bind the canvas element (the
  // element is recreated on each mount) and repaint the current board so a
  // late join / re-entry sees the whole drawing (R12). We deliberately do NOT
  // call `board.detach()` on unmount: that would drop the socket too and break
  // "play again" (C6) — `attachCanvas` is idempotent, so re-entry just rebinds.
  props.board.attachCanvas(canvasEl.value);
  props.board.redraw();
});

// --------------------------------------------------------------- guess box
const guessText = ref('');
const guessInput = ref<HTMLInputElement | null>(null);
const submitting = ref(false);

async function submitGuess(): Promise<void> {
  if (!box.value.canGuess || submitting.value) return;
  const word = guessText.value.trim();
  if (word === '') return;
  submitting.value = true;
  try {
    await props.guess(word);
  } finally {
    submitting.value = false;
    // C5: rapid wrong guesses OK — clear and keep focus for the next try.
    // (If I solved it, `guess:accepted` locks the box; focusing a disabled
    // input is a harmless no-op.)
    guessText.value = '';
    guessInput.value?.focus();
  }
}

function onGuessKeydown(event: KeyboardEvent): void {
  if (event.key === 'Enter') {
    event.preventDefault();
    void submitGuess();
  }
}
</script>

<template>
  <section
    class="gameview"
    aria-label="Game"
  >
    <header class="gameview__head">
      <div class="gameview__word">
        <template v-if="isDrawer">
          <span class="muted">Draw:</span>
          <strong class="gameview__word--full">
            {{ state.word }}
          </strong>
        </template>
        <template v-else>
          <span
            class="gameview__word__mask"
            aria-label="Word being guessed"
          >
            <span
              v-for="(slot, i) in wordSlots"
              :key="slot === '' ? `blank-${i}` : `lit-${slot}-${i}`"
              class="gameview__word__slot"
              :class="{ 'gameview__word__slot--blank': slot === '' }"
            >
              {{ slot }}
            </span>
          </span>
          <span
            v-if="wordSlots.length === 0"
            class="muted"
          >
            Guess the word…
          </span>
        </template>
      </div>

      <div
        class="gameview__clock"
        :class="{ 'gameview__clock--urgent': box.urgent }"
        aria-label="Time remaining"
      >
        {{ clock }}
      </div>

      <p
        v-if="turnLabel !== ''"
        class="gameview__turn"
      >
        {{ turnLabel }}
      </p>
    </header>

    <div class="gameview__body">
      <!-- Canvas (both views) + tools (drawer, C4/C7) -->
      <div class="gameview__board">
        <canvas
          ref="canvasEl"
          class="gameview__canvas"
          width="800"
          height="450"
          aria-label="Shared drawing board"
        />
        <Toolbar
          v-if="isDrawer"
          :board="board"
          :is-host="isHost"
          @clear="clearBoard"
        />
      </div>

      <!-- Guesser (C5): "got it!" banner, guess box, wrong-guess feed -->
      <div
        v-if="!isDrawer"
        class="gameview__guess"
      >
        <p
          v-if="box.banner !== null"
          class="gameview__banner"
          role="status"
        >
          {{ box.banner }}
        </p>

        <div
          class="gameview__guessbox"
          :class="{
            'gameview__guessbox--urgent': box.urgent,
            'gameview__guessbox--locked': box.locked,
          }"
        >
          <input
            ref="guessInput"
            v-model="guessText"
            type="text"
            class="gameview__guessbox__input"
            :disabled="!box.canGuess"
            :placeholder="box.locked
              ? 'You got it!'
              : box.canGuess
                ? 'Type a guess and press Enter'
                : 'Waiting for the turn…'"
            autocomplete="off"
            spellcheck="false"
            aria-label="Guess the word"
            @keydown="onGuessKeydown"
          >
        </div>

        <div class="gameview__feed">
          <p
            v-if="feed.length === 0"
            class="muted"
          >
            No wrong guesses yet.
          </p>
          <ul
            v-else
            class="gameview__feed__list"
            aria-label="Wrong guesses"
          >
            <li
              v-for="row in feed"
              :key="row.key"
              class="gameview__feed__row"
            >
              <img
                v-if="row.avatar !== null"
                :src="row.avatar"
                class="gameview__feed__avatar"
                alt=""
                width="24"
                height="24"
              >
              <span
                v-else
                class="gameview__feed__avatar gameview__feed__avatar--initials"
                aria-hidden="true"
              >
                {{ row.initials }}
              </span>
              <span class="gameview__feed__name">
                {{ row.name }}
              </span>
              <span class="gameview__feed__guess">
                “{{ row.guess }}”
              </span>
            </li>
          </ul>
        </div>
      </div>

      <!-- C5 side list: avatar+name+live score, drawer marked, solved ✓ -->
      <aside
        class="gameview__side"
        aria-label="Players"
      >
        <ul class="gameview__side__list">
          <li
            v-for="row in side"
            :key="row.key"
            class="gameview__side__row"
            :class="{
              'gameview__side__row--drawer': row.isDrawer,
              'gameview__side__row--self': row.isSelf,
            }"
          >
            <img
              v-if="row.avatar !== null"
              :src="row.avatar"
              class="gameview__side__avatar"
              alt=""
              width="28"
              height="28"
            >
            <span
              v-else
              class="gameview__side__avatar gameview__side__avatar--initials"
              aria-hidden="true"
            >
              {{ row.initials }}
            </span>
            <span class="gameview__side__name">
              {{ row.name }}
            </span>
            <span
              v-if="row.isDrawer"
              class="gameview__side__tag"
              aria-label="Drawing"
            >
              ✎
            </span>
            <span
              v-if="row.isSolved"
              class="gameview__side__tag gameview__side__tag--solved"
              aria-label="Solved"
            >
              ✓
            </span>
            <span class="gameview__side__score">
              {{ row.score }}
            </span>
          </li>
        </ul>
      </aside>
    </div>

    <div class="gameview__actions">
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
.gameview {
  display: flex;
  flex-direction: column;
  gap: 1rem;
  animation: view-in 0.3s ease both;
}
.gameview__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  flex-wrap: wrap;
}
.gameview__word {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  min-height: 2.4rem;
}
.gameview__word--full {
  font-size: 1.6rem;
  letter-spacing: 0.02em;
}
.gameview__word__mask {
  display: inline-flex;
  gap: 0.3rem;
}
.gameview__word__slot {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 1.6rem;
  height: 1.6rem;
  padding: 0 0.2rem;
  font-size: 1.2rem;
  font-weight: 700;
  text-transform: uppercase;
  border-bottom: 3px solid var(--border, #d0d5dd);
}
/* A letter just appeared in its slot: pop it in. The v-for key changes when a
   slot flips from blank to lit, remounting the span so the animation reples. */
.gameview__word__slot:not(.gameview__word__slot--blank) {
  animation: slot-pop 0.35s cubic-bezier(0.34, 1.56, 0.64, 1) both;
  color: var(--accent, #4f46e5);
}
/* Hidden-letter slots keep the SAME underline as revealed ones (R22: the
   guesser sees an underscore skeleton, e.g. `D _ G` — the blanks are the
   underscores). Do NOT make the blank border transparent. */
.gameview__clock {
  font-size: 2rem;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  padding: 0.2rem 0.7rem;
  border-radius: 10px;
  border: 2px solid var(--border, #d0d5dd);
}
.gameview__clock--urgent {
  color: var(--danger, #d64545);
  border-color: var(--danger, #d64545);
  animation: clock-pulse 1s ease-in-out infinite;
}
.gameview__turn {
  margin: 0;
  color: var(--muted, #6b7280);
}
.gameview__body {
  display: grid;
  grid-template-columns: minmax(0, 2fr) minmax(14rem, 1fr);
  gap: 1rem;
  align-items: start;
}
@media (max-width: 720px) {
  .gameview__body {
    grid-template-columns: 1fr;
  }
}
.gameview__board {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  min-width: 0;
}
.gameview__canvas {
  width: 100%;
  max-width: 800px;
  height: auto;
  border: 1px solid var(--border, #d0d5dd);
  border-radius: 10px;
  background: #fff;
  touch-action: none;
  cursor: crosshair;
}
.gameview__guess {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
}
.gameview__banner {
  margin: 0;
  padding: 0.6rem 0.8rem;
  font-weight: 700;
  color: var(--success, #2f9e44);
  border: 1px solid var(--success, #2f9e44);
  border-radius: 8px;
  animation: banner-pop 0.35s cubic-bezier(0.34, 1.56, 0.64, 1) both;
}
.gameview__guessbox {
  border: 2px solid var(--border, #d0d5dd);
  border-radius: 10px;
  padding: 0.3rem;
}
.gameview__guessbox--locked {
  border-color: var(--success, #2f9e44);
  background: rgba(47, 158, 68, 0.08);
}
.gameview__guessbox--urgent {
  animation: guessblink 1s steps(1, end) infinite;
}
@keyframes guessblink {
  0%,
  100% {
    border-color: var(--danger, #d64545);
    box-shadow: 0 0 0 2px rgba(214, 69, 69, 0.35);
  }
  50% {
    border-color: var(--border, #d0d5dd);
    box-shadow: none;
  }
}
.gameview__guessbox__input {
  width: 100%;
  font: inherit;
  padding: 0.5rem 0.6rem;
  border: none;
  background: transparent;
  color: inherit;
}
.gameview__guessbox__input:focus {
  outline: none;
}
.gameview__feed {
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
}
.gameview__feed__list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
  max-height: 14rem;
  overflow-y: auto;
}
.gameview__feed__row {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  opacity: 0.7;
  animation: feed-in 0.3s ease both;
}
.gameview__feed__avatar,
.gameview__side__avatar {
  width: 28px;
  height: 28px;
  border-radius: 50%;
  object-fit: cover;
  flex: none;
}
.gameview__feed__avatar--initials,
.gameview__side__avatar--initials {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: var(--accent, #4f7cff);
  color: #fff;
  font-weight: 700;
}
.gameview__feed__name {
  font-weight: 500;
  overflow-wrap: anywhere;
}
.gameview__feed__guess {
  color: var(--muted, #6b7280);
  overflow-wrap: anywhere;
}
.gameview__side {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}
.gameview__side__list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
}
.gameview__side__row {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  padding: 0.4rem 0.5rem;
  border-radius: 8px;
  background: var(--panel, rgba(127, 127, 127, 0.08));
}
.gameview__side__row--drawer {
  outline: 2px solid var(--accent, #4f7cff);
}
.gameview__side__row--self {
  box-shadow: inset 0 0 0 1px var(--muted, #9aa0a6);
}
.gameview__side__name {
  font-weight: 500;
  overflow-wrap: anywhere;
  flex: 1;
}
.gameview__side__tag {
  font-size: 1rem;
}
.gameview__side__tag--solved {
  color: var(--success, #2f9e44);
}
.gameview__side__score {
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  margin-left: auto;
}
.gameview__actions {
  display: flex;
  gap: 0.5rem;
}
</style>
