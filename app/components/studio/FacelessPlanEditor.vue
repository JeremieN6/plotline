<template>
  <section class="space-y-4 rounded-ui-card border border-ui-line bg-ui-surface p-4 font-ui" aria-label="Plan à valider">
    <header>
      <p class="text-xs font-semibold text-ui-accent">{{ mode === 'edit' ? 'Plan de la vidéo' : 'Plan à valider' }}</p>
      <h3 class="mt-1 text-lg font-semibold text-ui-ink">{{ mode === 'edit' ? 'Modifie les scènes, puis crée une nouvelle version' : 'Relis, corrige, puis lance la vidéo' }}</h3>
      <p class="mt-1 text-xs leading-5 text-ui-ink-muted">
        {{ mode === 'edit'
          ? (lockSpoken ? 'Ta voix est ton enregistrement : le texte dit est verrouillé, seule la mise en scène change.' : 'Ce sont les scènes exactes de la version actuelle. Si le texte dit ne change pas, la même voix est réutilisée (gratuit) ; sinon la voix est régénérée.')
          : 'Rien n’est encore dépensé en voix ni en montage.' }} Pour chaque scène, choisis « Ce qui s’affiche » : les champs proposés dessous
        sont exactement ceux que cette mise en page lit. Tu peux aussi demander à Claude de réviser tout le plan. Ce que tu as écrit à la main est conservé.
        Pour montrer un logo quand un mot est dit : écris <span class="font-ui-mono">[logo : Nom]</span> juste après ce mot (jamais lu à voix haute).
      </p>
    </header>

    <div class="grid gap-3 sm:grid-cols-2">
      <UiField label="Titre de la vidéo" for-id="plan-title">
        <UiInput id="plan-title" v-model="plan.title" maxlength="80" />
      </UiField>
      <UiField label="Légende du post" for-id="plan-caption">
        <UiInput id="plan-caption" v-model="plan.caption" maxlength="600" />
      </UiField>
    </div>

    <div v-if="clone" class="rounded-ui-ctl border border-ui-line-soft bg-ui-subtle p-3">
      <p class="text-xs font-semibold text-ui-ink">Ton de la voix : clique pour insérer une balise là où tu es dans une scène</p>
      <div class="mt-2 flex flex-wrap gap-1.5">
        <button
          v-for="tag in audioTags"
          :key="tag.tag"
          type="button"
          :title="tag.description"
          class="rounded-full border border-ui-line-input bg-ui-surface px-2.5 py-1 font-ui-mono text-[11px] text-ui-ink-2 transition-colors hover:border-ui-accent hover:bg-ui-accent-soft hover:text-ui-accent-ink focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ui-accent/20"
          @click="insertTag(tag.tag)"
        >
          [{{ tag.tag }}]
        </button>
      </div>
      <p class="mt-2 text-[11px] leading-4 text-ui-ink-muted">
        Une balise colore ce qui suit : « [excited] Eh oui ! ». Elle n’est jamais lue ni affichée. La ponctuation compte aussi (? ! … et phrases courtes).
      </p>
    </div>

    <UiAlert v-if="plan.scenes.length >= MAX_PLAN_SCENES" :tone="plan.scenes.length > MAX_PLAN_SCENES ? 'error' : 'info'" :title="plan.scenes.length > MAX_PLAN_SCENES ? `Ce plan dépasse ${MAX_PLAN_SCENES} scènes` : `Limite de ${MAX_PLAN_SCENES} scènes atteinte`">
      <template v-if="plan.scenes.length > MAX_PLAN_SCENES">
        Une vidéo ne peut pas dépasser {{ MAX_PLAN_SCENES }} scènes : les scènes en trop, à la fin (souvent l’appel à l’action), seraient supprimées. Supprime ou fusionne {{ plan.scenes.length - MAX_PLAN_SCENES }} scène(s) avant de continuer.
      </template>
      <template v-else>Tu ne peux plus ajouter de scène. Pour en ajouter une, fusionne deux scènes existantes.</template>
    </UiAlert>

    <div class="flex items-center justify-between gap-2">
      <p class="text-xs text-ui-ink-muted">{{ plan.scenes.length }} scènes. Clique sur une scène pour la déplier.</p>
      <UiButton variant="ghost" size="sm" @click="setAllScenes(!allOpen)">{{ allOpen ? 'Tout replier' : 'Tout déplier' }}</UiButton>
    </div>

    <ol class="space-y-3">
      <li v-for="(scene, index) in plan.scenes" :key="index" class="space-y-3 rounded-ui-card border border-ui-line p-3">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            class="flex min-w-0 flex-1 items-center gap-2 rounded-ui-ctl py-1 text-left focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ui-accent/20"
            :aria-expanded="isOpen(index) ? 'true' : 'false'"
            :aria-controls="`plan-scene-${index}`"
            @click="toggleScene(index)"
          >
            <svg class="h-4 w-4 shrink-0 text-ui-ink-muted transition-transform" :class="isOpen(index) ? 'rotate-0' : '-rotate-90'" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="m4 6 4 4 4-4" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" /></svg>
            <span class="shrink-0 text-sm font-semibold text-ui-ink">Scène {{ index + 1 }}</span>
            <span class="shrink-0 font-ui-mono text-xs font-medium text-ui-ink-muted">~{{ wordsOf(scene.say) }} mots · ~{{ secondsOf(scene.say) }} s</span>
            <span v-if="!isOpen(index)" class="min-w-0 truncate text-xs text-ui-ink-2">{{ layoutLabelOf(scene) }} · {{ summaryOf(scene) }}</span>
            <UiBadge v-if="!isOpen(index) && problemOf(scene)" status="pending">À compléter</UiBadge>
          </button>
          <div class="flex items-center gap-1">
            <button type="button" class="rounded-ui-ctl px-2 py-1 text-xs text-ui-ink-2 hover:bg-ui-subtle disabled:opacity-40" :disabled="lockSpoken || index === 0" aria-label="Monter la scène" @click="move(index, -1)">↑</button>
            <button type="button" class="rounded-ui-ctl px-2 py-1 text-xs text-ui-ink-2 hover:bg-ui-subtle disabled:opacity-40" :disabled="lockSpoken || index === plan.scenes.length - 1" aria-label="Descendre la scène" @click="move(index, 1)">↓</button>
            <button v-if="mode !== 'edit'" type="button" class="rounded-ui-ctl px-2 py-1 text-xs font-semibold text-ui-accent hover:bg-ui-accent-soft disabled:opacity-40" :disabled="previews[index]?.loading" @click="showPreview(index)">
              {{ previews[index]?.loading ? 'Aperçu…' : 'Aperçu' }}
            </button>
            <button v-if="!lockSpoken" type="button" class="rounded-ui-ctl px-2 py-1 text-xs text-ui-ink-2 hover:bg-ui-subtle disabled:opacity-40" :disabled="plan.scenes.length >= MAX_PLAN_SCENES" :title="plan.scenes.length >= MAX_PLAN_SCENES ? `Limite de ${MAX_PLAN_SCENES} scènes atteinte` : ''" @click="addAfter(index)">+ Scène</button>
            <button type="button" class="rounded-ui-ctl px-2 py-1 text-xs text-ui-danger-ink hover:bg-ui-danger-soft disabled:opacity-40" :disabled="lockSpoken || plan.scenes.length <= 2" @click="remove(index)">Supprimer</button>
          </div>
        </div>

        <template v-if="isOpen(index)">
        <div :id="`plan-scene-${index}`" class="hidden" aria-hidden="true" />
        <div v-if="previews[index]?.image || previews[index]?.error" class="flex items-start gap-3 rounded-ui-ctl border border-ui-line-soft bg-ui-subtle p-3">
          <img v-if="previews[index].image" :src="previews[index].image" class="w-40 shrink-0 rounded-ui-tag border border-ui-line" alt="Aperçu de la scène">
          <div class="min-w-0 flex-1 space-y-1">
            <p v-if="previews[index].image" class="text-xs leading-5 text-ui-ink-muted">
              Image fixe de cette scène avec la DA de la vidéo, au moment où presque tout est affiché. Elle ne se met pas à jour toute seule : relance « Aperçu » après une modification.
            </p>
            <p v-else class="text-xs leading-5 text-ui-danger-ink">{{ previews[index].error }}</p>
            <p v-if="previews[index].missing?.length" role="alert" class="text-xs font-semibold leading-5 text-ui-danger-ink">
              Illisible, donc absent de l’aperçu : {{ previews[index].missing.join(', ') }}. La vidéo sera refusée tant que le plan s’en sert : réimporte ou retire les images ; pour une pose, choisis « Aucun avatar » sur la DA ou régénère-la (payant).
            </p>
            <button type="button" class="text-xs font-semibold text-ui-ink-2 hover:underline" @click="closePreview(index)">Fermer l’aperçu</button>
          </div>
        </div>

        <UiField label="Ce que dit la voix" :for-id="`plan-say-${index}`" :hint="clone ? 'Avec les balises de ton entre crochets si tu en veux.' : ''">
          <UiTextarea :id="`plan-say-${index}`" v-model="scene.say" :rows="2" :maxlength="400" :readonly="lockSpoken" @focus="focused = index" />
          <div v-if="!lockSpoken && scene.layout !== 'free' && logoChoices.length > 1" class="mt-2 max-w-xs">
            <UiSelect :id="`plan-logo-${index}`" :model-value="''" :options="logoChoices" aria-label="Insérer un logo dans le texte dit" @update:model-value="(name) => insertLogo(scene, name)" />
          </div>
        </UiField>

        <template v-if="scene.layout === 'free'">
          <div class="grid gap-3 sm:grid-cols-3">
            <UiField label="Avatar" :for-id="`plan-pose-${index}`">
              <UiSelect :id="`plan-pose-${index}`" :model-value="scene.avatar?.hidden ? '' : (scene.avatar?.expr || '')" :options="poseOptions(scene)" @update:model-value="(id) => setPose(scene, id)" />
            </UiField>
            <UiField label="Écran d’ordinateur" :for-id="`plan-screen-${index}`">
              <UiSelect :id="`plan-screen-${index}`" v-model="scene.screen" :options="SCREEN_OPTIONS" />
            </UiField>
            <UiField label="Fond" :for-id="`plan-bg-${index}`">
              <UiSelect :id="`plan-bg-${index}`" v-model="scene.bg" :options="BG_OPTIONS" />
            </UiField>
          </div>
          <p class="text-xs leading-5 text-ui-ink-muted">
            <span v-if="index === 0 && OPENING_TEMPLATES.includes(template) && plan.opening !== false">Ouverture de la vidéo : la phrase s’affiche en très grand avec l’avatar, à la place du dessin. </span>
            <span v-else-if="scene.idea">À l’écran : {{ scene.idea }}. </span>Pour changer le dessin, demande-le à Claude plus bas (« scène {{ index + 1 }} : … »).
          </p>
        </template>

        <template v-else>
        <div class="grid gap-3 sm:grid-cols-2">
          <UiField label="Ce qui s’affiche" :for-id="`plan-layout-${index}`">
            <UiSelect :id="`plan-layout-${index}`" v-model="scene.layout" :options="layoutOptions(scene)" />
          </UiField>
          <UiField label="Fond" :for-id="`plan-bg-${index}`">
            <UiSelect :id="`plan-bg-${index}`" v-model="scene.bg" :options="BG_OPTIONS" />
          </UiField>
        </div>

        <StudioFacelessImagePicker
          v-if="specOf(scene).kind === 'photo'"
          v-model="scene.image"
          :profile-id="profileId"
          :illustrations="illustrations"
          :scene-index="index"
          @imported="emit('imported', $event)"
        />

        <div class="grid gap-3 sm:grid-cols-2">
          <UiField
            v-for="field in specOf(scene).fields"
            :key="field.key"
            :label="field.required ? `${field.label} (obligatoire)` : field.label"
            :for-id="`plan-${field.key}-${index}`"
            :hint="fieldHint(field, scene)"
          >
            <UiInput :id="`plan-${field.key}-${index}`" v-model="scene[field.key]" :maxlength="field.max" />
          </UiField>
          <UiField v-if="specOf(scene).tab" :label="specOf(scene).tab.label" :for-id="`plan-tab-${index}`" hint="Facultatif.">
            <UiInput :id="`plan-tab-${index}`" v-model="scene.tab" :maxlength="specOf(scene).tab.max" />
          </UiField>
          <UiField v-if="specOf(scene).jp" :label="specOf(scene).jp.label" :for-id="`plan-jp-${index}`" hint="Facultatif, rien n’est dessiné si c’est vide.">
            <UiInput :id="`plan-jp-${index}`" v-model="scene.jp" :maxlength="specOf(scene).jp.max" />
          </UiField>
          <UiField v-if="specOf(scene).emoji" :label="template === 'classic' ? 'Emoji (autocollant)' : 'Emoji de l’icône'" :for-id="`plan-emoji-${index}`" hint="Facultatif.">
            <UiInput :id="`plan-emoji-${index}`" v-model="scene.emoji" maxlength="8" />
          </UiField>
        </div>

        <div v-if="specOf(scene).kind === 'photo'">
          <UiSwitch :model-value="scene.frame === 'bare'" label="Capture seule" @update:model-value="scene.frame = $event ? 'bare' : ''" />
          <p class="ml-14 text-xs text-ui-ink-muted">{{ scene.frame === 'bare' ? 'L’image s’affiche entière, au centre, sans carte ni fenêtre autour.' : 'Comme la direction artistique.' }}</p>
        </div>

        <UiField v-if="specOf(scene).code" :label="specOf(scene).code.label" :for-id="`plan-code-${index}`" hint="Facultatif : sans code, une ligne est déduite du mot clé.">
          <UiTextarea :id="`plan-code-${index}`" :model-value="(scene.code || []).join('\n')" :rows="3" @update:model-value="setCode(scene, $event)" />
        </UiField>

        <div v-if="specOf(scene).items" class="space-y-2">
          <p class="text-xs font-semibold text-ui-ink">
            Éléments de la liste
            <span class="font-normal text-ui-ink-muted">({{ (scene.items || []).length }} sur {{ specOf(scene).items.max }}, 2 au minimum)</span>
          </p>
          <div v-for="(item, itemIndex) in scene.items || []" :key="itemIndex" class="grid gap-2 rounded-ui-ctl border border-ui-line-soft bg-ui-subtle p-2" :class="specOf(scene).items.emoji ? 'sm:grid-cols-[4rem_1fr_1fr_auto]' : 'sm:grid-cols-[1fr_1fr_auto]'">
            <UiInput v-if="specOf(scene).items.emoji" v-model="item.emoji" maxlength="8" placeholder="Emoji" :aria-label="`Emoji de l’élément ${itemIndex + 1}`" />
            <UiInput v-model="item.text" maxlength="40" placeholder="Texte de l’élément" :aria-label="`Texte de l’élément ${itemIndex + 1}`" />
            <UiInput v-model="item.at" maxlength="40" placeholder="Mot dit qui le déclenche" :aria-label="`Mot qui déclenche l’élément ${itemIndex + 1}`" />
            <UiButton variant="ghost" size="sm" @click="removeRow(scene.items, itemIndex)">Retirer</UiButton>
            <p v-if="!cueIsSpoken(scene.say, item.at)" class="text-xs text-ui-danger-ink sm:col-span-full">
              Ce mot n’est pas dans ce qui est dit : l’élément apparaîtra au milieu de la phrase. Mets un mot de « Ce que dit la voix ».
            </p>
            <div v-if="specOf(scene).items.subLabel || specOf(scene).items.tone" class="grid gap-2 sm:col-span-full sm:grid-cols-2">
              <UiInput v-if="specOf(scene).items.subLabel" v-model="item.sub" maxlength="40" :placeholder="specOf(scene).items.subLabel" :aria-label="`${specOf(scene).items.subLabel}, élément ${itemIndex + 1}`" />
              <UiSelect v-if="specOf(scene).items.tone" v-model="item.tone" :options="TONE_OPTIONS" :aria-label="`Jugement de l’élément ${itemIndex + 1}`" />
            </div>
          </div>
          <UiButton variant="secondary" size="sm" :disabled="(scene.items || []).length >= specOf(scene).items.max" @click="addItem(scene)">+ Élément</UiButton>
        </div>

        <div v-if="specOf(scene).compare" class="space-y-2">
          <p class="text-xs font-semibold text-ui-ink">
            Comparaisons
            <span class="font-normal text-ui-ink-muted">(facultatif, uniquement des chiffres présents dans ce qui est dit)</span>
          </p>
          <div v-for="(row, rowIndex) in scene.compare || []" :key="rowIndex" class="grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
            <div>
              <UiInput v-model="row.label" maxlength="24" placeholder="Libellé (ex. Avant)" :aria-label="`Libellé de la comparaison ${rowIndex + 1}`" />
              <p class="mt-1 text-xs text-ui-ink-muted">{{ String(row.label || '').length }} / 24 caractères</p>
            </div>
            <div>
              <UiInput v-model="row.value" maxlength="24" placeholder="Valeur (ex. 12 %)" :aria-label="`Valeur de la comparaison ${rowIndex + 1}`" />
              <p class="mt-1 text-xs text-ui-ink-muted">{{ String(row.value || '').length }} / 24 caractères</p>
            </div>
            <UiButton variant="ghost" size="sm" @click="removeRow(scene.compare, rowIndex)">Retirer</UiButton>
          </div>
          <UiButton variant="secondary" size="sm" :disabled="(scene.compare || []).length >= specOf(scene).compare.max" @click="addRow(scene, 'compare', specOf(scene).compare.max)">+ Comparaison</UiButton>
        </div>

        <div v-if="specOf(scene).series" class="space-y-2">
          <p class="text-xs font-semibold text-ui-ink">
            Points de la courbe
            <span class="font-normal text-ui-ink-muted">(facultatif, 2 au minimum pour tracer une courbe)</span>
          </p>
          <div v-for="(row, rowIndex) in scene.series || []" :key="rowIndex" class="grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
            <UiInput v-model="row.label" maxlength="10" placeholder="Repère (ex. Jan)" :aria-label="`Repère du point ${rowIndex + 1}`" />
            <UiInput v-model="row.value" maxlength="16" placeholder="Valeur" :aria-label="`Valeur du point ${rowIndex + 1}`" />
            <UiButton variant="ghost" size="sm" @click="removeRow(scene.series, rowIndex)">Retirer</UiButton>
          </div>
          <UiButton variant="secondary" size="sm" :disabled="(scene.series || []).length >= specOf(scene).series.max" @click="addRow(scene, 'series', specOf(scene).series.max)">+ Point</UiButton>
        </div>

        <UiField v-if="specOf(scene).toast" label="Type de notification" :for-id="`plan-tab-tone-${index}`" hint="Le petit encart sous la phrase (champ « Notification »).">
          <UiSelect :id="`plan-tab-tone-${index}`" :model-value="scene.tabTone || ''" :options="TOAST_OPTIONS" @update:model-value="scene.tabTone = $event" />
        </UiField>

        <div v-if="specOf(scene).slideshow" class="space-y-3">
          <UiField
            v-if="specOf(scene).slideshow.stack"
            label="Affichage des images"
            :for-id="`plan-display-${index}`"
            hint="« Les images s’ajoutent » : chaque logo apparaît au mot que tu dis et reste, rangés proprement (2 à 6)."
          >
            <UiSelect :id="`plan-display-${index}`" :model-value="scene.display || 'replace'" :options="displays" @update:model-value="setDisplay(scene, $event)" />
          </UiField>
          <StudioFacelessImagePicker
            multiple
            :values="(scene.images || []).map((image) => image.id)"
            :max="stackOn(scene) ? specOf(scene).slideshow.maxStack : specOf(scene).slideshow.max"
            :profile-id="profileId"
            :illustrations="illustrations"
            :scene-index="index"
            @update:values="setSlideshowImages(scene, $event)"
            @imported="emit('imported', $event)"
          />
          <ol v-if="(scene.images || []).length" class="space-y-2">
            <li v-for="(image, imageIndex) in scene.images" :key="image.id" class="flex flex-wrap items-center gap-2 rounded-ui-ctl border border-ui-line-soft p-2">
              <img :src="illustrationUrl(image.id)" alt="" class="h-12 w-10 shrink-0 rounded-ui-tag border border-ui-line object-cover">
              <span class="w-6 shrink-0 font-ui-mono text-xs font-semibold text-ui-ink-2">{{ imageIndex + 1 }}.</span>
              <div class="min-w-0 flex-1 basis-48">
                <UiInput
                  v-if="imageIndex > 0"
                  v-model="image.at"
                  maxlength="40"
                  placeholder="Mot dit qui déclenche cette image"
                  :aria-label="`Mot qui déclenche l’image ${imageIndex + 1}`"
                />
                <p v-else class="text-xs text-ui-ink-muted">Visible dès le début de la scène.</p>
                <p v-if="imageIndex > 0 && !cueIsSpoken(scene.say, image.at)" class="mt-1 text-xs text-ui-danger-ink">Ce mot n’est pas dans « Ce que dit la voix » : l’image apparaîtra à un moment approximatif.</p>
              </div>
              <button type="button" class="rounded-ui-ctl px-2 py-1 text-xs text-ui-ink-2 hover:bg-ui-subtle disabled:opacity-40" :disabled="imageIndex === 0" aria-label="Monter l’image" @click="moveImage(scene, imageIndex, -1)">↑</button>
              <button type="button" class="rounded-ui-ctl px-2 py-1 text-xs text-ui-ink-2 hover:bg-ui-subtle disabled:opacity-40" :disabled="imageIndex === scene.images.length - 1" aria-label="Descendre l’image" @click="moveImage(scene, imageIndex, 1)">↓</button>
              <button type="button" class="rounded-ui-ctl px-2 py-1 text-xs text-ui-danger-ink hover:bg-ui-danger-soft" @click="removeImage(scene, imageIndex)">Retirer</button>
            </li>
          </ol>
          <p class="text-xs leading-5 text-ui-ink-muted">
            <template v-if="stackOn(scene)">Sans mot déclencheur, les images apparaissent à intervalles réguliers. Chaque logo reste affiché jusqu’à la fin de la scène.</template>
            <template v-else>Sans mot déclencheur, les images se partagent la scène à parts égales. Avec des mots, chaque image reste jusqu’au mot suivant.</template>
          </p>
          <div class="grid gap-3 sm:grid-cols-2">
            <UiField v-if="!stackOn(scene)" label="Animation du passage d’une image à l’autre" :for-id="`plan-transition-${index}`">
              <UiSelect :id="`plan-transition-${index}`" :model-value="scene.transition || 'fade'" :options="transitions" @update:model-value="scene.transition = $event" />
            </UiField>
            <UiField :label="stackOn(scene) ? 'Bruitage à chaque logo' : 'Bruitage à chaque changement'" :for-id="`plan-image-sound-${index}`" hint="Automatique : le son d’interface du modèle visuel.">
              <UiSelect :id="`plan-image-sound-${index}`" :model-value="scene.imageSound || ''" :options="soundOptions" @update:model-value="scene.imageSound = $event" />
            </UiField>
          </div>
        </div>
        <div v-if="specOf(scene).tier" class="space-y-3">
          <p class="text-xs font-semibold text-ui-ink">
            Rangées du classement
            <span class="font-normal text-ui-ink-muted">({{ tierLogoCount(scene) }} / {{ specOf(scene).tier.maxLogos }} logos, 2 au minimum ; {{ specOf(scene).tier.maxPerRow }} par rangée)</span>
          </p>
          <UiAlert v-if="!specOf(scene).tier.drawn" tone="info">Ce modèle visuel ne dessine pas les rangées : les logos défilent, chacun au mot dit qui le déclenche. Les rangées sont dessinées par les modèles Fenêtre et Dashboard.</UiAlert>
          <ol class="space-y-3">
            <li v-for="(row, rowIndex) in scene.tiers || []" :key="rowIndex" class="space-y-2 rounded-ui-ctl border border-ui-line-soft p-3">
              <div class="flex flex-wrap items-end gap-2">
                <UiField label="Niveau" :for-id="`plan-tier-label-${index}-${rowIndex}`" class="w-32">
                  <UiInput :id="`plan-tier-label-${index}-${rowIndex}`" v-model="row.label" :maxlength="specOf(scene).tier.labelMax" :placeholder="['S', 'A', 'B', 'C', 'D'][rowIndex] || String(rowIndex + 1)" />
                </UiField>
                <div class="ml-auto flex gap-1">
                  <button type="button" class="rounded-ui-ctl px-2 py-1 text-xs text-ui-ink-2 hover:bg-ui-subtle disabled:opacity-40" :disabled="rowIndex === 0" aria-label="Monter la rangée" @click="moveTierRow(scene, rowIndex, -1)">↑</button>
                  <button type="button" class="rounded-ui-ctl px-2 py-1 text-xs text-ui-ink-2 hover:bg-ui-subtle disabled:opacity-40" :disabled="rowIndex === scene.tiers.length - 1" aria-label="Descendre la rangée" @click="moveTierRow(scene, rowIndex, 1)">↓</button>
                  <button type="button" class="rounded-ui-ctl px-2 py-1 text-xs text-ui-danger-ink hover:bg-ui-danger-soft" @click="removeTierRow(scene, rowIndex)">Retirer la rangée</button>
                </div>
              </div>
              <ul v-if="(row.items || []).length" class="space-y-2">
                <li v-for="(item, itemIndex) in row.items" :key="item.image" class="flex flex-wrap items-center gap-2 rounded-ui-ctl border border-ui-line-soft p-2">
                  <img v-if="illustrationUrl(item.image)" :src="illustrationUrl(item.image)" alt="" class="h-10 w-10 shrink-0 rounded-ui-tag border border-ui-line object-cover">
                  <span class="min-w-0 basis-32 truncate text-sm font-semibold text-ui-ink">{{ tierImageName(item.image) }}</span>
                  <div class="min-w-0 flex-1 basis-48">
                    <UiInput v-model="item.at" maxlength="40" placeholder="Mot dit qui fait entrer ce logo" :aria-label="`Mot qui fait entrer ${tierImageName(item.image)}`" />
                    <p v-if="!cueIsSpoken(scene.say, item.at)" class="mt-1 text-xs text-ui-danger-ink">Ce mot n’est pas dans « Ce que dit la voix » : le logo entrera à un moment approximatif.</p>
                  </div>
                  <button type="button" class="rounded-ui-ctl px-2 py-1 text-xs text-ui-ink-2 hover:bg-ui-subtle disabled:opacity-40" :disabled="itemIndex === 0" aria-label="Monter le logo" @click="moveTierItem(row, itemIndex, -1)">↑</button>
                  <button type="button" class="rounded-ui-ctl px-2 py-1 text-xs text-ui-ink-2 hover:bg-ui-subtle disabled:opacity-40" :disabled="itemIndex === row.items.length - 1" aria-label="Descendre le logo" @click="moveTierItem(row, itemIndex, 1)">↓</button>
                  <button type="button" class="rounded-ui-ctl px-2 py-1 text-xs text-ui-danger-ink hover:bg-ui-danger-soft" @click="removeTierItem(row, itemIndex)">Retirer</button>
                </li>
              </ul>
              <p v-else class="text-xs text-ui-ink-muted">Aucun logo : une rangée vide n’est pas dessinée.</p>
              <UiSelect
                :id="`plan-tier-add-${index}-${rowIndex}`"
                :model-value="''"
                :options="tierChoices"
                :disabled="!canAddTierItem(scene, row)"
                :aria-label="`Ajouter un logo à la rangée ${rowIndex + 1}`"
                @update:model-value="(id) => addTierItem(scene, row, id)"
              />
            </li>
          </ol>
          <UiButton variant="secondary" size="sm" :disabled="(scene.tiers || []).length >= specOf(scene).tier.maxRows" @click="addTierRow(scene)">+ Rangée</UiButton>
          <p class="text-xs leading-5 text-ui-ink-muted">Rangée de tête en premier. Chaque logo entre au mot que tu dis (« Stripe »…) et glisse vers sa rangée ; sans mot, les logos entrent à intervalles réguliers. Les logos viennent du dossier de la persona ou de la bibliothèque : l’ordre est le tien, rien n’est inventé. Raccourci : écris [classe : Stripe -> S] dans « Ce que dit la voix », juste après le mot, pour placer Stripe dans la rangée S (converti au lancement ; jamais lu à voix haute).</p>
        </div>
        <UiAlert v-if="problemOf(scene)" tone="info">{{ problemOf(scene) }}</UiAlert>
        </template>
        </template>
      </li>
    </ol>

    <!-- Sur un plan a creer, l interrupteur vit dans les reglages de la page ; ici, seulement pour une video deja faite. -->
    <UiSwitch
      v-if="mode === 'edit' && OPENING_TEMPLATES.includes(template)"
      :model-value="plan.opening !== false"
      label="Ouverture en grande phrase"
      @update:model-value="plan.opening = $event"
    />

    <div v-if="mode !== 'edit'" class="space-y-2 rounded-ui-card border border-ui-line-soft bg-ui-subtle p-3">
      <UiField
        label="Demander à Claude de réviser le plan"
        for-id="plan-revise"
        hint="Comme à un monteur : « trop mou, sois plus clivant », « accroche plus agressive », « fond sombre sur le chiffre », « étonne-toi sur le 70 % »."
      >
        <div class="mb-2 flex flex-wrap gap-1.5">
          <button
            v-for="suggestion in REVISE_SUGGESTIONS"
            :key="suggestion"
            type="button"
            class="rounded-full border border-ui-line-input bg-ui-surface px-3 py-1 text-xs text-ui-ink-2 transition-colors hover:bg-ui-subtle focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ui-accent/20"
            @click="instruction = suggestion"
          >
            {{ suggestion }}
          </button>
        </div>
        <UiTextarea id="plan-revise" v-model="instruction" :rows="2" :maxlength="1000" placeholder="Ex. : l’accroche est trop sage, prends position dès la première phrase." />
      </UiField>
      <UiButton variant="secondary" size="sm" :loading="revising" :disabled="!instruction.trim() || generating" @click="emit('revise', instruction.trim())">
        {{ revising ? 'Claude révise…' : 'Réviser avec Claude' }}
      </UiButton>
    </div>

    <footer class="flex flex-wrap items-center gap-3 border-t border-ui-line-soft pt-3">
      <UiButton variant="primary" :loading="generating" :disabled="revising || totalWords === 0" @click="emit('generate')">
        {{ generating ? 'Montage en cours…' : (mode === 'edit' ? 'Créer la nouvelle version' : 'Lancer la vidéo avec ce plan') }}
      </UiButton>
      <UiButton variant="ghost" size="sm" :disabled="generating" @click="emit('discard')">{{ mode === 'edit' ? 'Fermer sans enregistrer' : 'Abandonner ce plan' }}</UiButton>
      <p class="text-xs text-ui-ink-muted">
        {{ plan.scenes.length }} scènes · ~{{ totalWords }} mots · ~{{ Math.round(totalWords / WORDS_PER_SECOND) }} s de voix
      </p>
    </footer>
  </section>
</template>

<script setup>
// Plan de montage d une video faceless, ecrit par Claude puis relu par le createur AVANT toute depense
// de voix ou de rendu. Le createur a le dernier mot : chaque scene est editable, et le plan peut etre
// revise en langage naturel. Les autres champs (elements de liste, poses d avatar, bruitages) sont gardes tels quels.
import { LAYOUT_LABELS, sceneFieldsFor, incompleteReason, cueIsSpoken, tierLogoCount } from '~/utils/facelessSceneFields'
import { blankScene, MAX_PLAN_SCENES } from '~/utils/facelessStarterPlan'

const props = defineProps({
  modelValue: { type: Object, required: true },
  // Modele visuel de la DA choisie : il decide quels champs une mise en page lit vraiment.
  template: { type: String, default: 'classic' },
  // Persona dont le dossier fournit les images d'une scene Photo ; sans persona, pas de selecteur.
  profileId: { type: String, default: '' },
  // DA choisie pour cette video (0 = principale, 1 et 2 = options) : l apercu d une scene la reprend.
  styleSlot: { type: Number, default: 0 },
  illustrations: { type: Array, default: () => [] },
  // Defile d'images : animations de passage et bruitages proposes par le serveur.
  transitionOptions: { type: Array, default: () => [] },
  // Defile d'images : modes d'affichage (une image a la fois / images qui s'ajoutent), servis par le serveur.
  displayOptions: { type: Array, default: () => [] },
  logoOptions: { type: Array, default: () => [] },
  sfxOptions: { type: Array, default: () => [] },
  clone: { type: Boolean, default: false },
  // 'edit' : plan d une video DEJA faite (nouvelle version, pas de revision par Claude). lockSpoken : ma propre voix, texte dit fige.
  mode: { type: String, default: 'create' },
  lockSpoken: { type: Boolean, default: false },
  audioTags: { type: Array, default: () => [] },
  revising: { type: Boolean, default: false },
  generating: { type: Boolean, default: false },
})
const emit = defineEmits(['update:modelValue', 'revise', 'generate', 'discard', 'imported'])

const plan = computed(() => props.modelValue)
const instruction = ref('')
const focused = ref(0)

// Scenes repliables : seule la premiere est ouverte au depart (les autres montrent une ligne de resume).
const openScenes = ref(new Set([0]))
const isOpen = (index) => openScenes.value.has(index)
function toggleScene(index) {
  const next = new Set(openScenes.value)
  if (next.has(index)) next.delete(index)
  else next.add(index)
  openScenes.value = next
}
function setAllScenes(open) {
  openScenes.value = open ? new Set(plan.value.scenes.map((_, i) => i)) : new Set()
}
const allOpen = computed(() => plan.value.scenes.length > 0 && plan.value.scenes.every((_, i) => openScenes.value.has(i)))
function layoutLabelOf(scene) {
  return (layoutOptions(scene).find((option) => option.value === scene.layout) || {}).label || ''
}
function summaryOf(scene) {
  const text = String(scene.say || '').replace(TAG, '').replace(/\s+/g, ' ').trim()
  return text ? (text.length > 90 ? `${text.slice(0, 90)}…` : text) : 'Texte dit à écrire'
}

const WORDS_PER_SECOND = 2.6
const TAG = /\[[^\]\n]{1,24}\]/g

const TONE_OPTIONS = [
  { value: '', label: 'Sans jugement' },
  { value: 'good', label: 'Bon signe' },
  { value: 'avoid', label: 'À éviter' },
  { value: 'watch', label: 'À surveiller / à venir' },
]
// Ce que dit l'aide d'un champ, plus le nombre de caracteres utilises : au-dela de la limite, le texte est coupe.
const fieldHint = (field, scene) => [field.hint, `${String(scene[field.key] || '').length} / ${field.max} caractères`].filter(Boolean).join(' ')
const specOf = (scene) => sceneFieldsFor(scene.layout, props.template)
const problemOf = (scene) => incompleteReason(scene, props.template)

function setCode(scene, text) {
  scene.code = String(text || '').split('\n').slice(0, 6).map((line) => line.slice(0, 32))
}
function removeRow(rows, index) {
  rows.splice(index, 1)
}
function addRow(scene, key, max) {
  if (!Array.isArray(scene[key])) scene[key] = []
  if (scene[key].length < max) scene[key].push({ label: '', value: '' })
}
function addItem(scene) {
  if (!Array.isArray(scene.items)) scene.items = []
  scene.items.push({ emoji: '', text: '', sub: '', tone: '', at: '' })
}
const BG_OPTIONS = [
  { value: 'main', label: 'Fond principal' },
  { value: 'alt', label: 'Fond secondaire' },
  { value: 'dark', label: 'Fond sombre' },
]
const REVISE_SUGGESTIONS = [
  'Trop mou : prends position, sois plus clivant.',
  'Accroche plus agressive, dès la première phrase.',
  'Phrases plus courtes et plus de rythme.',
  'Plus d’énergie sur l’accroche, plus grave sur la conclusion.',
]

const wordsOf = (say) => String(say || '').replace(TAG, ' ').split(/\s+/).filter(Boolean).length
const secondsOf = (say) => Math.max(1, Math.round(wordsOf(say) / WORDS_PER_SECOND))
const totalWords = computed(() => plan.value.scenes.reduce((sum, scene) => sum + wordsOf(scene.say), 0))

// Une mise en page absente de la liste (ex. « label » hors Herbier) reste proposee si la scene l utilise deja.
function layoutOptions(scene) {
  const keys = Object.keys(LAYOUT_LABELS).filter((key) => key !== 'label' || scene.layout === 'label').filter((key) => key !== 'free' || scene.layout === 'free')
  return keys.map((value) => ({ value, label: LAYOUT_LABELS[value] }))
}

// Ecran compose par Claude : avatar (buste ou tete du pack de la persona) et cadre d ordinateur.
const SCREEN_OPTIONS = [
  { value: 'none', label: 'Sans écran' },
  { value: 'computer', label: 'Avec écran' },
]
const packPoses = ref([])
const hasFreeScene = computed(() => plan.value.scenes.some((scene) => scene.layout === 'free'))
watch([hasFreeScene, () => props.profileId], async ([free, id]) => {
  if (!import.meta.client || !free || !id) return
  try {
    const result = await $fetch(`/api/faceless/style/${id}`)
    packPoses.value = (result.pack?.entries || []).filter((entry) => entry.status === 'ready')
  } catch {
    packPoses.value = []
  }
}, { immediate: true })
function poseOptions(scene) {
  const options = packPoses.value.map((entry) => ({ value: entry.id, label: `${entry.label} (${entry.mode === 'body' ? 'buste' : 'tête'})` }))
  const current = scene.avatar?.hidden ? '' : scene.avatar?.expr
  if (current && !options.some((option) => option.value === current)) options.unshift({ value: current, label: current })
  return [{ value: '', label: 'Aucun' }, ...options]
}
function setPose(scene, id) {
  scene.avatar = id ? { expr: id, beats: [{ at: 0, expr: id }] } : { hidden: true }
}

const TOAST_OPTIONS = [
  { value: '', label: 'Alerte (croix rouge)' },
  { value: 'good', label: 'Validé (check vert)' },
  { value: 'info', label: 'Info (pastille bleue)' },
]

// Defile d'images.
const transitions = computed(() => (props.transitionOptions.length ? props.transitionOptions : [{ value: 'fade', label: 'Fondu' }, { value: 'cut', label: 'Coupe franche' }, { value: 'zoom', label: 'Zoom' }, { value: 'wipe', label: 'Balayage' }]))
// Logos de la bibliotheque : « Insérer un logo » ajoute le marqueur en fin de texte (a deplacer juste apres le mot qui le declenche).
const logoChoices = computed(() => [{ value: '', label: 'Insérer un logo de la bibliothèque…' }, ...props.logoOptions])
function insertLogo(scene, name) {
  if (!name) return
  scene.say = `${String(scene.say || '').trim()} [logo : ${name}]`.trim().slice(0, 400)
}
const displays = computed(() => (props.displayOptions.length ? props.displayOptions : [{ value: 'replace', label: 'Une image à la fois (la suivante remplace la précédente)' }, { value: 'stack', label: 'Les images s’ajoutent côte à côte (logos)' }]))
// Mode « les images s'ajoutent » : seulement si le modele visuel de la DA sait l'afficher.
const stackOn = (scene) => scene.display === 'stack' && Boolean(specOf(scene).slideshow?.stack)
function setDisplay(scene, value) {
  scene.display = value === 'stack' ? 'stack' : 'replace'
  const max = scene.display === 'stack' ? 6 : 5
  if ((scene.images || []).length > max) scene.images = scene.images.slice(0, max)
  previews.value = {}
}
const soundOptions = computed(() => [{ value: '', label: 'Automatique' }, { value: 'none', label: 'Aucun bruitage' }, ...props.sfxOptions])
const illustrationUrl = (id) => props.illustrations.find((item) => item.id === id)?.url || ''
function setSlideshowImages(scene, ids) {
  const known = new Map((scene.images || []).map((image) => [image.id, image]))
  scene.images = ids.map((id) => known.get(id) || { id, at: '' })
  previews.value = {}
}
function moveImage(scene, index, delta) {
  const target = index + delta
  if (target < 0 || target >= scene.images.length) return
  ;[scene.images[index], scene.images[target]] = [scene.images[target], scene.images[index]]
}
function removeImage(scene, index) {
  scene.images.splice(index, 1)
}

// Classement (tier list) : rangees de logos, chacun declenche par un mot dit.
const tierChoices = computed(() => [
  { value: '', label: 'Ajouter un logo à cette rangée…' },
  ...props.illustrations.map((item) => ({ value: item.id, label: `Dossier · ${item.label}` })),
  ...props.logoOptions.filter((option) => option.id).map((option) => ({ value: option.id, label: `Bibliothèque · ${option.label}` })),
])
function tierImageName(id) {
  return props.illustrations.find((item) => item.id === id)?.label || props.logoOptions.find((option) => option.id === id)?.label || id
}
function ensureTiers() {
  for (const scene of plan.value.scenes) {
    if (scene.layout === 'tier' && !Array.isArray(scene.tiers)) scene.tiers = [1, 2, 3, 4].map((n) => ({ label: String(n), items: [] }))
  }
}
watch(() => plan.value.scenes.map((scene) => scene.layout).join('|'), ensureTiers, { immediate: true })
const canAddTierItem = (scene, row) => (row.items || []).length < 3 && tierLogoCount(scene) < 8
function addTierItem(scene, row, id) {
  if (!id || !canAddTierItem(scene, row)) return
  const used = (scene.tiers || []).some((other) => (other.items || []).some((item) => item.image === id))
  if (used) return
  if (!Array.isArray(row.items)) row.items = []
  row.items.push({ image: id, at: '' })
  previews.value = {}
}
function removeTierItem(row, index) {
  row.items.splice(index, 1)
  previews.value = {}
}
function moveTierItem(row, index, delta) {
  const target = index + delta
  if (target < 0 || target >= row.items.length) return
  ;[row.items[index], row.items[target]] = [row.items[target], row.items[index]]
}
function addTierRow(scene) {
  if (!Array.isArray(scene.tiers)) scene.tiers = []
  if (scene.tiers.length < 5) scene.tiers.push({ label: String(scene.tiers.length + 1), items: [] })
}
function removeTierRow(scene, index) {
  scene.tiers.splice(index, 1)
  previews.value = {}
}
function moveTierRow(scene, index, delta) {
  const target = index + delta
  if (target < 0 || target >= scene.tiers.length) return
  ;[scene.tiers[index], scene.tiers[target]] = [scene.tiers[target], scene.tiers[index]]
}

// Apercu d une scene : une image fixe rendue par le serveur (gratuit : ni Claude, ni voix). Par numero de scene.
const previews = ref({})
async function showPreview(index) {
  const scene = plan.value.scenes[index]
  if (!scene) return
  previews.value = { ...previews.value, [index]: { loading: true } }
  try {
    const result = await $fetch('/api/faceless/scene-preview', {
      method: 'POST',
      body: { scene: JSON.parse(JSON.stringify(scene)), opening: index === 0, noOpening: plan.value.opening === false || undefined, profileId: props.profileId || undefined, styleSlot: props.styleSlot > 0 ? props.styleSlot : undefined },
    })
    previews.value = { ...previews.value, [index]: { image: result.image, missing: result.missing } }
  } catch (error) {
    previews.value = { ...previews.value, [index]: { error: error?.data?.statusMessage || error?.statusMessage || 'Aperçu impossible.' } }
  }
}
function closePreview(index) {
  const { [index]: removed, ...rest } = previews.value
  previews.value = rest
}

function move(index, delta) {
  const scenes = plan.value.scenes
  const target = index + delta
  if (target < 0 || target >= scenes.length) return
  ;[scenes[index], scenes[target]] = [scenes[target], scenes[index]]
  const next = new Set(openScenes.value)
  const a = next.has(index)
  const b = next.has(target)
  next.delete(index); next.delete(target)
  if (a) next.add(target)
  if (b) next.add(index)
  openScenes.value = next
  previews.value = {}
}
function addAfter(index) {
  plan.value.scenes.splice(index + 1, 0, blankScene())
  openScenes.value = new Set([...openScenes.value].map((i) => (i > index ? i + 1 : i)).concat(index + 1))
  previews.value = {}
  focused.value = index + 1
}
function remove(index) {
  if (plan.value.scenes.length <= 2) return
  plan.value.scenes.splice(index, 1)
  openScenes.value = new Set([...openScenes.value].filter((i) => i !== index).map((i) => (i > index ? i - 1 : i)))
  previews.value = {}
}

// Insere la balise a l endroit du curseur de la scene en cours d edition.
function insertTag(tag) {
  const index = Math.min(focused.value, plan.value.scenes.length - 1)
  const scene = plan.value.scenes[index]
  const el = import.meta.client ? document.getElementById(`plan-say-${index}`) : null
  const text = String(scene.say || '')
  const position = typeof el?.selectionStart === 'number' ? el.selectionStart : text.length
  const insertion = `[${tag}] `
  scene.say = `${text.slice(0, position)}${insertion}${text.slice(position)}`
  nextTick(() => {
    if (!el) return
    el.focus()
    el.setSelectionRange(position + insertion.length, position + insertion.length)
  })
}
</script>
