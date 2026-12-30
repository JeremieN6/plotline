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

    <div class="flex flex-wrap items-center justify-between gap-3 rounded-ui-card border border-ui-line bg-ui-surface px-4 py-3">
      <div class="min-w-0">
        <p class="text-sm font-semibold text-ui-ink">Sous-titres</p>
        <p class="text-xs text-ui-ink-muted">Posés sur la vidéo terminée, calés sur la voix. Sur les plans parlés par le modèle vidéo, la voix est transcrite (quelques crédits ElevenLabs).</p>
      </div>
      <div class="flex flex-wrap items-center gap-3">
        <UiSegmented v-if="modelValue.subtitles" :model-value="modelValue.subtitleColor || 'white'" :options="subtitleColorOptions" label="Couleur des sous-titres" @update:model-value="setTop('subtitleColor', $event)" />
        <UiSwitch :model-value="Boolean(modelValue.subtitles)" label="Sous-titres" @update:model-value="setTop('subtitles', $event)" />
      </div>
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

        <div v-if="segment.kind === 'face'" class="space-y-2">
          <UiSegmented
            :model-value="segment.speech || 'voiceover'"
            :options="speechOptions"
            :label="`Voix du plan ${index + 1}`"
            @update:model-value="setSegment(index, 'speech', $event)"
          />
          <UiAlert v-if="segment.speech === 'spoken'" tone="info" title="Voix différente de la voix off">
            Sur ce plan, c’est le modèle vidéo qui dit la phrase : sa voix n’est pas celle d’ElevenLabs et le résultat n’est pas garanti (synchro des lèvres, voix). Un plan parlé coûte un clip dédié, environ 0,29 $ pour 4 s.
          </UiAlert>
          <UiAlert v-if="segment.speech === 'klingvoice'" tone="info" title="Selfie parlé par Kling 4.0 Flash">
            Kling génère le selfie à la main avec sa propre voix (français, lèvres synchronisées) ; la musique qu’il ajoute est retirée ensuite (isolation de la voix ElevenLabs, quelques crédits). Le lieu et la tenue viennent de l’image de départ. Coût pris sur le pack de ressources Kling, environ 0,6 unité par seconde.
          </UiAlert>
          <UiAlert v-if="segment.speech === 'lipsync'" tone="info" title="Une seule voix, lèvres synchronisées par Kling">
            La voix ElevenLabs reste la voix de toute la vidéo ; Kling fait bouger les lèvres dessus. Coût en plus d’un clip visage (tarif Kling à vérifier). Phrase d’au moins 2 s. Si Kling échoue, le plan garde la voix off, bouche fermée.
          </UiAlert>
        </div>

        <UiField :label="segment.kind === 'face' && ['spoken', 'klingvoice'].includes(segment.speech) ? 'Phrase dite par la persona' : 'Phrase dite par la voix off'" :for-id="`broll-say-${index}`" :hint="sayHint(segment)">
          <UiTextarea :id="`broll-say-${index}`" :model-value="segment.say" :rows="2" :maxlength="maxSay" @update:model-value="setSegment(index, 'say', $event)" />
        </UiField>

        <UiField
          v-if="segment.kind === 'face'"
          label="Ce que fait la persona (en anglais)"
          :for-id="`broll-action-${index}`"
          hint="Une action discrète (raises one eyebrow, slight smile) ou qui illustre le propos (chops an onion, drinks a coffee, writes in a notebook). Vide = expression neutre qui s’adoucit. La caméra ne bouge jamais."
        >
          <UiInput :id="`broll-action-${index}`" :model-value="segment.action" @update:model-value="setSegment(index, 'action', $event)" />
        </UiField>

        <div v-if="segment.kind === 'face'" class="space-y-2">
          <div
            v-for="(overlay, k) in segment.overlays || []"
            :key="k"
            class="grid gap-2 rounded-ui-ctl border border-ui-line-soft p-3"
            :class="overlay.imageSource === 'claude' ? 'grid-cols-[1fr_auto]' : 'sm:grid-cols-[1fr_2fr_auto]'"
          >
            <UiField :label="`Incrustation ${k + 1} : mot déclencheur`" :for-id="`broll-ov-cue-${index}-${k}`" hint="Un mot de la phrase. Vide = au début.">
              <UiInput :id="`broll-ov-cue-${index}-${k}`" :model-value="overlay.cue" @update:model-value="setOverlay(index, k, 'cue', $event)" />
            </UiField>
            <!-- Image dessinée par Claude : la ligne se réorganise, la description passe en pleine largeur sous le mot déclencheur. -->
            <StudioBrollImageSource
              :class="overlay.imageSource === 'claude' ? 'order-last col-span-full' : ''"
              variant="overlay"
              :item="overlay"
              label="Image (en anglais, objet ou décor, jamais de personne)"
              :field-id="`broll-ov-img-${index}-${k}`"
              @patch="patchOverlay(index, k, $event)"
              @source="setOverlaySource(index, k, $event)"
            />
            <div class="flex items-end"><UiButton variant="ghost" size="sm" @click="removeOverlay(index, k)">Retirer</UiButton></div>
          </div>
          <UiButton v-if="(segment.overlays || []).length < maxOverlaysPerSegment" variant="ghost" size="sm" @click="addOverlay(index)">Ajouter une petite image par-dessus (environ 0,05 $)</UiButton>
        </div>

        <template v-else>
          <StudioBrollImageSource
            variant="plan"
            :item="segment"
            label="Image à générer (en anglais)"
            hint="Un objet ou un décor concret. Jamais de personne, de texte ni de logo : le modèle les dessine mal."
            :field-id="`broll-image-${index}`"
            @patch="patchSegment(index, $event)"
            @source="setSegmentSource(index, $event)"
          />
          <UiField label="Mouvement" :for-id="`broll-motion-${index}`">
            <UiSelect :id="`broll-motion-${index}`" :model-value="segment.motion" :options="motionOptions" @update:model-value="setMotion(index, $event)" />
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
import { BROLL_MAX_OVERLAYS_PER_SEGMENT, BROLL_MAX_SAY, BROLL_MAX_SEGMENTS, BROLL_MOTION_CHOICES, BROLL_NO_MOTION, BROLL_SPEECH_MODES, estimateSegmentSeconds } from '~~/server/utils/brollPlan.js'

const props = defineProps({
  modelValue: { type: Object, required: true },
  hasFaceRef: { type: Boolean, default: false },
})
const emit = defineEmits(['update:modelValue'])

const maxSay = BROLL_MAX_SAY
const maxOverlaysPerSegment = BROLL_MAX_OVERLAYS_PER_SEGMENT
const kindOptions = [
  { value: 'face', label: 'Visage' },
  { value: 'image', label: 'Image' },
]
const speechOptions = Object.entries(BROLL_SPEECH_MODES).map(([value, label]) => ({ value, label }))
const subtitleColorOptions = [{ value: 'white', label: 'Blanc' }, { value: 'yellow', label: 'Jaune' }]
const motionOptions = Object.entries(BROLL_MOTION_CHOICES).map(([value, label]) => ({ value, label }))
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
      ? { kind, say: segment.say, action: '', speech: 'voiceover', model: 'omni' }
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
const setOverlay = (index, k, key, value) => update((plan) => { plan.segments[index].overlays[k][key] = value })

// Un patch venu de BrollImageSource : une valeur indéfinie retire le champ (ex. taille « Petite » = pas de champ).
function applyPatch(target, patch) {
  for (const [key, value] of Object.entries(patch)) {
    if (value === undefined) delete target[key]
    else target[key] = value
  }
}
const patchSegment = (index, patch) => update((plan) => applyPatch(plan.segments[index], patch))
const patchOverlay = (index, k, patch) => update((plan) => applyPatch(plan.segments[index].overlays[k], patch))

// Mouvement : « Aucun mouvement » est préselectionné avec une image dessinée tant que le mouvement n'a pas été touché
// (un texte qui glisse se lit mal). C'est un défaut, jamais une suggestion de source.
const motionTouched = new Set()
function setMotion(index, motion) {
  motionTouched.add(index)
  setSegment(index, 'motion', motion)
}
function setSegmentSource(index, source) {
  update((plan) => {
    const segment = plan.segments[index]
    if (source === 'claude') {
      segment.imageSource = 'claude'
      if (!motionTouched.has(index)) segment.motion = BROLL_NO_MOTION
    } else {
      delete segment.imageSource
      if (!motionTouched.has(index) && segment.motion === BROLL_NO_MOTION) segment.motion = 'pan_right'
    }
  })
}
function setOverlaySource(index, k, source) {
  update((plan) => {
    const overlay = plan.segments[index].overlays[k]
    if (source === 'claude') overlay.imageSource = 'claude'
    else delete overlay.imageSource
  })
}
const addOverlay = (index) => update((plan) => { plan.segments[index].overlays = [...(plan.segments[index].overlays || []), { cue: '', imagePrompt: '', seconds: 2.4 }] })
const removeOverlay = (index, k) => update((plan) => { plan.segments[index].overlays.splice(k, 1) })
const remove = (index) => { motionTouched.clear(); update((plan) => { plan.segments.splice(index, 1) }) }
function add(kind) {
  update((plan) => {
    plan.segments.push(kind === 'face'
      ? { kind, say: '', action: '', speech: 'voiceover', model: 'omni' }
      : { kind, say: '', motion: 'pan_right', imagePrompt: '' })
  })
}
</script>
