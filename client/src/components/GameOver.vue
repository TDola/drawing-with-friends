<!-- eslint-disable vue/multi-word-component-names -- reason: task T34 specifies components/GameOver.vue -->
<script setup lang="ts">
// T34 (C6, R28): the game-over scoreboard + host "play again".
//
// Thin + presentational. The scoreboard is ranked by the pure `rankScoreboard`
// helper (T34, R28: score desc, ties keep join order); positions via
// `placeLabel`. The host sees "Play again" (C6: back to C3 with the previous
// settings pre-filled — the app owns that via `lastSettings`); everyone sees
// "Leave room". Names are plain text (C8, no v-html).

import { computed } from 'vue';
import type { ScoreboardRow } from '../../../shared/src/protocol.ts';
import { placeLabel, rankScoreboard } from '../lib/scoreboard.ts';

interface BoardRow {
  key: string;
  place: string;
  name: string;
  score: number;
  isSelf: boolean;
}

const props = defineProps<{
  /** The final scoreboard (server order; re-ranked defensively here). */
  scoreboard: ScoreboardRow[];
  /** socket id → display name (for names the server left blank). */
  names: Record<string, string>;
  /** Host seat — only the host can "play again" (C6). */
  isHost: boolean;
  /** This socket's id (self mark). */
  mySocketId: string;
}>();

const emit = defineEmits<{
  /** Host: back to C3 with the previous settings pre-filled (C6). */
  playAgain: [];
  /** Any seat: leave the room. */
  leave: [];
}>();

const rows = computed<BoardRow[]>(() =>
  rankScoreboard(props.scoreboard).map((r, i) => ({
    key: r.socketId,
    place: placeLabel(i),
    name: r.name !== '' ? r.name : (props.names[r.socketId] ?? r.socketId),
    score: r.score,
    isSelf: r.socketId === props.mySocketId,
  })),
);

const winner = computed<BoardRow | null>(() => rows.value[0] ?? null);

/** Stagger the scoreboard rows in (capped for long lists). */
function rowStyle(index: number): Record<string, string> {
  return { 'animation-delay': `${Math.min(index, 8) * 60}ms` };
}
</script>

<template>
  <div
    class="gameover"
    role="dialog"
    aria-modal="true"
    aria-label="Game over"
  >
    <div class="gameover__card">
      <p class="gameover__kicker">
        Game over
      </p>

      <p
        v-if="winner !== null"
        class="gameover__winner"
      >
        {{ winner.isSelf ? 'You' : winner.name }} win{{ winner.isSelf ? '' : 's' }} with
        {{ winner.score }} points
      </p>
      <p
        v-else
        class="gameover__winner"
      >
        No scores recorded.
      </p>

      <ol
        class="gameover__board"
        aria-label="Final scoreboard"
      >
        <li
          v-for="(row, i) in rows"
          :key="row.key"
          class="gameover__row"
          :class="{ 'gameover__row--self': row.isSelf }"
          :style="rowStyle(i)"
        >
          <span class="gameover__place">
            {{ row.place }}
          </span>
          <span class="gameover__name">
            {{ row.name }}
            <span
              v-if="row.isSelf"
              class="gameover__selftag"
            >
              (you)
            </span>
          </span>
          <span class="gameover__score">
            {{ row.score }}
          </span>
        </li>
      </ol>

      <div class="gameover__actions">
        <button
          v-if="isHost"
          type="button"
          class="btn btn--primary"
          @click="emit('playAgain')"
        >
          Play again
        </button>
        <button
          type="button"
          class="btn"
          @click="emit('leave')"
        >
          Leave room
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.gameover {
  position: fixed;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 1rem;
  background: rgba(0, 0, 0, 0.55);
  z-index: 50;
  animation: overlay-fade 0.25s ease both;
}
.gameover__card {
  display: flex;
  flex-direction: column;
  gap: 0.9rem;
  align-items: stretch;
  width: 100%;
  max-width: 26rem;
  max-height: 90vh;
  overflow-y: auto;
  padding: 1.5rem 1.8rem;
  border-radius: 16px;
  background: var(--panel-solid, #fff);
  color: #1b1e24;
  box-shadow: 0 12px 40px rgba(0, 0, 0, 0.35);
  animation: card-pop 0.4s cubic-bezier(0.34, 1.56, 0.64, 1) both;
}
.gameover__kicker {
  margin: 0;
  text-align: center;
  color: var(--muted, #6b7280);
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.12em;
  font-size: 0.85rem;
}
.gameover__winner {
  margin: 0;
  text-align: center;
  font-size: 1.15rem;
  font-weight: 700;
}
.gameover__board {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
  counter-reset: none;
}
.gameover__row {
  display: flex;
  align-items: center;
  gap: 0.7rem;
  padding: 0.5rem 0.7rem;
  border-radius: 10px;
  background: rgba(127, 127, 127, 0.1);
  animation: feed-in 0.3s ease both;
}
.gameover__row--self {
  outline: 2px solid var(--accent, #4f7cff);
}
.gameover__place {
  font-weight: 800;
  min-width: 2.2rem;
  color: var(--muted, #6b7280);
}
.gameover__name {
  flex: 1;
  font-weight: 600;
  overflow-wrap: anywhere;
}
.gameover__selftag {
  color: var(--muted, #6b7280);
  font-weight: 500;
}
.gameover__score {
  font-weight: 800;
  font-variant-numeric: tabular-nums;
}
.gameover__actions {
  display: flex;
  gap: 0.5rem;
  justify-content: center;
  margin-top: 0.4rem;
}
</style>
