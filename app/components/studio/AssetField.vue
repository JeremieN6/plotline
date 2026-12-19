<template>
  <div class="font-ui">
    <p class="mb-1.5 text-sm font-semibold text-ui-ink">{{ label }}</p>

    <!-- Vide : zone en pointillés + bouton d'import -->
    <div v-if="!item" class="flex flex-wrap items-stretch gap-2">
      <button
        type="button"
        class="flex min-h-[84px] min-w-[200px] flex-1 items-center justify-center gap-2 rounded-ui-ctl border border-dashed border-ui-line-input bg-ui-subtle px-4 text-sm font-semibold text-ui-ink-2 transition-colors hover:border-ui-accent hover:bg-ui-accent-soft hover:text-ui-accent-ink focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ui-accent/20"
        @click="$emit('choose', 'library')"
      >
        <Icon name="lucide:image-plus" class="h-5 w-5" aria-hidden="true" />
        Choisir une image
      </button>
      <UiButton variant="secondary" class="shrink-0" @click="$emit('choose', 'import')">
        <Icon name="lucide:upload" class="h-4 w-4" aria-hidden="true" />
        Importer
      </UiButton>
    </div>

    <!-- Remplie : miniature de 120 px, nom, Changer / Retirer -->
    <div v-else class="flex items-start gap-3 rounded-ui-ctl border border-ui-line bg-ui-surface p-2.5">
      <div class="w-[120px] shrink-0">
        <UiAssetThumb :url="item.url" :kind="item.kind" :actions="false" />
      </div>
      <div class="min-w-0 flex-1 py-1">
        <p class="truncate text-sm font-semibold text-ui-ink" :title="item.label">{{ item.label }}</p>
        <p class="mt-0.5 text-xs text-ui-ink-muted">{{ kindLabel(item.kind) }}</p>
        <div class="mt-3 flex flex-wrap gap-2">
          <UiButton variant="secondary" size="sm" @click="$emit('choose', 'library')">Changer</UiButton>
          <UiButton variant="ghost" size="sm" @click="$emit('clear')">Retirer</UiButton>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { assetKindLabel as kindLabel } from '../../utils/assetKinds.js'

// Champ « image » d'une scène : vide = zone « Choisir une image » + « Importer » ; rempli = miniature, nom,
// « Changer » et « Retirer ». Le choix lui-même se fait dans le panneau StudioAssetPickerDrawer (événement `choose`).
defineProps({
  item: { type: Object, default: null }, // { id, url, label, kind }
  label: { type: String, default: 'Image affichée dans l’écran' },
})
defineEmits(['choose', 'clear'])
</script>
