<template>
  <nav aria-label="Formats du Studio" class="flex flex-wrap gap-1 rounded-ui-card border border-ui-line bg-ui-surface p-1">
    <NuxtLink
      v-for="item in items"
      :key="item.to"
      :to="item.to"
      :aria-current="isActive(item) ? 'page' : undefined"
      class="rounded-ui-ctl px-3 py-1.5 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ui-accent/20"
      :class="isActive(item) ? 'bg-ui-ink text-ui-surface' : 'text-ui-ink-2 hover:bg-ui-subtle'"
    >
      {{ item.label }}
    </NuxtLink>
  </nav>
</template>

<script setup>
import { useRoute } from 'vue-router'

const route = useRoute()
const items = [
  { to: '/studio/image', label: 'Image' },
  { to: '/studio/video', label: 'Vidéo IA' },
  { to: '/studio/faceless', label: 'Faceless' },
  { to: '/studio/broll', label: 'B-roll' },
]
const isActive = (item) => route.path === item.to || route.path.startsWith(`${item.to}/`)
</script>
