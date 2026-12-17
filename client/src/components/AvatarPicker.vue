<script setup lang="ts">
// T11 (C1, R6): optional avatar picker — paste an image or browse a file.
// Thin by design: the only logic is turning a File into a data URL
// (FileReader) and surfacing it. Downsizing to the 64×64 / ≤16 KB budget
// (R6) arrives in T12 (`client/src/lib/avatarImage.ts`); until then the
// SERVER is the authority and rejects oversized avatars without blocking
// the join (R6). No canvas here, no state beyond the current data URL.
import { onBeforeUnmount, onMounted, ref } from 'vue';

const props = defineProps<{
  /** Current avatar as data URL, or null for none (initials fallback, R6). */
  modelValue: string | null;
}>();

const emit = defineEmits<{
  'update:modelValue': [value: string | null];
}>();

const fileInput = ref<HTMLInputElement | null>(null);
const reading = ref(false);

function pickFile(): void {
  fileInput.value?.click();
}

function clear(): void {
  emit('update:modelValue', null);
}

function readAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
    reader.onerror = () => resolve('');
    reader.readAsDataURL(file);
  });
}

async function acceptFile(file: File | null): Promise<void> {
  if (file === null || reading.value) return;
  reading.value = true;
  try {
    const dataUrl = await readAsDataUrl(file);
    if (dataUrl !== '') {
      emit('update:modelValue', dataUrl);
    }
  } finally {
    reading.value = false;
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
