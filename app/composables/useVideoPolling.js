import { onBeforeUnmount, ref } from 'vue'

/**
 * Suivi d'une video en cours de generation : interroge /api/content/:id/status toutes les 5 s jusqu'a la fin,
 * annonce le resultat (succes ou echec) par un toast, et s'arrete quand la page se ferme.
 * `pushToast` vient de useUiFeedback() (passe par l'appelant pour rester testable et sans dependance cachee).
 */
export function useVideoPolling({ pushToast }) {
  const videoPolling = ref({ active: false, contentId: null, intervalId: null })
  const videoResult = ref(null)

  function clearVideoPolling() {
    if (videoPolling.value.intervalId) {
      clearInterval(videoPolling.value.intervalId)
      videoPolling.value.intervalId = null
    }
    videoPolling.value.active = false
    videoPolling.value.contentId = null
  }

  async function pollVideoStatus(contentId) {
    try {
      const status = await $fetch(`/api/content/${contentId}/status`)
      if (status?.done) {
        clearVideoPolling()
        videoResult.value = status

        // Un contenu peut revenir en PENDING tout en portant une erreur: la
        // generation a echoue et l ancien rendu a ete conserve. Sans ce test, cet
        // echec s annoncait comme un succes.
        if (status.failed) {
          const detail = status.errorMessage || 'Génération vidéo échouée.'
          pushToast({
            title: 'Génération échouée',
            message: status.keptPreviousRender ? `${detail} Ton rendu précédent est conservé.` : detail,
            tone: 'error',
          })
        } else {
          pushToast({ title: 'Vidéo prête !', message: 'Ta vidéo est disponible dans Mes créations.', tone: 'success' })
        }
      }
    } catch {
      // Ignore les erreurs transitoires du polling
    }
  }

  function startVideoPolling(contentId) {
    clearVideoPolling()
    videoResult.value = null
    videoPolling.value.active = true
    videoPolling.value.contentId = contentId
    videoPolling.value.intervalId = setInterval(() => pollVideoStatus(contentId), 5000)
    // Premier check immédiat
    pollVideoStatus(contentId)
  }

  onBeforeUnmount(() => {
    clearVideoPolling()
  })

  return { videoPolling, videoResult, startVideoPolling, clearVideoPolling }
}
