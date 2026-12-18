<!-- eslint-disable vue/multi-word-component-names -- reason: task T34 specifies components/TurnEndOverlay.vue -->
<script setup lang="ts">
// T34 (C6): the turn-end overlay — the word, who solved, the points, and WHO
// is up next. The server holds the ended turn for a moment before starting the
// next one, so this overlay gets to sit and be read.
//
// Thin + presentational. The overlay shows while `gameStore.lastTurn` is set
// (C6: "turn-end overlay (word, who solved, points) → next turn") and
// disappears automatically when the server starts the next turn
// (`turn:started` clears it) or ends the game (`game:ended`). It is passive —
// the server advances the turn; there is no "continue" button.
//
// Solvers arrive as socket ids (C6/R26); `names` (socket id → name) is a
// plain prop from the app so the names render as plain text (C8, no v-html).

import { computed } from 'vue';
import type { LastTurn } from '../stores/gameStore.ts';

const props = defineProps<{
  /** The turn-end facts (word, solvers, per-solver points, next drawer). */
  turn: LastTurn;
  /** socket id → display name (C8 plain text). */
  names: Record<string, string>;
}>();

interface SolverLine {
  key: string;
  name: string;
  points: number;
}

const solvers = computed<SolverLine[]>(() => {
  const ids: string[] = Array.isArray(props.turn.solvers)
    ? props.turn.solvers.filter((s): s is string => typeof s === 'string')
    : [];
  const points =
    props.turn.points !== null && typeof props.turn.points === 'object'
      ? (props.turn.points as Record<string, number>)
      : {};
  return ids.map((id) => ({
    key: id,
    name: props.names[id] ?? id,
    points: typeof points[id] === 'number' ? points[id] : 0,
  }));
});

const word = computed(() => (typeof props.turn.word === 'string' ? props.turn.word : ''));

// C6: who draws next — resolved from the room's name map; null on the game's
// last turn (the overlay then says so instead).
const nextPlayer = computed<string | null>(() => {
  const id = props.turn.nextDrawer;
  if (typeof id !== 'string' || id === '') return null;
  return props.names[id] ?? null;
});

function solverStyle(index: number): Record<string, string> {
  // Stagger the solver rows in (capped so long lists don't trickle forever).
  return { 'animation-delay': `${Math.min(index, 6) * 60}ms` };
}
</script>

<template>
  <div
    class="tend"
    role="dialog"
    aria-modal="false"
    aria-label="Turn ended"
  >
    <div class="tend__card">
      <p class="tend__kicker">
        Turn over
      </p>
      <p
        class="tend__word"
        role="heading"
        aria-level="2"
      >
        {{ word }}
      </p>

      <p
        v-if="solvers.length === 0"
        class="tend__none"
      >
        No one solved it this turn.
      </p>
      <ul
        v-else
        class="tend__solvers"
        aria-label="Solved by"
      >
        <li
          v-for="(line, i) in solvers"
          :key="line.key"
          class="tend__solver"
          :style="solverStyle(i)"
        >
          <span class="tend__solver__name">
            {{ line.name }}
          </span>
          <span class="tend__solver__points">+{{ line.points }}</span>
        </li>
      </ul>

      <p
        v-if="nextPlayer !== null"
        class="tend__next"
        role="status"
      >
        Next up:
        <strong>{{ nextPlayer }}</strong>
        <span class="tend__next-hint">get ready…</span>
      </p>
      <p
        v-else
        class="tend__next"
        role="status"
      >
        That was the last turn.
      </p>
    </div>
  </div>
</template>

<style scoped>
.tend {
  position: fixed;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 1rem;
  background: rgba(0, 0, 0, 0.45);
  z-index: 40;
  animation: overlay-fade 0.25s ease both;
}
.tend__card {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  align-items: center;
  min-width: 16rem;
  max-width: 26rem;
  padding: 1.5rem 2rem;
  border-radius: 16px;
  background: var(--panel-solid, #fff);
  color: #1b1e24;
  box-shadow: 0 12px 40px rgba(0, 0, 0, 0.3);
  animation: card-pop 0.35s cubic-bezier(0.34, 1.56, 0.64, 1) both;
}
.tend__kicker {
  margin: 0;
  color: var(--muted, #6b7280);
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.08em;
  font-size: 0.8rem;
}
.tend__word {
  margin: 0;
  font-size: 2.2rem;
  font-weight: 800;
  text-transform: uppercase;
  letter-spacing: 0.04em;
}
.tend__none {
  margin: 0;
  color: var(--muted, #6b7280);
}
.tend__solvers {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
  width: 100%;
}
.tend__solver {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  padding: 0.4rem 0.6rem;
  border-radius: 8px;
  background: rgba(127, 127, 127, 0.1);
  animation: feed-in 0.3s ease both;
}
.tend__solver__name {
  font-weight: 600;
  overflow-wrap: anywhere;
}
.tend__solver__points {
  font-weight: 800;
  color: var(--success, #2f9e44);
  font-variant-numeric: tabular-nums;
}
.tend__next {
  margin: 0;
  padding: 0.45rem 0.8rem;
  border-radius: 999px;
  background: rgba(79, 70, 229, 0.12);
  color: var(--accent, #4f46e5);
  font-weight: 600;
  text-align: center;
  animation: next-glow 1.6s ease-in-out infinite;
}
.tend__next strong {
  font-weight: 800;
}
.tend__next-hint {
  display: block;
  font-size: 0.75rem;
  font-weight: 500;
  color: var(--muted, #6b7280);
}
</style>
