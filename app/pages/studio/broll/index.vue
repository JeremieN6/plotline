<template>
  <div class="font-ui">
    <header class="space-y-3">
      <h1 class="text-2xl font-semibold tracking-[-0.01em] text-ui-ink">Studio</h1>
      <StudioFormatBar />
    </header>

    <div class="mt-6 grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1.3fr)_minmax(320px,0.9fr)]">
      <UiCard>
        <template #title>Ta vidéo</template>

        <div class="space-y-5">
          <UiField
            label="1. Ton idée"
            for-id="broll-idea"
            hint="Le sujet, l’angle, ce que le spectateur doit retenir. Même vague : Claude te dira ce qui manque."
          >
            <UiTextarea
              id="broll-idea"
              v-model="idea"
              :rows="4"
              :maxlength="1500"
              placeholder="Ex. : Ce que j’ai appris en 1 an de création de contenu : trois enseignements concrets, ton franc, sans leçon de morale."
            />
          </UiField>

          <div class="-ml-3 -mt-2">
            <UiButton variant="ghost" size="sm" @click="ideaChatOpen = true">Pas d’idée ? Discuter avec Claude</UiButton>
          </div>

          <div class="grid gap-4 sm:grid-cols-2">
            <UiField label="Persona" for-id="broll-profile" hint="Elle apporte sa fiche de référence (plans visage) et sa voix par défaut.">
              <UiSelect id="broll-profile" v-model="profileId" :options="profileOptions" />
            </UiField>
            <UiField label="Voix de cette vidéo" for-id="broll-voice" hint="Change d’une vidéo à l’autre sans toucher à la persona.">
              <UiSelect id="broll-voice" v-model="voiceKey" :options="voiceOptions" />
            </UiField>
          </div>
          <StudioAttachmentField
            v-if="hasFaceRef"
            v-model="startImageFiles"
            :disabled="generating"
            images-only
            :max="1"
            label="Image de départ des plans visage (optionnel)"
            hint="Importe l’image qui sera la première image de la vidéo : visage, tenue, décor et accessoires y sont déjà. Sans elle, une image est générée depuis la fiche de la persona (environ 0,14 $)."
          />
          <StudioBrollStartScene
            v-if="hasFaceRef && !startImageFiles.length"
            v-model="startScene"
            :disabled="generating"
            :pinterest-allowed="pinterestAllowed"
          />
          <p v-if="profileId && !hasFaceRef" class="text-xs text-ui-ink-muted">
            Cette persona n’a pas de fiche de référence : la vidéo ne comportera que des plans image.
          </p>
          <p v-else-if="!profileId" class="text-xs text-ui-ink-muted">
            Sans persona, la vidéo ne comportera que des plans image. Choisis-en une pour avoir des plans visage.
          </p>

          <div class="flex flex-wrap gap-3">
            <UiButton variant="dark" :loading="planning" :disabled="!idea.trim() || generating" @click="writePlan">
              {{ plan ? 'Réécrire le plan avec Claude' : 'Écrire le plan avec Claude' }}
            </UiButton>
            <UiButton v-if="!plan" variant="secondary" :disabled="generating" @click="startBlank">Écrire le plan moi-même</UiButton>
            <UiButton v-if="plan || idea.trim()" variant="ghost" :disabled="generating" @click="resetDraft">Repartir de zéro</UiButton>
          </div>

          <UiAlert v-if="restoredAt" tone="info" title="Brouillon retrouvé">
            Ton idée et ton plan ont été rechargés ({{ restoredLabel }}). Ils restent dans ce navigateur, rien n’est envoyé au serveur.
          </UiAlert>

          <UiAlert v-if="planError" title="Le plan n’a pas pu être écrit">{{ planError }}</UiAlert>

          <UiAlert v-if="critique" tone="info" :title="critique.verdict === 'a_preciser' ? 'Claude te propose de préciser deux ou trois choses' : 'Ce que Claude en pense'">
            <div class="space-y-3">
              <div v-for="block in critiqueBlocks" :key="block.key">
                <p class="text-sm font-semibold">{{ block.label }}</p>
                <ul class="mt-1 list-disc space-y-1 pl-5">
                  <li v-for="(line, i) in block.items" :key="i">{{ line }}</li>
                </ul>
              </div>
              <p v-if="critique.questions.length" class="text-xs">Réponds-y dans ton idée ci-dessus, puis « Réécrire le plan », ou corrige le plan à la main.</p>
            </div>
          </UiAlert>

          <div v-if="plan" class="space-y-5 border-t border-ui-line-soft pt-5">
            <div>
              <h2 class="text-lg font-semibold text-ui-ink">2. Le plan</h2>
              <p class="mt-1 text-sm text-ui-ink-2">Chaque plan dure le temps de sa phrase. Modifie, déplace, ajoute : le coût se met à jour.</p>
            </div>

            <StudioBrollPlanEditor v-model="plan" :has-face-ref="hasFaceRef" />

            <UiField label="Demander une modification à Claude" for-id="broll-instruction" hint="Ex. : plus court, ajoute un plan sur la motivation, termine sur une question.">
              <div class="flex flex-col gap-3 sm:flex-row">
                <UiInput id="broll-instruction" v-model="instruction" class="flex-1" @keydown.enter.prevent="revisePlan" />
                <UiButton variant="secondary" :loading="revising" :disabled="!instruction.trim() || generating" @click="revisePlan">Réviser</UiButton>
              </div>
            </UiField>

            <div v-if="faceCount > 0" class="space-y-2">
              <p class="text-[13px] font-semibold text-ui-ink">Plans visage</p>
              <UiSegmented v-model="faceStrategy" :options="strategyOptions" label="Génération des plans visage" />
              <p class="text-xs text-ui-ink-muted">
                « Un seul clip » génère une seule vidéo de la persona et la découpe pour chaque plan visage : moins cher, et le visage reste identique d’un plan à l’autre.
              </p>
            </div>

            <div class="rounded-ui-card border border-ui-line bg-ui-subtle p-4">
              <div class="flex flex-wrap items-baseline justify-between gap-2">
                <p class="text-[15px] font-semibold text-ui-ink">3. Coût indicatif</p>
                <p class="font-ui-mono text-lg font-medium text-ui-ink">≈ {{ estimate.usd.toFixed(2) }} $</p>
              </div>
              <dl class="mt-2 space-y-1 text-sm text-ui-ink-2">
                <div v-if="estimate.faceClipCount" class="flex justify-between gap-3">
                  <dt>{{ estimate.faceClipCount }} clip(s) visage<template v-if="estimate.spokenCount"> dont {{ estimate.spokenCount }} parlé(s)</template> ({{ estimate.faceClipSeconds }} s) + image de départ</dt>
                  <dd class="font-ui-mono">{{ (estimate.parts.faceClips + estimate.parts.startImage).toFixed(2) }} $</dd>
                </div>
                <div v-if="estimate.imageCount" class="flex justify-between gap-3">
                  <dt>{{ estimate.imageCount }} image(s)</dt>
                  <dd class="font-ui-mono">{{ estimate.parts.images.toFixed(2) }} $</dd>
                </div>
                <div v-if="estimate.drawingCount" class="flex justify-between gap-3">
                  <dt>{{ estimate.drawingCount }} image(s) à dessiner par Claude (au lancement)</dt>
                  <dd class="font-ui-mono">≈ {{ estimate.parts.drawings.toFixed(2) }} $</dd>
                </div>
                <div class="flex justify-between gap-3">
                  <dt>Voix ElevenLabs</dt>
                  <dd class="font-ui-mono">≈ {{ spokenChars }} caractères de crédits</dd>
                </div>
              </dl>
              <p class="mt-2 text-xs text-ui-ink-muted">Durée estimée : {{ estimate.seconds.toFixed(0) }} s. Estimation indicative : la durée exacte dépend de la voix.</p>
              <p v-if="estimate.spokenCount" class="mt-1 text-xs text-ui-ink-muted">La voix des plans parlés est celle du modèle vidéo (Omni Flash), différente de la voix ElevenLabs choisie : l’écart de voix peut s’entendre.</p>
            </div>

            <ul v-if="planErrors.length" class="list-disc space-y-1 pl-5 text-sm text-ui-danger-ink">
              <li v-for="(message, i) in planErrors" :key="i">{{ message }}</li>
            </ul>

            <UiButton variant="primary" :loading="generating" :disabled="planErrors.length > 0 || generating" @click="generate">
              Générer la vidéo (≈ {{ estimate.usd.toFixed(2) }} $)
            </UiButton>
            <p v-if="generateError" class="text-sm text-ui-danger-ink">{{ generateError }}</p>
          </div>
        </div>
      </UiCard>

      <UiCard>
        <template #title>Résultat</template>

        <div class="space-y-4">
          <UiAlert v-if="generating" tone="info">
            Génération en cours : voix, images, clips visage puis montage. Compte 3 à 6 minutes ({{ elapsedLabel }}). Tu peux quitter la page : la vidéo arrivera dans Mes créations.
          </UiAlert>
          <UiAlert v-if="lastFailure" title="Échec de la génération">{{ lastFailure }}</UiAlert>

          <div v-if="videoUrl" class="space-y-3">
            <video :key="videoUrl" :src="videoUrl" controls playsinline class="w-full rounded-ui-card border border-ui-line bg-black" />
            <NuxtLink to="/content" class="inline-block text-sm font-semibold text-ui-accent hover:underline">Voir dans Mes créations →</NuxtLink>
          </div>
          <UiEmptyState v-else-if="!generating" title="Pas encore de vidéo" text="La vidéo apparaîtra ici une fois le plan validé et la génération lancée." />
        </div>
      </UiCard>
    </div>

    <StudioBrollIdeaChat v-model:open="ideaChatOpen" :build-body="ideaChatBody" @use="useChatIdea" />
  </div>
</template>

<script setup>
import { BROLL_FACE_STRATEGIES, estimateBrollCost, spokenText, starterBrollPlan, validateBrollPlan } from '~~/server/utils/brollPlan.js'

useSeoMeta({ title: 'Vidéo B-roll' })

const { pushToast, requestConfirmation } = useUiFeedback()

const { data: profilesData } = await useFetch('/api/profiles', { key: 'broll-profiles' })
const { data: options } = await useFetch('/api/faceless/options', { key: 'broll-options' })

const profiles = computed(() => (Array.isArray(profilesData.value) ? profilesData.value : []))
const profileOptions = computed(() => [
  { value: '', label: 'Aucune (plans image seulement)' },
  ...profiles.value.map((profile) => ({ value: profile.id, label: profile.name })),
])

const idea = ref('')
const ideaChatOpen = ref(false)
const profileId = ref('')
const voiceKey = ref('')
const plan = ref(null)
const critique = ref(null)
const instruction = ref('')
const faceStrategy = ref('single')
const planning = ref(false)
const revising = ref(false)
const planError = ref('')
const generating = ref(false)
const generateError = ref('')
const lastFailure = ref('')
const videoUrl = ref('')
const contentId = ref('')
const startedAt = ref(0)
const now = ref(Date.now())

const ideaChatBody = () => ({ profileId: profileId.value, currentIdea: idea.value })
// « Utiliser cette idée » écrit seulement dans le champ : le plan n'est pas lancé, rien n'est généré.
function useChatIdea(text) {
  idea.value = String(text || '').slice(0, 1500)
  ideaChatOpen.value = false
}
const selectedProfile = computed(() => profiles.value.find((profile) => profile.id === profileId.value) || null)
const hasFaceRef = computed(() => Boolean(String(selectedProfile.value?.faceRefPath || '').trim()))

// Voix : les voix clonees du proprietaire (si le compte en a), puis le catalogue de synthese. La cle encode le mode.
const voiceOptions = computed(() => [
  ...(options.value?.cloneVoices || []).map((voice) => ({ value: `clone:${voice.id}`, label: `${voice.name} (voix clonée)` })),
  ...(options.value?.voices || []).map((voice) => ({ value: `synth:${voice.id}`, label: voice.label })),
])
const defaultVoiceKey = () => (options.value?.defaultVoiceId ? `synth:${options.value.defaultVoiceId}` : (voiceOptions.value[0]?.value || ''))
voiceKey.value = defaultVoiceKey()

// Changer de persona repart de SA voix par defaut (voix clonee designee par sa DA, sinon voix de synthese de la DA).
watch(profileId, async (id) => {
  if (!id) { voiceKey.value = defaultVoiceKey(); return }
  try {
    const result = await $fetch(`/api/faceless/style/${id}`)
    const clone = result?.style?.cloneVoiceId
    const synth = result?.style?.voiceId
    const candidates = [clone ? `clone:${clone}` : '', synth ? `synth:${synth}` : '']
    const found = candidates.find((key) => key && voiceOptions.value.some((option) => option.value === key))
    voiceKey.value = found || defaultVoiceKey()
  } catch {
    voiceKey.value = defaultVoiceKey()
  }
})

const strategyOptions = Object.entries(BROLL_FACE_STRATEGIES).map(([value, label]) => ({ value, label }))
const faceCount = computed(() => (plan.value?.segments || []).filter((segment) => segment.kind === 'face').length)
const startImageFiles = ref([])
const startScene = ref({ preset: 'default', params: {}, sceneJson: null, imageUrl: '' })
const authUser = useAuthSession().user
const pinterestAllowed = computed(() => authUser.value?.accountType === 'INFLUENCER_CREATOR')
const estimate = computed(() => estimateBrollCost(plan.value || { segments: [] }, { strategy: faceStrategy.value, startImageProvided: startImageFiles.value.length > 0 }))
const planErrors = computed(() => (plan.value ? validateBrollPlan(plan.value, { hasFaceRef: hasFaceRef.value }) : []))
// Credits ElevenLabs : seules les phrases lues par la voix off comptent (un plan parle est dit par le modele video).
const spokenChars = computed(() => (plan.value?.segments || []).filter((segment) => !(segment.kind === 'face' && ['spoken', 'klingvoice'].includes(segment.speech))).reduce((sum, segment) => sum + String(segment.say || '').length, 0))
const elapsedLabel = computed(() => {
  const seconds = Math.max(0, Math.round((now.value - startedAt.value) / 1000))
  return `${Math.floor(seconds / 60)} min ${String(seconds % 60).padStart(2, '0')} s`
})

const critiqueBlocks = computed(() => {
  if (!critique.value) return []
  return [
    { key: 'strengths', label: 'Ce qui marche', items: critique.value.strengths },
    { key: 'risks', label: 'Ce qui affaiblit la vidéo', items: critique.value.risks },
    { key: 'questions', label: 'Ce qui lui manque', items: critique.value.questions },
  ].filter((block) => block.items.length)
})

function parseVoice() {
  const [mode, ...rest] = String(voiceKey.value).split(':')
  return { voiceMode: mode === 'clone' ? 'clone' : 'synth', voiceId: rest.join(':') }
}

function errorText(error, fallback) {
  return error?.data?.statusMessage || error?.statusMessage || error?.message || fallback
}

async function askClaude(body) {
  const result = await $fetch('/api/broll/plan', { method: 'POST', body: { profileId: profileId.value, ...body } })
  plan.value = result.plan
  critique.value = { verdict: result.verdict, strengths: result.strengths, risks: result.risks, questions: result.questions }
}

async function writePlan() {
  if (!idea.value.trim() || planning.value) return
  planning.value = true
  planError.value = ''
  try {
    await askClaude({ idea: idea.value })
  } catch (error) {
    planError.value = errorText(error, 'Claude n’a pas pu répondre, réessaie dans un instant.')
  } finally {
    planning.value = false
  }
}

async function revisePlan() {
  if (!instruction.value.trim() || revising.value || !plan.value) return
  revising.value = true
  planError.value = ''
  try {
    await askClaude({ idea: idea.value, plan: plan.value, instruction: instruction.value })
    instruction.value = ''
  } catch (error) {
    planError.value = errorText(error, 'La révision a échoué, réessaie dans un instant.')
  } finally {
    revising.value = false
  }
}

function startBlank() {
  plan.value = starterBrollPlan({ hasFaceRef: hasFaceRef.value })
  critique.value = null
}

let pollTimer = null
let clockTimer = null
function stopPolling() {
  if (pollTimer) clearInterval(pollTimer)
  if (clockTimer) clearInterval(clockTimer)
  pollTimer = null
  clockTimer = null
  generating.value = false
}

async function checkStatus(id) {
  try {
    const status = await $fetch(`/api/content/${id}/status`)
    if (!status?.done) return
    stopPolling()
    if (status.failed) {
      lastFailure.value = status.errorMessage || 'La vidéo n’a pas pu être montée.'
      pushToast({ title: 'Échec', message: lastFailure.value, tone: 'error' })
    } else {
      pushToast({ title: 'Vidéo prête !', message: 'Elle est aussi dans Mes créations.', tone: 'success' })
    }
    if (status.imageUrl && !status.failed) videoUrl.value = status.imageUrl
  } catch {
    // Erreur transitoire : on reessaie au prochain tour.
  }
}

async function generate() {
  if (generating.value || planErrors.value.length) return
  const ok = await requestConfirmation({
    title: 'Lancer la génération ?',
    message: `Environ ${estimate.value.usd.toFixed(2)} $ seront dépensés (${estimate.value.faceClipCount} clip(s) visage, ${estimate.value.imageCount} image(s)${estimate.value.drawingCount ? `, ${estimate.value.drawingCount} dessin(s) de Claude` : ''}), plus des crédits de voix. La vidéo arrivera en attente de validation dans Mes créations.`,
    confirmLabel: 'Générer la vidéo',
  })
  if (!ok) return

  generateError.value = ''
  lastFailure.value = ''
  videoUrl.value = ''
  generating.value = true
  try {
    const result = await $fetch('/api/generate/broll', {
      method: 'POST',
      body: {
        idea: idea.value,
        plan: plan.value,
        profileId: profileId.value,
        faceStrategy: faceStrategy.value,
        startImage: startImageFiles.value[0] ? { data: startImageFiles.value[0].data } : undefined,
        startScene: startImageFiles.value.length ? undefined : { preset: startScene.value.preset, params: startScene.value.params, sceneJson: startScene.value.sceneJson },
        confirmCost: true,
        ...parseVoice(),
      },
    })
    contentId.value = result.contentId
    startedAt.value = Date.now()
    now.value = Date.now()
    clockTimer = setInterval(() => { now.value = Date.now() }, 1000)
    pollTimer = setInterval(() => checkStatus(result.contentId), 5000)
  } catch (error) {
    generating.value = false
    generateError.value = errorText(error, 'La génération n’a pas pu démarrer.')
  }
}

// Brouillon gardé dans le navigateur (voir app/utils/brollDraft.js) : idée, persona, plan, avis de Claude, stratégie.
const restoredAt = ref(0)
let saveTimer = null

const restoredLabel = computed(() => {
  const minutes = Math.max(0, Math.round((Date.now() - restoredAt.value) / 60000))
  if (minutes < 1) return 'sauvegardé à l’instant'
  if (minutes < 60) return `sauvegardé il y a ${minutes} min`
  const hours = Math.round(minutes / 60)
  return hours < 24 ? `sauvegardé il y a ${hours} h` : `sauvegardé il y a ${Math.round(hours / 24)} j`
})

function saveDraftNow() {
  if (!import.meta.client) return
  try {
    const raw = serializeBrollDraft({ idea: idea.value, profileId: profileId.value, plan: plan.value, critique: critique.value, faceStrategy: faceStrategy.value })
    if (raw) localStorage.setItem(BROLL_DRAFT_KEY, raw)
    else localStorage.removeItem(BROLL_DRAFT_KEY)
  } catch {
    // Stockage indisponible ou plein : le brouillon n'est simplement pas gardé.
  }
}

watch([idea, profileId, plan, critique, faceStrategy], () => {
  if (!import.meta.client) return
  clearTimeout(saveTimer)
  saveTimer = setTimeout(saveDraftNow, 500)
}, { deep: true })

onMounted(() => {
  try {
    const draft = parseBrollDraft(localStorage.getItem(BROLL_DRAFT_KEY))
    if (!draft) return
    idea.value = draft.idea
    if (draft.profileId && profiles.value.some((profile) => profile.id === draft.profileId)) profileId.value = draft.profileId
    faceStrategy.value = draft.faceStrategy
    plan.value = draft.plan
    critique.value = draft.critique
    restoredAt.value = draft.savedAt
  } catch {
    // Brouillon illisible : on repart d'une page vide.
  }
})

async function resetDraft() {
  if (plan.value) {
    const ok = await requestConfirmation({
      title: 'Repartir de zéro ?',
      message: 'Ton idée et ton plan actuels seront effacés de ce navigateur.',
      confirmLabel: 'Tout effacer',
    })
    if (!ok) return
  }
  clearTimeout(saveTimer)
  idea.value = ''
  plan.value = null
  critique.value = null
  instruction.value = ''
  planError.value = ''
  restoredAt.value = 0
  try { localStorage.removeItem(BROLL_DRAFT_KEY) } catch {}
}

onBeforeUnmount(() => {
  if (pollTimer) clearInterval(pollTimer)
  if (clockTimer) clearInterval(clockTimer)
  // Dernier état enregistré tout de suite : la page peut se fermer pendant le délai de 500 ms.
  clearTimeout(saveTimer)
  saveDraftNow()
})
</script>
