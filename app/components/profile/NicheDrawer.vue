<template>
  <UiDrawer :open="open" title="Changer la niche" :description="profile?.name || ''" @update:open="emit('update:open', $event)">
    <div class="grid gap-4">
      <UiField label="Niche" for-id="niche-edit" :hint="activeChoice ? 'Son public et ses 5 thèmes remplaceront ceux du bloc Éditorial.' : 'De quoi le persona parle, et à qui. Sépare par une virgule s’il y en a plusieurs.'">
        <UiInput id="niche-edit" v-model="draft" data-autofocus maxlength="300" :disabled="searching || saving" />
      </UiField>
      <ProfileNicheProposals
        v-if="open && isPersona"
        :lead="leadText"
        :name="profile?.name || ''"
        :gender="profile?.gender || 'FEMALE'"
        :profile-id="profile?.id || ''"
        hint="3 propositions à partir de sa fiche et de ce que tu écris au-dessus."
        :disabled="saving"
        @select="choose"
        @busy="searching = $event"
      />
      <UiAlert v-if="error" title="La niche n'a pas été enregistrée">{{ error }}</UiAlert>
    </div>
    <template #footer>
      <UiButton class="w-full" variant="dark" :loading="saving" :disabled="searching || !canSave" @click="save">Enregistrer la niche</UiButton>
    </template>
  </UiDrawer>
</template>

<script setup>
import { computed, ref, watch } from 'vue'

// Modifie la niche d un profil existant (colonne du profil). `saved` rend la niche et, s il y a lieu, la proposition choisie.
const props = defineProps({
  open: { type: Boolean, default: false },
  profile: { type: Object, default: null },
})
const emit = defineEmits(['update:open', 'saved'])

const draft = ref('')
const choice = ref(null)
const searching = ref(false)
const saving = ref(false)
const error = ref('')

const isPersona = computed(() => String(props.profile?.profileType || 'PERSONA').toUpperCase() === 'PERSONA')
const activeChoice = computed(() => (choice.value?.niche === draft.value.trim() ? choice.value : null))
const canSave = computed(() => Boolean(draft.value.trim()) && (Boolean(activeChoice.value) || draft.value.trim() !== String(props.profile?.niche || '').trim()))
// Une niche venue d une proposition ne sert pas de point de depart : « 3 autres » tournerait autour d elle.
const leadText = computed(() => (activeChoice.value ? '' : draft.value))

watch(() => props.open, (isOpen) => {
  if (!isOpen) return
  draft.value = String(props.profile?.niche || '')
  choice.value = null
  error.value = ''
  searching.value = false
}, { immediate: true })

function choose(proposal) {
  choice.value = proposal
  draft.value = proposal.niche
}

async function save() {
  if (!props.profile?.id || saving.value) return
  saving.value = true
  error.value = ''
  const details = activeChoice.value ? { audience: activeChoice.value.audience, pillars: activeChoice.value.pillars } : undefined
  try {
    const result = await $fetch(`/api/profiles/${props.profile.id}/niche`, { method: 'PUT', body: { niche: draft.value.trim(), details } })
    emit('saved', { niche: result.niche, details: result.detailsSaved ? details : null })
    emit('update:open', false)
  } catch (err) {
    error.value = err?.data?.statusMessage || 'Réessaie dans un instant.'
  } finally {
    saving.value = false
  }
}
</script>
