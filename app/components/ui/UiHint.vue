<template>
  <div class="font-ui">
    <button
      type="button"
      class="inline-flex min-h-11 items-center gap-2 rounded-ui-ctl text-xs font-semibold text-ui-ink-2 hover:text-ui-ink focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ui-accent/20"
      :aria-expanded="open ? 'true' : 'false'"
      :aria-controls="id"
      @click="open = !open"
    >
      <span class="inline-flex h-5 w-5 items-center justify-center rounded-full border border-ui-line-input bg-ui-surface" aria-hidden="true">?</span>
      {{ label }}
    </button>
    <div v-show="open" :id="id" class="rounded-ui-ctl bg-ui-subtle p-3 text-xs leading-5 text-ui-ink-2">
      <slot />
    </div>
  </div>
</template>

<script setup>
import { ref, useId } from 'vue'

// Aide longue (syntaxe, explication) rangee derriere un « ? » : les textes d ecran restent courts.
defineProps({
  label: { type: String, default: 'Aide' },
})

const id = useId()
const open = ref(false)
</script>
