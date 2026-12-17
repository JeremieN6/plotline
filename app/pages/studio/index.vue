<template>
  <div class="space-y-6 font-ui">
    <header class="rounded-ui-card border border-ui-line bg-ui-surface p-5">
      <p class="text-xs font-semibold uppercase tracking-[0.08em] text-ui-accent">Studio</p>
      <h1 class="mt-1 text-2xl font-bold tracking-[-0.01em] text-ui-ink">Que veux-tu créer ?</h1>
      <p class="mt-2 text-sm text-ui-ink-2">Chaque format a sa page, ses réglages et son coût. Choisis celui qui correspond à ta publication.</p>
    </header>

    <ul class="grid gap-4 sm:grid-cols-2">
      <li v-for="format in formats" :key="format.to">
        <NuxtLink
          :to="format.to"
          class="group flex h-full flex-col rounded-ui-card border border-ui-line bg-ui-surface p-5 transition-colors hover:border-ui-accent/40 focus-visible:border-ui-accent focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ui-accent/20"
        >
          <span class="flex h-10 w-10 items-center justify-center rounded-ui-ctl bg-ui-accent-soft text-ui-accent-ink">
            <Icon :name="format.icon" class="h-5 w-5" />
          </span>
          <h2 class="mt-3 text-[15px] font-semibold text-ui-ink">{{ format.title }}</h2>
          <p class="mt-1 text-sm leading-6 text-ui-ink-2">{{ format.text }}</p>
          <p class="mt-3 text-xs text-ui-ink-muted">{{ format.examples }}</p>
          <p class="mt-auto pt-4 font-ui-mono text-xs font-medium text-ui-ink-muted">{{ format.cost }}</p>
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
    text: 'Un post, un carrousel ou un portrait de ta persona, avec les assets de ta bibliothèque (voiture, lieu, bijou…).',
    examples: 'Prompt libre, portrait, selfie, éditorial, poses.',
    cost: 'Environ 0,05 à 0,14 $ par image',
  },
  {
    to: '/studio/video',
    icon: 'lucide:clapperboard',
    title: 'Vidéo IA',
    text: 'Une scène générée par un modèle vidéo : ta persona qui parle, un vlog, un scénario, un podcast.',
    examples: 'Prompt libre, vlog, scénario, podcast, avis parlé, food ad, UGC.',
    cost: 'À partir d’environ 0,07 $ la seconde',
  },
  {
    to: '/studio/faceless',
    icon: 'lucide:captions',
    title: 'Vidéo faceless',
    text: 'Une voix off, des cartes animées et un avatar, dans la direction artistique de ta persona. Aucun modèle vidéo.',
    examples: 'Articles, astuces, listes, classements, ta propre voix.',
    cost: 'Quelques centimes de texte et de voix',
  },
  {
    to: '/studio/broll',
    icon: 'lucide:film',
    title: 'Vidéo B-roll',
    text: 'Une voix off sur ta persona face caméra (caméra fixe) et des images animées qui illustrent ce qui est dit. Claude challenge ton idée.',
    examples: 'Enseignements, routines, coulisses.',
    cost: 'Environ 0,80 $ pour 15 à 20 secondes',
  },
]
</script>
