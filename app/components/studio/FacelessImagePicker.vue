<template>
  <div class="font-ui">
    <!-- Une image (scène Photo) : champ + panneau -->
    <StudioAssetField
      v-if="!multiple"
      :item="current"
      @choose="openPicker"
      @clear="$emit('update:modelValue', '')"
    />

    <!-- Plusieurs images (défilé) : un seul bouton, la liste ordonnée est dans l'éditeur de scène -->
    <div v-else class="flex flex-wrap items-center justify-between gap-3 rounded-ui-ctl border border-ui-line-soft bg-ui-subtle px-3 py-2.5">
      <p class="text-sm font-semibold text-ui-ink">Images ({{ values.length }} / {{ max }})</p>
      <UiButton variant="secondary" size="sm" @click="openPicker('library')">
        <Icon name="lucide:images" class="h-4 w-4" aria-hidden="true" />
        {{ values.length ? 'Modifier les images' : 'Choisir des images' }}
      </UiButton>
    </div>

    <StudioAssetPickerDrawer
      v-model:open="pickerOpen"
      :initial-tab="pickerTab"
      :profile-id="profileId"
      :illustrations="illustrations"
      :multiple="multiple"
      :selected="multiple ? values : [modelValue]"
      :max="max"
      @confirm="onConfirm"
      @imported="$emit('imported', $event)"
    />
  </div>
</template>

<script setup>
import { computed, ref } from 'vue'

// Sélecteur d'image(s) d'une scène « Photo » ou « Défilé » : champ + panneau « Choisir une image ».
const props = defineProps({
  modelValue: { type: String, default: '' },
  // Mode « défilé d'images » : plusieurs images, dans l'ordre du choix.
  multiple: { type: Boolean, default: false },
  values: { type: Array, default: () => [] },
  max: { type: Number, default: 5 },
  profileId: { type: String, default: '' },
  illustrations: { type: Array, default: () => [] },
  sceneIndex: { type: Number, default: 0 },
})
const emit = defineEmits(['update:modelValue', 'update:values', 'imported'])

const pickerOpen = ref(false)
const pickerTab = ref('library')
const current = computed(() => props.illustrations.find((item) => item.id === props.modelValue) || null)

function openPicker(tab = 'library') {
  pickerTab.value = tab
  pickerOpen.value = true
}

function onConfirm(value) {
  if (props.multiple) emit('update:values', value)
  else emit('update:modelValue', value)
}
</script>
