<template>
  <div class="space-y-2 rounded-ui-card border border-ui-line-soft bg-ui-subtle p-3 font-ui">
    <div class="flex flex-wrap items-center justify-between gap-2">
      <label :for="id" class="text-[13px] font-semibold text-ui-ink">Consignes</label>
      <slot name="extra" />
    </div>
    <div v-if="suggestions.length" class="flex flex-wrap gap-1.5">
      <button
        v-for="suggestion in suggestions"
        :key="suggestion"
        type="button"
        class="rounded-full border border-ui-line-input bg-ui-surface px-3 py-1.5 text-left text-xs text-ui-ink-2 transition-colors hover:bg-ui-subtle focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ui-accent/20"
        @click="emit('update:modelValue', suggestion)"
      >
        {{ suggestion }}
      </button>
    </div>
    <UiTextarea :id="id" :model-value="modelValue" :rows="2" :maxlength="1000" :placeholder="placeholder" @update:model-value="emit('update:modelValue', $event)" />
    <slot name="options" />
    <UiButton :variant="primary ? 'primary' : 'secondary'" size="sm" :loading="loading" :disabled="disabled || !modelValue.trim()" @click="emit('submit', modelValue.trim())">
      {{ loading ? loadingLabel : submitLabel }}
    </UiButton>
  </div>
</template>

<script setup>
import { useId } from 'vue'

// « Consignes » en langage naturel a Claude : un seul composant pour la relecture du plan et la retouche.
defineProps({
  modelValue: { type: String, default: '' },
  suggestions: { type: Array, default: () => [] },
  placeholder: { type: String, default: '' },
  submitLabel: { type: String, required: true },
  // Bouton principal : seulement quand c est l action de l ecran (page Video).
  primary: { type: Boolean, default: false },
  loadingLabel: { type: String, default: 'En cours…' },
  loading: { type: Boolean, default: false },
  disabled: { type: Boolean, default: false },
})
const emit = defineEmits(['update:modelValue', 'submit'])

const id = useId()
</script>
