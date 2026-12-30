<template>
  <div class="space-y-3">
    <UiField
      :label="drawn ? 'Image à dessiner (en français)' : label"
      :for-id="fieldId"
      :hint="drawn ? 'Décris-la en français, avec le texte exact à afficher.' : hint"
    >
      <template #meta>
        <UiMenu
          :items="sourceItems"
          :selected-key="drawn ? 'claude' : 'ai'"
          :label="`Source de l’image : ${drawn ? sourceLabels.claude : sourceLabels.ai}`"
          align="right"
          trigger-class="relative inline-flex items-center gap-1 rounded-ui-ctl px-1 text-xs before:absolute before:-inset-y-3 before:inset-x-0 before:content-[''] hover:bg-ui-subtle"
          @select="chooseSource"
        >
          <template #trigger>
            <span class="text-ui-ink-muted">Source :</span>
            <span class="font-medium text-ui-ink-2">{{ drawn ? sourceLabels.claude : sourceLabels.ai }}</span>
            <Icon name="lucide:chevron-down" class="h-3.5 w-3.5 text-ui-accent" aria-hidden="true" />
          </template>
        </UiMenu>
      </template>
      <UiTextarea
        v-if="drawn || variant === 'plan'"
        :id="fieldId"
        :model-value="drawn ? item.drawingPrompt || '' : item.imagePrompt"
        :rows="drawn ? 3 : 2"
        :maxlength="drawn ? maxDrawing : maxPrompt"
        @update:model-value="emit('patch', drawn ? { drawingPrompt: $event } : { imagePrompt: $event })"
      />
      <UiInput v-else :id="fieldId" :model-value="item.imagePrompt" @update:model-value="emit('patch', { imagePrompt: $event })" />
    </UiField>

    <template v-if="drawn">
      <div class="flex flex-wrap items-start gap-4">
        <button
          v-if="item.drawing?.thumb && !drawing"
          type="button"
          class="relative shrink-0 overflow-hidden rounded-ui-ctl border border-ui-line bg-ui-subtle focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ui-accent/20"
          :class="thumbClass"
          aria-label="Agrandir l’aperçu"
          @click="openLarge"
        >
          <img :src="item.drawing.thumb" alt="" class="h-full w-full object-cover" :class="fresh ? '' : 'opacity-50 grayscale'">
        </button>
        <div v-else-if="drawing" class="shrink-0 animate-pulse rounded-ui-ctl border border-ui-line bg-ui-line-soft" :class="thumbClass" role="status" aria-label="Dessin en cours" />

        <div class="min-w-0 flex-1 space-y-2 text-xs text-ui-ink-muted">
          <template v-if="item.drawing?.thumb && !drawing">
            <p class="flex flex-wrap items-center gap-2">
              <UiBadge v-if="!fresh" status="edited" label="Modifié" />
              <span>{{ fresh ? 'Cette image sera celle de la vidéo.' : 'L’image sera redessinée au lancement.' }}</span>
            </p>
            <div class="flex flex-wrap items-center gap-2">
              <UiButton variant="secondary" size="sm" @click="draw">Refaire</UiButton>
              <UiButton variant="ghost" size="sm" @click="openLarge">Agrandir</UiButton>
            </div>
            <p v-if="lastCost" class="font-ui-mono">Dessin : environ {{ lastCost }} $</p>
          </template>
          <template v-else>
            <UiButton variant="secondary" size="sm" :loading="drawing" :disabled="!canDraw" @click="draw">{{ drawing ? 'Dessin en cours…' : 'Aperçu' }}</UiButton>
            <p v-if="drawing && slow">Ça prend plus longtemps que prévu.</p>
            <p v-else-if="!drawing">Claude dessine l’image et te la montre. Quelques centimes.</p>
          </template>
        </div>
      </div>

      <UiAlert v-if="error" tone="error" title="Le dessin a échoué">
        {{ error }}
        <template #action><UiButton variant="secondary" size="sm" @click="draw">Réessayer</UiButton></template>
      </UiAlert>

      <div v-if="variant === 'overlay'" class="flex flex-wrap items-center gap-3">
        <span class="text-[13px] font-semibold text-ui-ink">Taille</span>
        <UiSegmented :model-value="item.size === 'full' ? 'full' : 'small'" :options="sizeOptions" label="Taille de l’incrustation" @update:model-value="emit('patch', { size: $event === 'full' ? 'full' : undefined })" />
      </div>

    </template>

    <UiDrawer v-model:open="large" title="Aperçu de l’image" description="Rendu à la taille de la vidéo.">
      <UiSkeleton v-if="largeLoading" :lines="6" />
      <img v-else-if="largeImage" :src="largeImage" alt="" class="w-full rounded-ui-ctl border border-ui-line">
      <UiAlert v-else tone="error" title="Aperçu indisponible">Le rendu a échoué. Ferme et rouvre l’aperçu pour réessayer.</UiAlert>
    </UiDrawer>
  </div>
</template>

<script setup>
import { BROLL_IMAGE_SOURCES, BROLL_MAX_DRAWING_PROMPT, BROLL_MAX_PROMPT, drawingFormat, drawingSourceKey, isDrawingFresh } from '~~/server/utils/brollPlan.js'

// Source d'une image du plan B-roll : IA d'images (défaut, écran identique à avant) ou « Dessinée par Claude »
// (HTML + CSS rendu en image par le serveur, texte exact). Le choix est manuel, jamais automatique.
// L'aperçu est l'image de la vidéo : le dessin enregistré dans le plan est rendu tel quel au lancement.
const props = defineProps({
  item: { type: Object, required: true },
  variant: { type: String, default: 'plan' }, // plan | overlay
  label: { type: String, required: true },
  hint: { type: String, default: '' },
  fieldId: { type: String, required: true },
})
const emit = defineEmits(['patch', 'source'])

const maxDrawing = BROLL_MAX_DRAWING_PROMPT
const maxPrompt = BROLL_MAX_PROMPT
const sourceLabels = BROLL_IMAGE_SOURCES
const sourceItems = [
  { key: 'ai', label: BROLL_IMAGE_SOURCES.ai, description: 'Photo, objet, décor' },
  { key: 'claude', label: BROLL_IMAGE_SOURCES.claude, description: 'Conversation, notification, chiffre, tableau' },
]
const sizeOptions = [
  { value: 'small', label: 'Petite' },
  { value: 'full', label: 'Plein écran' },
]

const overlay = computed(() => props.variant === 'overlay')
const drawn = computed(() => props.item.imageSource === 'claude')
const format = computed(() => drawingFormat(props.item, { overlay: overlay.value }))
const fresh = computed(() => isDrawingFresh(props.item, { overlay: overlay.value }))
const canDraw = computed(() => Boolean(String(props.item.drawingPrompt || '').trim()))
const thumbClass = computed(() => (format.value === 'square' ? 'h-[120px] w-[120px]' : 'h-[170px] w-24'))

const drawing = ref(false)
const slow = ref(false)
const error = ref('')
const lastCost = ref('')
let slowTimer = null

function chooseSource(entry) {
  emit('source', entry.key)
}

async function draw() {
  if (drawing.value || !canDraw.value) return
  drawing.value = true
  slow.value = false
  error.value = ''
  clearTimeout(slowTimer)
  slowTimer = setTimeout(() => { slow.value = true }, 15000)
  const description = String(props.item.drawingPrompt || '')
  const asked = format.value
  try {
    const answer = await $fetch('/api/broll/drawing', { method: 'POST', body: { description, format: asked } })
    // Le dessin garde la clé de la description et du format qui l'ont produit : un changement ultérieur le rend périmé.
    emit('patch', { drawing: { ...answer.drawing, source: drawingSourceKey(asked, description) } })
    const cost = answer.usage?.costUsd
    lastCost.value = typeof cost === 'number' ? cost.toFixed(2).replace('.', ',') : ''
  } catch (failure) {
    error.value = failure?.data?.statusMessage || failure?.statusMessage || 'Réessaie dans un instant : ta description est conservée.'
  } finally {
    drawing.value = false
    clearTimeout(slowTimer)
  }
}

const large = ref(false)
const largeImage = ref('')
const largeLoading = ref(false)
async function openLarge() {
  large.value = true
  largeImage.value = ''
  largeLoading.value = true
  try {
    const answer = await $fetch('/api/broll/drawing', { method: 'POST', body: { mode: 'render', drawing: props.item.drawing, format: format.value } })
    largeImage.value = answer.image
  } catch {
    largeImage.value = ''
  } finally {
    largeLoading.value = false
  }
}

onBeforeUnmount(() => clearTimeout(slowTimer))
</script>
