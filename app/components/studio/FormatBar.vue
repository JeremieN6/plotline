<template>
  <div class="space-y-2">
    <nav aria-label="Format de contenu" class="hidden gap-1 rounded-ui-card border border-ui-line bg-ui-surface p-1 sm:flex">
      <NuxtLink
        v-for="item in items"
        :key="item.to"
        :to="item.to"
        :aria-current="item.active ? 'page' : undefined"
        class="flex flex-1 items-center justify-center gap-2 rounded-ui-ctl px-3 py-1.5 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ui-accent/20"
        :class="item.active ? 'bg-ui-ink text-ui-surface' : 'text-ui-ink-2 hover:bg-ui-subtle'"
      >
        <Icon :name="item.icon" class="h-4 w-4 shrink-0" aria-hidden="true" />
        {{ item.label }}
      </NuxtLink>
    </nav>
    <div class="sm:hidden">
      <UiSelect
        aria-label="Format de contenu"
        :model-value="current?.to || ''"
        :options="items.map((item) => ({ value: item.to, label: item.label }))"
        @update:model-value="go"
      />
    </div>
    <p v-if="current" class="font-ui-mono text-xs leading-5 text-ui-ink-muted">
      {{ current.text }} · {{ current.cost }}
      <button
        type="button"
        class="ml-1 font-ui text-ui-ink-2 underline underline-offset-2 hover:text-ui-ink focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ui-accent/20"
        @click="compareOpen = true"
      >
        Comparer les formats
      </button>
    </p>

    <UiDrawer v-model:open="compareOpen" title="Comparer les formats" description="Le coût indicatif est à vérifier chez les fournisseurs.">
      <ul class="divide-y divide-ui-line-soft">
        <li v-for="item in items" :key="item.to" class="py-3 first:pt-0">
          <NuxtLink :to="item.to" class="flex items-start gap-3 rounded-ui-ctl focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ui-accent/20" @click="compareOpen = false">
            <span class="flex h-9 w-9 shrink-0 items-center justify-center rounded-ui-ctl bg-ui-subtle text-ui-ink-2">
              <Icon :name="item.icon" class="h-[18px] w-[18px]" aria-hidden="true" />
            </span>
            <span class="min-w-0">
              <span class="block text-[15px] font-semibold text-ui-ink">{{ item.title }}</span>
              <span class="mt-0.5 block text-sm leading-5 text-ui-ink-2">{{ item.text }}</span>
              <span class="mt-1 block font-ui-mono text-xs text-ui-ink-muted">{{ item.cost }}</span>
            </span>
          </NuxtLink>
        </li>
      </ul>
    </UiDrawer>
  </div>
</template>

<script setup>
import { useRoute } from 'vue-router'

const route = useRoute()
const compareOpen = ref(false)
const on = (to) => route.path === to || route.path.startsWith(`${to}/`)
const items = computed(() => STUDIO_FORMATS.map((item) => ({ ...item, active: on(item.to) })))
const current = computed(() => items.value.find((item) => item.active) || null)

function go(to) {
  if (to) navigateTo(to)
}

// Mémorise le dernier format ouvert : /studio y renvoie directement.
watch(current, (item) => {
  if (import.meta.client && item) {
    try { localStorage.setItem(STUDIO_LAST_FORMAT_KEY, item.to) } catch { /* stockage indisponible */ }
  }
}, { immediate: true })
</script>
