<template>
  <Teleport to="body">
    <div v-if="open" class="fixed inset-0 z-50 flex items-center justify-center px-4 py-6 font-ui">
      <button type="button" class="absolute inset-0 bg-ui-ink/40" aria-label="Fermer" @click="emit('cancel')" />

      <div
        ref="dialogRef"
        tabindex="-1"
        role="dialog"
        aria-modal="true"
        :aria-labelledby="`${uid}-title`"
        class="relative max-h-full w-full max-w-md overflow-y-auto rounded-ui-card border border-ui-line bg-ui-surface p-6 shadow-lg"
        @keydown.esc.stop.prevent="emit('cancel')"
        @keydown.tab="trapTab"
      >
        <h2 :id="`${uid}-title`" class="text-lg font-semibold text-ui-ink">Publier sur {{ platformLabel }} ?</h2>
        <p class="mt-1 text-sm text-ui-ink-2">La publication sera visible depuis l’extérieur dès maintenant.</p>

        <UiAlert v-if="isX && warning" class="mt-4" title="Vérifie d’abord le compte X">{{ warning }}</UiAlert>

        <dl class="mt-4 space-y-3 text-sm">
          <div v-if="!isX">
            <dt class="text-xs font-semibold text-ui-ink-muted">Légende</dt>
            <dd class="mt-1 max-h-32 overflow-y-auto whitespace-pre-line rounded-ui-ctl bg-ui-subtle px-3 py-2 text-ui-ink">{{ preview || 'Aucune légende' }}</dd>
          </div>
          <div class="flex gap-6">
            <div>
              <dt class="text-xs font-semibold text-ui-ink-muted">Plateforme</dt>
              <dd class="mt-1 text-ui-ink">{{ platformLabel }}</dd>
            </div>
            <div v-if="isX && account">
              <dt class="text-xs font-semibold text-ui-ink-muted">Compte</dt>
              <dd class="mt-1 break-all text-ui-ink">@{{ account }}</dd>
            </div>
            <div>
              <dt class="text-xs font-semibold text-ui-ink-muted">Quand</dt>
              <dd class="mt-1 text-ui-ink">Maintenant</dd>
            </div>
          </div>
        </dl>

        <!-- X : le texte envoye est exactement celui de ce champ, jamais coupe. La legende du contenu n est pas modifiee. -->
        <UiField
          v-if="isX"
          class="mt-4"
          label="Texte du post"
          :for-id="`${uid}-text`"
          :error="checked.tooLong ? `Trop long de ${-checked.remaining} caractères : raccourcis le texte.` : ''"
          hint="Modifiable ici seulement : la légende du contenu ne change pas."
        >
          <template #meta>
            <span class="font-ui-mono text-xs" :class="checked.tooLong ? 'text-ui-danger' : 'text-ui-ink-muted'" aria-live="polite">{{ checked.length }} / {{ limit }}</span>
          </template>
          <UiTextarea :id="`${uid}-text`" v-model="text" :rows="7" :invalid="checked.tooLong" :disabled="loading" />
        </UiField>

        <UiAlert v-if="isX && checked.hasLink" class="mt-3" tone="info">Ce post contient un lien : X le facture 0,20 $ au lieu de 0,015 $.</UiAlert>
        <p v-if="isX && slideCount > 1" class="mt-3 text-xs text-ui-ink-muted">Carrousel : seule la première image part sur X.</p>

        <UiAlert v-if="error" class="mt-4" title="Publication impossible">{{ error }}</UiAlert>

        <div class="mt-6 flex flex-wrap justify-end gap-2">
          <UiButton :disabled="loading" @click="emit('cancel')">Annuler</UiButton>
          <UiButton variant="primary" :loading="loading" :disabled="blocked" data-autofocus @click="emit('confirm', isX ? checked.text : undefined)">
            {{ error ? 'Réessayer' : `Publier sur ${platformLabel}` }}
          </UiButton>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<script setup>
import { computed, ref, useId, watch } from 'vue'
import { X_TEXT_LIMIT, checkXText } from '~~/server/utils/xText.js'

// Confirmation obligatoire avant toute publication : elle est visible depuis l exterieur.
// En cas d echec, la fenetre reste ouverte avec le message et « Reessayer ».
const props = defineProps({
  open: { type: Boolean, default: false },
  loading: { type: Boolean, default: false },
  platformLabel: { type: String, default: '' },
  caption: { type: String, default: '' },
  error: { type: String, default: '' },
  account: { type: String, default: '' }, // compte X relie
  warning: { type: String, default: '' }, // tentative X precedente non confirmee ou echouee
  slideCount: { type: Number, default: 1 },
  hasMedia: { type: Boolean, default: true },
})
const emit = defineEmits(['confirm', 'cancel'])

const dialogRef = ref(null)
const { trapTab } = useDialogFocus(() => props.open, dialogRef)

const uid = useId()
const limit = X_TEXT_LIMIT
const isX = computed(() => props.platformLabel === 'X')
const preview = computed(() => {
  const value = String(props.caption || '').trim()
  return value.length > 280 ? `${value.slice(0, 280).trimEnd()}…` : value
})

const text = ref('')
watch(() => props.open, (open) => {
  if (open) text.value = String(props.caption || '')
}, { immediate: true })
const checked = computed(() => checkXText(text.value))
const blocked = computed(() => isX.value && (checked.value.tooLong || (!checked.value.text && !props.hasMedia)))
</script>
