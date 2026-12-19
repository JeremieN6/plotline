<template>
  <Teleport to="body">
    <div v-if="open" class="fixed inset-0 z-50 flex items-center justify-center px-4 font-ui">
      <button type="button" class="absolute inset-0 bg-ui-ink/40" aria-label="Fermer" @click="emit('cancel')" />

      <div
        ref="dialogRef"
        tabindex="-1"
        role="dialog"
        aria-modal="true"
        :aria-labelledby="`${uid}-title`"
        class="relative w-full max-w-md rounded-ui-card border border-ui-line bg-ui-surface p-6 shadow-lg"
        @keydown.esc.stop.prevent="emit('cancel')"
        @keydown.tab="trapTab"
      >
        <h2 :id="`${uid}-title`" class="text-lg font-semibold text-ui-ink">Marquer comme publié</h2>
        <p class="mt-1 text-sm text-ui-ink-2">
          Pour un contenu que tu as posté toi-même. Il passera en « Publié » et apparaîtra au calendrier à la date choisie.
        </p>

        <div class="mt-5 space-y-4">
          <div class="grid grid-cols-2 gap-3">
            <UiField label="Date" :for-id="`${uid}-date`">
              <UiInput :id="`${uid}-date`" v-model="date" type="date" :max="today" />
            </UiField>
            <UiField label="Heure" :for-id="`${uid}-time`">
              <UiInput :id="`${uid}-time`" v-model="time" type="time" />
            </UiField>
          </div>

          <UiField label="Publié sur" hint="Tu peux en choisir plusieurs.">
            <UiToggleChips v-model="platforms" :options="MANUAL_PLATFORMS" label="Plateformes" />
          </UiField>
          <UiField label="Lien de la publication (facultatif)" :for-id="`${uid}-url`" hint="Pour la retrouver d’un clic depuis la carte.">
            <UiInput :id="`${uid}-url`" v-model="publicationUrl" type="url" inputmode="url" placeholder="https://" autocomplete="off" />
          </UiField>
        </div>

        <UiAlert v-if="problem" class="mt-4">{{ problem }}</UiAlert>

        <div class="mt-6 flex flex-wrap justify-end gap-2">
          <UiButton :disabled="loading" @click="emit('cancel')">Annuler</UiButton>
          <UiButton variant="primary" :loading="loading" :disabled="!canConfirm" @click="confirm">Marquer comme publié</UiButton>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<script setup>
import { computed, ref, useId, watch } from 'vue'
import { fromLocalDateTimeFields, toLocalDateTimeFields } from '~/utils/formatDate'
import { MANUAL_PLATFORMS } from '~/utils/manualPlatforms'

// Fenetre « Marquer comme publie » : date et heure reelles de la publication faite a la main + plateformes.
const props = defineProps({
  open: { type: Boolean, default: false },
  loading: { type: Boolean, default: false },
  // Contenu deja planifie : date prevue (ISO, deja passee) et reseaux choisis a la planification. Sinon : maintenant, aucun reseau.
  initialAt: { type: String, default: '' },
  initialPlatforms: { type: Array, default: () => [] },
})
const emit = defineEmits(['confirm', 'cancel'])

const dialogRef = ref(null)
const { trapTab } = useDialogFocus(() => props.open, dialogRef)

const uid = useId()
const date = ref('')
const time = ref('')
const platforms = ref([])
const problem = ref('')
const publicationUrl = ref('')

const today = computed(() => toLocalDateTimeFields(new Date().toISOString()).date)

// A chaque ouverture : la date prevue et les reseaux choisis si le contenu etait planifie, sinon maintenant et aucune plateforme.
watch(() => props.open, (value) => {
  if (!value) return
  const fields = toLocalDateTimeFields(props.initialAt || new Date().toISOString())
  date.value = fields.date
  time.value = fields.time
  platforms.value = [...props.initialPlatforms]
  problem.value = ''
  publicationUrl.value = ''
})

const canConfirm = computed(() => Boolean(date.value) && platforms.value.length > 0 && !props.loading)

function confirm() {
  const iso = fromLocalDateTimeFields({ date: date.value, time: time.value || '12:00' })
  if (!iso) {
    problem.value = 'Date invalide.'
    return
  }
  if (new Date(iso).getTime() > Date.now() + 10 * 60 * 1000) {
    problem.value = 'La date ne peut pas être dans le futur : tu enregistres une publication déjà faite.'
    return
  }
  const link = publicationUrl.value.trim()
  if (link && !/^https?:\/\/\S+$/i.test(link)) {
    problem.value = 'Le lien doit commencer par https:// (ou laisse le champ vide).'
    return
  }
  problem.value = ''
  emit('confirm', { publishedAt: iso, platforms: [...platforms.value], ...(link ? { publicationUrl: link } : {}) })
}
</script>
