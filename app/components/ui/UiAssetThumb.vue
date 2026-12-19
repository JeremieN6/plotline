<template>
  <div class="relative aspect-[4/5] w-full overflow-hidden rounded-ui-ctl border border-ui-line bg-ui-subtle font-ui">
    <!-- Image : alt vide, le nom est toujours dans la légende (jamais de texte alternatif visible si l'image échoue). -->
    <img
      v-if="!failed && source"
      :key="source"
      :src="source"
      alt=""
      loading="lazy"
      decoding="async"
      class="absolute inset-0 h-full w-full transition-opacity duration-150"
      :class="[contain ? 'object-contain p-2' : 'object-cover', loaded ? 'opacity-100' : 'opacity-0']"
      @load="loaded = true"
      @error="onError"
    >
    <div v-if="!failed && !loaded" class="absolute inset-0 animate-pulse bg-ui-line-soft" role="status" aria-label="Chargement de l’image" />

    <div v-if="failed" class="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-ui-subtle p-3 text-center">
      <Icon name="lucide:image-off" class="h-6 w-6 text-ui-ink-muted" aria-hidden="true" />
      <p class="text-xs font-semibold text-ui-ink-2">Image introuvable</p>
      <div v-if="actions" class="flex flex-wrap justify-center gap-1.5">
        <button type="button" class="min-h-[32px] rounded-ui-ctl border border-ui-line-input bg-ui-surface px-2.5 text-xs font-semibold text-ui-ink-2 transition-colors hover:bg-ui-subtle focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ui-accent/20" @click="$emit('reimport')">Réimporter</button>
        <button type="button" class="min-h-[32px] rounded-ui-ctl border border-ui-line-input bg-ui-surface px-2.5 text-xs font-semibold text-ui-danger-ink transition-colors hover:bg-ui-danger-soft focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ui-accent/20" @click="$emit('remove')">Retirer</button>
      </div>
    </div>
  </div>
</template>

<script setup>
import { computed, ref, watch } from 'vue'
import { thumbnailUrlFor } from '../../utils/mediaThumb.js'

// Vignette 4:5 d'une image de bibliothèque. États : chargement (bloc qui pulse), prête, erreur (« Image introuvable »,
// icône image-off, actions facultatives). Source = miniature de 320 px quand elle existe, sinon l'original ;
// si la miniature échoue, on retente l'original avant de passer en erreur.
// `contain` (maquette, capture, logo) : image entière sur fond neutre ; sinon `cover` (photo réaliste).
const props = defineProps({
  url: { type: String, default: '' },
  kind: { type: String, default: 'photo' },
  actions: { type: Boolean, default: true },
})
defineEmits(['reimport', 'remove'])

const thumb = computed(() => thumbnailUrlFor(props.url))
const useOriginal = ref(false)
const failed = ref(false)
const loaded = ref(false)
const contain = computed(() => props.kind === 'mockup' || props.kind === 'logo')
const source = computed(() => (!useOriginal.value && thumb.value ? thumb.value : props.url))

watch(() => props.url, () => {
  useOriginal.value = false
  failed.value = false
  loaded.value = false
})

function onError() {
  if (!useOriginal.value && thumb.value) {
    useOriginal.value = true
    return
  }
  failed.value = true
}
</script>
