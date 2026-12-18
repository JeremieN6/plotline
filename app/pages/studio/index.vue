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

// Coûts indicatifs, à vérifier sur les consoles des fournisseurs.
const formats = [
  {
    to: '/studio/image',
    icon: 'lucide:image',
    title: 'Image',
    text: 'Un post, un carrousel ou un portrait de ta persona, avec les assets de ta bibliothèque.',
    cost: 'Environ 0,05 à 0,14 $ par image',
  },
  {
    to: '/studio/video',
    icon: 'lucide:clapperboard',
    title: 'Vidéo IA',
    text: 'Une scène générée par un modèle vidéo : persona qui parle, vlog, scénario, podcast.',
    cost: 'À partir d’environ 0,07 $ la seconde',
  },
  {
    to: '/studio/faceless',
    icon: 'lucide:captions',
    title: 'Vidéo faceless',
    text: 'Voix off, cartes animées et avatar dans la DA de ta persona. Articles, astuces, classements.',
    cost: 'Quelques centimes de texte et de voix',
  },
  {
    to: '/studio/broll',
    icon: 'lucide:film',
    title: 'Vidéo B-roll',
    text: 'Voix off sur ta persona face caméra et images animées qui illustrent le propos.',
    cost: 'Environ 0,80 $ pour 15 à 20 secondes',
  },
]
</script>
