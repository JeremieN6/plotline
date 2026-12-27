<template>
  <section class="space-y-4 font-ui" :aria-label="mode === 'edit' ? 'Plan de la vidéo' : 'Plan à relire'">
    <!-- Barre d actions : toujours visible pendant la relecture, avec le seul bouton principal de l ecran. -->
    <template v-if="mode !== 'edit'">
      <div class="sticky top-16 z-20 flex flex-wrap items-center justify-between gap-3 rounded-ui-card border border-ui-line bg-ui-surface px-4 py-3 shadow-sm lg:top-2">
        <h2 class="min-w-0 text-[15px] font-semibold text-ui-ink">Plan · {{ summaryLine }}</h2>
        <div class="flex flex-wrap items-center gap-2">
          <UiButton variant="ghost" size="sm" :disabled="generating" @click="emit('discard')">Abandonner le plan</UiButton>
          <UiButton variant="primary" :loading="generating" :disabled="revising || totalWords === 0" @click="emit('generate')">
            {{ generating ? 'Montage en cours…' : 'Générer la vidéo' }}
          </UiButton>
        </div>
      </div>
      <div class="text-xs text-ui-ink-muted">
        <p class="flex flex-wrap items-center gap-x-3">
          <span class="min-w-0 break-words">{{ context }}</span>
          <button type="button" class="min-h-11 rounded-ui-ctl font-semibold text-ui-accent hover:underline focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ui-accent/20" @click="emit('settings')">Modifier le style</button>
          <button type="button" class="min-h-11 rounded-ui-ctl font-semibold text-ui-accent hover:underline focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ui-accent/20" @click="emit('idea')">Revoir l’idée</button>
        </p>
        <p>Rien n’est dépensé tant que tu ne génères pas.</p>
      </div>
    </template>
    <p v-else-if="lockSpoken" class="text-xs leading-5 text-ui-ink-muted">Ta voix est ton enregistrement : le texte dit est verrouillé.</p>

    <slot name="alerts" />

    <UiAlert v-if="plan.scenes.length >= MAX_PLAN_SCENES" :tone="plan.scenes.length > MAX_PLAN_SCENES ? 'error' : 'info'" :title="plan.scenes.length > MAX_PLAN_SCENES ? `Ce plan dépasse ${MAX_PLAN_SCENES} scènes` : `Limite de ${MAX_PLAN_SCENES} scènes atteinte`">
      <template v-if="plan.scenes.length > MAX_PLAN_SCENES">
        Une vidéo ne peut pas dépasser {{ MAX_PLAN_SCENES }} scènes : les scènes en trop, à la fin (souvent l’appel à l’action), seraient supprimées. Supprime ou fusionne {{ plan.scenes.length - MAX_PLAN_SCENES }} scène(s) avant de continuer.
      </template>
      <template v-else>Tu ne peux plus ajouter de scène. Pour en ajouter une, fusionne deux scènes existantes.</template>
    </UiAlert>

    <div class="grid grid-cols-[minmax(0,1fr)] items-start gap-5" :class="mode === 'edit' ? 'xl:grid-cols-[minmax(240px,300px)_minmax(0,1fr)]' : 'lg:grid-cols-[minmax(280px,360px)_minmax(0,1fr)]'">
      <div class="space-y-3">
        <ol class="space-y-2" aria-label="Scènes">
          <li
            v-for="(row, position) in plan.scenes"
            :key="sceneKey(row)"
            class="flex items-start gap-1 rounded-ui-card border bg-ui-surface pr-1"
            :class="position === index ? 'border-ui-accent' : 'border-ui-line'"
          >
            <button
              type="button"
              class="min-w-0 flex-1 rounded-ui-card px-3 py-2 text-left focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ui-accent/20"
              :aria-current="position === index ? 'true' : undefined"
              @click="select(position)"
            >
              <span class="flex items-center gap-2">
                <span class="shrink-0 font-ui-mono text-xs font-semibold text-ui-ink">{{ position + 1 }}</span>
                <span class="min-w-0 truncate text-xs font-semibold text-ui-ink-2">{{ layoutLabelOf(row) }}</span>
                <span class="ml-auto shrink-0 font-ui-mono text-xs text-ui-ink-muted">~{{ secondsOf(row.say) }} s</span>
              </span>
              <span class="mt-0.5 flex items-center gap-2">
                <span class="min-w-0 flex-1 truncate text-sm text-ui-ink">{{ summaryOf(row) }}</span>
                <UiBadge v-if="problemOf(row)" status="pending" class="shrink-0 whitespace-nowrap">À compléter</UiBadge>
              </span>
            </button>
            <UiMenu v-if="!lockSpoken" class="mt-2" :items="menuFor(position)" :label="`Actions de la scène ${position + 1}`" @select="onMenu($event, position)" />
          </li>
        </ol>

        <UiDisclosure title="Titre et légende du post">
          <div class="space-y-3">
            <UiField label="Titre de la vidéo" for-id="plan-title">
              <UiInput id="plan-title" v-model="plan.title" maxlength="80" />
            </UiField>
            <UiField label="Légende du post" for-id="plan-caption">
              <UiInput id="plan-caption" v-model="plan.caption" maxlength="600" />
            </UiField>
          </div>
        </UiDisclosure>

        <StudioFacelessInstructions
          v-if="mode !== 'edit'"
          v-model="instruction"
          :suggestions="REVISE_SUGGESTIONS"
          placeholder="Ex. : l’accroche est trop sage, prends position dès la première phrase."
          submit-label="Réviser avec Claude"
          loading-label="Claude révise…"
          :loading="revising"
          :disabled="generating"
          @submit="emit('revise', $event)"
        >
          <template #extra>
            <UiButton variant="ghost" size="sm" @click="emit('advice')">Avis de Claude</UiButton>
          </template>
        </StudioFacelessInstructions>
      </div>

      <div v-if="scene" :id="`plan-editor-${uid}`" :key="sceneKey(scene)" class="scroll-mt-40 space-y-3 rounded-ui-card border border-ui-line bg-ui-surface p-4">
        <h3 class="text-[15px] font-semibold text-ui-ink">
          Scène {{ index + 1 }}
          <span class="font-ui-mono text-xs font-medium text-ui-ink-muted">~{{ wordsOf(scene.say) }} mots · ~{{ secondsOf(scene.say) }} s</span>
        </h3>

        <UiField label="Ce que dit la voix" :for-id="`plan-say-${index}`">
          <UiTextarea :id="`plan-say-${index}`" v-model="scene.say" :rows="3" :maxlength="400" :readonly="lockSpoken" />
          <div v-if="!lockSpoken && scene.layout !== 'free' && logoChoices.length > 1" class="mt-2 max-w-xs">
            <UiSelect :id="`plan-logo-${index}`" :model-value="''" :options="logoChoices" aria-label="Insérer un logo dans le texte dit" @update:model-value="(name) => insertLogo(scene, name)" />
          </div>
        </UiField>

        <div v-if="clone && !lockSpoken" class="flex flex-wrap gap-1.5" role="group" aria-label="Balises de ton">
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

        <UiHint label="Logos, mise en avant et tons">
          <p><span class="font-ui-mono">[logo : Nom]</span> juste après un mot montre ce logo (jamais lu à voix haute).</p>
          <p><span class="font-ui-mono">**mot**</span> met un mot en avant à l’écran.</p>
          <p v-if="clone">Une balise colore ce qui suit : « [excited] Eh oui ! ». Elle n’est ni lue ni affichée.</p>
        </UiHint>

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
            <span v-else-if="scene.idea">À l’écran : {{ scene.idea }}. </span>Pour changer le dessin, demande-le dans « Consignes » (« scène {{ index + 1 }} : … »).
          </p>
        </template>

        <template v-else>
        <UiField label="Ce qui s’affiche" :for-id="`plan-layout-${index}`">
          <UiSelect :id="`plan-layout-${index}`" v-model="scene.layout" :options="layoutOptions(scene)" />
        </UiField>

        <StudioFacelessImagePicker
          v-if="specOf(scene).kind === 'photo'"
          v-model="scene.image"
          :profile-id="profileId"
          :illustrations="illustrations"
          :scene-index="index"
          @imported="emit('imported', $event)"
        />

        <div v-if="specOf(scene).fields.length" class="grid gap-3 sm:grid-cols-2">
          <UiField
            v-for="field in specOf(scene).fields"
            :key="field.key"
            :label="field.required ? `${field.label} (obligatoire)` : field.label"
            :for-id="`plan-${field.key}-${index}`"
            :hint="fieldHint(field, scene)"
          >
            <UiInput :id="`plan-${field.key}-${index}`" v-model="scene[field.key]" :maxlength="field.max" />
          </UiField>
        </div>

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

        <UiDisclosure title="Options de la scène">
          <div class="space-y-3">
        <div class="grid gap-3 sm:grid-cols-2">
          <UiField label="Fond" :for-id="`plan-bg-${index}`">
            <UiSelect :id="`plan-bg-${index}`" v-model="scene.bg" :options="BG_OPTIONS" />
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

          </div>
        </UiDisclosure>
        </template>

        <div v-if="mode !== 'edit' || contentId" class="space-y-3 border-t border-ui-line-soft pt-3">
          <UiButton variant="secondary" size="sm" :loading="preview?.loading" @click="showPreview(scene)">
            {{ preview?.loading ? 'Aperçu en cours…' : 'Aperçu de cette scène' }}
          </UiButton>
          <div v-if="preview?.image || preview?.error" class="flex flex-wrap items-start gap-3 rounded-ui-ctl border border-ui-line-soft bg-ui-subtle p-3">
            <img v-if="preview.image" :src="preview.image" class="w-56 max-w-full shrink-0 rounded-ui-tag border border-ui-line" alt="Aperçu de la scène">
            <div class="min-w-0 flex-1 basis-48 space-y-1">
              <p v-if="preview.image" class="text-xs leading-5 text-ui-ink-muted">Image fixe. Relance l’aperçu après une modification.</p>
              <p v-else class="text-xs leading-5 text-ui-danger-ink">{{ preview.error }}</p>
              <p v-if="preview.missing?.length" role="alert" class="text-xs font-semibold leading-5 text-ui-danger-ink">
                Illisible, donc absent de l’aperçu : {{ preview.missing.join(', ') }}. La vidéo sera refusée tant que le plan s’en sert : réimporte ou retire les images ; pour une pose, choisis « Aucun avatar » sur la DA ou régénère-la (payant).
              </p>
              <button type="button" class="min-h-11 text-xs font-semibold text-ui-ink-2 hover:underline" @click="closePreview(scene)">Fermer l’aperçu</button>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- Sur un plan a creer, l interrupteur vit dans les reglages de la page ; ici, seulement pour une video deja faite. -->
    <UiSwitch
      v-if="mode === 'edit' && OPENING_TEMPLATES.includes(template)"
      :model-value="plan.opening !== false"
      label="Ouverture en grande phrase"
      @update:model-value="plan.opening = $event"
    />

    <footer v-if="mode === 'edit'" class="flex lg:sticky lg:bottom-0 lg:z-10 flex-wrap items-center gap-3 border-t border-ui-line-soft bg-ui-surface py-3">
      <UiButton variant="primary" :loading="generating" :disabled="totalWords === 0" @click="emit('generate')">
        {{ generating ? 'Montage en cours…' : 'Créer la version retouchée' }}
      </UiButton>
      <UiButton variant="ghost" size="sm" :disabled="generating" @click="emit('discard')">Annuler mes changements</UiButton>
      <p class="basis-full text-xs text-ui-ink-muted">{{ lockSpoken ? summaryLine : `${summaryLine}. Si le texte ne change pas, la même voix est réutilisée.` }}</p>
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
  // Video deja faite : l apercu reprend la DA figee dans sa version.
  contentId: { type: String, default: '' },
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
  // Rappel affiche sous la barre d actions (idee, DA, duree).
  context: { type: String, default: '' },
})
const emit = defineEmits(['update:modelValue', 'revise', 'generate', 'discard', 'imported', 'settings', 'idea', 'advice'])
const { pushToast } = useUiFeedback()

const plan = computed(() => props.modelValue)
const instruction = ref('')
const uid = useId()

// Une scene a la fois dans l editeur ; la liste sert a naviguer.
const selected = ref(0)
const index = computed(() => Math.max(0, Math.min(selected.value, plan.value.scenes.length - 1)))
const scene = computed(() => plan.value.scenes[index.value])

// Cle stable par scene (meme objet), pour ne pas melanger l etat de l editeur apres un deplacement.
const sceneKeys = new WeakMap()
let lastSceneKey = 0
function sceneKey(row) {
  const raw = toRaw(row)
  if (!sceneKeys.has(raw)) sceneKeys.set(raw, ++lastSceneKey)
  return sceneKeys.get(raw)
}

function select(position) {
  selected.value = position
  // Sur petit ecran l editeur est sous la liste : on y descend.
  if (import.meta.client && window.innerWidth < (props.mode === 'edit' ? 1280 : 1024)) {
    nextTick(() => document.getElementById(`plan-editor-${uid}`)?.scrollIntoView({ block: 'start' }))
  }
}

function menuFor(position) {
  const full = plan.value.scenes.length >= MAX_PLAN_SCENES
  return [
    { key: 'add', label: 'Ajouter une scène après', disabled: full, hint: full ? `max. ${MAX_PLAN_SCENES}` : '' },
    { key: 'up', label: 'Monter ↑', disabled: position === 0 },
    { key: 'down', label: 'Descendre ↓', disabled: position === plan.value.scenes.length - 1 },
    { key: 'sep', separator: true },
    { key: 'delete', label: 'Supprimer', danger: true, disabled: plan.value.scenes.length <= 2 },
  ]
}
function onMenu(item, position) {
  if (item.key === 'add') addAfter(position)
  else if (item.key === 'up') move(position, -1)
  else if (item.key === 'down') move(position, 1)
  else if (item.key === 'delete') remove(position)
}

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
const totalWords = computed(() => plan.value.scenes.reduce((sum, row) => sum + wordsOf(row.say), 0))
const summaryLine = computed(() => `${plan.value.scenes.length} scènes · ~${totalWords.value} mots · ~${Math.round(totalWords.value / WORDS_PER_SECOND)} s de voix`)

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

// Apercu d une scene : une image fixe rendue par le serveur (gratuit : ni Claude, ni voix). Rattache a la scene elle-meme (pas a son numero) :
// apres un deplacement ou une revision par Claude, il ne s affiche jamais sous une autre scene.
const previews = ref({})
const preview = computed(() => (scene.value ? previews.value[sceneKey(scene.value)] : undefined))
async function showPreview(target) {
  const key = sceneKey(target)
  const opening = plan.value.scenes.indexOf(target) === 0
  previews.value = { ...previews.value, [key]: { loading: true } }
  try {
    const result = await $fetch('/api/faceless/scene-preview', {
      method: 'POST',
      body: { scene: JSON.parse(JSON.stringify(target)), contentId: props.contentId || undefined, opening, noOpening: plan.value.opening === false || undefined, profileId: props.profileId || undefined, styleSlot: props.styleSlot > 0 ? props.styleSlot : undefined },
    })
    previews.value = { ...previews.value, [key]: { image: result.image, missing: result.missing } }
  } catch (error) {
    previews.value = { ...previews.value, [key]: { error: error?.data?.statusMessage || error?.statusMessage || 'Aperçu impossible.' } }
  }
}
function closePreview(target) {
  const { [sceneKey(target)]: removed, ...rest } = previews.value
  previews.value = rest
}

watch(() => plan.value.scenes[0], () => { previews.value = {} })

function move(position, delta) {
  const scenes = plan.value.scenes
  const target = position + delta
  if (target < 0 || target >= scenes.length) return
  const current = scene.value
  ;[scenes[position], scenes[target]] = [scenes[target], scenes[position]]
  selected.value = scenes.indexOf(current)
}
function addAfter(position) {
  plan.value.scenes.splice(position + 1, 0, blankScene())
  select(position + 1)
}
// Suppression annulable : le texte ecrit a la main ne se perd pas sur un clic.
function remove(position) {
  if (plan.value.scenes.length <= 2) return
  const owner = plan.value
  const current = scene.value
  const [removed] = owner.scenes.splice(position, 1)
  const kept = owner.scenes.indexOf(current)
  selected.value = kept >= 0 ? kept : Math.min(position, owner.scenes.length - 1)
  pushToast({
    title: 'Scène supprimée',
    message: `La scène ${position + 1} a été retirée du plan.`,
    duration: 8000,
    actionLabel: 'Annuler',
    actionCallback: () => {
      // Le plan a pu etre abandonne ou revise entre-temps : on ne restaure que dans le meme.
      if (toRaw(plan.value) !== toRaw(owner) || owner.scenes.length >= MAX_PLAN_SCENES) return
      owner.scenes.splice(Math.min(position, owner.scenes.length), 0, removed)
      selected.value = Math.min(position, owner.scenes.length - 1)
        },
  })
}

// Insere la balise a l endroit du curseur de la scene en cours d edition.
function insertTag(tag) {
  const target = scene.value
  const el = import.meta.client ? document.getElementById(`plan-say-${index.value}`) : null
  const text = String(target.say || '')
  const position = typeof el?.selectionStart === 'number' ? el.selectionStart : text.length
  const insertion = `[${tag}] `
  target.say = `${text.slice(0, position)}${insertion}${text.slice(position)}`
  nextTick(() => {
    if (!el) return
    el.focus()
    el.setSelectionRange(position + insertion.length, position + insertion.length)
  })
}
</script>
