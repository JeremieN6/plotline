<template>
  <div class="grid gap-3 font-ui">
    <div v-if="!proposals.length" class="flex flex-wrap items-center gap-x-3 gap-y-1">
      <UiButton variant="secondary" size="sm" :loading="loading" :disabled="disabled" @click="propose">
        {{ loading ? 'Recherche de 3 niches…' : 'Générer une niche' }}
      </UiButton>
      <p class="text-xs text-ui-ink-muted">{{ loading ? 'Environ 20 secondes.' : hint }}</p>
    </div>

    <UiAlert v-if="error" title="Aucune niche proposée">{{ error }}</UiAlert>

    <div v-if="proposals.length" class="grid gap-3" role="group" aria-label="Propositions de niche">
      <article v-for="proposal in proposals" :key="proposal.key" class="rounded-ui-card border border-ui-line bg-ui-surface p-4">
        <p class="text-xs font-semibold text-ui-accent-ink">{{ proposal.label }}</p>
        <h3 class="mt-1 text-[15px] font-semibold text-ui-ink">{{ proposal.niche }}</h3>
        <p class="mt-1 text-sm text-ui-ink-2">{{ proposal.audience }}</p>
        <ul class="mt-3 grid gap-1 text-sm text-ui-ink">
          <li v-for="idea in proposal.postIdeas.slice(0, 3)" :key="idea">« {{ idea }} »</li>
        </ul>

        <UiDisclosure class="mt-1" title="Thèmes, revenus et risque">
          <dl class="grid gap-2 text-sm">
            <div><dt class="font-semibold text-ui-ink">5 thèmes</dt><dd class="text-ui-ink-2">{{ proposal.pillars.join(' · ') }}</dd></div>
            <div><dt class="font-semibold text-ui-ink">Son point de vue</dt><dd class="text-ui-ink-2">{{ proposal.pointOfView }}</dd></div>
            <div><dt class="font-semibold text-ui-ink">Comment gagner de l’argent</dt><dd class="text-ui-ink-2">{{ proposal.monetization }}</dd></div>
            <div><dt class="font-semibold text-ui-ink">Le risque</dt><dd class="text-ui-ink-2">{{ proposal.risk }}</dd></div>
          </dl>
        </UiDisclosure>

        <UiButton class="mt-2" variant="secondary" size="sm" :disabled="loading || disabled" :aria-label="`Choisir : ${proposal.niche}`" @click="choose(proposal)">
          Choisir
        </UiButton>
      </article>

      <div class="flex flex-wrap gap-2">
        <UiButton variant="ghost" size="sm" :loading="loading" :disabled="disabled" @click="propose">3 autres niches</UiButton>
        <UiButton variant="ghost" size="sm" :disabled="loading" @click="proposals = []">Écrire la mienne</UiButton>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref } from 'vue'

// 3 niches proposees par Claude. N enregistre rien : `select` rend la proposition choisie, la page decide quoi en faire.
const props = defineProps({
  // Ce que le createur a deja ecrit : sert de point de depart.
  lead: { type: String, default: '' },
  name: { type: String, default: '' },
  // Pour les accords seulement. Le style et le physique ne sont pas transmis : ils n ont pas a orienter le sujet.
  gender: { type: String, default: 'FEMALE' },
  profileId: { type: String, default: '' },
  hint: { type: String, default: '3 propositions au choix. Ce que tu as écrit sert de point de départ.' },
  disabled: { type: Boolean, default: false },
})
const emit = defineEmits(['select', 'busy'])

const proposals = ref([])
const loading = ref(false)
const error = ref('')
// Niches deja vues : « 3 autres » ne doit pas les reproposer.
let seen = []

async function propose() {
  if (loading.value) return
  loading.value = true
  error.value = ''
  emit('busy', true)
  try {
    const result = await $fetch('/api/niche/propose', {
      method: 'POST',
      body: {
        lead: props.lead.trim(),
        name: props.name.trim(),
        gender: props.gender,
        avoid: seen,
        ...(props.profileId ? { profileId: props.profileId } : {}),
      },
    })
    proposals.value = result?.proposals || []
    seen = [...seen, ...proposals.value.map((item) => item.niche)].slice(-12)
  } catch (err) {
    error.value = err?.data?.statusMessage || 'Claude n’a pas pu répondre. Réessaie, ou écris ta niche toi-même.'
  } finally {
    loading.value = false
    emit('busy', false)
  }
}

function choose(proposal) {
  proposals.value = []
  emit('select', proposal)
}
</script>
