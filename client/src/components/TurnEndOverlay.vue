<!-- eslint-disable vue/multi-word-component-names -- reason: task T34 specifies components/TurnEndOverlay.vue -->
<script setup lang="ts">
// T34 (C6): the turn-end overlay — the word, who solved, and the points.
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
  /** The turn-end facts (word, solvers, per-solver points). */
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
          v-for="line in solvers"
          :key="line.key"
          class="tend__solver"
        >
          <span class="tend__solver__name">
            {{ line.name }}
          </span>
          <span class="tend__solver__points">+{{ line.points }}</span>
        </li>
      </ul>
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
</style>
