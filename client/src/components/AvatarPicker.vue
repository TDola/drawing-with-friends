<script setup lang="ts">
// T11 (C1, R6) + T12: optional avatar picker — paste an image or browse a file.
// Thin by design: the only logic is surfacing the result of the T12 pipeline
// (`imageToDataUrl` downscales to the 64×64 / ≤16 KB budget, R6) and
// emitting it. The SERVER remains the authority: oversized/invalid avatars
// are rejected without blocking the join (seat kept, no avatar). No canvas
// here, no state beyond the current data URL and a busy flag.
import { onBeforeUnmount, onMounted, ref } from 'vue';
import { imageToDataUrl } from '../lib/avatarImage.ts';

const props = defineProps<{
  /** Current avatar as data URL, or null for none (initials fallback, R6). */
  modelValue: string | null;
}>();

const emit = defineEmits<{
  'update:modelValue': [value: string | null];
}>();

const fileInput = ref<HTMLInputElement | null>(null);
const busy = ref(false);

function pickFile(): void {
  fileInput.value?.click();
}

function clear(): void {
  emit('update:modelValue', null);
}

async function acceptFile(file: File | null): Promise<void> {
  if (file === null || busy.value) return;
  busy.value = true;
  try {
    const result = await imageToDataUrl(file);
    if (result.ok) {
      emit('update:modelValue', result.dataUrl);
    }
  } finally {
    busy.value = false;
  }
}

function onFileChange(event: Event): void {
  const input = event.target as HTMLInputElement;
  const file = input.files !== null && input.files.length > 0 ? input.files[0] ?? null : null;
  input.value = '';
  void acceptFile(file);
}

/** Paste an image anywhere on the page while the picker is mounted. */
function onPaste(event: ClipboardEvent): void {
  const items = event.clipboardData?.items;
  if (items === undefined || items === null) return;
  for (const item of Array.from(items)) {
    if (item.kind === 'file') {
      const file = item.getAsFile();
      if (file !== null) {
        event.preventDefault();
        void acceptFile(file);
        return;
      }
    }
  }
}

onMounted(() => {
  window.addEventListener('paste', onPaste);
});
onBeforeUnmount(() => {
  window.removeEventListener('paste', onPaste);
});
</script>

<template>
  <div class="avatar-picker">
    <div
      v-if="props.modelValue !== null"
      class="avatar-picker__preview"
    >
      <img
        :src="props.modelValue"
        alt="Avatar preview"
        class="avatar-picker__img"
      >
      <button
        type="button"
        class="btn btn--ghost"
        @click="clear"
      >
        Remove
      </button>
    </div>
    <div
      v-else
      class="avatar-picker__empty"
    >
      No avatar yet — your initials will be shown.
    </div>
    <div class="avatar-picker__actions">
      <button
        type="button"
        class="btn"
        @click="pickFile"
      >
        Choose image…
      </button>
      <span class="muted">or paste an image (Ctrl/Cmd+V)</span>
    </div>
    <input
      ref="fileInput"
      type="file"
      accept="image/png,image/jpeg,image/webp"
      class="avatar-picker__file"
      @change="onFileChange"
    >
  </div>
</template>

<style scoped>
.avatar-picker {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}
.avatar-picker__preview {
  display: flex;
  align-items: center;
  gap: 0.75rem;
}
.avatar-picker__img {
  width: 48px;
  height: 48px;
  border-radius: 8px;
  object-fit: cover;
}
.avatar-picker__actions {
  display: flex;
  align-items: center;
  gap: 0.75rem;
}
.avatar-picker__file {
  display: none;
}
</style>
