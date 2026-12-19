<template>
  <UiDrawer :open="open" title="Choisir une image" :description="multiple ? `Dans l’ordre où elles doivent défiler (${chosen.length} / ${max}).` : 'Une image du dossier de la persona, ou une nouvelle.'" sheet @update:open="$emit('update:open', $event)">
    <div class="space-y-4">
      <UiSegmented v-model="tab" :options="TABS" label="Source de l’image" />

      <!-- Bibliothèque -->
      <div v-show="tab === 'library'" class="space-y-4">
        <p v-if="!profileId" class="text-sm text-ui-ink-muted">Choisis d’abord une persona : ses images sont rangées dans son dossier.</p>
        <template v-else>
          <section v-if="recentItems.length" aria-label="Récemment utilisées">
            <h3 class="mb-2 text-xs font-semibold text-ui-ink-2">Récemment utilisées</h3>
            <ul class="flex gap-2 overflow-x-auto pb-1">
              <li v-for="item in recentItems" :key="item.id" class="w-16 shrink-0">
                <button
                  type="button"
                  class="block w-full rounded-ui-ctl focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ui-accent/40"
                  :class="chosen.includes(item.id) ? 'ring-2 ring-ui-accent' : ''"
                  :aria-label="`Choisir ${item.label}`"
                  @click="toggle(item.id)"
                >
                  <UiAssetThumb :url="item.url" :kind="item.kind" :actions="false" />
                </button>
              </li>
            </ul>
          </section>
          <LibraryAssetGrid
            :items="items"
            :kinds="ASSET_KINDS"
            pick
            compact
            :picked-ids="chosen"
            :numbered="multiple"
            empty-text="Le dossier ne contient encore aucune image : importe-en une."
            @pick="onPick"
          />
        </template>
      </div>

      <!-- Importer -->
      <div v-show="tab === 'import'" class="space-y-4">
        <p v-if="!profileId" class="text-sm text-ui-ink-muted">Choisis d’abord une persona : ses images sont rangées dans son dossier.</p>
        <template v-else>
          <button
            type="button"
            class="flex min-h-[140px] w-full flex-col items-center justify-center gap-2 rounded-ui-card border border-dashed px-4 text-center text-sm transition-colors focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ui-accent/20"
            :class="dragging ? 'border-ui-accent bg-ui-accent-soft text-ui-accent-ink' : 'border-ui-line-input bg-ui-subtle text-ui-ink-2 hover:border-ui-accent hover:bg-ui-accent-soft'"
            :disabled="busy"
            @click="fileRef?.click()"
            @dragover.prevent="dragging = true"
            @dragleave="dragging = false"
            @drop.prevent="onDrop"
          >
            <Icon name="lucide:upload" class="h-6 w-6" aria-hidden="true" />
            <span class="font-semibold">{{ busy ? 'Import en cours…' : 'Dépose une image ici, ou clique pour la choisir' }}</span>
            <span class="text-xs text-ui-ink-muted">PNG ou JPG, 8 Mo maximum. Elle reste ensuite dans le dossier, gratuitement.</span>
          </button>
          <input ref="fileRef" type="file" accept="image/png,image/jpeg" class="hidden" @change="onFile">

          <UiField label="Nom (facultatif)" :for-id="`${uid}-name`" hint="Ex. « Landing page de Stellara » : c’est ce nom que Claude lit. Le nom du fichier sinon.">
            <UiInput :id="`${uid}-name`" v-model="name" maxlength="80" placeholder="Nom de l’image" />
          </UiField>
          <UiField label="Type" :for-id="`${uid}-kind`" hint="Aide Claude à retrouver l’image.">
            <UiSelect :id="`${uid}-kind`" v-model="kind" :options="IMPORT_KINDS" />
          </UiField>
          <p v-if="errorMessage" class="text-sm text-ui-danger-ink" role="alert">{{ errorMessage }}</p>
        </template>
      </div>
    </div>

    <template #footer>
      <div class="flex items-center justify-between gap-3">
        <UiButton variant="ghost" @click="$emit('update:open', false)">Annuler</UiButton>
        <UiButton variant="primary" :disabled="!chosen.length" @click="confirm">{{ multiple ? `Utiliser ${chosen.length} image${chosen.length > 1 ? 's' : ''}` : 'Utiliser cette image' }}</UiButton>
      </div>
    </template>
  </UiDrawer>
</template>

<script setup>
import { computed, ref, watch } from 'vue'
import { ASSET_KINDS, assetKindLabel } from '../../utils/assetKinds.js'

// Panneau « Choisir une image » (feuille du bas sur mobile) : onglet Bibliothèque (recherche, filtres, récemment
// utilisées, grille) et onglet Importer (dépôt PNG / JPG, nom, type). Après un import, l'image est choisie d'office.
// Mode `multiple` : plusieurs images dans l'ordre du clic (défilé d'images).
const MAX_BYTES = 8 * 1024 * 1024
const RECENT_KEY = 'plotline-faceless-recent-images'
const TABS = [
  { value: 'library', label: 'Bibliothèque' },
  { value: 'import', label: 'Importer' },
]
const IMPORT_KINDS = [
  { value: 'mockup', label: 'Capture ou maquette d’écran' },
  { value: 'photo', label: 'Photo réaliste' },
  { value: 'illustration', label: 'Illustration' },
  { value: 'logo', label: 'Logo de marque' },
]

const props = defineProps({
  open: { type: Boolean, default: false },
  initialTab: { type: String, default: 'library' },
  profileId: { type: String, default: '' },
  illustrations: { type: Array, default: () => [] },
  multiple: { type: Boolean, default: false },
  selected: { type: Array, default: () => [] }, // ids déjà choisis à l'ouverture
  max: { type: Number, default: 5 },
})
const emit = defineEmits(['update:open', 'confirm', 'imported'])

const uid = `asset-picker-${useId()}`
const tab = ref('library')
const chosen = ref([])
const name = ref('')
const kind = ref('mockup')
const busy = ref(false)
const dragging = ref(false)
const errorMessage = ref('')
const fileRef = ref(null)
const recentIds = ref([])

const items = computed(() => props.illustrations.map((item) => ({ ...item, kindLabel: assetKindLabel(item.kind) })))
const recentItems = computed(() => recentIds.value.map((id) => items.value.find((item) => item.id === id)).filter(Boolean).slice(0, 8))

function loadRecent() {
  try {
    const all = JSON.parse(localStorage.getItem(RECENT_KEY) || '{}')
    recentIds.value = Array.isArray(all[props.profileId]) ? all[props.profileId] : []
  } catch {
    recentIds.value = []
  }
}

function rememberRecent(ids) {
  try {
    const all = JSON.parse(localStorage.getItem(RECENT_KEY) || '{}')
    all[props.profileId] = [...ids, ...(all[props.profileId] || []).filter((id) => !ids.includes(id))].slice(0, 8)
    localStorage.setItem(RECENT_KEY, JSON.stringify(all))
  } catch {
    // Mémoire du navigateur indisponible : sans effet.
  }
}

watch(() => props.open, (isOpen) => {
  if (!isOpen) return
  tab.value = props.initialTab === 'import' ? 'import' : 'library'
  chosen.value = props.selected.filter(Boolean)
  errorMessage.value = ''
  loadRecent()
})

function toggle(id) {
  if (!props.multiple) {
    chosen.value = chosen.value[0] === id ? [] : [id]
    return
  }
  if (chosen.value.includes(id)) chosen.value = chosen.value.filter((value) => value !== id)
  else if (chosen.value.length < props.max) chosen.value = [...chosen.value, id]
}

function onPick(item, immediate = false) {
  toggle(item.id)
  if (immediate && !props.multiple && chosen.value[0] === item.id) confirm()
}

function confirm() {
  if (!chosen.value.length) return
  rememberRecent(chosen.value)
  emit('confirm', props.multiple ? [...chosen.value] : chosen.value[0])
  emit('update:open', false)
}

function readAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result || ''))
    reader.onerror = () => reject(new Error('Lecture du fichier impossible'))
    reader.readAsDataURL(file)
  })
}

async function importFile(file) {
  errorMessage.value = ''
  if (!/^image\/(png|jpeg)$/.test(file.type)) {
    errorMessage.value = 'Le fichier doit être un PNG ou un JPG.'
    return
  }
  if (file.size > MAX_BYTES) {
    errorMessage.value = 'Image trop lourde (8 Mo maximum).'
    return
  }
  busy.value = true
  try {
    const imageBase64 = await readAsDataUrl(file)
    const label = name.value.trim() || file.name.replace(/\.[^.]+$/, '').slice(0, 80)
    const result = await $fetch(`/api/faceless/illustrations/${props.profileId}`, {
      method: 'POST',
      body: { mode: 'upload', imageBase64, kind: kind.value, label },
    })
    emit('imported', result.illustration)
    name.value = ''
    // Sélection automatique de la nouvelle image : on revient sur la bibliothèque pour la voir choisie.
    if (props.multiple) {
      if (chosen.value.length < props.max) chosen.value = [...chosen.value, result.illustration.id]
      tab.value = 'library'
    } else {
      chosen.value = [result.illustration.id]
      confirm()
    }
  } catch (error) {
    errorMessage.value = error?.data?.statusMessage || error?.statusMessage || error?.message || 'Import impossible.'
  } finally {
    busy.value = false
    if (fileRef.value) fileRef.value.value = ''
  }
}

function onFile(event) {
  const file = event.target?.files?.[0]
  if (file) importFile(file)
}

function onDrop(event) {
  dragging.value = false
  const file = event.dataTransfer?.files?.[0]
  if (file) importFile(file)
}
</script>
