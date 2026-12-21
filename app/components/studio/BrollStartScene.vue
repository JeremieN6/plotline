<template>
  <div class="space-y-3 rounded-ui-card border border-ui-line bg-ui-surface p-4">
    <UiField label="Décor de la première image des plans visage" for-id="broll-scene-preset" hint="La première image fixe le visage, la tenue, le décor et les accessoires de toute la vidéo. Elle est générée depuis la fiche de la persona (environ 0,14 $).">
      <UiSelect id="broll-scene-preset" :model-value="modelValue.preset" :options="presetOptions" :disabled="disabled" @update:model-value="setPreset" />
    </UiField>

    <div v-if="current.params.length" class="grid gap-3 sm:grid-cols-2">
      <UiField v-for="parameter in current.params" :key="parameter.key" :label="parameter.label" :for-id="`broll-scene-${parameter.key}`">
        <UiSelect
          :id="`broll-scene-${parameter.key}`"
          :model-value="modelValue.params[parameter.key] || parameter.default"
          :options="parameter.options.map((option) => ({ value: option.id, label: option.label }))"
          :disabled="disabled"
          @update:model-value="setParam(parameter.key, $event)"
        />
      </UiField>
    </div>

    <div v-if="modelValue.preset === 'pinterest'" class="space-y-3">
      <UiAlert v-if="!pinterestAllowed" title="Réservé aux comptes influenceur">
        L’inspiration Pinterest n’est pas disponible pour ce type de compte.
      </UiAlert>
      <template v-else>
        <p class="text-xs text-ui-ink-muted">
          Cherche un décor ; l’image que tu choisis est LUE (décor, lumière, cadrage, pose, tenue) et jamais utilisée telle quelle : la persona est placée dans cette scène.
        </p>
        <div class="flex flex-wrap items-end gap-2">
          <UiField label="Mot-clé Pinterest" for-id="broll-scene-query" class="min-w-[14rem] flex-1">
            <UiInput id="broll-scene-query" v-model="query" placeholder="baddie podcast studio" :disabled="disabled" @keyup.enter="search" />
          </UiField>
          <UiButton variant="secondary" :loading="searching" :disabled="disabled || !query.trim()" @click="search">Chercher</UiButton>
        </div>
        <UiAlert v-if="errorMessage" tone="error" title="Inspiration Pinterest">{{ errorMessage }}</UiAlert>

        <ul v-if="results.length" class="grid grid-cols-4 gap-2" aria-label="Résultats Pinterest">
          <li v-for="result in results" :key="result.full">
            <button
              type="button"
              class="block aspect-[3/4] w-full overflow-hidden rounded-ui-ctl border-2 bg-ui-subtle focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ui-accent/30"
              :class="modelValue.imageUrl === result.full ? 'border-ui-accent' : 'border-transparent hover:border-ui-line-input'"
              :disabled="disabled || describing"
              @click="pick(result)"
            >
              <img :src="result.thumb" alt="Image Pinterest" class="h-full w-full object-cover" loading="lazy" referrerpolicy="no-referrer">
            </button>
          </li>
        </ul>
        <p v-if="describing" class="text-xs text-ui-ink-muted">Lecture de la scène…</p>
        <UiAlert v-if="modelValue.sceneJson" title="Scène lue">
          {{ summary }}
        </UiAlert>
      </template>
    </div>
  </div>
</template>

<script setup>
import { START_SCENE_PRESETS } from '~~/server/utils/brollStartScene.js'

const props = defineProps({
  modelValue: { type: Object, required: true },
  disabled: { type: Boolean, default: false },
  pinterestAllowed: { type: Boolean, default: false },
})
const emit = defineEmits(['update:modelValue'])

const presetOptions = computed(() => Object.entries(START_SCENE_PRESETS)
  .filter(([id]) => id !== 'pinterest' || props.pinterestAllowed)
  .map(([value, entry]) => ({ value, label: entry.label })))
const current = computed(() => START_SCENE_PRESETS[props.modelValue.preset] || START_SCENE_PRESETS.default)

const query = ref('')
const results = ref([])
const searching = ref(false)
const describing = ref(false)
const errorMessage = ref('')

const summary = computed(() => {
  const json = props.modelValue.sceneJson || {}
  const parts = [json.global_context?.scene_description, json.composition?.framing, json.global_context?.lighting?.quality].filter(Boolean)
  return parts.join(' · ').slice(0, 280) || 'Scène prête : la persona y sera placée.'
})

const setPreset = (preset) => emit('update:modelValue', { preset, params: {}, sceneJson: null, imageUrl: '' })
const setParam = (key, value) => emit('update:modelValue', { ...props.modelValue, params: { ...props.modelValue.params, [key]: value } })

const apiMessage = (error, fallback) => error?.data?.statusMessage || error?.statusMessage || fallback

async function search() {
  if (!query.value.trim() || searching.value) return
  searching.value = true
  errorMessage.value = ''
  results.value = []
  try {
    const response = await $fetch('/api/broll/inspiration/search', { method: 'POST', body: { query: query.value } })
    results.value = response.results || []
    if (!results.value.length) errorMessage.value = 'Aucune image trouvée pour ce mot-clé.'
  } catch (error) {
    errorMessage.value = apiMessage(error, 'La recherche a échoué.')
  } finally {
    searching.value = false
  }
}

async function pick(result) {
  describing.value = true
  errorMessage.value = ''
  try {
    const response = await $fetch('/api/broll/inspiration/describe', { method: 'POST', body: { imageUrl: result.full } })
    emit('update:modelValue', { ...props.modelValue, sceneJson: response.sceneJson, imageUrl: result.full })
  } catch (error) {
    errorMessage.value = apiMessage(error, 'La lecture de l’image a échoué.')
  } finally {
    describing.value = false
  }
}
</script>
