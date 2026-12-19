<template>
  <div class="font-ui">
    <!-- Barre d'outils : recherche, filtres par type avec compteurs, tri -->
    <div class="flex flex-col gap-3">
      <div class="flex flex-wrap items-center gap-3">
        <div class="relative min-w-[180px] flex-1">
          <Icon name="lucide:search" class="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ui-ink-muted" aria-hidden="true" />
          <input
            v-model="query"
            type="search"
            :aria-label="searchLabel"
            :placeholder="searchLabel"
            class="h-11 w-full rounded-ui-ctl border border-ui-line-input bg-ui-surface pl-9 pr-3 text-sm text-ui-ink placeholder:text-ui-ink-muted focus-visible:border-ui-accent focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ui-accent/20"
          >
        </div>
        <div v-if="!compact" class="w-44">
          <UiSelect v-model="sort" :options="sortOptions" aria-label="Trier" />
        </div>
      </div>
      <UiToggleChips v-if="kinds.length > 1" v-model="filterModel" :options="filterOptions" label="Filtrer par type" />
    </div>

    <p v-if="!filtered.length" class="mt-5 text-sm text-ui-ink-muted">
      {{ items.length ? 'Aucune image ne correspond à cette recherche.' : emptyText }}
    </p>

    <!-- Grille : 6 colonnes dès 1280 px, 4 dès 768 px, 3 en dessous (toujours 3 dans un panneau étroit) -->
    <ul
      v-else
      ref="gridRef"
      class="mt-4 grid gap-3"
      :class="compact ? 'grid-cols-3' : 'grid-cols-3 md:grid-cols-4 xl:grid-cols-6'"
      :role="pick ? 'listbox' : undefined"
      :aria-label="pick ? 'Images de la bibliothèque' : undefined"
      @keydown="onGridKey"
    >
      <li
        v-for="item in visible"
        :key="item.id"
        class="group relative min-w-0"
        :role="pick ? 'option' : undefined"
        :aria-selected="pick ? (isPicked(item.id) ? 'true' : 'false') : undefined"
      >
        <div
          class="relative rounded-ui-ctl transition-shadow"
          :class="isPicked(item.id) ? 'ring-2 ring-ui-accent ring-offset-2 ring-offset-ui-surface' : ''"
        >
          <button
            v-if="pick"
            type="button"
            data-asset-pick
            class="relative block w-full rounded-ui-ctl text-left focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ui-accent/40"
            :aria-label="`Choisir ${item.label}`"
            @click="$emit('pick', item)"
            @dblclick="$emit('pick', item, true)"
          >
            <UiAssetThumb :url="item.url" :kind="item.kind" :actions="false" />
            <span v-if="numbered && pickedIds.indexOf(item.id) >= 0" class="absolute left-1.5 top-1.5 inline-flex h-6 min-w-6 items-center justify-center rounded-full bg-ui-accent px-1 font-ui-mono text-xs font-semibold text-white">{{ pickedIds.indexOf(item.id) + 1 }}</span>
          </button>
          <UiAssetThumb
            v-else
            :url="item.url"
            :kind="item.kind"
            @reimport="$emit('reimport', item)"
            @remove="$emit('remove', [item])"
          />

          <!-- Case de sélection : visible au survol, au focus et dès qu'une sélection existe -->
          <label
            v-if="selectable"
            class="absolute left-1.5 top-1.5 flex h-8 w-8 cursor-pointer items-center justify-center rounded-full bg-ui-surface/90 shadow-sm transition-opacity focus-within:opacity-100 group-hover:opacity-100"
            :class="selectedIds.size || selectedIds.has(item.id) ? 'opacity-100' : 'opacity-0'"
          >
            <input
              type="checkbox"
              class="h-4 w-4 accent-ui-accent"
              :checked="selectedIds.has(item.id)"
              :aria-label="`Sélectionner ${item.label}`"
              @change="toggleSelect(item.id)"
            >
          </label>

          <!-- Menu ⋯ : visible au survol et au focus -->
          <div v-if="manage" class="absolute right-1 top-1 opacity-0 transition-opacity focus-within:opacity-100 group-hover:opacity-100 max-md:opacity-100">
            <UiMenu
              :items="menuItems(item)"
              :label="`Actions pour ${item.label}`"
              trigger-class="h-8 w-8 rounded-full bg-ui-surface/90 text-ui-ink-2 shadow-sm hover:bg-ui-surface"
              @select="(entry) => onMenu(item, entry)"
            />
          </div>
        </div>

        <!-- Légende : nom sur une ligne (titre complet au survol), type, origine -->
        <div class="mt-2 min-w-0">
          <input
            v-if="renamingId === item.id"
            ref="renameRef"
            v-model="renameValue"
            maxlength="80"
            aria-label="Nouveau nom"
            class="h-8 w-full rounded-ui-tag border border-ui-accent bg-ui-surface px-2 text-xs text-ui-ink focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ui-accent/20"
            @keydown.enter.prevent="commitRename(item)"
            @keydown.esc.stop.prevent="renamingId = ''"
            @blur="commitRename(item)"
          >
          <p v-else class="truncate text-xs font-semibold text-ui-ink" :title="item.label">{{ item.label }}</p>
          <div class="mt-1 flex flex-wrap items-center gap-1">
            <UiBadge status="empty" :label="item.kindLabel || item.kind" />
            <Icon
              :name="item.source === 'upload' ? 'lucide:upload' : 'lucide:sparkles'"
              class="h-3.5 w-3.5 text-ui-ink-muted"
              :title="item.source === 'upload' ? 'Importée' : 'Générée'"
              role="img"
              :aria-label="item.source === 'upload' ? 'Importée' : 'Générée'"
            />
            <UiBadge v-if="duplicates.has(normalize(item.label))" status="review" label="Doublon" />
          </div>
        </div>
      </li>
    </ul>

    <div v-if="filtered.length > shown" class="mt-4 flex justify-center">
      <UiButton variant="secondary" size="sm" @click="shown += PAGE">Voir {{ Math.min(PAGE, filtered.length - shown) }} de plus</UiButton>
    </div>

    <!-- Barre d'actions collante dès la première sélection -->
    <div
      v-if="selectable && selectedIds.size"
      class="sticky bottom-3 z-10 mt-4 flex flex-wrap items-center gap-3 rounded-ui-card border border-ui-line bg-ui-surface px-4 py-2.5 shadow-lg"
      role="region"
      aria-label="Actions sur la sélection"
    >
      <p class="text-sm font-semibold text-ui-ink" aria-live="polite">{{ selectedIds.size }} sélectionnée{{ selectedIds.size > 1 ? 's' : '' }}</p>
      <UiButton variant="danger" size="sm" @click="removeSelected">Retirer</UiButton>
      <UiButton variant="ghost" size="sm" @click="selectedIds = new Set()">Annuler la sélection</UiButton>
    </div>
  </div>
</template>

<script setup>
import { computed, nextTick, ref, watch } from 'vue'

// Grille d'images de bibliothèque partagée (dossier de la persona, étape Illustrations du faceless, sélecteur de scène).
// `items` : { id, url, label, kind, kindLabel, source ('upload' | 'generated'), createdAt }.
// Modes : gestion (`manage` : menu ⋯, `selectable` : sélection multiple) ou choix (`pick` : un clic choisit l'image).
const PAGE = 12

const props = defineProps({
  items: { type: Array, default: () => [] },
  kinds: { type: Array, default: () => [] }, // [{ value, label }]
  manage: { type: Boolean, default: false },
  selectable: { type: Boolean, default: false },
  pick: { type: Boolean, default: false },
  // Images choisies (mode `pick`) ; `numbered` affiche leur ordre (défilé d'images).
  pickedIds: { type: Array, default: () => [] },
  numbered: { type: Boolean, default: false },
  compact: { type: Boolean, default: false },
  searchLabel: { type: String, default: 'Rechercher une image' },
  emptyText: { type: String, default: 'Aucune image pour l’instant.' },
})
const emit = defineEmits(['pick', 'rename', 'change-kind', 'remove', 'reimport'])

const query = ref('')
const filter = ref('all')
const sort = ref('recent')
const shown = ref(PAGE)
const selectedIds = ref(new Set())
const renamingId = ref('')
const renameValue = ref('')
const renameRef = ref(null)
const gridRef = ref(null)

const sortOptions = [
  { value: 'recent', label: 'Plus récent' },
  { value: 'old', label: 'Plus ancien' },
  { value: 'name', label: 'Nom (A → Z)' },
]

const isPicked = (id) => props.pickedIds.includes(id)
const normalize = (value) => String(value || '').trim().toLocaleLowerCase('fr')

const counts = computed(() => {
  const map = { all: props.items.length }
  for (const item of props.items) map[item.kind] = (map[item.kind] || 0) + 1
  return map
})
const filterOptions = computed(() => [
  { value: 'all', label: `Tout ${counts.value.all}` },
  ...props.kinds.filter((kind) => counts.value[kind.value]).map((kind) => ({ value: kind.value, label: `${kind.label} ${counts.value[kind.value]}` })),
])
// UiToggleChips est un groupe à choix multiple : ici un seul filtre à la fois (en recliquant le filtre actif, on revient à « Tout »).
const filterModel = computed({
  get: () => [filter.value],
  set: (value) => { filter.value = value.filter((entry) => entry !== filter.value).pop() ?? 'all' },
})

const filtered = computed(() => {
  const needle = normalize(query.value)
  const list = props.items
    .map((item, index) => ({ item, index }))
    .filter(({ item }) => (filter.value === 'all' || item.kind === filter.value) && (!needle || normalize(item.label).includes(needle) || normalize(item.kindLabel).includes(needle)))
  list.sort((a, b) => {
    if (sort.value === 'name') return normalize(a.item.label).localeCompare(normalize(b.item.label), 'fr')
    const delta = (Number(b.item.createdAt) || 0) - (Number(a.item.createdAt) || 0) || b.index - a.index
    return sort.value === 'old' ? -delta : delta
  })
  return list.map(({ item }) => item)
})
const visible = computed(() => filtered.value.slice(0, shown.value))

const duplicates = computed(() => {
  const seen = new Map()
  for (const item of props.items) seen.set(normalize(item.label), (seen.get(normalize(item.label)) || 0) + 1)
  return new Set([...seen].filter(([, count]) => count > 1).map(([name]) => name))
})

watch([query, filter, sort], () => { shown.value = PAGE })
watch(() => props.items, (items) => {
  const ids = new Set(items.map((item) => item.id))
  selectedIds.value = new Set([...selectedIds.value].filter((id) => ids.has(id)))
})

function toggleSelect(id) {
  const next = new Set(selectedIds.value)
  if (next.has(id)) next.delete(id)
  else next.add(id)
  selectedIds.value = next
}

function removeSelected() {
  const chosen = props.items.filter((item) => selectedIds.value.has(item.id))
  selectedIds.value = new Set()
  if (chosen.length) emit('remove', chosen)
}

function menuItems(item) {
  const others = props.kinds.filter((kind) => kind.value !== item.kind)
  return [
    { key: 'rename', label: 'Renommer' },
    ...others.map((kind) => ({ key: `kind:${kind.value}`, label: `Changer le type : ${kind.label}` })),
    { separator: true },
    { key: 'remove', label: 'Retirer', danger: true },
  ]
}

async function onMenu(item, entry) {
  if (entry.key === 'rename') {
    renamingId.value = item.id
    renameValue.value = item.label
    await nextTick()
    const field = [].concat(renameRef.value || [])[0]
    field?.focus()
    field?.select()
  } else if (entry.key === 'remove') {
    emit('remove', [item])
  } else if (String(entry.key).startsWith('kind:')) {
    emit('change-kind', item, entry.key.slice(5))
  }
}

function commitRename(item) {
  if (renamingId.value !== item.id) return
  const name = renameValue.value.replace(/\s+/g, ' ').trim()
  renamingId.value = ''
  if (name && name !== item.label) emit('rename', item, name)
}

// Flèches dans la grille de choix : gauche / droite = voisin, haut / bas = même colonne de la ligne voisine.
function onGridKey(event) {
  if (!props.pick || !['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) return
  const buttons = [...(gridRef.value?.querySelectorAll('[data-asset-pick]') || [])]
  const index = buttons.indexOf(document.activeElement)
  if (index < 0) return
  const firstTop = buttons[0].offsetTop
  const columns = Math.max(1, buttons.filter((button) => button.offsetTop === firstTop).length)
  const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -columns, ArrowDown: columns }[event.key]
  const target = buttons[index + step]
  if (target) {
    event.preventDefault()
    target.focus()
  }
}
</script>
