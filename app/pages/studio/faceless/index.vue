<template>
  <div class="font-ui">
    <header class="space-y-3">
      <h1 class="text-2xl font-semibold tracking-[-0.01em] text-ui-ink">Studio</h1>
      <StudioFormatBar />
    </header>

    <div v-if="planScreen" class="mt-6">
      <StudioFacelessPlanEditor
        v-model="plan"
        :context="planContext"
        :template="selectedStyle?.template || 'classic'"
        :clone="voiceMode === 'clone'"
        :audio-tags="options?.audioTags || []"
        :transition-options="options?.slideshowTransitions || []"
        :display-options="options?.slideshowDisplays || []"
        :logo-options="options?.libraryLogos || []"
        :sfx-options="options?.sfx || []"
        :profile-id="profileId"
        :style-slot="Number(styleSlot) || 0"
        :illustrations="styleInfo?.illustrations || []"
        :revising="revising"
        :generating="polling || launching"
        @imported="onIllustrationImported"
        @revise="revisePlan"
        @generate="generate"
        @discard="discardPlan"
        @settings="openPlanSettings"
        @advice="adviceOpen = true"
      >
        <template #alerts>
          <p v-if="planRestoredAt" class="text-xs text-ui-ink-2" role="status">Plan retrouvé dans ce navigateur ({{ planRestoredLabel }}), sans rappeler Claude.</p>
          <UiAlert v-if="errorMessage" title="La génération n’a pas pu démarrer">{{ errorMessage }}</UiAlert>
          <UiAlert v-if="planError" title="Le plan n’a pas pu être préparé">{{ planError }}</UiAlert>
          <UiAlert v-if="plan.notices?.length" title="Une image demandée est introuvable">
            <p v-for="notice in plan.notices" :key="notice">{{ notice }}</p>
          </UiAlert>
        </template>
      </StudioFacelessPlanEditor>
    </div>

    <div v-else class="mt-6 grid grid-cols-[minmax(0,1fr)] items-start gap-5 xl:grid-cols-[minmax(0,1.3fr)_minmax(320px,0.9fr)]">
      <UiCard>
        <template #title>Ta vidéo</template>

        <div class="space-y-5">
          <UiField label="Ton idée" for-id="faceless-idea">
            <UiTextarea
              id="faceless-idea"
              v-model="idea"
              :rows="4"
              :maxlength="2000"
              placeholder="Le sujet, l’angle, ce qu’il faut absolument dire. Claude écrit le script et le montage."
            />
          </UiField>

          <UiDisclosure title="Partir d’un article ou de notes" :hint="sourceHint">
            <div class="space-y-4 pt-2">
              <UiField
                label="Texte source"
                for-id="faceless-source"
                :hint="voiceMode === 'own' ? 'La trame « Que dire ? » s’appuie dessus et n’invente rien.' : 'Claude en tire une seule idée forte, il ne résume pas.'"
              >
                <UiTextarea id="faceless-source" v-model="sourceText" :rows="6" :maxlength="SOURCE_MAX" />
              </UiField>
              <UiField label="Article d’origine" for-id="faceless-article" hint="Un simple repère pour le retrouver plus tard.">
                <UiInput id="faceless-article" v-model="sourceArticle" maxlength="200" placeholder="Titre ou adresse" />
              </UiField>
            </div>
          </UiDisclosure>

          <div class="space-y-4">
            <UiField label="Persona" for-id="faceless-profile">
              <UiSelect id="faceless-profile" v-model="profileId" :options="profileOptions" />
            </UiField>
            <UiField label="Voix">
              <UiSegmented v-model="voiceMode" label="Quelle voix ?" :options="voiceModes" />
            </UiField>
          </div>

          <div v-if="voiceMode === 'own'" class="space-y-4 rounded-ui-card border border-ui-line-soft bg-ui-subtle p-4">
            <div>
              <UiButton variant="dark" size="sm" :loading="outlineLoading" :disabled="!idea.trim() && !sourceText.trim()" @click="makeOutline">
                {{ outlineLoading ? 'Préparation de la trame…' : (outline ? 'Refaire la trame' : 'Que dire ? Générer la trame') }}
              </UiButton>
              <p v-if="!idea.trim() && !sourceText.trim()" class="mt-1.5 text-xs text-ui-ink-muted">Écris d’abord ton idée, ou colle ton article, ci-dessus.</p>
              <UiAlert v-if="outlineError" class="mt-3" title="La trame n’a pas pu être préparée">
                {{ outlineError }}
                <template #action><UiButton variant="secondary" size="sm" @click="makeOutline">Réessayer</UiButton></template>
              </UiAlert>
            </div>

            <div v-if="outline" class="space-y-3 rounded-ui-card border border-ui-line bg-ui-surface p-4">
              <p class="text-[15px] font-semibold text-ui-ink">{{ outline.title || 'Trame à suivre' }}</p>
              <ol class="space-y-4">
                <li v-for="(beat, index) in outline.beats" :key="index" class="text-sm text-ui-ink-2">
                  <p class="font-semibold text-ui-ink">
                    {{ index + 1 }}. {{ beat.label }}
                    <span class="font-ui-mono text-xs font-medium text-ui-ink-muted">~{{ beat.seconds }} s</span>
                  </p>
                  <p class="mt-0.5 text-xs text-ui-ink-muted">{{ beat.goal }}</p>
                  <ul v-if="beat.points.length" class="mt-1 list-disc pl-5">
                    <li v-for="(point, k) in beat.points" :key="k">{{ point }}</li>
                  </ul>
                  <p v-if="beat.example" class="mt-1 italic text-ui-ink">Exemple : « {{ beat.example }} »</p>
                  <p v-if="beat.cue" class="mt-1 text-xs text-ui-accent-ink">À dire à voix haute si tu veux : « {{ beat.cue }} »</p>
                </li>
              </ol>
              <p class="text-xs text-ui-ink-muted">Ce n’est pas un texte à lire : reformule avec tes mots, ça sonnera plus vrai.</p>
            </div>

            <UiDisclosure title="Conseils d’enregistrement">
              <ul class="list-disc space-y-1 pl-5 pt-1 text-xs text-ui-ink-muted">
                <li v-for="tip in ownVoiceTips" :key="tip">{{ tip }}</li>
              </ul>
            </UiDisclosure>

            <UiField
              label="Mon enregistrement"
              for-id="faceless-audio"
              :error="audioError"
              :hint="audioFile ? `${audioFile.name} · ${(audioFile.size / 1048576).toFixed(1)} Mo` : `mp3, wav, m4a, ogg, flac ou webm — ${OWN_VOICE_MAX_MB} Mo maximum.`"
            >
              <input
                id="faceless-audio"
                type="file"
                accept="audio/*,.mp3,.wav,.m4a,.ogg,.flac,.webm"
                class="block w-full text-sm text-ui-ink-2 file:mr-3 file:h-10 file:cursor-pointer file:rounded-ui-ctl file:border file:border-ui-line-input file:bg-ui-surface file:px-4 file:text-sm file:font-semibold file:text-ui-ink hover:file:bg-ui-subtle"
                @change="onAudioChange"
              >
            </UiField>
          </div>

          <div class="border-y border-ui-line-soft py-1">
            <UiDisclosure v-model:open="settingsOpen" title="Réglages">
              <div class="space-y-5 pb-2 pt-3">
                <div v-if="profileId && styleInfo" class="space-y-2">
                  <UiField v-if="daChoices.length > 1" label="Direction artistique de cette vidéo" for-id="faceless-style-slot">
                    <UiSelect id="faceless-style-slot" v-model="styleSlot" :options="daChoices" />
                  </UiField>
                  <p class="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-ui-ink-muted">
                    <span>DA « {{ selectedStyle.name }} » · avatar : {{ avatarSummary }}</span>
                    <NuxtLink :to="`/studio/faceless/style?profile=${profileId}`" class="font-semibold text-ui-accent hover:underline">
                      {{ styleInfo.stored ? 'Gérer les DA →' : 'Créer sa DA →' }}
                    </NuxtLink>
                    <NuxtLink :to="`/library/personas/${profileId}`" class="font-semibold text-ui-accent hover:underline">Dossier →</NuxtLink>
                  </p>
                </div>
                <p v-else-if="!profileId" class="text-xs text-ui-ink-muted">Sans persona : DA par défaut, sans avatar.</p>

                <div v-if="voiceMode !== 'own'" class="grid gap-4 sm:grid-cols-2">
                  <UiField v-if="voiceMode === 'synth'" label="Voix de synthèse" for-id="faceless-voice">
                    <UiSelect id="faceless-voice" v-model="voiceId" :options="voiceOptions" />
                  </UiField>
                  <template v-else>
                    <UiField v-if="cloneVoiceOptions.length > 1" label="Voix clonée" for-id="faceless-clone-voice">
                      <UiSelect id="faceless-clone-voice" v-model="cloneVoiceId" :options="cloneVoiceOptions" />
                    </UiField>
                    <UiField label="Expressivité" for-id="faceless-clone-stability" hint="Forte : ton marqué, moins stable.">
                      <UiSelect id="faceless-clone-stability" v-model="voiceStability" :options="STABILITY_OPTIONS" />
                    </UiField>
                  </template>
                  <UiField label="Durée visée" for-id="faceless-duration">
                    <UiSelect id="faceless-duration" :model-value="durationSeconds" :options="durationOptions" @update:model-value="durationSeconds = Number($event)" />
                  </UiField>
                </div>

                <div class="flex flex-col items-start">
                  <UiSwitch v-model="captions" label="Sous-titres" />
                  <UiSwitch v-if="hasOpeningDa" v-model="openingPhrase" label="Ouverture en grande phrase" />
                  <p v-if="hasOpeningDa && !openingPhrase" class="ml-14 text-xs text-ui-ink-muted">La première scène s’affiche et s’anime tout de suite, sans écran titre.</p>
                  <template v-if="voiceMode !== 'own' && !plan">
                    <UiSwitch v-model="freeScreens" label="Écrans composés par Claude" />
                    <div v-if="freeScreens" class="ml-14 space-y-2">
                      <UiSegmented v-model="freeModel" :options="FREE_MODEL_OPTIONS" label="Modèle qui dessine les écrans" class="max-w-52" />
                      <p class="text-xs text-ui-ink-muted" aria-live="polite">{{ freeModelHint }}</p>
                    </div>
                  </template>
                </div>

                <UiField
                  v-if="profileId && !freeScreens"
                  label="Nouvelles illustrations"
                  for-id="faceless-new-images"
                  :hint="`${styleInfo?.illustrationCount || 0} image(s) dans le dossier, utilisées gratuitement.`"
                >
                  <UiSelect
                    id="faceless-new-images"
                    :model-value="newIllustrations"
                    :options="newImageOptions"
                    @update:model-value="newIllustrations = Number($event)"
                  />
                </UiField>

                <UiField
                  v-if="voiceMode !== 'own'"
                  label="Directives de montage et de ton"
                  for-id="faceless-direction"
                  hint="Ex. : « accroche agressive », « fond sombre sur le chiffre ». Note jamais affichée : [montage : …]."
                >
                  <UiTextarea id="faceless-direction" v-model="direction" :rows="4" :maxlength="6000" />
                </UiField>
              </div>
            </UiDisclosure>
            <p v-if="!settingsOpen" class="pb-2 pl-6 text-xs text-ui-ink-muted">{{ settingsSummary }}</p>
          </div>

          <div v-if="plan" class="flex flex-wrap items-center gap-3">
            <UiButton v-if="voiceMode !== 'own'" variant="primary" @click="backToForm = false">Reprendre le plan</UiButton>
            <UiButton variant="ghost" size="sm" @click="discardPlan">Abandonner le plan</UiButton>
            <p class="basis-full text-xs text-ui-ink-muted">
              {{ voiceMode === 'own' ? 'Un plan est en attente : abandonne-le pour monter avec ton enregistrement.' : 'Un plan est en attente de relecture. Tes réglages ci-dessus s’appliqueront à la vidéo.' }}
            </p>
          </div>
          <div v-else class="flex flex-wrap items-center gap-3">
            <template v-if="voiceMode === 'own'">
              <UiButton variant="primary" :loading="polling" :disabled="!canGenerate" @click="generate">
                {{ polling ? 'Montage en cours…' : 'Monter avec ma voix' }}
              </UiButton>
            </template>
            <template v-else>
              <UiButton variant="primary" :loading="planLoading" :disabled="!canGenerate" @click="makePlan">
                {{ planLoading ? (freeScreens ? 'Claude compose les écrans…' : 'Claude écrit le plan…') : 'Préparer le plan à relire' }}
              </UiButton>
              <UiButton variant="secondary" :loading="polling" :disabled="!canGenerate" @click="generate">
                {{ polling ? 'Montage en cours…' : 'Générer directement' }}
              </UiButton>
              <UiMenu
                :items="otherActions"
                label="Autres actions"
                align="left"
                trigger-class="inline-flex h-11 items-center gap-2 rounded-ui-ctl px-3 text-sm font-semibold text-ui-ink-2 hover:bg-ui-subtle"
                @select="onOtherAction"
              >
                <template #trigger>
                  Plus
                  <svg class="h-4 w-4" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="m4 6 4 4 4-4" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" /></svg>
                </template>
              </UiMenu>
            </template>
            <p v-if="!canGenerate && !polling && !planLoading" class="basis-full text-xs text-ui-ink-muted">
              {{ voiceMode === 'own' ? 'Choisis d’abord ton enregistrement.' : 'Écris d’abord ton idée ou colle un texte source.' }}
            </p>
            <p v-else class="basis-full text-xs text-ui-ink-muted">
              {{ voiceMode === 'own' ? 'Environ 2 à 4 minutes.' : (freeScreens ? 'Plusieurs minutes.' : 'Environ 1 à 3 minutes.') }} La vidéo arrive dans Mes créations.
            </p>
          </div>

          <UiAlert v-if="errorMessage" title="La génération n’a pas pu démarrer">{{ errorMessage }}</UiAlert>
          <UiAlert v-if="planError" title="Le plan n’a pas pu être préparé">{{ planError }}</UiAlert>
          <UiAlert v-if="plan?.notices?.length" title="Une image demandée est introuvable">
            <p v-for="notice in plan.notices" :key="notice">{{ notice }}</p>
          </UiAlert>
        </div>
      </UiCard>

      <UiCard>
        <template #title>Résultat</template>

        <div class="space-y-4">
          <UiAlert v-if="polling" tone="info">{{ pollingLabel }} ({{ elapsedLabel }})</UiAlert>
          <UiAlert v-if="lastFailure" title="Échec">{{ lastFailure }}</UiAlert>

          <div v-if="videoUrl" class="space-y-3">
            <video :key="videoUrl" :src="videoUrl" controls playsinline class="w-full rounded-ui-card border border-ui-line bg-black" />
            <NuxtLink to="/content" class="inline-block text-sm font-semibold text-ui-accent hover:underline">Voir dans Mes créations →</NuxtLink>
          </div>
          <UiEmptyState v-else-if="!polling" title="Pas encore de vidéo" text="La vidéo apparaîtra ici." />

          <div v-if="info?.retouchable && videoUrl && !polling" class="space-y-3 border-t border-ui-line-soft pt-4">
            <UiDisclosure v-if="info.script?.length" title="Script de la vidéo" :hint="`${info.script.length} scènes`">
              <div class="space-y-2 rounded-ui-ctl bg-ui-subtle p-3 text-sm leading-relaxed text-ui-ink-2">
                <p v-if="info.idea" class="text-xs text-ui-ink-muted">Brief : {{ info.idea }}</p>
                <p v-for="(line, index) in info.script" :key="index">{{ line }}</p>
              </div>
            </UiDisclosure>

            <UiDisclosure v-if="info.plan" title="Modifier le plan directement">
            <div class="space-y-3 pt-2">
              <UiButton v-if="!editPlan" variant="secondary" :disabled="!info.canRetouchNow" @click="openPlanEdit">Ouvrir les scènes</UiButton>
              <p v-if="!editPlan" class="text-xs text-ui-ink-muted">
                Retrouve les scènes exactes de cette version et change seulement ce que tu veux (un mot, un titre…), sans repasser par Claude.
              </p>
              <StudioFacelessPlanEditor
                v-else
                v-model="editPlan"
                mode="edit"
                :lock-spoken="Boolean(info.ownVoice)"
                :template="info.template || 'classic'"
                :clone="Boolean(info.cloneVoice)"
                :audio-tags="options?.audioTags || []"
                :transition-options="options?.slideshowTransitions || []"
                :display-options="options?.slideshowDisplays || []"
                :logo-options="options?.libraryLogos || []"
                :sfx-options="options?.sfx || []"
                :profile-id="info.personaId || ''"
                :illustrations="editIllustrations"
                :generating="savingPlanEdit"
                @generate="applyPlanEdit"
                @discard="editPlan = null"
              />
            </div>
            </UiDisclosure>

            <UiDisclosure v-if="info.daChoices?.length" title="Changer de DA">
            <UiField
              label="Nouvelle DA"
              for-id="faceless-restyle"
              :hint="`DA actuelle : ${info.daName || 'inconnue'}. Même script et même voix : aucun crédit ElevenLabs ni Claude. Chaque DA dessine les scènes à sa façon : relis la nouvelle version avant de publier.`"
            >
              <div class="flex flex-col gap-2 sm:flex-row sm:items-center">
                <div class="min-w-0 flex-1">
                  <UiSelect id="faceless-restyle" v-model="restyleChoice" :options="restyleOptions" />
                </div>
                <UiButton variant="secondary" :disabled="!restyleChoice || !info.canRetouchNow" @click="applyRestyle">Remonter avec cette DA</UiButton>
              </div>
              <div class="mt-3">
                <UiSelect id="faceless-restyle-screen" v-model="restyleScreen" :options="restyleScreenOptions" aria-label="Écran de la vidéo" />
                <p class="mt-1.5 text-xs text-ui-ink-muted">« Comme la DA » reprend l’écran de la DA choisie. Un écran ajouté ici entoure toutes les scènes.</p>
              </div>
            </UiField>
            </UiDisclosure>

            <UiField
              label="Retoucher"
              for-id="faceless-retouch"
              hint="Dis ce qui ne va pas, comme à un monteur. Si le texte dit ne change pas, la même voix est réutilisée."
            >
              <UiTextarea
                id="faceless-retouch"
                v-model="instruction"
                :rows="3"
                :maxlength="1000"
                placeholder="Ex. : l’intro a trop de texte, coupe-la en deux écrans. Garde l’avatar qui sourit pendant toute la phrase sur la communauté."
              />
              <UiDisclosure title="Exemples de retouches">
              <div class="flex pt-1 flex-wrap gap-2">
                <button
                  v-for="suggestion in RETOUCH_SUGGESTIONS"
                  :key="suggestion"
                  type="button"
                  class="rounded-full border border-ui-line-input bg-ui-surface px-3 py-1.5 text-xs text-ui-ink-2 transition-colors hover:bg-ui-subtle focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ui-accent/20"
                  @click="instruction = suggestion"
                >
                  {{ suggestion }}
                </button>
              </div>
              </UiDisclosure>
            </UiField>
            <UiSwitch v-if="info.personaId" v-model="rememberRule" label="Retenir pour les prochaines vidéos" />
            <p v-if="info.personaId && rememberRule" class="text-xs" :class="instruction.length > REMEMBER_MAX ? 'text-ui-danger-ink' : 'text-ui-ink-muted'">
              À cocher seulement pour une règle générale et courte ({{ REMEMBER_MAX }} caractères max, ex. « Mets toujours… »), pas pour des corrections propres à cette vidéo : la consigne est copiée telle quelle dans la DA et appliquée à TOUTES les prochaines vidéos.
              <template v-if="instruction.length > REMEMBER_MAX"> Ta consigne fait {{ instruction.length }} caractères : décoche la case.</template>
            </p>
            <UiButton variant="dark" :disabled="!instruction.trim() || !info.canRetouchNow || (rememberRule && instruction.length > REMEMBER_MAX)" @click="retouch">Créer la version retouchée</UiButton>
            <p v-if="!info.canRetouchNow" class="text-xs text-ui-ink-muted">Seule une vidéo « en attente » peut être retouchée.</p>
            <div v-if="info.retouches?.length" class="text-xs text-ui-ink-muted">
              <p class="font-semibold text-ui-ink-2">Retouches déjà appliquées</p>
              <ol class="mt-1 list-decimal space-y-1 pl-4">
                <li v-for="(item, index) in info.retouches" :key="index">{{ item }}</li>
              </ol>
            </div>
          </div>
          <p v-else-if="info && !info.retouchable && videoUrl && !polling" class="border-t border-ui-line-soft pt-4 text-xs text-ui-ink-muted">
            Cette vidéo a été créée avant les retouches : elle n’a pas de plan de montage enregistré.
          </p>
        </div>
      </UiCard>
    </div>

    <StudioFacelessAdvice
      v-if="voiceMode !== 'own'"
      v-model:open="adviceOpen"
      :build-body="adviceBody"
      :plan-ready="Boolean(plan)"
      :applying="revising"
      @apply="applyAdvice"
    />
  </div>
</template>

<script setup>
useSeoMeta({ title: 'Vidéo faceless' })

const { pushToast, requestConfirmation } = useUiFeedback()
const route = useRoute()
const router = useRouter()

// Consignes types (inspirees des allers-retours du tuto) : un clic les place dans la zone de retouche.
const RETOUCH_SUGGESTIONS = [
  'L intro a trop de texte : coupe-la en deux écrans.',
  'Laisse chaque carte un peu plus longtemps à l écran.',
  'Varie davantage les expressions de l avatar.',
  'Rends l appel à l action final plus percutant.',
]

// Voix : synthetique (ElevenLabs, script ecrit par Claude) ou celle de l utilisateur (enregistrement).
const STABILITY_OPTIONS = [
  { value: 'creative', label: 'Forte (très expressive)' },
  { value: 'natural', label: 'Équilibrée' },
  { value: 'robust', label: 'Sobre (régulière)' },
]
const DEFAULT_TIPS = [
  'Enregistre dans une pièce calme, le micro à 15-20 cm de la bouche, et parle comme à une amie.',
  'Tu te rates ? Pause d une seconde puis reprends la phrase depuis le début : la mauvaise prise est supprimée.',
  'Tu peux dire une indication de montage à voix haute (« là, change de fond ») : elle est appliquée puis retirée.',
  'Un seul fichier (mp3, wav, m4a, ogg, flac ou webm), 24 Mo maximum.',
]

const idea = ref('')
const SOURCE_MAX = 12000
const sourceText = ref('')
const sourceArticle = ref('')
const voiceMode = ref('synth')
// Voix clonee (proprietaire du compte seulement) : voix, expressivite, directives du createur, plan a valider.
const cloneVoiceId = ref('')
const voiceStability = ref('natural')
const direction = ref('')
const plan = ref(null)
// Plan retrouve dans le navigateur (date de sauvegarde) : 0 = plan neuf.
const planRestoredAt = ref(0)
const planLoading = ref(false)
// Ecrans composes par Claude : decoche par defaut (les mises en page habituelles restent la regle).
const freeScreens = ref(false)
const FREE_MODEL_OPTIONS = [
  { value: 'sonnet', label: 'Sonnet' },
  { value: 'opus', label: 'Opus' },
]
const freeModel = ref('sonnet')
const freeModelHint = computed(() => (freeModel.value === 'opus'
  ? 'Dessins plus élaborés. Environ 0,90 $ par vidéo, plus la voix.'
  : 'Dessins plus simples, grands textes. Environ 0,20 $ par vidéo, plus la voix.'))
const revising = ref(false)
const planError = ref('')
// Un peu sous la limite du serveur web (nginx : 25 Mo pour tout le formulaire, en-têtes compris).
const OWN_VOICE_MAX_MB = 24
const audioFile = ref(null)
const audioError = ref('')
const outline = ref(null)
const outlineLoading = ref(false)
const outlineError = ref('')
const ownVoiceTips = computed(() => outline.value?.tips || DEFAULT_TIPS)
const profileId = ref(String(route.query.profile || ''))
const newIllustrations = ref(0)
const voiceId = ref('')
const durationSeconds = ref(30)
const captions = ref(true)
// « Ouverture en grande phrase » : une fois le plan ecrit, le choix vit dans le plan (il suit la video).
const openingDraft = ref(true)
const settingsOpen = ref(false)
const openingPhrase = computed({
  get: () => (plan.value ? plan.value.opening !== false : openingDraft.value),
  set: (value) => {
    openingDraft.value = value
    if (plan.value) plan.value = { ...plan.value, opening: value }
  },
})
const styleInfo = ref(null)
const styleSlot = ref(0)
const rememberRule = ref(false)
const REMEMBER_MAX = 160
const errorMessage = ref('')
const instruction = ref('')
const contentId = ref(String(route.query.content || ''))
const videoUrl = ref('')
const lastFailure = ref('')
const info = ref(null)
const polling = ref(false)
const pollingKind = ref('generate')
const startedAt = ref(0)
const now = ref(Date.now())
let pollTimer = null
let clockTimer = null

const requestFetch = useRequestFetch()
const { data: profilesData } = await useFetch('/api/profiles', { key: 'faceless-profiles' })
const { data: options } = await useFetch('/api/faceless/options', { key: 'faceless-options' })

const profiles = computed(() => (Array.isArray(profilesData.value) ? profilesData.value : []))
const voices = computed(() => options.value?.voices || [])
const cloneVoiceOptions = computed(() => (options.value?.cloneVoices || []).map((voice) => ({ value: voice.id, label: voice.name })))
// « Ma voix clonee » n existe que si le compte ElevenLabs en a une ET que l utilisateur en est le proprietaire (le serveur ne l envoie qu a lui).
const voiceModes = computed(() => [
  { value: 'synth', label: 'Synthèse' },
  ...(cloneVoiceOptions.value.length ? [{ value: 'clone', label: 'Clonée' }] : []),
  { value: 'own', label: 'La mienne' },
])
const durations = computed(() => options.value?.durations || [20, 30, 45, 60])
const imageCost = computed(() => options.value?.imageCostUsd || 0.134)

// Listes des selects du kit UI.
const profileOptions = computed(() => [
  { value: '', label: 'Aucune (narratrice neutre)' },
  ...profiles.value.map((profile) => ({ value: profile.id, label: profile.name })),
])
const voiceOptions = computed(() => voices.value.map((voice) => ({ value: voice.id, label: voice.label })))
const durationOptions = computed(() => durations.value.map((d) => ({ value: d, label: `${d} secondes` })))
const newImageOptions = computed(() => [
  { value: 0, label: 'Pas de nouvelle image' },
  ...[1, 2, 3].map((n) => ({ value: n, label: `Jusqu’à ${n} nouvelle(s) image(s) — ≈ ${(Math.round(n * imageCost.value * 100) / 100).toFixed(2)} $ au maximum` })),
])

watch(options, (value) => {
  if (!voiceId.value && value?.defaultVoiceId) voiceId.value = value.defaultVoiceId
  if (!cloneVoiceId.value && value?.cloneVoices?.length) cloneVoiceId.value = value.cloneVoices[0].id
}, { immediate: true })

// DA effectivement utilisee pour cette video : la principale ou l une des options du profil.
const selectedStyle = computed(() => {
  const main = styleInfo.value?.style
  if (!main) return null
  return Number(styleSlot.value) >= 1 ? (main.alternates?.[Number(styleSlot.value) - 1] || main) : main
})
const daChoices = computed(() => {
  const main = styleInfo.value?.style
  if (!main) return []
  return [
    { value: 0, label: `Principale : ${main.name}` },
    ...(main.alternates || []).map((alt, index) => ({ value: index + 1, label: `Option ${index + 2} : ${alt.name}` })),
  ]
})
const avatarSummary = computed(() => {
  const kind = selectedStyle.value?.avatar?.kind
  if (kind === 'none') return 'aucun'
  if (kind !== 'pack') return 'dessiné'
  const count = (styleInfo.value?.pack?.entries || []).filter((entry) => entry.url).length
  return `pack de ${count} images`
})

// Reprend la voix par defaut d une DA : celle de synthese, et la voix clonee qu elle designe (si le compte la voit).
function applyStyleVoice(style) {
  voiceId.value = style.voiceId || voiceId.value
  if (style.cloneVoiceId && cloneVoiceOptions.value.some((option) => option.value === style.cloneVoiceId)) {
    cloneVoiceId.value = style.cloneVoiceId
    if (voiceMode.value === 'synth') voiceMode.value = 'clone'
  }
}

// Changer de DA reprend sa voix et ses sous-titres par defaut.
watch(styleSlot, () => {
  const style = selectedStyle.value
  if (!style) return
  applyStyleVoice(style)
  captions.value = style.captions.enabled
})

// Le choix d une persona applique sa DA : voix et sous-titres par defaut.
async function loadStyleInfo(id) {
  styleInfo.value = null
  styleSlot.value = 0
  newIllustrations.value = 0
  if (!id) return
  try {
    const result = await $fetch(`/api/faceless/style/${id}`)
    if (profileId.value !== id) return
    styleInfo.value = result
    applyStyleVoice(result.style)
    captions.value = result.style.captions.enabled
    applyPendingStyleSlot()
  } catch {
    styleInfo.value = null
  }
}

// Une image importee depuis l'editeur du plan rejoint la liste du dossier sans tout recharger.
function onIllustrationImported(entry) {
  if (!styleInfo.value || !entry?.id) return
  const list = styleInfo.value.illustrations || []
  if (list.some((item) => item.id === entry.id)) return
  styleInfo.value = {
    ...styleInfo.value,
    illustrationCount: list.length + 1,
    illustrations: [...list, { id: entry.id, label: entry.label, kind: entry.kind, url: entry.url, source: entry.source, createdAt: entry.createdAt }],
  }
}

watch(profileId, (id) => { loadStyleInfo(id) })
// Persona deja choisie par l adresse (?profile=) : sa DA s applique des l ouverture.
onMounted(() => { if (profileId.value) loadStyleInfo(profileId.value) })

const hasOpeningDa = computed(() => OPENING_TEMPLATES.includes(selectedStyle.value?.template))
const sourceHint = computed(() => (sourceText.value.trim() ? `${sourceText.value.length.toLocaleString('fr-FR')} caractères` : 'facultatif'))
// Ce qui est replie reste lisible d un coup d oeil.
const settingsSummary = computed(() => [
  selectedStyle.value ? `DA ${selectedStyle.value.name}` : 'DA par défaut',
  voiceMode.value === 'own' ? '' : `${durationSeconds.value} s`,
  captions.value ? 'sous-titres' : 'sans sous-titres',
  hasOpeningDa.value && !openingPhrase.value ? 'sans ouverture' : '',
  freeScreens.value && voiceMode.value !== 'own' ? 'écrans composés' : '',
  newIllustrations.value > 0 && !freeScreens.value ? `${newIllustrations.value} image(s) payante(s) au plus` : '',
  direction.value.trim() && voiceMode.value !== 'own' ? 'avec directives' : '',
].filter(Boolean).join(' · '))

const canGenerate = computed(() => !polling.value && (voiceMode.value === 'own'
  ? Boolean(audioFile.value)
  : (Boolean(plan.value) || idea.value.trim().length > 0 || sourceText.value.trim().length > 0)
    && Boolean(voiceMode.value === 'clone' ? cloneVoiceId.value : voiceId.value)))
const POLLING_LABELS = { retouch: 'Retouche du plan, puis nouveau montage…', restyle: 'Nouveau montage avec cette DA…' }
const pollingLabel = computed(() => POLLING_LABELS[pollingKind.value] || 'Script, voix puis montage image par image…')
const elapsedLabel = computed(() => {
  const seconds = Math.max(0, Math.round((now.value - startedAt.value) / 1000))
  return `${Math.floor(seconds / 60)} min ${String(seconds % 60).padStart(2, '0')} s`
})

async function loadInfo(id, fetcher = $fetch) {
  try {
    info.value = await fetcher(`/api/content/${id}/faceless`)
    if (info.value?.imageUrl) videoUrl.value = info.value.imageUrl
  } catch {
    info.value = null
  }
}

function stopPolling() {
  if (pollTimer) clearInterval(pollTimer)
  if (clockTimer) clearInterval(clockTimer)
  pollTimer = null
  clockTimer = null
  polling.value = false
}

function startPolling(id, kind) {
  stopPolling()
  pollingKind.value = kind
  polling.value = true
  startedAt.value = Date.now()
  now.value = Date.now()
  clockTimer = setInterval(() => { now.value = Date.now() }, 1000)
  pollTimer = setInterval(() => checkStatus(id), 5000)
}

async function checkStatus(id) {
  try {
    const status = await $fetch(`/api/content/${id}/status`)
    if (!status?.done) return
    stopPolling()
    if (status.failed) {
      // Une retouche ratee garde le rendu precedent : on le laisse affiche.
      lastFailure.value = status.keptPreviousRender
        ? `${status.errorMessage || 'Échec.'} La version précédente est conservée.`
        : (status.errorMessage || 'La vidéo n a pas pu être montée.')
      pushToast({ title: 'Échec', message: lastFailure.value, tone: 'error' })
    } else {
      instruction.value = ''
      pushToast({ title: 'Vidéo prête !', message: 'Elle est aussi dans Mes créations.', tone: 'success' })
    }
    if (status.imageUrl) videoUrl.value = status.imageUrl
    await loadInfo(id)
  } catch {
    // Erreur transitoire : on reessaie au prochain tour.
  }
}

function onAudioChange(event) {
  const file = event.target?.files?.[0] || null
  audioError.value = ''
  if (file && file.size > OWN_VOICE_MAX_MB * 1048576) {
    // Le serveur web (nginx) refuserait l'envoi avant même qu'il arrive à l'application, sans message utile.
    audioError.value = `Ce fichier fait ${(file.size / 1048576).toFixed(1)} Mo : trop lourd pour être envoyé (maximum ${OWN_VOICE_MAX_MB} Mo). Exporte-le en mp3 ou en m4a, ou coupe-le en deux enregistrements.`
    audioFile.value = null
    event.target.value = ''
    return
  }
  audioFile.value = file
}

async function makeOutline() {
  outlineError.value = ''
  outlineLoading.value = true
  try {
    outline.value = await $fetch('/api/faceless/outline', {
      method: 'POST',
      body: { idea: idea.value, sourceText: sourceText.value.trim() || undefined, profileId: profileId.value || undefined, durationSeconds: durationSeconds.value },
    })
  } catch (error) {
    outlineError.value = error?.data?.statusMessage || error?.statusMessage || 'Impossible de préparer la trame.'
  } finally {
    outlineLoading.value = false
  }
}

// Corps commun des demandes de plan, de revision et de generation (voix, duree, DA, directives).
function commonBody() {
  return {
    idea: idea.value,
    sourceArticle: sourceArticle.value.trim() || undefined,
    sourceText: sourceText.value.trim() || undefined,
    direction: direction.value.trim() || undefined,
    profileId: profileId.value || undefined,
    styleSlot: profileId.value && Number(styleSlot.value) > 0 ? Number(styleSlot.value) : undefined,
    voiceMode: voiceMode.value === 'clone' ? 'clone' : 'synth',
    voiceId: voiceMode.value === 'clone' ? cloneVoiceId.value : voiceId.value,
    voiceStability: voiceMode.value === 'clone' ? voiceStability.value : undefined,
    durationSeconds: durationSeconds.value,
    captions: captions.value,
    illustrations: { maxNew: profileId.value && !freeScreens.value ? newIllustrations.value : 0 },
    freeScreens: freeScreens.value && voiceMode.value !== 'own' ? true : undefined,
    freeModel: freeModel.value,
    openingPhrase: openingPhrase.value ? undefined : false,
  }
}

// Ecrans composes : le serveur travaille en tache de fond, on suit jusqu au plan.
let pageClosed = false
async function awaitPlan(result) {
  if (!result.jobId) return result.plan
  let misses = 0
  while (!pageClosed) {
    await new Promise((resolve) => setTimeout(resolve, 4000))
    let job
    try {
      job = await $fetch(`/api/faceless/plan-job/${result.jobId}`)
    } catch (error) {
      misses += 1
      if (error?.statusCode === 404 || misses > 5) throw error
      continue
    }
    if (job.status === 'done') return job.plan
    if (job.status === 'failed') throw Object.assign(new Error(job.error), { data: { statusMessage: job.error } })
  }
  return null
}

// ---- Ecran Plan : des qu un plan existe, il remplace le formulaire (sauf retour explicite par « Modifier »).
const backToForm = ref(false)
const planScreen = computed(() => Boolean(plan.value) && !backToForm.value && voiceMode.value !== 'own')
const planContext = computed(() => {
  const text = idea.value.trim() || sourceText.value.trim()
  return [
    text ? `Idée : ${text.length > 70 ? `${text.slice(0, 70)}…` : text}` : '',
    selectedStyle.value ? `DA ${selectedStyle.value.name}` : 'DA par défaut',
    `${durationSeconds.value} s`,
    captions.value ? 'sous-titres' : 'sans sous-titres',
  ].filter(Boolean).join(' · ')
})
function openPlanSettings() {
  backToForm.value = true
  settingsOpen.value = true
}
// Le plan tel qu il a ete recu : sert a ne demander confirmation que s il y a quelque chose a perdre.
let planBaseline = null
// L adresse garde la persona : apres un rechargement, le plan sauvegarde est retrouve.
watch(() => Boolean(plan.value), (present) => {
  if (!present) {
    backToForm.value = false
    planBaseline = null
  } else if (import.meta.client && profileId.value && route.query.profile !== profileId.value) {
    router.replace({ query: { ...route.query, profile: profileId.value } })
  }
})

const adviceOpen = ref(false)
const otherActions = computed(() => [
  { key: 'blank', label: 'Écrire le plan moi-même', disabled: Boolean(plan.value) || polling.value || planLoading.value },
  { key: 'tier', label: 'Trame « classement »', hint: 'tier list', disabled: Boolean(plan.value) || polling.value || planLoading.value },
  { separator: true, key: 'sep' },
  { key: 'advice', label: 'Avis de Claude', hint: 'panneau' },
])
function onOtherAction(item) {
  if (item.key === 'blank') startBlankPlan()
  else if (item.key === 'tier') startBlankPlan('tier')
  else if (item.key === 'advice') adviceOpen.value = true
}
function applyAdvice(instructionText) {
  adviceOpen.value = false
  revisePlan(instructionText)
}

// Contexte de la discussion « avis de Claude » : le brief et le plan tels qu'ils sont a l'instant de la question.
function adviceBody() {
  return { ...commonBody(), plan: plan.value || undefined }
}

// ---- Plan en cours : trame a ecrire soi-meme, et sauvegarde dans le navigateur (aucun appel a Claude).
function startBlankPlan(kind = '') {
  planError.value = ''
  planRestoredAt.value = 0
  plan.value = kind === 'tier' ? tierStarterPlan() : starterPlan()
  planBaseline = JSON.stringify(plan.value)
}

async function discardPlan() {
  // Un plan retrouve (sans reference) ou modifie ne s abandonne pas sur un seul clic.
  if (JSON.stringify(plan.value) !== planBaseline) {
    const ok = await requestConfirmation({
      title: 'Abandonner ce plan ?',
      message: 'Les scènes et les textes de ce plan seront perdus.',
      confirmLabel: 'Abandonner',
      tone: 'danger',
    })
    if (!ok) return
  }
  planRestoredAt.value = 0
  plan.value = null
}

const planRestoredLabel = computed(() => {
  const minutes = Math.max(0, Math.round((now.value - planRestoredAt.value) / 60000))
  if (minutes < 1) return 'à l’instant'
  if (minutes < 60) return `il y a ${minutes} min`
  const hours = Math.round(minutes / 60)
  return hours < 48 ? `il y a ${hours} h` : `il y a ${Math.round(hours / 24)} jours`
})

// DA du plan retrouve : appliquee une fois les DA du profil chargees (le chargement remet la principale).
let pendingStyleSlot = null
function applyPendingStyleSlot() {
  if (pendingStyleSlot === null || !styleInfo.value?.style) return
  const slot = pendingStyleSlot
  pendingStyleSlot = null
  if (slot === 0 || (styleInfo.value.style.alternates || []).length >= slot) styleSlot.value = slot
}

function restoreSavedPlan() {
  if (plan.value || !import.meta.client) return
  try {
    const saved = parseSavedPlan(localStorage.getItem(PLAN_STORAGE_KEY), { profileId: profileId.value || '' })
    if (!saved) return
    plan.value = saved.plan
    planRestoredAt.value = saved.savedAt
    // Ce qui est deja saisi sur la page n est jamais ecrase.
    idea.value = idea.value || saved.brief.idea
    sourceText.value = sourceText.value || saved.brief.sourceText
    sourceArticle.value = sourceArticle.value || saved.brief.sourceArticle
    pendingStyleSlot = saved.styleSlot
    applyPendingStyleSlot()
  } catch {
    // stockage indisponible : le plan reste simplement en memoire
  }
}

let planSaveTimer = null
function savePlanNow() {
  if (!import.meta.client) return
  clearTimeout(planSaveTimer)
  planSaveTimer = null
  try {
    if (plan.value) {
      localStorage.setItem(PLAN_STORAGE_KEY, serializePlan(plan.value, {
        profileId: profileId.value || '',
        styleSlot: Number(styleSlot.value) || 0,
        brief: { idea: idea.value, sourceText: sourceText.value, sourceArticle: sourceArticle.value },
      }))
    } else {
      localStorage.removeItem(PLAN_STORAGE_KEY)
    }
  } catch {
    // stockage plein ou bloque : sans consequence
  }
}
function schedulePlanSave() {
  if (!import.meta.client) return
  clearTimeout(planSaveTimer)
  planSaveTimer = setTimeout(savePlanNow, 500)
}
// Rechargement ou fermeture juste apres une frappe : la sauvegarde en attente est ecrite tout de suite.
function flushPlanSave() {
  if (planSaveTimer) savePlanNow()
}
onMounted(() => window.addEventListener('pagehide', flushPlanSave))
onBeforeUnmount(() => window.removeEventListener('pagehide', flushPlanSave))
watch(plan, schedulePlanSave, { deep: true })
watch([idea, sourceText, sourceArticle], () => { if (plan.value) schedulePlanSave() })
watch(styleSlot, () => { if (plan.value && pendingStyleSlot === null) schedulePlanSave() })

async function makePlan() {
  planError.value = ''
  planLoading.value = true
  try {
    const result = await $fetch('/api/faceless/plan', { method: 'POST', body: commonBody() })
    const next = await awaitPlan(result)
    if (!next) return
    planRestoredAt.value = 0
    plan.value = next
    planBaseline = JSON.stringify(next)
  } catch (error) {
    planError.value = error?.data?.statusMessage || error?.statusMessage || 'Impossible de préparer le plan.'
  } finally {
    planLoading.value = false
  }
}

async function revisePlan(instructionText) {
  planError.value = ''
  revising.value = true
  try {
    const result = await $fetch('/api/faceless/plan-revise', { method: 'POST', body: { ...commonBody(), plan: plan.value, instruction: instructionText } })
    const next = await awaitPlan(result)
    if (!next) return
    plan.value = next
    pushToast({ title: 'Plan révisé', message: 'Relis-le : tu peux encore tout modifier.', tone: 'success' })
  } catch (error) {
    planError.value = error?.data?.statusMessage || error?.statusMessage || 'Impossible de réviser le plan.'
  } finally {
    revising.value = false
  }
}

const launching = ref(false)
async function generate() {
  if (launching.value) return
  launching.value = true
  try {
    await launchGeneration()
  } finally {
    launching.value = false
  }
}

async function launchGeneration() {
  if (profileId.value && newIllustrations.value > 0) {
    const max = (Math.round(newIllustrations.value * imageCost.value * 100) / 100).toFixed(2)
    const ok = await requestConfirmation({
      title: 'Autoriser de nouvelles images ?',
      message: `Claude peut générer jusqu'à ${newIllustrations.value} image(s) payante(s) pour cette vidéo, soit ${max} $ au maximum. Elles seront rangées dans le dossier de la persona.`,
      confirmLabel: 'Générer la vidéo',
    })
    if (!ok) return
  }
  errorMessage.value = ''
  lastFailure.value = ''
  videoUrl.value = ''
  info.value = null
  try {
    let response
    if (voiceMode.value === 'own') {
      const form = new FormData()
      form.append('audio', audioFile.value)
      form.append('idea', idea.value)
      if (sourceArticle.value.trim()) form.append('sourceArticle', sourceArticle.value.trim())
      if (profileId.value) form.append('profileId', profileId.value)
      if (profileId.value && Number(styleSlot.value) > 0) form.append('styleSlot', String(styleSlot.value))
      form.append('captions', String(captions.value))
      if (!openingPhrase.value) form.append('openingPhrase', 'false')
      if (profileId.value && newIllustrations.value > 0) {
        form.append('maxNewImages', String(newIllustrations.value))
        form.append('confirmCost', 'true')
      }
      response = await $fetch('/api/generate/faceless-voice', { method: 'POST', body: form })
    } else {
      response = await $fetch('/api/generate/faceless', {
        method: 'POST',
        body: { ...commonBody(), plan: plan.value || undefined, illustrations: { maxNew: profileId.value ? newIllustrations.value : 0, confirmCost: newIllustrations.value > 0 } },
      })
      // Le plan relu est parti avec la demande : il ne sert plus.
      plan.value = null
    }
    contentId.value = response.contentId
    startPolling(response.contentId, 'generate')
  } catch (error) {
    // 413 : refus du serveur web, la réponse n'a pas de message exploitable.
    errorMessage.value = (error?.statusCode || error?.status) === 413
      ? `Enregistrement trop lourd pour être envoyé (maximum ${OWN_VOICE_MAX_MB} Mo). Exporte-le en mp3 ou en m4a, ou coupe-le en deux.`
      : (error?.data?.statusMessage || error?.statusMessage || 'Impossible de lancer la génération.')
  }
}

// Modification directe du plan d une video deja faite : les scenes exactes de la version active, sans Claude.
const editPlan = ref(null)
const savingPlanEdit = ref(false)
const editIllustrations = ref([])

async function openPlanEdit() {
  if (!info.value?.plan) return
  editPlan.value = JSON.parse(JSON.stringify(info.value.plan))
  // Images du dossier de la persona, pour les scenes photo / defile d images.
  editIllustrations.value = []
  if (info.value.personaId) {
    try {
      const result = await $fetch(`/api/faceless/style/${info.value.personaId}`)
      editIllustrations.value = result?.illustrations || []
    } catch {
      editIllustrations.value = []
    }
  }
}

async function applyPlanEdit() {
  if (!editPlan.value) return
  savingPlanEdit.value = true
  lastFailure.value = ''
  try {
    await $fetch(`/api/content/${contentId.value}/faceless-retouch`, {
      method: 'POST',
      body: { plan: editPlan.value },
    })
    editPlan.value = null
    startPolling(contentId.value, 'retouch')
  } catch (error) {
    lastFailure.value = error?.data?.statusMessage || error?.statusMessage || 'Impossible de lancer la modification.'
  } finally {
    savingPlanEdit.value = false
  }
}

// Changer de DA : meme plan et meme voix, seul le montage est refait.
const restyleChoice = ref('')
const restyleOptions = computed(() => [{ value: '', label: 'Choisir une DA…' }, ...(info.value?.daChoices || [])])
// Vide = c est la DA choisie qui decide de l ecran, comme dans son apercu.
const restyleScreen = ref('')
const restyleScreenOptions = computed(() => [
  { value: '', label: 'Écran : comme la DA' },
  ...(info.value?.screenChoices || []).map((c) => ({ value: c.value, label: `Écran : ${c.label.toLowerCase()}` })),
])

async function applyRestyle() {
  if (!restyleChoice.value) return
  lastFailure.value = ''
  try {
    await $fetch(`/api/content/${contentId.value}/faceless-retouch`, {
      method: 'POST',
      body: { da: restyleChoice.value, screen: restyleScreen.value },
    })
    editPlan.value = null
    restyleChoice.value = ''
    startPolling(contentId.value, 'restyle')
  } catch (error) {
    lastFailure.value = error?.data?.statusMessage || error?.statusMessage || 'Impossible de changer de DA.'
  }
}

async function retouch() {
  lastFailure.value = ''
  try {
    await $fetch(`/api/content/${contentId.value}/faceless-retouch`, {
      method: 'POST',
      body: { instruction: instruction.value, rememberRule: rememberRule.value },
    })
    startPolling(contentId.value, 'retouch')
  } catch (error) {
    lastFailure.value = error?.data?.statusMessage || error?.statusMessage || 'Impossible de lancer la retouche.'
  }
}

// Ouverte depuis Mes créations (?content=...) : on reprend la video existante.
if (contentId.value) {
  await loadInfo(contentId.value, requestFetch)
}

onMounted(() => {
  if (contentId.value && info.value?.status === 'PROCESSING') startPolling(contentId.value, 'retouch')
  restoreSavedPlan()
})

// Persona choisie apres l'ouverture : son plan en cours (s'il y en a un) revient.
watch(profileId, () => { restoreSavedPlan() })

onBeforeUnmount(() => {
  pageClosed = true
  stopPolling()
})
</script>
