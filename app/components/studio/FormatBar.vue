<template>
  <div class="space-y-2">
    <nav aria-label="Type de contenu" class="flex gap-1 rounded-ui-card border border-ui-line bg-ui-surface p-1">
      <NuxtLink
        v-for="item in families"
        :key="item.to"
        :to="item.to"
        :aria-current="item.active ? 'page' : undefined"
        class="flex-1 rounded-ui-ctl px-3 py-1.5 text-center text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ui-accent/20 sm:flex-none sm:px-6"
        :class="item.active ? 'bg-ui-ink text-ui-surface' : 'text-ui-ink-2 hover:bg-ui-subtle'"
      >
        {{ item.label }}
      </NuxtLink>
    </nav>
    <nav v-if="isVideo" aria-label="Type de vidéo" class="flex flex-wrap gap-1">
      <NuxtLink
        v-for="item in videoTypes"
        :key="item.to"
        :to="item.to"
        :aria-current="item.active ? 'page' : undefined"
        class="rounded-ui-ctl border px-3 py-1 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ui-accent/20"
        :class="item.active ? 'border-ui-ink bg-ui-surface text-ui-ink' : 'border-transparent text-ui-ink-2 hover:bg-ui-subtle'"
      >
        {{ item.label }}
      </NuxtLink>
    </nav>
  </div>
</template>

<script setup>
import { useRoute } from 'vue-router'

const route = useRoute()
const on = (to) => route.path === to || route.path.startsWith(`${to}/`)
const VIDEO = [
  { to: '/studio/video', label: 'Vidéo IA' },
  { to: '/studio/faceless', label: 'Faceless' },
  { to: '/studio/broll', label: 'B-roll' },
]
const isVideo = computed(() => VIDEO.some((item) => on(item.to)))
const families = computed(() => [
  { to: '/studio/image', label: 'Image', active: on('/studio/image') },
  { to: '/studio/video', label: 'Vidéo', active: isVideo.value },
])
const videoTypes = computed(() => VIDEO.map((item) => ({ ...item, active: on(item.to) })))
</script>
