import { computed, ref, watch } from 'vue'

// Lecteur d une video : l image d apercu enregistree avec le contenu (`posterUrl`) sert d affiche et la video n est
// telechargee qu au lancement de la lecture. Sans apercu enregistre (ou fichier manquant), la video charge ses
// metadonnees et affiche sa premiere image : aucun calcul dans le navigateur.
export function useVideoPoster(source) {
  const missing = ref(false)
  const thumb = computed(() => String(source() || '').trim())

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
