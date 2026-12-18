<!-- eslint-disable vue/multi-word-component-names -- reason: task T21 specifies components/Toolbar.vue -->
<script setup lang="ts">
// T21 (C7, R15, R16): the drawing toolbar.
//
// Thin + presentational — tool/size/colour are LOCAL UI state owned by the
// useCanvas instance (T20, R15); the 12 swatches and 3 sizes come from the
// tested lib modules (T19 palette, T20 BRUSH_SIZES). The host-only "Clear
// board" button (R17) just emits; the socket ack + broadcast are the
// server's job (T16).
import { BRUSH_SIZES, type UseCanvas } from '../composables/useCanvas.ts';
import { PALETTE } from '../lib/palette.ts';

defineProps<{
  /** The useCanvas instance (owns tool/size/colour state). */
  board: UseCanvas;
  /** Whether this seat holds the host seat (R17: only the host may clear). */
  isHost: boolean;
}>();

const emit = defineEmits<{
  /** Host wants to clear the board (R17). */
  clear: [];
}>();
</script>

<template>
  <div
    class="toolbar"
    role="toolbar"
    aria-label="Drawing tools"
  >
    <!-- Tools (R15): pen, fill, eraser -->
    <div
      class="toolbar__group"
      role="group"
      aria-label="Tool"
    >
      <button
        type="button"
        class="btn"
        :class="{ 'btn--active': board.tool.value === 'pen' }"
        :aria-pressed="board.tool.value === 'pen'"
        @click="board.setTool('pen')"
      >
        Pen
      </button>
      <button
        type="button"
        class="btn"
        :class="{ 'btn--active': board.tool.value === 'fill' }"
        :aria-pressed="board.tool.value === 'fill'"
        @click="board.setTool('fill')"
      >
        Fill
      </button>
      <button
        type="button"
        class="btn"
        :class="{ 'btn--active': board.tool.value === 'eraser' }"
        :aria-pressed="board.tool.value === 'eraser'"
        @click="board.setTool('eraser')"
      >
        Eraser
      </button>
    </div>

    <!-- Sizes (R15): exactly 3 -->
    <div
      class="toolbar__group"
      role="group"
      aria-label="Brush size"
    >
      <button
        v-for="(size, index) in BRUSH_SIZES"
        :key="`size-${index}`"
        type="button"
        class="btn btn--size"
        :class="{ 'btn--active': board.width.value === size }"
        :aria-pressed="board.width.value === size"
        :aria-label="`Brush size ${index + 1} of ${BRUSH_SIZES.length}`"
        @click="board.setWidth(index)"
      >
        <span
          class="toolbar__dot"
          :style="{ width: `${6 + index * 4}px`, height: `${6 + index * 4}px` }"
          aria-hidden="true"
        />
      </button>
    </div>

    <!-- Swatches (R16): exactly the 12 fixed colors, one-click, no picker -->
    <div
      class="toolbar__group"
      role="group"
      aria-label="Color"
    >
      <button
        v-for="swatch in PALETTE"
        :key="swatch"
        type="button"
        class="btn btn--swatch"
        :class="{ 'btn--active': board.color.value === swatch }"
        :style="{ backgroundColor: swatch }"
        :aria-pressed="board.color.value === swatch"
        :aria-label="`Color ${swatch}`"
        @click="board.setColor(swatch)"
      />
    </div>

    <!-- Clear (R17): host only -->
    <button
      v-if="isHost"
      type="button"
      class="btn btn--danger"
      @click="emit('clear')"
    >
      Clear board
    </button>
  </div>
</template>

<style scoped>
.toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.75rem 1rem;
  padding: 0.6rem 0.8rem;
  border: 1px solid var(--border, #d0d5dd);
  border-radius: 10px;
}
.toolbar__group {
  display: flex;
  align-items: center;
  gap: 0.35rem;
}
.btn--size {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 34px;
  height: 34px;
  /* The global .btn padding (1rem sides) would consume the whole fixed 34px
     width (border-box), squeezing the size dot to 0 — reset it here. */
  padding: 0;
}
.toolbar__dot {
  display: inline-block;
  border-radius: 50%;
  background: currentColor;
}
.btn--swatch {
  width: 26px;
  height: 26px;
  border-radius: 6px;
  border: 2px solid rgba(127, 127, 127, 0.4);
}
.btn--active {
  outline: 2px solid var(--accent, #4f7cff);
  outline-offset: 1px;
}
</style>
