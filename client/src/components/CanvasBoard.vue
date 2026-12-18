<!-- eslint-disable vue/multi-word-component-names -- reason: task T21 specifies components/CanvasBoard.vue -->
<script setup lang="ts">
// T21 (C4/C5): the drawing surface.
//
// Thin by design — ALL logic lives in tested .ts modules (T20):
//   - useCanvas owns the board state, pointer→socket batching, and the
//     socket→render pipeline (boardOps / canvasRender).
// This component only provides the <canvas> element and attaches it.
import { onBeforeUnmount, onMounted, ref, watch } from 'vue';
import type { GameSocket } from '../composables/useSocket.ts';
import type { UseCanvas } from '../composables/useCanvas.ts';

const props = defineProps<{
  /** The room's socket (null before the join ack settles). */
  socket: GameSocket | null;
  /** The useCanvas instance owned by the app session (T20). */
  board: UseCanvas;
}>();

// Template refs MUST be `ref()` bindings: a plain `let` is never populated by
// Vue (the ref stays null → no pointer handlers → no drawing).
const canvasEl = ref<HTMLCanvasElement | null>(null);

onMounted(() => {
  props.board.attachCanvas(canvasEl.value);
  if (props.socket !== null) {
    props.board.attachSocket(props.socket);
  }
});

// The socket may arrive after mount (late join) or change (reconnect).
watch(
  () => props.socket,
  (socket) => {
    if (socket !== null) {
      props.board.attachSocket(socket);
    }
  },
);

onBeforeUnmount(() => {
  props.board.detach();
});
</script>

<template>
  <div class="board">
    <canvas
      ref="canvasEl"
      class="board__canvas"
      width="800"
      height="450"
      aria-label="Shared drawing board"
    />
  </div>
</template>

<style scoped>
.board {
  display: flex;
  justify-content: center;
}
.board__canvas {
  max-width: 100%;
  height: auto;
  border: 1px solid var(--border, #d0d5dd);
  border-radius: 10px;
  background: #fff;
  touch-action: none;
  cursor: crosshair;
}
</style>
