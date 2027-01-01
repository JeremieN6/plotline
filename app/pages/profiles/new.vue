<template>
  <div class="fixed inset-0 z-[70] flex items-start justify-center overflow-y-auto bg-ui-ink/40 p-3 font-ui text-ui-ink sm:p-5">
    <div class="relative m-auto w-full max-w-[760px] rounded-ui-card border border-ui-line bg-ui-surface p-5 shadow-2xl sm:p-7">
      <div class="flex items-start justify-between gap-3">
        <ol class="flex flex-1 flex-wrap gap-x-5 gap-y-2" aria-label="Étapes">
          <li
            v-for="item in stepItems"
            :key="item.id"
            class="flex items-center gap-2 text-[13px]"
            :class="step === item.id ? 'font-semibold text-ui-ink' : 'text-ui-ink-muted max-sm:hidden'"
            :aria-current="step === item.id ? 'step' : undefined"
          >
            <span
              class="inline-flex h-6 w-6 items-center justify-center rounded-full font-ui-mono text-xs font-medium"
              :class="step === item.id ? 'bg-ui-accent text-white' : step > item.id ? 'bg-ui-success-soft text-ui-success-ink' : 'bg-ui-subtle text-ui-ink-muted'"
            >{{ item.id }}</span>
            {{ item.label }}
            <span v-if="step === item.id" class="font-ui-mono text-xs font-medium text-ui-ink-muted sm:hidden">{{ step }} / {{ totalSteps }}</span>
          </li>
        </ol>
        <UiIconButton label="Fermer" class="-mr-2 -mt-2 shrink-0" @click="cancelWizard">
          <svg class="h-4 w-4" viewBox="0 0 16 16" fill="none" aria-hidden="true">
            <path d="m4 4 8 8M12 4l-8 8" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" />
          </svg>
        </UiIconButton>
      </div>

      <h1 class="mt-5 text-2xl font-bold tracking-[-0.01em] text-ui-ink">{{ stepTitle }}</h1>
      <p class="mt-1 text-sm text-ui-ink-2">{{ stepSubtitle }}</p>

      <div class="mt-6">
        <!-- Étape 1 : identité -->
        <div v-if="step === 1" class="grid gap-5">
          <UiField label="Type de profil" :hint="profileTypeHint">
            <UiSegmented v-model="form.profileType" :options="profileTypes" label="Type de profil" :disabled="nicheLoading" />
          </UiField>

          <UiField :label="nameLabel" for-id="new-name">
            <UiInput id="new-name" v-model="form.name" :placeholder="namePlaceholder" />
          </UiField>

          <div class="grid gap-3">
            <UiField
              label="Niche"
              for-id="new-niche"
              :hint="activeNicheChoice ? 'Son public et ses 5 thèmes seront gardés avec le persona.' : ''"
            >
              <UiInput id="new-niche" v-model="form.niche" maxlength="300" :placeholder="nichePlaceholder" :disabled="nicheLoading" />
            </UiField>
            <ProfileNicheProposals
              v-if="form.profileType === 'persona'"
              :lead="activeNicheChoice ? '' : form.niche"
              :name="form.name"
              :gender="form.gender"
              @select="chooseNiche"
              @busy="nicheLoading = $event"
            />
          </div>

          <UiField label="Style" for-id="new-style">
            <UiInput id="new-style" v-model="form.style" :placeholder="stylePlaceholder" />
          </UiField>

          <template v-if="form.profileType === 'persona'">
            <div class="grid gap-5 sm:grid-cols-2">
              <UiField label="Genre">
                <UiSegmented :model-value="form.gender" :options="genderOptions" label="Genre" @update:model-value="setGender" />
              </UiField>
              <UiField label="Silhouette" for-id="new-silhouette" :hint="selectedSilhouetteDescription">
                <UiSelect id="new-silhouette" v-model="form.silhouette" :options="silhouetteSelectOptions" />
              </UiField>
            </div>

            <UiField v-if="brandProfiles.length" label="Marques représentées (facultatif)" hint="Un même persona peut représenter plusieurs marques.">
              <UiToggleChips
                v-model="form.brandIds"
                :options="brandProfiles.map((brand) => ({ value: brand.id, label: brand.name }))"
                label="Marques représentées"
              />
            </UiField>
          </template>
        </div>

        <!-- Étape 2 (persona) : photo source -->
        <div v-if="step === 2 && form.profileType === 'persona'" class="grid gap-5">
          <p class="text-sm text-ui-ink-2">
            L'image de référence fixe le visage de ton persona : toutes tes générations futures l'utiliseront.
          </p>

          <UiField label="Photo source" hint="Visage dégagé, cadrage buste minimum. JPG ou PNG." :error="fileError">
            <div
              class="grid justify-items-center gap-3 rounded-ui-card border border-dashed p-6 text-center transition-colors"
              :class="isDragging ? 'border-ui-accent bg-ui-accent-soft' : 'border-ui-line-input bg-ui-subtle'"
              @dragenter.prevent="isDragging = true"
              @dragover.prevent="isDragging = true"
              @dragleave.prevent="isDragging = false"
              @drop.prevent="onDrop"
            >
              <input
                ref="fileInputRef"
                type="file"
                accept="image/jpeg,image/png,.jpg,.jpeg,.png"
                class="hidden"
                aria-label="Photo source"
                @change="onFileSelect"
              >
              <img v-if="sourcePreviewUrl" :src="sourcePreviewUrl" alt="Photo source" class="max-h-56 rounded-ui-ctl object-contain">
              <p v-else class="text-sm text-ui-ink-2">Glisse ta photo ici, ou</p>
              <UiButton variant="secondary" size="sm" @click="openFilePicker">{{ sourcePreviewUrl ? 'Changer de photo' : 'Choisir un fichier' }}</UiButton>
            </div>
          </UiField>

          <div class="grid gap-5 sm:grid-cols-2">
            <div class="grid content-start gap-3">
              <UiField label="Couleur des yeux" for-id="new-eyes">
                <UiSelect
                  id="new-eyes"
                  v-model="personalization.eyeColor"
                  :options="[{ value: '', label: 'Comme sur la photo' }, ...eyeColorOptions]"
                />
              </UiField>
              <UiInput
                v-if="personalization.eyeColor === 'Autre'"
                v-model="personalization.eyeColorCustom"
                placeholder="ex : gris-vert"
                aria-label="Précise la couleur des yeux"
              />
            </div>
            <UiField label="Origine ethnique (facultatif)" for-id="new-origin">
              <UiInput id="new-origin" v-model="personalization.origin" placeholder="ex : Europe de l'Est, Arabe, Asiatique, Latina..." />
            </UiField>
            <UiField class="sm:col-span-2" label="Particularités (facultatif)" for-id="new-traits">
              <UiInput id="new-traits" v-model="personalization.traits" placeholder="ex : tâches de rousseur, lunettes, fossettes..." />
            </UiField>
          </div>

          <UiDisclosure title="Voir la consigne envoyée au modèle d'image">
            <p class="whitespace-pre-line rounded-ui-ctl bg-ui-subtle p-3 font-ui-mono text-xs text-ui-ink-2">{{ customPrompt }}</p>
          </UiDisclosure>

          <UiAlert v-if="generateError" title="La fiche n'a pas pu être générée">{{ generateError }}</UiAlert>

          <div class="grid gap-2">
            <UiButton variant="primary" :loading="generatingRef" :disabled="!sourceImageBase64" @click="generateFaceReference()">
              {{ generatingRef ? 'Génération en cours (environ 30 s)' : referenceCandidates.length ? 'Générer une fiche à comparer' : "Générer l'image de référence" }}
            </UiButton>
            <div class="flex flex-wrap justify-center gap-x-2">
              <UiButton variant="ghost" size="sm" :disabled="!sourceImageBase64 || generatingRef" @click="generateFaceReference('contact_sheet_9')">Autre méthode : fiche 9 vues</UiButton>
              <UiButton variant="ghost" size="sm" :disabled="!sourceImageBase64 || generatingRef" @click="generateFaceReference('close_up_4')">Autre méthode : 4 gros plans</UiButton>
            </div>
          </div>
        </div>

        <!-- Étape 3 (persona) : comparaison des fiches -->
        <div v-if="step === 3 && form.profileType === 'persona'" class="grid gap-5">
          <div class="grid gap-4" :class="referenceCandidates.length > 1 ? 'sm:grid-cols-2' : 'mx-auto max-w-sm'">
            <div v-for="candidate in referenceCandidates" :key="candidate.id" class="grid content-start gap-3 rounded-ui-card border border-ui-line p-3">
              <img :src="candidateDataUrl(candidate)" alt="Fiche référence générée" class="w-full rounded-ui-ctl">
              <UiButton variant="dark" @click="chooseCandidate(candidate.id)">Choisir celle-ci</UiButton>
              <UiButton v-if="referenceCandidates.length >= MAX_REFERENCE_CANDIDATES" variant="ghost" size="sm" @click="replaceCandidate(candidate.id)">
                Remplacer celle-ci
              </UiButton>
            </div>
          </div>

          <div v-if="referenceCandidates.length < MAX_REFERENCE_CANDIDATES" class="flex justify-center">
            <UiButton variant="secondary" size="sm" @click="tryAnotherPhoto">Essayer une autre photo</UiButton>
          </div>
          <p v-else class="text-center text-xs text-ui-ink-muted">
            Tu as atteint {{ MAX_REFERENCE_CANDIDATES }} fiches : choisis-en une, ou remplace celle que tu aimes le moins.
          </p>
        </div>

        <!-- Étape 2 (marque, activité) : détails -->
        <div v-if="step === 2 && form.profileType !== 'persona'" class="grid gap-5">
          <UiField label="Description courte (facultatif)" for-id="new-description">
            <UiTextarea id="new-description" v-model="form.description" :rows="3" placeholder="ex : ce que tu proposes, ton positionnement, ton univers..." />
          </UiField>
          <UiField label="Site web ou lien (facultatif)" for-id="new-website">
            <UiInput id="new-website" v-model="form.website" placeholder="ex : https://..." />
          </UiField>
          <UiField :label="targetAudienceLabel" for-id="new-audience">
            <UiInput id="new-audience" v-model="form.targetAudience" :placeholder="targetAudiencePlaceholder" />
          </UiField>
        </div>

        <!-- Dernière étape : récapitulatif -->
        <div v-if="step === totalSteps" class="grid gap-5">
          <div class="flex flex-col gap-5 rounded-ui-card bg-ui-subtle p-4 sm:flex-row">
            <dl class="grid flex-1 content-start gap-3 text-sm">
              <div v-for="row in recapRows" :key="row.label">
                <dt class="text-xs text-ui-ink-muted">{{ row.label }}</dt>
                <dd class="text-ui-ink">{{ row.value }}</dd>
              </div>
            </dl>
            <img
              v-if="form.profileType === 'persona' && generatedImageDataUrl"
              :src="generatedImageDataUrl"
              alt="Fiche de référence choisie"
              class="w-32 self-start rounded-ui-ctl"
            >
          </div>
          <UiAlert v-if="submitError" title="Le profil n'a pas pu être créé">{{ submitError }}</UiAlert>
        </div>
      </div>

      <div class="mt-7 flex flex-wrap items-center justify-between gap-3 border-t border-ui-line-soft pt-5">
        <UiButton variant="secondary" :disabled="loading || generatingRef" @click="prevStepOrClose">{{ step === 1 ? 'Fermer' : 'Précédent' }}</UiButton>

        <div v-if="step === 1 || (step === 2 && form.profileType !== 'persona')" class="flex items-center gap-3">
          <span v-if="step === 1 && step1ValidationMessage" class="text-xs text-ui-ink-muted">{{ step1ValidationMessage }}</span>
          <UiButton variant="dark" :disabled="(step === 1 && (!canGoFromStep1 || nicheLoading)) || loading || generatingRef" @click="nextStep">Suivant</UiButton>
        </div>
        <UiButton v-if="step === totalSteps" variant="primary" :loading="loading" :disabled="generatingRef || !canCreate" @click="submit">
          {{ loading ? 'Création…' : createLabel }}
        </UiButton>
      </div>
    </div>
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, reactive, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useAuthSession } from '../../composables/useAuthSession'
import { resolveAccountHomePath } from '~/composables/useAccountRouting'

const router = useRouter()
const { user, refreshAuth } = useAuthSession()

const step = ref(1)
const loading = ref(false)
const generatingRef = ref(false)

const fileInputRef = ref(null)
const isDragging = ref(false)
const fileError = ref('')
const generateError = ref('')
const submitError = ref('')

const selectedFile = ref(null)
const sourcePreviewUrl = ref('')
const sourceImageBase64 = ref('')

const generatedImageBase64 = ref('')
const generatedTempImagePath = ref('')

// Comparaison de fiches reference: plusieurs photos source peuvent produire
// plusieurs fiches, gardees ensemble jusqu'a ce qu'une soit choisie. Au-dela de
// MAX_REFERENCE_CANDIDATES, il faut en ecarter une pour en essayer une nouvelle
// plutot que d'en accumuler indefiniment a l'ecran.
const MAX_REFERENCE_CANDIDATES = 3
const referenceCandidates = ref([])
let candidateKey = 0

function candidateDataUrl(candidate) {
  const base64 = candidate?.imageBase64 || ''
  if (!base64) return ''
  if (base64.startsWith('data:image/')) return base64
  return `data:image/jpeg;base64,${base64}`
}

const profileTypes = [
  { value: 'persona', label: 'Persona', hint: 'Compte fictif ou personnage' },
  { value: 'brand', label: 'Marque', hint: 'Identité commerciale ou produit' },
  { value: 'activity', label: 'Activité', hint: 'Freelance, service ou coaching' },
]
const genderOptions = [{ value: 'FEMALE', label: 'Femme' }, { value: 'MALE', label: 'Homme' }]
const profileTypeHint = computed(() => profileTypes.find((item) => item.value === form.profileType)?.hint || '')

// Niche choisie parmi les propositions : son public et ses themes suivent le persona, tant que le texte n est pas reecrit.
const nicheChoice = ref(null)
const nicheLoading = ref(false)
const activeNicheChoice = computed(() => (
  form.profileType === 'persona' && nicheChoice.value?.niche === form.niche.trim() ? nicheChoice.value : null
))

function chooseNiche(proposal) {
  nicheChoice.value = proposal
  form.niche = proposal.niche
}

const form = reactive({
  profileType: 'persona',
  name: '',
  niche: '',
  style: '',
  gender: 'FEMALE',
  silhouette: getDefaultSilhouette('FEMALE'),
  description: '',
  website: '',
  targetAudience: '',
  brandIds: [],
})

const personalization = reactive({
  eyeColor: '',
  eyeColorCustom: '',
  origin: '',
  traits: '',
})

const silhouetteOptions = computed(() => getSilhouetteOptions(form.gender))
const silhouetteSelectOptions = computed(() => silhouetteOptions.value.map((option) => ({
  value: option.value,
  label: option.isDefault ? `${option.label} (par défaut)` : option.label,
})))
const selectedSilhouetteDescription = computed(() => (
  silhouetteOptions.value.find((option) => option.value === form.silhouette)?.description || ''
))

function setGender(gender) {
  if (form.gender === gender) return
  form.gender = gender
  form.silhouette = getDefaultSilhouette(gender)
}

const eyeColorOptions = ['Bleus', 'Verts', 'Marrons', 'Noisette', 'Noirs', 'Autre']

const basePrompt = FACE_REF_BASE_PROMPT

const { data: influencersData } = await useFetch('/api/profiles', {
  key: 'profile-new-influencers',
})

// --- Computeds dynamiques selon profileType ---

const totalSteps = computed(() => (form.profileType === 'persona' ? 4 : 3))

const brandProfiles = computed(() => {
  const list = Array.isArray(influencersData.value) ? influencersData.value : []
  return list.filter((item) => String(item?.profileType || '').toUpperCase() === 'BRAND')
})

const stepItems = computed(() => {
  if (form.profileType === 'persona') {
    return [
      { id: 1, label: 'Identité' },
      { id: 2, label: 'Référence' },
      { id: 3, label: 'Validation' },
      { id: 4, label: 'Confirmation' },
    ]
  }
  return [
    { id: 1, label: 'Profil' },
    { id: 2, label: 'Détails' },
    { id: 3, label: 'Confirmation' },
  ]
})

const stepTitles = computed(() => {
  if (form.profileType === 'persona') {
    return { 1: 'Identité', 2: 'Cohérence faciale', 3: 'Validation', 4: 'Confirmation' }
  }
  if (form.profileType === 'brand') {
    return { 1: 'Ta marque', 2: 'Détails supplémentaires', 3: 'Confirmation' }
  }
  return { 1: 'Ton activité', 2: 'Détails supplémentaires', 3: 'Confirmation' }
})

const stepSubtitles = computed(() => {
  if (form.profileType === 'persona') {
    return {
      1: 'Renseigne les informations de base de ton persona.',
      2: 'Génère la fiche référence de ton persona à partir d\'une photo source.',
      3: 'Compare et choisis la fiche référence avant de finaliser la création.',
      4: 'Récapitulatif final avant création.',
    }
  }
  if (form.profileType === 'brand') {
    return {
      1: 'Renseigne les informations de ta marque.',
      2: 'Précise le positionnement de ta marque.',
      3: 'Récapitulatif avant création.',
    }
  }
  return {
    1: 'Renseigne les informations de ton activité.',
    2: 'Précise le positionnement de ton activité.',
    3: 'Récapitulatif avant création.',
  }
})

const stepTitle = computed(() => stepTitles.value[step.value] || '')
const stepSubtitle = computed(() => stepSubtitles.value[step.value] || '')

const nameLabel = computed(() => {
  if (form.profileType === 'brand') return 'Nom de la marque'
  if (form.profileType === 'activity') return 'Nom de l\'activité'
  return 'Nom du persona'
})

const namePlaceholder = computed(() => {
  if (form.profileType === 'brand') return 'Ex : Jade Paris, Luxe & Co...'
  if (form.profileType === 'activity') return 'Ex : Jade Coaching, Studio Créatif...'
  return getNamePlaceholder(form.gender)
})

const nichePlaceholder = computed(() => {
  if (form.profileType === 'brand') return 'ex : mode, beauté, bien-être'
  if (form.profileType === 'activity') return 'ex : coaching, consulting, formation'
  return 'ex : vivre à Paris avec un petit budget'
})

const stylePlaceholder = computed(() => {
  if (form.profileType === 'brand') return 'ex : minimaliste, premium, coloré'
  if (form.profileType === 'activity') return 'ex : professionnel, chaleureux, moderne'
  return 'ex : californian blonde, parisian chic'
})

const targetAudienceLabel = computed(() => {
  return form.profileType === 'activity' ? 'Zone d\'intervention (optionnel)' : 'Public cible (optionnel)'
})

const targetAudiencePlaceholder = computed(() => {
  return form.profileType === 'activity' ? 'ex : Paris et Île-de-France, en ligne...' : 'ex : femmes 25-40 ans, urbaines, CSP+...'
})

const profileTypeLabel = computed(() => {
  const found = profileTypes.find(t => t.value === form.profileType)
  return found?.label || form.profileType
})

const selectedBrandNames = computed(() => form.brandIds
  .map((brandId) => brandProfiles.value.find((item) => item.id === brandId)?.name)
  .filter(Boolean))

const linkedBrandName = computed(() => selectedBrandNames.value.join(', '))

const recapRows = computed(() => {
  const rows = [
    { label: 'Type', value: profileTypeLabel.value },
    { label: 'Nom', value: form.name },
    { label: 'Niche', value: form.niche },
    { label: 'Style', value: form.style },
  ]
  if (form.profileType === 'persona') {
    rows.push(
      { label: 'Public visé', value: activeNicheChoice.value?.audience },
      { label: 'Marque liée', value: linkedBrandName.value },
      { label: 'Silhouette', value: selectedSilhouetteLabel.value },
      { label: 'Image de référence', value: generatedTempImagePath.value ? 'Oui' : 'Non' },
    )
  } else {
    rows.push(
      { label: 'Description', value: form.description.trim() },
      { label: 'Site web', value: form.website.trim() },
      { label: form.profileType === 'activity' ? 'Zone d\'intervention' : 'Public cible', value: form.targetAudience.trim() },
    )
  }
  return rows.filter((row) => row.value)
})

const createLabel = computed(() => {
  if (form.profileType === 'brand') return 'Créer la marque'
  if (form.profileType === 'activity') return 'Créer l\'activité'
  return 'Créer le persona'
})

const exitPath = computed(() => resolveAccountHomePath(user.value?.accountType))

const canGoFromStep1 = computed(() => {
  return Boolean(form.name.trim() && form.niche.trim() && form.style.trim())
})

const canCreate = computed(() => {
  if (form.profileType === 'persona') return Boolean(generatedTempImagePath.value)
  return true
})

watch(
  () => form.profileType,
  (value) => {
    if (value !== 'persona') {
      form.brandIds = []
    }
  },
  { immediate: true },
)

const step1ValidationMessage = computed(() => {
  if (canGoFromStep1.value) return ''
  const missing = []
  if (!form.name.trim()) missing.push('Nom')
  if (!form.niche.trim()) missing.push('Niche')
  if (!form.style.trim()) missing.push('Style')
  return missing.length ? `Il manque : ${missing.join(', ')}.` : ''
})

const resolvedEyeColor = computed(() => {
  if (personalization.eyeColor === 'Autre') return personalization.eyeColorCustom.trim()
  return personalization.eyeColor.trim()
})

const selectedSilhouetteLabel = computed(() => {
  const found = silhouetteOptions.value.find((item) => item.value === form.silhouette)
  return found?.label || silhouetteOptions.value.find((item) => item.isDefault)?.label || ''
})

const dynamicTraitsLine = computed(() => {
  const chunks = []
  if (resolvedEyeColor.value) chunks.push(`${resolvedEyeColor.value} eyes`)
  if (personalization.origin.trim()) chunks.push(`${personalization.origin.trim()} comme origine ethnique`)
  if (chunks.length === 0) return ''
  return `- ${chunks.join(' - ')}. Ces caractéristiques sont impératives et prévalent sur tout élément visible sur l'image de référence.`
})

function buildCustomPrompt(base) {
  const parts = [base]
  if (dynamicTraitsLine.value) parts.push(dynamicTraitsLine.value)
  if (personalization.traits.trim()) parts.push(`Particular traits to preserve: ${personalization.traits.trim()}.`)
  return parts.join(' ')
}

const customPrompt = computed(() => buildCustomPrompt(basePrompt))

const generatedImageDataUrl = computed(() => {
  if (!generatedImageBase64.value) return ''
  if (generatedImageBase64.value.startsWith('data:image/')) return generatedImageBase64.value
  return `data:image/jpeg;base64,${generatedImageBase64.value}`
})

function openFilePicker() {
  fileInputRef.value?.click()
}

function validImage(file) {
  if (!file) return false
  return ['image/jpeg', 'image/png'].includes(file.type)
}

function readFileAsBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()

    reader.onload = () => {
      const result = String(reader.result || '')
      const base64 = result.includes(',') ? result.split(',')[1] : ''
      if (!base64) {
        reject(new Error('Impossible de lire l image source'))
        return
      }
      resolve(base64)
    }

    reader.onerror = () => {
      reject(new Error('Impossible de lire l image source'))
    }

    reader.readAsDataURL(file)
  })
}

async function setFile(file) {
  fileError.value = ''
  generateError.value = ''

  if (!validImage(file)) {
    selectedFile.value = null
    sourceImageBase64.value = ''
    fileError.value = 'Format invalide. Utilise un fichier JPG ou PNG.'
    return
  }

  selectedFile.value = file

  if (sourcePreviewUrl.value) {
    URL.revokeObjectURL(sourcePreviewUrl.value)
  }
  sourcePreviewUrl.value = URL.createObjectURL(file)

  try {
    sourceImageBase64.value = await readFileAsBase64(file)
  } catch (err) {
    sourceImageBase64.value = ''
    fileError.value = err?.message || String(err)
  }
}

async function onFileSelect(event) {
  const file = event.target?.files?.[0]
  if (!file) return
  await setFile(file)
}

async function onDrop(event) {
  isDragging.value = false
  const file = event.dataTransfer?.files?.[0]
  if (!file) return
  await setFile(file)
}

function nextStep() {
  if (step.value === 1 && canGoFromStep1.value) {
    step.value = 2
    return
  }

  if (step.value === 2 && form.profileType !== 'persona') {
    step.value = 3
  }
}

function prevStep() {
  if (step.value > 1) {
    step.value -= 1
  }
}

function prevStepOrClose() {
  if (step.value === 1) {
    cancelWizard()
    return
  }

  prevStep()
}

async function cancelWizard() {
  if (loading.value || generatingRef.value) return
  await router.push(exitPath.value || '/dashboard')
}

async function generateFaceReference(method = 'default') {
  if (!sourceImageBase64.value || generatingRef.value) return
  if (referenceCandidates.value.length >= MAX_REFERENCE_CANDIDATES) return

  generatingRef.value = true
  generateError.value = ''

  try {
    // "contact_sheet_9" est une methode alternative explicite (voir bouton
    // "Essayer une autre methode"), jamais choisie automatiquement.
    const altPrompt = getAltFaceRefPrompt(method)
    const promptToUse = altPrompt ? buildCustomPrompt(altPrompt) : customPrompt.value

    const payload = await $fetch('/api/generate/face-ref', {
      method: 'POST',
      body: {
        sourceImageBase64: sourceImageBase64.value,
        customPrompt: promptToUse,
        method,
      },
    })

    const imageBase64 = payload?.imageBase64 || ''
    const tempImagePath = payload?.tempImagePath || ''

    if (!imageBase64 || !tempImagePath) {
      throw new Error('La generation n a pas retourne d image exploitable')
    }

    candidateKey += 1
    referenceCandidates.value = [...referenceCandidates.value, { id: candidateKey, imageBase64, tempImagePath }]

    step.value = 3
  } catch (err) {
    generateError.value = err?.data?.statusMessage || err?.message || String(err)
  } finally {
    generatingRef.value = false
  }
}

// Repart de l'upload pour une nouvelle photo source: la selection en cours est
// effacee (pas les fiches deja generees) pour qu'il soit clair qu'il en faut
// une nouvelle plutot que de relancer la meme.
function resetSourcePhoto() {
  if (sourcePreviewUrl.value) {
    URL.revokeObjectURL(sourcePreviewUrl.value)
  }
  selectedFile.value = null
  sourcePreviewUrl.value = ''
  sourceImageBase64.value = ''
  fileError.value = ''
  generateError.value = ''
}

function tryAnotherPhoto() {
  resetSourcePhoto()
  step.value = 2
}

function replaceCandidate(id) {
  referenceCandidates.value = referenceCandidates.value.filter((item) => item.id !== id)
  resetSourcePhoto()
  step.value = 2
}

function chooseCandidate(id) {
  const candidate = referenceCandidates.value.find((item) => item.id === id)
  if (!candidate) return
  generatedImageBase64.value = candidate.imageBase64
  generatedTempImagePath.value = candidate.tempImagePath
  step.value = 4
}

async function submit() {
  if (loading.value) return

  loading.value = true
  submitError.value = ''

  try {
    await refreshAuth()

    const created = await $fetch('/api/profiles', {
      method: 'POST',
      body: {
        userId: user.value?.id || undefined,
        name: form.name.trim(),
        niche: form.niche.trim(),
        style: form.style.trim(),
        profileType: form.profileType,
        gender: form.profileType === 'persona' ? form.gender : undefined,
        silhouette: form.profileType === 'persona' ? form.silhouette : undefined,
        eyeColor: form.profileType === 'persona' ? resolvedEyeColor.value : undefined,
        ethnicity: form.profileType === 'persona' ? personalization.origin.trim() : undefined,
        particularities: form.profileType === 'persona' ? personalization.traits.trim() : undefined,
        brandId: form.profileType === 'persona' && form.brandIds.length ? form.brandIds[0] : undefined,
        description: form.profileType !== 'persona' ? form.description.trim() : undefined,
        website: form.profileType !== 'persona' ? form.website.trim() : undefined,
        targetAudience: form.profileType !== 'persona' ? form.targetAudience.trim() : undefined,
        nicheDetails: activeNicheChoice.value
          ? { audience: activeNicheChoice.value.audience, pillars: activeNicheChoice.value.pillars }
          : undefined,
      },
    })

    // Le POST ne porte qu une seule marque: les rattachements multiples passent
    // par la table de liaison, une fois le profil cree.
    if (form.profileType === 'persona' && form.brandIds.length) {
      await $fetch(`/api/profiles/${created.id}/brands`, {
        method: 'PUT',
        body: { brandIds: form.brandIds },
      }).catch(() => {})
    }

    if (generatedTempImagePath.value) {
      await $fetch('/api/upload/face-ref', {
        method: 'POST',
        body: {
          influencerId: created.id,
          tempImagePath: generatedTempImagePath.value,
        },
      })
    }

    await refreshNuxtData('plotline-shell-influencers')
    await router.push(exitPath.value || '/dashboard')
  } catch (err) {
    submitError.value = err?.data?.statusMessage || err?.message || String(err)
  } finally {
    loading.value = false
  }
}

onBeforeUnmount(() => {
  if (sourcePreviewUrl.value) {
    URL.revokeObjectURL(sourcePreviewUrl.value)
  }
})
</script>
