<template>
  <div class="mx-auto max-w-3xl space-y-5 font-ui">
    <header>
      <h1 class="text-2xl font-semibold tracking-[-0.01em] text-ui-ink">Studio</h1>
      <p class="mt-1 text-sm text-ui-ink-2">Choisis le type de contenu. Le coût indicatif est à droite.</p>
    </header>

    <ul class="divide-y divide-ui-line-soft overflow-hidden rounded-ui-card border border-ui-line bg-ui-surface">
      <li v-for="format in formats" :key="format.to">
        <NuxtLink
          :to="format.to"
          class="group flex items-center gap-4 px-4 py-4 transition-colors hover:bg-ui-subtle focus-visible:bg-ui-subtle focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-inset focus-visible:ring-ui-accent/20"
        >
          <span class="flex h-9 w-9 shrink-0 items-center justify-center rounded-ui-ctl bg-ui-subtle text-ui-ink-2 group-hover:bg-ui-surface">
            <Icon :name="format.icon" class="h-[18px] w-[18px]" />
          </span>
          <span class="min-w-0 flex-1">
            <span class="block text-[15px] font-semibold text-ui-ink">{{ format.title }}</span>
            <span class="mt-0.5 block text-sm leading-5 text-ui-ink-2">{{ format.text }}</span>
          </span>
          <span class="hidden shrink-0 text-right font-ui-mono text-xs text-ui-ink-muted sm:block">{{ format.cost }}</span>
          <Icon name="lucide:chevron-right" class="h-4 w-4 shrink-0 text-ui-ink-muted" />
        </NuxtLink>
      </li>
    </ul>
  </div>
</template>

<script setup>
import { useRoute } from 'vue-router'

useSeoMeta({ title: 'Studio' })

// Anciens liens « /studio?edit=<contenu> » (Mes créations) : on ouvre la page du bon format.
const route = useRoute()
// Rendu serveur : un $fetch brut n'envoie pas le cookie de session, useRequestFetch() oui.
const requestFetch = useRequestFetch()
const editId = String(route.query.edit || '').trim()
if (editId) {
  let target = '/studio/image'
  try {
    const content = await requestFetch(`/api/content/${editId}`)
    if (String(content?.format || '').trim().toUpperCase() === 'REEL') target = '/studio/video'
  } catch {
    // Contenu introuvable : la page Image l'affichera comme avant.
  }
  await navigateTo({ path: target, query: { ...route.query } }, { replace: true })
}

const formats = STUDIO_FORMATS

// Dernier format utilisé : on y retourne directement (première visite : on reste sur la liste).
onMounted(() => {
  if (editId) return
  try {
    const last = localStorage.getItem(STUDIO_LAST_FORMAT_KEY)
    if (STUDIO_FORMATS.some((item) => item.to === last)) navigateTo(last, { replace: true })
  } catch { /* stockage indisponible */ }
})
</script>
