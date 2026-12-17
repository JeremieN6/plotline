<template>
  <div class="space-y-4">
    <div class="grid gap-4 sm:grid-cols-2">
      <UiField label="Titre (pour toi)" for-id="broll-title">
        <UiInput id="broll-title" :model-value="modelValue.title" @update:model-value="setTop('title', $event)" />
      </UiField>
      <UiField label="Légende de publication" for-id="broll-caption" hint="Sans hashtag : les mots que ton public cherche vont dans le texte.">
        <UiInput id="broll-caption" :model-value="modelValue.caption" @update:model-value="setTop('caption', $event)" />
      </UiField>
    </div>

    <ol class="space-y-3">
      <li
        v-for="(segment, index) in modelValue.segments"
        :key="index"
        class="space-y-3 rounded-ui-card border border-ui-line bg-ui-surface p-4"
      >
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div class="flex flex-wrap items-center gap-3">
            <span class="font-ui-mono text-xs font-medium text-ui-ink-muted">Plan {{ index + 1 }}</span>
            <UiSegmented
              v-if="hasFaceRef"
              :model-value="segment.kind"
              :options="kindOptions"
              :label="`Type du plan ${index + 1}`"
              @update:model-value="setKind(index, $event)"
            />
            <span v-else class="text-sm font-semibold text-ui-ink">Image</span>
            <span class="font-ui-mono text-xs text-ui-ink-muted">≈ {{ seconds(segment) }} s</span>
          </div>
          <div class="flex flex-wrap gap-1">
            <UiButton variant="ghost" size="sm" :disabled="index === 0" @click="move(index, -1)">Monter</UiButton>
            <UiButton variant="ghost" size="sm" :disabled="index === modelValue.segments.length - 1" @click="move(index, 1)">Descendre</UiButton>
            <UiButton variant="ghost" size="sm" @click="remove(index)">Retirer</UiButton>
          </div>
        </div>

        <UiField label="Phrase dite par la voix off" :for-id="`broll-say-${index}`" :hint="sayHint(segment)">
          <UiTextarea :id="`broll-say-${index}`" :model-value="segment.say" :rows="2" :maxlength="maxSay" @update:model-value="setSegment(index, 'say', $event)" />
        </UiField>

        <UiField
          v-if="segment.kind === 'face'"
          label="Ce que fait la persona (en anglais)"
          :for-id="`broll-action-${index}`"
          hint="Une action simple et discrète : raises one eyebrow, small shrug, slight smile. Vide = expression neutre qui s’adoucit. La caméra ne bouge jamais."
        >
          <UiInput :id="`broll-action-${index}`" :model-value="segment.action" @update:model-value="setSegment(index, 'action', $event)" />
        </UiField>

        <template v-else>
          <UiField label="Image à générer (en anglais)" :for-id="`broll-image-${index}`" hint="Un objet ou un décor concret. Jamais de personne, de texte ni de logo : le modèle les dessine mal.">
            <UiTextarea :id="`broll-image-${index}`" :model-value="segment.imagePrompt" :rows="2" :maxlength="maxPrompt" @update:model-value="setSegment(index, 'imagePrompt', $event)" />
          </UiField>
          <UiField label="Mouvement" :for-id="`broll-motion-${index}`">
            <UiSelect :id="`broll-motion-${index}`" :model-value="segment.motion" :options="motionOptions" @update:model-value="setSegment(index, 'motion', $event)" />
          </UiField>
        </template>
      </li>
    </ol>

    <div class="flex flex-wrap gap-3">
      <UiButton variant="secondary" size="sm" :disabled="atLimit" @click="add('image')">Ajouter un plan image</UiButton>
      <UiButton v-if="hasFaceRef" variant="secondary" size="sm" :disabled="atLimit" @click="add('face')">Ajouter un plan visage</UiButton>
      <p v-if="atLimit" class="self-center text-xs text-ui-ink-muted">{{ BROLL_MAX_SEGMENTS }} plans au maximum.</p>
    </div>
  </div>
</template>

<script setup>
import { BROLL_MAX_PROMPT, BROLL_MAX_SAY, BROLL_MAX_SEGMENTS, BROLL_MOTIONS, estimateSegmentSeconds } from '~~/server/utils/brollPlan.js'

const props = defineProps({
  modelValue: { type: Object, required: true },
  hasFaceRef: { type: Boolean, default: false },
})
const emit = defineEmits(['update:modelValue'])

const maxSay = BROLL_MAX_SAY
const maxPrompt = BROLL_MAX_PROMPT
const kindOptions = [
  { value: 'face', label: 'Visage' },
  { value: 'image', label: 'Image' },
]
const motionOptions = Object.entries(BROLL_MOTIONS).map(([value, label]) => ({ value, label }))
const atLimit = computed(() => props.modelValue.segments.length >= BROLL_MAX_SEGMENTS)

const seconds = (segment) => estimateSegmentSeconds(segment.say).toFixed(1)
function sayHint(segment) {
  const length = String(segment.say || '').length
  return length > 100 ? 'Un peu long : au-delà de 5 secondes, le plan traîne. Coupe-le en deux plans si besoin.' : 'Une phrase courte par plan : elle dure autant que le plan.'
}

// Le plan reste une valeur immuable : on emet une copie modifiee.
function update(mutator) {
  const next = structuredClone(toRaw(props.modelValue))
  mutator(next)
  emit('update:modelValue', next)
}
const setTop = (key, value) => update((plan) => { plan[key] = value })
const setSegment = (index, key, value) => update((plan) => { plan.segments[index][key] = value })
function setKind(index, kind) {
  update((plan) => {
    const segment = plan.segments[index]
    if (segment.kind === kind) return
    plan.segments[index] = kind === 'face'
      ? { kind, say: segment.say, action: '' }
      : { kind, say: segment.say, motion: 'pan_right', imagePrompt: '' }
  })
}
function move(index, delta) {
  update((plan) => {
    const target = index + delta
    if (target < 0 || target >= plan.segments.length) return
    const [item] = plan.segments.splice(index, 1)
    plan.segments.splice(target, 0, item)
  })
}
const remove = (index) => update((plan) => { plan.segments.splice(index, 1) })
function add(kind) {
  update((plan) => {
    plan.segments.push(kind === 'face'
      ? { kind, say: '', action: '' }
      : { kind, say: '', motion: 'pan_right', imagePrompt: '' })
  })
}
</script>
