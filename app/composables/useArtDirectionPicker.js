import { computed, ref, watch } from 'vue'

/**
 * Direction artistique d'une scene video (Video Scenario) et ses reglages.
 *
 * Par defaut la DA fournit tout ; une phrase libre (Claude choisit les options, jamais de texte libre dans
 * le prompt) ou les menus du repli permettent de changer un detail. Aucune donnee enregistree : tout vit
 * le temps de la page. `artDirections` : ref de la liste servie par /api/widgets (useWidgets).
 */
export function useArtDirectionPicker({ artDirections }) {
  const { assistArtDirection } = usePromptAssist()

  const selectedArtDirectionId = ref('')
  const selectedArtDirection = computed(() => artDirections.value.find((item) => item.id === selectedArtDirectionId.value) || null)

  const artDirectionParams = ref({})
  const artChangeRequest = ref('')
  const artChangeLoading = ref(false)
  const artChangeMessage = ref('')
  const artChangeError = ref('')

  function defaultArtParams(direction) {
    const values = {}
    for (const parameter of direction?.parameters || []) values[parameter.key] = parameter.default
    return values
  }

  // Resume lisible des reglages en cours : « Decor : ... · Lumiere : ... ».
  const artDirectionSummary = computed(() => {
    const direction = selectedArtDirection.value
    if (!direction?.parameters) return ''
    return direction.parameters
      .map((parameter) => {
        const option = parameter.options.find((item) => item.id === artDirectionParams.value[parameter.key])
        return `${parameter.label} : ${option?.label || '-'}`
      })
      .join(' · ')
  })

  async function applyArtChangeRequest() {
    const direction = selectedArtDirection.value
    const request = artChangeRequest.value.trim()
    if (!direction?.parameters || !request || artChangeLoading.value) return
    artChangeLoading.value = true
    artChangeError.value = ''
    artChangeMessage.value = ''
    try {
      const result = await assistArtDirection({
        artDirectionId: direction.id,
        request,
        currentParams: artDirectionParams.value,
      })
      artDirectionParams.value = { ...defaultArtParams(direction), ...result.params }
      const changedText = (result.changed || []).map((item) => `${item.label} : ${item.value}`).join(' · ')
      artChangeMessage.value = changedText
        ? `Changé : ${changedText}.${result.note ? ` ${result.note}` : ''}`
        : (result.note || 'Rien à changer pour cette demande.')
      artChangeRequest.value = ''
    } catch (err) {
      artChangeError.value = err?.data?.statusMessage || err?.statusMessage || 'Réglage impossible pour le moment.'
    } finally {
      artChangeLoading.value = false
    }
  }

  // Changer de DA remet ses valeurs par defaut.
  watch(selectedArtDirectionId, () => {
    artDirectionParams.value = defaultArtParams(selectedArtDirection.value)
    artChangeRequest.value = ''
    artChangeMessage.value = ''
    artChangeError.value = ''
  })

  return {
    selectedArtDirectionId,
    selectedArtDirection,
    artDirectionParams,
    artChangeRequest,
    artChangeLoading,
    artChangeMessage,
    artChangeError,
    artDirectionSummary,
    defaultArtParams,
    applyArtChangeRequest,
  }
}
