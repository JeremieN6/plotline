<template>
  <div class="relative h-full w-full overflow-hidden bg-ui-subtle" @pointerenter="onHover($event, true)" @pointerleave="onHover($event, false)">
    <!-- Echec reel (fichier introuvable, lecture impossible) : jamais affiche quand l image existe. -->
    <div v-if="failed" class="flex h-full w-full flex-col items-center justify-center gap-2 text-center font-ui" :class="compact ? 'p-1' : 'p-4'" :title="compact ? 'Aperçu indisponible' : undefined">
      <svg class="text-ui-ink-muted" :class="compact ? 'h-4 w-4' : 'h-6 w-6'" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <rect x="3" y="5" width="18" height="14" rx="2" stroke="currentColor" stroke-width="1.6" />
        <path d="m3 16 5-5 4 4 3-3 6 6" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" />
      </svg>
      <template v-if="!compact">
        <p class="text-xs text-ui-ink-muted">Aperçu indisponible</p>
        <UiButton size="sm" @click.stop="retry">Réessayer</UiButton>
      </template>
    </div>

    <template v-else-if="src">
      <!-- Image, ou miniature d une video : chargee seulement quand la carte approche de l ecran. -->
      <img
        v-if="thumb || !isVideo"
        :key="`image-${attempt}-${thumb}`"
        ref="imageRef"
        :src="thumb || src"
        :alt="alt"
        class="h-full w-full object-cover"
        loading="lazy"
        decoding="async"
        @load="loaded = true"
        @error="onImageError"
      />
      <!-- Avec miniature, la video n existe que pendant le survol. Sans miniature, elle sert elle-meme d apercu. -->
      <video
        v-if="isVideo && (!thumb || previewing)"
        :key="`video-${attempt}`"
        ref="videoRef"
        :src="src"
        class="h-full w-full object-cover"
        :class="thumb ? ['absolute inset-0 transition-opacity', playing ? 'opacity-100' : 'opacity-0'] : ''"
        :autoplay="previewing"
        muted
        loop
        playsinline
        :preload="thumb ? 'auto' : 'metadata'"
        @loadedmetadata="onMetadata"
        @loadeddata="loaded = true"
        @playing="playing = true"
        @error="onVideoError"
      />
      <!-- Chargement : squelette aux proportions du media. -->
      <div v-if="!loaded" class="absolute inset-0 animate-pulse bg-ui-subtle" role="status" aria-label="Chargement du média" />
    </template>

    <div v-else class="flex h-full w-full items-center justify-center p-4 text-center text-xs text-ui-ink-muted font-ui">Pas de média</div>

    <!-- La duree n est connue qu une fois la video chargee (au survol quand une miniature existe). -->
    <span
      v-if="isVideo && src && !failed && !compact"
      class="pointer-events-none absolute bottom-2 left-2 inline-flex items-center gap-1 rounded-full bg-ui-ink/70 px-2 py-0.5 font-ui text-[11px] font-semibold text-white"
    >
      <svg class="h-2.5 w-2.5" viewBox="0 0 10 10" fill="currentColor" aria-hidden="true"><path d="M2 1.2v7.6L8.4 5z" /></svg>
      <span class="sr-only">Vidéo</span>
      <template v-if="duration">{{ formatDuration(duration) }}</template>
    </span>
  </div>
</template>

<script setup>
import { computed, onMounted, ref, watch } from 'vue'
import { formatDuration } from '~/utils/contentCards'
import { thumbnailUrlFor } from '~/utils/mediaThumb'

// Media d une carte. Une video s ouvre sur son image d apercu enregistree (`poster`, prise a 25 % de la duree a la
// generation) : seule cette petite image est chargee. Sans apercu enregistre, la video charge ses metadonnees
// (preload="metadata") et montre sa premiere image : aucun calcul dans le navigateur. Pas de lecture automatique ;
// au survol de la souris, une pre-lecture muette (desactivee si l utilisateur prefere moins d animations).
const props = defineProps({
  src: { type: String, default: '' },
  isVideo: { type: Boolean, default: false },
  // Image d apercu enregistree avec la video (posterUrl) ; vide = premiere image de la video.
  poster: { type: String, default: '' },
  alt: { type: String, default: 'Aperçu du contenu' },
  // Miniature de la vue liste : pas de texte ni de bouton dans l etat d erreur.
  compact: { type: Boolean, default: false },
})

const failed = ref(false)
const loaded = ref(false)
const attempt = ref(0)
const duration = ref(0)
const videoRef = ref(null)
const imageRef = ref(null)
const thumbMissing = ref(false)
const previewing = ref(false)
const playing = ref(false)

// Video : l apercu enregistre. Image : sa miniature sur le disque du serveur, quand elle existe.
const thumb = computed(() => {
  if (thumbMissing.value) return ''
  return props.isVideo ? String(props.poster || '').trim() : thumbnailUrlFor(props.src)
})

watch(() => props.src, () => {
  failed.value = false
  loaded.value = false
  duration.value = 0
  thumbMissing.value = false
  previewing.value = false
  playing.value = false
})

function onImageError() {
  // Pas de miniature : on retombe sur l original.
  if (thumb.value) {
    thumbMissing.value = true
    loaded.value = false
    previewing.value = false
  } else {
    failed.value = true
  }
}

function onVideoError() {
  if (thumb.value && loaded.value) previewing.value = false
  else failed.value = true
}

// Une image rendue par le serveur peut avoir fini (ou echoue) avant que la page ne soit active.
onMounted(() => {
  const image = imageRef.value
  if (!image?.complete || !image.getAttribute('src')) return
  if (image.naturalWidth) loaded.value = true
  else onImageError()
})

function onMetadata(event) {
  const video = event.target
  duration.value = Number.isFinite(video.duration) ? video.duration : 0
}

function onHover(event, on) {
  // Au doigt, toucher la carte ouvre le detail : inutile de telecharger la video ici.
  if (event.pointerType !== 'mouse' || !props.isVideo || failed.value || !import.meta.client) return
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return
  if (thumb.value) {
    previewing.value = on
    if (!on) playing.value = false
    return
  }
  const video = videoRef.value
  if (!video) return
  if (on) {
    video.play().catch(() => {})
  } else {
    video.pause()
    video.currentTime = 0
  }
}

function retry() {
  failed.value = false
  loaded.value = false
  thumbMissing.value = false
  attempt.value += 1
}
</script>
