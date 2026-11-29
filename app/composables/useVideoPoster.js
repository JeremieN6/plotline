import { computed, ref, watch } from 'vue'
import { thumbnailUrlFor } from '~/utils/mediaThumb'

// Lecteur d une video : sa miniature sert d affiche et la video n est telechargee qu au lancement de la lecture.
// Sans miniature (fichier ancien ou creation ratee), retour au chargement habituel.
export function useVideoPoster(source) {
  const missing = ref(false)
  const thumb = computed(() => thumbnailUrlFor(source()))

  watch(thumb, (url) => {
    missing.value = false
    if (!url || !import.meta.client) return
    const probe = new Image()
    probe.onerror = () => { if (thumb.value === url) missing.value = true }
    probe.src = url
  }, { immediate: true })

  const poster = computed(() => (missing.value ? '' : thumb.value))
  const preload = computed(() => (poster.value ? 'none' : 'metadata'))
  return { poster, preload }
}
