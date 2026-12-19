<template>
  <div class="space-y-6 font-ui">
    <header class="space-y-3">
      <h1 class="text-2xl font-semibold tracking-[-0.01em] text-ui-ink">Studio</h1>
      <StudioFormatBar v-if="format" />
    </header>

    <div class="grid gap-5" :class="videoLayout ? 'lg:grid-cols-[minmax(0,2fr)_minmax(300px,1fr)]' : 'xl:grid-cols-[minmax(0,1.3fr)_minmax(320px,0.9fr)]'">
      <section class="rounded-ui-card border border-ui-line bg-ui-surface p-5">
        <div
          v-if="isEditingMode"
          class="rounded-ui-card border border-ui-line-input bg-ui-accent-soft p-3"
        >
          <div class="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p class="text-[13px] font-semibold text-ui-accent-ink">Mode modification</p>
              <p class="mt-1 text-sm font-semibold text-ui-ink">Tu modifies une génération existante.</p>
              <UiButton variant="secondary" size="sm" class="mt-2" @click="exitEditMode">
                Quitter la modification
              </UiButton>
            </div>
            <div class="h-16 w-16 overflow-hidden rounded-ui-ctl border border-ui-line-input bg-ui-surface">
              <video
                v-if="editContentPreviewUrl && mode === 'video'"
                :src="editContentPreviewUrl"
                class="h-full w-full object-cover"
                muted
                playsinline
                preload="metadata"
              />
              <img
                v-else-if="editContentPreviewUrl"
                :src="editContentPreviewUrl"
                alt="Miniature du contenu en modification"
                class="h-full w-full object-cover"
              />
              <div v-else class="flex h-full w-full items-center justify-center text-[10px] font-semibold text-ui-ink-muted">
                Aperçu
              </div>
            </div>
          </div>

          <StudioEditSlideStrip
            :slides="carousel.slides.value"
            :current-id="editingContentId"
            :disabled="loading"
            :adding="carousel.addingSlide.value"
            :can-add="carousel.canAdd.value"
            :can-remove="carousel.canRemove.value"
            :regenerable-count="carousel.regenerableCount.value"
            @select="carousel.switchTo"
            @add="carousel.startAdd"
            @cancel-add="carousel.cancelAdd"
            @remove="carousel.removeCurrent"
            @regenerate-all="carousel.regenerateAll"
          />

          <div v-if="mode === 'video'" class="mt-3 border-t border-ui-line-soft pt-3">
            <label class="text-[13px] font-semibold text-ui-accent-ink">
              Modèle vidéo
            </label>
            <select
              v-model="selectedVideoModel"
              class="mt-1.5 w-full rounded-ui-ctl border border-ui-line-input bg-ui-surface px-3 py-2 text-sm text-ui-ink outline-none focus-visible:border-ui-accent focus-visible:ring-[3px] focus-visible:ring-ui-accent/20"
            >
              <option value="auto">Automatique (selon le prompt)</option>
              <option v-if="veoEnabled" value="veo">Veo</option>
              <option value="kling">Kling</option>
              <option v-if="seedanceEnabled" value="seedance">Seedance</option>
            </select>
            <p class="mt-1.5 text-xs text-ui-ink-2">
              Chaque régénération est conservée : compare les modèles en ouvrant le contenu dans Mes créations.
            </p>
          </div>
        </div>

        <template v-if="!videoLayout">
        <UiSegmented v-if="!isEditingMode" v-model="entryMode" class="mt-4" label="Mode de création" :options="ENTRY_MODE_OPTIONS" />

        <template v-if="entryMode === 'free' || isEditingMode">
          <UiSegmented v-if="!format" v-model="mode" class="mt-4" label="Type de contenu" :options="MEDIA_MODE_OPTIONS" />

          <section
            v-if="mode === 'image' && !editingContentId"
            class="mt-4 rounded-ui-card border border-ui-line bg-ui-subtle p-3"
          >
            <p class="text-[13px] font-semibold text-ui-ink">Type de génération</p>
            <UiSegmented v-model="imageGenerationKind" class="mt-2" label="Type de génération" :options="IMAGE_KIND_OPTIONS" />
            <p class="mt-2 text-xs text-ui-ink-2">Le mode carrousel crée plusieurs images d'un coup (2 à 10 slides).</p>
          </section>

          <template v-if="mode === 'image' && imageGenerationKind === 'carousel' && !editingContentId">
            <div class="mt-4 rounded-ui-card border border-ui-line bg-ui-subtle p-3">
              <label class="text-[13px] font-semibold text-ui-ink">Exprime ton besoin (optionnel)</label>
              <UiTextarea
                v-model="carouselIdea"
                :rows="2"
                placeholder="Ex : les étapes de ma routine du matin, ambiance cosy"
                class="mt-1.5"
              />
              <UiButton
                variant="secondary"
                size="sm"
                class="mt-2"
                :loading="carouselAssistLoading"
                :disabled="!carouselIdea.trim()"
                @click="openIdeaReview('carousel')"
              >
                {{ carouselAssistLoading ? 'Génération des slides...' : 'Générer les slides avec Claude' }}
              </UiButton>
              <p v-if="carouselAssistError" class="mt-1.5 text-xs text-ui-danger">{{ carouselAssistError }}</p>
            </div>

            <div class="mt-4 space-y-3">
              <div class="flex items-center justify-between gap-3">
                <label class="text-sm font-bold text-ui-ink">Prompts du carrousel</label>
                <span class="text-xs font-semibold text-ui-ink-muted">{{ carouselPrompts.length }}/{{ CAROUSEL_MAX_PROMPTS }} slides</span>
              </div>

              <div
                v-for="(item, index) in carouselPrompts"
                :key="item.id"
                class="rounded-ui-card border border-ui-line bg-ui-subtle p-3"
              >
                <div class="mb-2 flex items-center justify-between gap-2">
                  <p class="text-xs font-semibold text-ui-ink-muted">Slide {{ index + 1 }}</p>
                  <UiButton
                    v-if="carouselPrompts.length > CAROUSEL_MIN_PROMPTS"
                    variant="ghost"
                    size="sm"
                    @click="removeCarouselPrompt(item.id)"
                  >
                    Supprimer
                  </UiButton>
                </div>
                <UiTextarea
                  v-model="item.prompt"
                  :rows="5"
                  placeholder="Décris cette slide..."
                />
              </div>

              <UiButton
                variant="secondary"
                size="sm"
                :disabled="carouselPrompts.length >= CAROUSEL_MAX_PROMPTS"
                @click="addCarouselPrompt"
              >
                + Ajouter un prompt
              </UiButton>
            </div>
          </template>

          <template v-else>
            <div v-if="!editingContentId" class="mt-4 rounded-ui-card border border-ui-line bg-ui-subtle p-3">
              <label class="text-[13px] font-semibold text-ui-ink">Exprime ton besoin (optionnel)</label>
              <UiTextarea
                v-model="freePromptIdea"
                :rows="2"
                placeholder="Ex : une photo de moi en train de savourer un café le matin, ambiance cosy"
                class="mt-1.5"
              />
              <StudioAttachmentField v-model="freePromptAttachments" class="mt-3" :disabled="freePromptAssistLoading" />
              <UiButton
                variant="secondary"
                size="sm"
                class="mt-2"
                :loading="freePromptAssistLoading"
                :disabled="!freePromptIdea.trim()"
                @click="openIdeaReview('free')"
              >
                {{ freePromptAssistLoading ? 'Écriture du prompt...' : 'Écrire le prompt avec Claude' }}
              </UiButton>
              <p v-if="freePromptAssistError" class="mt-1.5 text-xs text-ui-danger">{{ freePromptAssistError }}</p>
            </div>

            <label for="studio-prompt" class="mt-4 block text-sm font-bold text-ui-ink">Décris ce que tu veux créer</label>
            <UiTextarea
              id="studio-prompt"
              v-model="prompt"
              :rows="10"
              class="mt-3"
              placeholder="Colle ton prompt ici ou décris ta scène..."
            />
          </template>

          <StudioLibraryAssetPicker
            v-if="mode === 'image' && imageGenerationKind === 'single' && !editingContentId"
            v-model="libraryAssetIds"
            class="mt-4"
            :max-slots="librarySlots"
            insertable
            @insert-code="appendAssetCodeToPrompt"
          />

          <section class="mt-4 overflow-hidden rounded-ui-card border border-ui-line bg-ui-surface">
            <button
              type="button"
              class="flex w-full items-center gap-3 px-4 py-3.5 text-left transition-colors duration-150 hover:bg-ui-subtle"
              @click="ambassadorPanelOpen = !ambassadorPanelOpen"
            >
              <span class="flex h-8 w-8 shrink-0 items-center justify-center rounded-ui-ctl bg-ui-subtle text-base">👤</span>
              <div class="min-w-0 flex-1">
                <p class="text-sm font-bold text-ui-ink">Ambassadrice</p>
                <p class="truncate text-xs text-ui-ink-muted">{{ ambassadorSummary }}</p>
              </div>
              <Icon
                name="lucide:chevron-down"
                class="h-4 w-4 shrink-0 text-ui-ink-muted transition-transform duration-200"
                :class="ambassadorPanelOpen ? 'rotate-180' : ''"
              />
            </button>

            <transition
              enter-active-class="transition-[opacity,transform] duration-200 ease-out"
              enter-from-class="opacity-0 -translate-y-1"
              enter-to-class="opacity-100 translate-y-0"
              leave-active-class="transition-[opacity,transform] duration-150 ease-in"
              leave-from-class="opacity-100 translate-y-0"
              leave-to-class="opacity-0 -translate-y-1"
            >
              <div v-if="ambassadorPanelOpen" class="border-t border-ui-line-soft px-4 pb-4 pt-3.5">
                <div
                  v-if="isContentCreator && showStudioHint"
                  class="mb-4 flex items-start gap-2.5 rounded-ui-ctl border border-ui-line-input bg-ui-accent-soft px-3 py-2.5"
                >
                  <span class="mt-px shrink-0 text-[13px]">💡</span>
                  <p class="flex-1 text-xs leading-relaxed text-ui-ink-2">L'ambassadrice est facultative — génère sans elle pour un visuel sans visage.</p>
                  <button
                    type="button"
                    class="mt-px shrink-0 opacity-50 transition-opacity hover:opacity-100"
                    @click.stop="dismissStudioHint"
                  >
                    <Icon name="lucide:x" class="h-3.5 w-3.5 text-ui-ink-2" />
                  </button>
                </div>

                <div class="grid grid-cols-2 gap-2">
                  <label
                    class="flex cursor-pointer items-center gap-2.5 rounded-ui-ctl border p-3 text-sm font-medium transition-all duration-150"
                    :class="generationMode === 'with-ambassador'
                      ? 'border-ui-accent bg-ui-accent-soft text-ui-ink'
                      : 'border-ui-line bg-ui-subtle text-ui-ink-muted hover:border-ui-accent/40 hover:bg-ui-surface'"
                  >
                    <input
                      v-model="generationMode"
                      type="radio"
                      value="with-ambassador"
                      class="accent-ui-accent"
                      :disabled="!hasAmbassadorProfiles"
                    />
                    Avec ambassadrice
                  </label>
                  <label
                    class="flex cursor-pointer items-center gap-2.5 rounded-ui-ctl border p-3 text-sm font-medium transition-all duration-150"
                    :class="generationMode === 'without-ambassador'
                      ? 'border-ui-accent bg-ui-accent-soft text-ui-ink'
                      : 'border-ui-line bg-ui-subtle text-ui-ink-muted hover:border-ui-accent/40 hover:bg-ui-surface'"
                  >
                    <input
                      v-model="generationMode"
                      type="radio"
                      value="without-ambassador"
                      class="accent-ui-accent"
                    />
                    Sans ambassadrice
                  </label>
                </div>

                <div v-if="generationMode === 'with-ambassador' && hasAmbassadorProfiles" class="mt-3">
                  <label class="text-[13px] font-semibold text-ui-ink">Ambassadrice sélectionnée</label>
                  <select
                    v-model="selectedAmbassadorId"
                    class="mt-1.5 w-full rounded-ui-ctl border border-ui-line bg-ui-surface px-3 py-2.5 text-sm text-ui-ink outline-none focus-visible:border-ui-accent focus-visible:ring-[3px] focus-visible:ring-ui-accent/20"
                  >
                    <option value="">Choisir une ambassadrice...</option>
                    <template v-for="group in ambassadorGroups" :key="group.key">
                      <optgroup v-if="group.label" :label="group.label">
                        <option v-for="ambassador in group.items" :key="ambassador.id" :value="ambassador.id">
                          {{ ambassador.name }}
                        </option>
                      </optgroup>
                      <template v-else>
                        <option v-for="ambassador in group.items" :key="ambassador.id" :value="ambassador.id">
                          {{ ambassador.name }}
                        </option>
                      </template>
                    </template>
                  </select>
                </div>

                <div v-if="!hasAmbassadorProfiles" class="mt-3 flex items-center justify-between gap-3 rounded-ui-ctl border border-dashed border-ui-line-input bg-ui-subtle px-3 py-2.5">
                  <p class="text-xs text-ui-ink-2">Aucune ambassadrice configurée.</p>
                  <NuxtLink
                    to="/profiles/new"
                    class="inline-flex items-center gap-1.5 rounded-ui-tag bg-ui-accent-soft px-2.5 py-1.5 text-xs font-bold text-ui-accent-ink transition-colors hover:bg-ui-subtle"
                  >
                    <Icon name="lucide:plus" class="h-3 w-3" />
                    Créer
                  </NuxtLink>
                </div>
              </div>
            </transition>
          </section>
        </template>

        <template v-else>
          <div class="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <button
              v-for="widget in visibleWidgets"
              :key="widget.id"
              type="button"
              class="rounded-ui-card border p-3 text-left transition-colors"
              :class="selectedWidgetId === widget.id
                ? 'border-ui-accent bg-ui-accent-soft'
                : 'border-ui-line bg-ui-surface hover:border-ui-accent/40'"
              @click="selectWidget(widget.id)"
            >
              <span class="text-xl">🧩</span>
              <p class="mt-2 text-sm font-bold text-ui-ink">{{ widget.nom }}</p>
              <p class="mt-1 text-xs text-ui-ink-muted">{{ widget.typeGeneration.join(' / ') }}</p>
            </button>
          </div>
          <p v-if="widgetsLoadError" class="mt-3 text-xs text-ui-danger">{{ widgetsLoadError }}</p>

          <div v-if="selectedWidget && patternsForSelectedWidget.length" class="mt-4">
            <label class="text-[13px] font-semibold text-ui-ink">Recette (optionnel)</label>
            <select
              :value="selectedPatternId"
              class="mt-1.5 w-full rounded-ui-ctl border border-ui-line bg-ui-surface px-3 py-2.5 text-sm text-ui-ink outline-none focus-visible:border-ui-accent focus-visible:ring-[3px] focus-visible:ring-ui-accent/20"
              @change="selectPattern($event.target.value)"
            >
              <option value="">Template par défaut</option>
              <optgroup v-for="group in patternGroups" :key="group.label" :label="group.label">
                <option v-for="pattern in group.patterns" :key="pattern.id" :value="pattern.id">
                  {{ pattern.nom }}
                </option>
              </optgroup>
            </select>
          </div>

          <div v-if="selectedWidget" class="mt-5 space-y-4 rounded-ui-card border border-ui-line bg-ui-subtle p-4">
            <UiSegmented v-if="selectedWidget.typeGeneration.length > 1 && !format" v-model="widgetGenerationType" label="Type de contenu" :options="WIDGET_TYPE_OPTIONS" />

            <div v-if="widgetGenerationType === 'VIDEO'">
              <label class="text-[13px] font-semibold text-ui-ink">Modèle vidéo</label>
              <select
                v-model="widgetVideoModel"
                class="mt-1.5 w-full rounded-ui-ctl border border-ui-line bg-ui-surface px-3 py-2.5 text-sm text-ui-ink outline-none focus-visible:border-ui-accent focus-visible:ring-[3px] focus-visible:ring-ui-accent/20"
              >
                <option value="auto">Automatique (selon le prompt)</option>
                <option v-if="veoEnabled" value="veo">Veo</option>
                <option value="kling">Kling</option>
                <option v-if="seedanceEnabled" value="seedance">Seedance</option>
                <!-- Omni Flash : reserve a ce widget, jamais choisi par "Automatique"
                     (selectVideoModel ne le connait pas) et non eprouve sur les 3
                     autres widgets -- ne pas l exposer ailleurs sans l avoir teste. -->
                <option v-if="selectedWidget.id === 'SCENARIO_BLOG'" value="omniflash">Omni Flash</option>
              </select>
            </div>

            <template v-if="selectedWidget.id === 'SCENARIO_BLOG'">
              <div>
                <label class="text-[13px] font-semibold text-ui-ink">1. Profil (pour le classement du contenu)</label>
                <select
                  v-model="widgetProfileId"
                  class="mt-1.5 w-full rounded-ui-ctl border border-ui-line bg-ui-surface px-3 py-2.5 text-sm text-ui-ink outline-none focus-visible:border-ui-accent focus-visible:ring-[3px] focus-visible:ring-ui-accent/20"
                >
                  <option value="">Aucun profil particulier (personnage fictif, contenu générique)</option>
                  <optgroup v-if="groupedProfiles.PERSONA.length" label="Personas / Ambassadrices">
                    <option v-for="item in groupedProfiles.PERSONA" :key="item.id" :value="item.id">{{ item.name }}</option>
                  </optgroup>
                  <optgroup v-if="groupedProfiles.BRAND.length" label="Marques">
                    <option v-for="item in groupedProfiles.BRAND" :key="item.id" :value="item.id">{{ item.name }}</option>
                  </optgroup>
                  <optgroup v-if="groupedProfiles.ACTIVITY.length" label="Autres">
                    <option v-for="item in groupedProfiles.ACTIVITY" :key="item.id" :value="item.id">{{ item.name }}</option>
                  </optgroup>
                </select>
                <p class="mt-1.5 text-xs text-ui-ink-2">Optionnel : sert seulement à retrouver le contenu dans Mes créations. Sans choix, il sera classé sous un profil générique "Contenus sans persona".</p>
              </div>

              <div v-if="artDirectionsList.length">
                <label class="text-[13px] font-semibold text-ui-ink">Direction artistique (optionnel)</label>
                <select
                  v-model="selectedArtDirectionId"
                  class="mt-1.5 w-full rounded-ui-ctl border border-ui-line bg-ui-surface px-3 py-2.5 text-sm text-ui-ink outline-none focus-visible:border-ui-accent focus-visible:ring-[3px] focus-visible:ring-ui-accent/20"
                >
                  <option value="">Aucune : je décris tout dans la scène</option>
                  <option v-for="item in artDirectionsList" :key="item.id" :value="item.id">{{ item.label }}</option>
                </select>
                <p v-if="selectedArtDirection" class="mt-1.5 text-xs text-ui-ink-2">{{ selectedArtDirection.description }} Ajoutée en tête de la scène au moment de générer.</p>

                <div v-if="selectedArtDirection?.parameters" class="mt-3 rounded-ui-ctl border border-ui-line bg-ui-subtle p-3">
                  <p class="text-xs font-semibold text-ui-ink">Réglages actuels</p>
                  <p class="mt-1 text-xs leading-relaxed text-ui-ink-2">{{ artDirectionSummary }}</p>

                  <div class="mt-3">
                    <label for="da-change-request" class="text-xs font-semibold text-ui-ink">Changer quelque chose ? (facultatif)</label>
                    <div class="mt-1 flex flex-wrap items-center gap-2">
                      <input
                        id="da-change-request"
                        v-model="artChangeRequest"
                        type="text"
                        maxlength="400"
                        placeholder="Ex. lumière plus sombre, il regarde la caméra"
                        class="min-w-0 flex-1 rounded-ui-ctl border border-ui-line bg-ui-surface px-2.5 py-2 text-sm text-ui-ink outline-none focus-visible:border-ui-accent focus-visible:ring-[3px] focus-visible:ring-ui-accent/20"
                        @keydown.enter.prevent="applyArtChangeRequest"
                      />
                      <UiButton variant="secondary" size="sm" :loading="artChangeLoading" :disabled="!artChangeRequest.trim()" @click="applyArtChangeRequest">
                        {{ artChangeLoading ? 'Réglage…' : 'Appliquer' }}
                      </UiButton>
                    </div>
                    <p v-if="artChangeMessage" class="mt-1.5 text-xs text-ui-ink-2" aria-live="polite">{{ artChangeMessage }}</p>
                    <p v-if="artChangeError" class="mt-1.5 text-xs text-ui-danger">{{ artChangeError }}</p>
                  </div>

                  <UiDisclosure title="Régler à la main" class="mt-2">
                    <div class="grid gap-3 sm:grid-cols-2">
                      <div v-for="parameter in selectedArtDirection.parameters" :key="parameter.key">
                        <label :for="`da-param-${parameter.key}`" class="text-xs font-semibold text-ui-ink">{{ parameter.label }}</label>
                        <select
                          :id="`da-param-${parameter.key}`"
                          v-model="artDirectionParams[parameter.key]"
                          class="mt-1 w-full rounded-ui-ctl border border-ui-line bg-ui-surface px-2.5 py-2 text-sm text-ui-ink outline-none focus-visible:border-ui-accent focus-visible:ring-[3px] focus-visible:ring-ui-accent/20"
                        >
                          <option v-for="option in parameter.options" :key="option.id" :value="option.id">{{ option.label }}</option>
                        </select>
                      </div>
                    </div>
                  </UiDisclosure>
                </div>
              </div>

              <div>
                <label class="inline-flex items-center gap-2 text-sm font-semibold text-ui-ink">
                  <input v-model="scenarioLockIdentity" type="checkbox" class="accent-ui-accent" />
                  Verrouiller l'identité de ce persona
                </label>
                <div
                  class="mt-2 rounded-ui-ctl border p-3 text-xs"
                  :class="scenarioLockIdentity ? 'border-ui-accent/50 bg-ui-accent-soft text-ui-ink-2' : 'border-ui-line bg-ui-subtle text-ui-ink-2'"
                >
                  <p v-if="scenarioLockIdentity && widgetVideoModel === 'omniflash'">
                    🔒 Le visage de <strong>{{ selectedProfileName || 'ce profil' }}</strong> sera utilisé : génération en 2 étapes (~2$ au lieu de ~1$), avec un risque connu de dérive d'identité et de désynchronisation labiale en début/fin de vidéo.
                    <span v-if="widgetProfileId && !selectedProfileHasFaceRef" class="mt-1.5 block font-bold text-ui-danger">⚠️ Ce profil n'a pas de fiche de référence : le verrouillage échouera à la génération.</span>
                  </p>
                  <p v-else-if="scenarioLockIdentity">
                    🔒 Le visage de <strong>{{ selectedProfileName || 'ce profil' }}</strong> sera utilisé, via {{ widgetVideoModelLabel }}.
                    <span v-if="widgetProfileId && !selectedProfileHasFaceRef" class="mt-1.5 block font-bold text-ui-danger">⚠️ Ce profil n'a pas de fiche de référence : le verrouillage échouera à la génération.</span>
                  </p>
                  <p v-else-if="widgetVideoModel === 'omniflash'">
                    🎲 Le modèle invente librement qui apparaît à l'écran — rendu plus fiable, une seule génération (~1$).
                  </p>
                  <p v-else>
                    🎲 Le modèle invente librement qui apparaît à l'écran, via {{ widgetVideoModelLabel }}.
                  </p>
                </div>
              </div>

              <div v-if="widgetVideoModel === 'omniflash'">
                <label class="text-[13px] font-semibold text-ui-ink">Plans de coupe (B-roll)</label>
                <select
                  v-model.number="scenarioBrollCount"
                  class="mt-1.5 w-full rounded-ui-ctl border border-ui-line bg-ui-surface px-3 py-2.5 text-sm text-ui-ink outline-none focus-visible:border-ui-accent focus-visible:ring-[3px] focus-visible:ring-ui-accent/20"
                >
                  <option :value="0">Aucun (par défaut)</option>
                  <option :value="1">1 plan de coupe</option>
                  <option :value="2">2 plans de coupe</option>
                  <option :value="3">3 plans de coupe</option>
                </select>
                <p class="mt-1.5 text-xs text-ui-ink-2">
                  Des images qui illustrent ce qui est dit, posées par-dessus la vidéo pendant environ 2 secondes. La voix continue, le son d'origine n'est pas touché.
                  Chaque plan génère une image (payant, quelques dizaines de centimes).
                </p>
              </div>
            </template>

            <template v-else>
              <div v-if="selectedWidget.requiresPersona">
                <label class="text-[13px] font-semibold text-ui-ink">1. Persona</label>
                <select
                  v-model="widgetProfileId"
                  class="mt-1.5 w-full rounded-ui-ctl border border-ui-line bg-ui-surface px-3 py-2.5 text-sm text-ui-ink outline-none focus-visible:border-ui-accent focus-visible:ring-[3px] focus-visible:ring-ui-accent/20"
                >
                  <option value="">Choisir une persona...</option>
                  <option v-for="item in ambassadorProfiles" :key="item.id" :value="item.id">{{ item.name }}</option>
                </select>
                <p v-if="!ambassadorProfiles.length" class="mt-1.5 text-xs text-ui-ink-2">Aucune persona avec face ref disponible.</p>
              </div>
              <div v-else>
                <label class="text-[13px] font-semibold text-ui-ink">1. Profil (pour le classement du contenu)</label>
                <select
                  v-model="widgetProfileId"
                  class="mt-1.5 w-full rounded-ui-ctl border border-ui-line bg-ui-surface px-3 py-2.5 text-sm text-ui-ink outline-none focus-visible:border-ui-accent focus-visible:ring-[3px] focus-visible:ring-ui-accent/20"
                >
                  <option value="">Aucun profil particulier (contenu générique)</option>
                  <optgroup v-if="groupedProfiles.PERSONA.length" label="Personas / Ambassadrices">
                    <option v-for="item in groupedProfiles.PERSONA" :key="item.id" :value="item.id">{{ item.name }}</option>
                  </optgroup>
                  <optgroup v-if="groupedProfiles.BRAND.length" label="Marques">
                    <option v-for="item in groupedProfiles.BRAND" :key="item.id" :value="item.id">{{ item.name }}</option>
                  </optgroup>
                  <optgroup v-if="groupedProfiles.ACTIVITY.length" label="Autres">
                    <option v-for="item in groupedProfiles.ACTIVITY" :key="item.id" :value="item.id">{{ item.name }}</option>
                  </optgroup>
                </select>
                <p class="mt-1.5 text-xs text-ui-ink-2">Optionnel : sert seulement à retrouver le contenu dans Mes créations. Sans choix, il sera classé sous un profil générique "Contenus sans persona".</p>
              </div>
            </template>

            <StudioLibraryAssetPicker
              v-if="widgetHasLibraryAssets"
              v-model="libraryAssetIds"
              :max-slots="librarySlots"
              insertable
              insert-label="Ajouter à la scène :"
              @insert-code="appendAssetCodeToWidgetScene"
            />

            <div v-if="widgetInputVariables.length">
              <label class="text-[13px] font-semibold text-ui-ink">2. Exprime ton besoin</label>
              <UiTextarea
                v-model="widgetIdea"
                :rows="2"
                placeholder="Ex : une vidéo qui montre le produit en usage, ambiance naturelle"
                class="mt-1.5"
              />
              <UiButton
                variant="secondary"
                size="sm"
                class="mt-2"
                :loading="widgetFieldsAssistLoading"
                :disabled="!widgetIdea.trim()"
                @click="generateWidgetFieldsFromIdea"
              >
                {{ widgetFieldsAssistLoading ? 'Remplissage...' : 'Remplir avec Claude' }}
              </UiButton>
              <p v-if="widgetFieldsAssistError" class="mt-1.5 text-xs text-ui-danger">{{ widgetFieldsAssistError }}</p>
            </div>

            <div v-if="widgetInputVariables.some((item) => widgetInputs[item.key])">
              <label class="text-[13px] font-semibold text-ui-ink">3. Vérifie et corrige si besoin</label>
            </div>

            <div v-for="variable in widgetInputVariables" :key="variable.key">
              <label class="mb-1.5 block text-sm font-semibold text-ui-ink">{{ variable.label }}</label>
              <UiTextarea
                v-if="variable.type === 'textarea'"
                v-model="widgetInputs[variable.key]"
                :rows="3"
              />
              <input
                v-else
                v-model="widgetInputs[variable.key]"
                :type="variable.type === 'number' ? 'number' : 'text'"
                class="h-11 w-full rounded-ui-ctl border border-ui-line-input bg-ui-surface px-3 text-sm text-ui-ink outline-none focus-visible:border-ui-accent focus-visible:ring-[3px] focus-visible:ring-ui-accent/20"
              />
            </div>

            <div v-for="asset in widgetUploadAssets" :key="asset.key">
              <label class="mb-1.5 block text-sm font-semibold text-ui-ink">{{ asset.label || 'Image de référence' }}</label>
              <div
                class="flex items-center gap-3 rounded-ui-ctl border border-dashed border-ui-line-input bg-ui-surface p-3"
              >
                <img v-if="widgetAssetUrls[asset.key]" :src="widgetAssetUrls[asset.key]" class="h-14 w-14 rounded-ui-tag object-cover" />
                <div class="flex-1 text-xs text-ui-ink-2">
                  {{ widgetAssetUrls[asset.key] ? 'Image envoyée.' : 'JPG ou PNG.' }}
                </div>
                <label class="cursor-pointer rounded-ui-tag bg-ui-accent-soft px-3 py-1.5 text-xs font-bold text-ui-accent-ink transition-colors hover:bg-ui-subtle">
                  {{ widgetAssetUploading[asset.key] ? 'Envoi...' : 'Choisir' }}
                  <input type="file" accept="image/jpeg,image/png" class="hidden" @change="onWidgetAssetChange(asset.key, $event)" />
                </label>
              </div>
            </div>
          </div>
        </template>
        </template>
        <template v-else>
          <div class="space-y-5">
            <!-- Modèle de départ -->
            <div class="space-y-3">
              <UiField label="Modèle de départ" for-id="video-start-model" :hint="startModelHint">
                <UiSelect id="video-start-model" v-model="startModel" :options="startModelOptions" />
              </UiField>
              <UiField v-if="startModel !== FREE_START && selectedWidget && patternsForSelectedWidget.length" label="Recette (facultatif)" for-id="video-recipe">
                <UiSelect
                  id="video-recipe"
                  :model-value="selectedPatternId"
                  :options="recipeOptions"
                  @update:model-value="selectPattern"
                />
              </UiField>
              <p v-if="widgetsLoadError" class="text-xs text-ui-danger">{{ widgetsLoadError }}</p>
            </div>

            <!-- Ton idée -->
            <section v-if="startModel === FREE_START" class="space-y-3" aria-labelledby="video-idea-title">
              <h3 id="video-idea-title" class="text-[15px] font-semibold text-ui-ink">Ton idée</h3>
              <UiField label="Exprime ton besoin" for-id="studio-idea" :hint="freePromptIdea.trim() ? '' : 'Écris d’abord ton idée.'">
                <UiTextarea
                  id="studio-idea"
                  v-model="freePromptIdea"
                  :rows="2"
                  placeholder="Ex : une scène où elle présente son café du matin, ambiance cosy"
                />
              </UiField>
              <StudioAttachmentField v-model="freePromptAttachments" :disabled="freePromptAssistLoading" />
              <UiButton variant="secondary" size="sm" :loading="freePromptAssistLoading" :disabled="!freePromptIdea.trim()" @click="openIdeaReview('free')">
                {{ freePromptAssistLoading ? 'Remplissage…' : 'Remplir avec Claude' }}
              </UiButton>
              <p v-if="freePromptAssistError" class="text-xs text-ui-danger">{{ freePromptAssistError }}</p>
              <UiField label="Prompt de la scène" for-id="studio-prompt">
                <UiTextarea id="studio-prompt" v-model="prompt" :rows="8" placeholder="Colle ton prompt ici ou décris ta scène…" />
              </UiField>
            </section>

            <template v-else-if="selectedWidget">
              <section v-if="widgetInputVariables.length" class="space-y-3" aria-labelledby="video-idea-title">
                <h3 id="video-idea-title" class="text-[15px] font-semibold text-ui-ink">Ton idée</h3>
                <UiField label="Exprime ton besoin" for-id="studio-widget-idea" :hint="widgetIdea.trim() ? '' : 'Écris d’abord ton idée.'">
                  <UiTextarea
                    id="studio-widget-idea"
                    v-model="widgetIdea"
                    :rows="2"
                    placeholder="Ex : une vidéo qui montre le produit en usage, ambiance naturelle"
                  />
                </UiField>
                <UiButton variant="secondary" size="sm" :loading="widgetFieldsAssistLoading" :disabled="!widgetIdea.trim()" @click="generateWidgetFieldsFromIdea">
                  {{ widgetFieldsAssistLoading ? 'Remplissage…' : 'Remplir avec Claude' }}
                </UiButton>
                <p v-if="widgetFieldsAssistError" class="text-xs text-ui-danger">{{ widgetFieldsAssistError }}</p>
              </section>

              <section v-if="widgetInputVariables.length || widgetUploadAssets.length" class="space-y-3" aria-labelledby="video-fields-title">
                <h3 id="video-fields-title" class="text-[15px] font-semibold text-ui-ink">À vérifier</h3>
                <UiField v-for="variable in widgetInputVariables" :key="variable.key" :label="variable.label" :for-id="`video-var-${variable.key}`">
                  <UiTextarea v-if="variable.type === 'textarea'" :id="`video-var-${variable.key}`" v-model="widgetInputs[variable.key]" :rows="3" />
                  <UiInput v-else :id="`video-var-${variable.key}`" v-model="widgetInputs[variable.key]" :type="variable.type === 'number' ? 'number' : 'text'" />
                </UiField>
                <div v-for="asset in widgetUploadAssets" :key="asset.key">
                  <p class="mb-1.5 text-[13px] font-semibold text-ui-ink">{{ asset.label || 'Image de référence' }}</p>
                  <div class="flex items-center gap-3 rounded-ui-ctl border border-dashed border-ui-line-input bg-ui-surface p-3">
                    <img v-if="widgetAssetUrls[asset.key]" :src="widgetAssetUrls[asset.key]" alt="" class="h-14 w-14 rounded-ui-tag object-cover" />
                    <div class="flex-1 text-xs text-ui-ink-2">{{ widgetAssetUrls[asset.key] ? 'Image envoyée.' : 'JPG ou PNG.' }}</div>
                    <label class="cursor-pointer rounded-ui-tag bg-ui-accent-soft px-3 py-1.5 text-xs font-bold text-ui-accent-ink transition-colors hover:bg-ui-subtle">
                      {{ widgetAssetUploading[asset.key] ? 'Envoi...' : 'Choisir' }}
                      <input type="file" accept="image/jpeg,image/png" class="hidden" @change="onWidgetAssetChange(asset.key, $event)" />
                    </label>
                  </div>
                </div>
              </section>
            </template>

            <!-- Réglages -->
            <div v-if="startModel === FREE_START || selectedWidget" class="rounded-ui-card border border-ui-line bg-ui-subtle px-4 py-1">
              <UiDisclosure title="Réglages">
                <div class="space-y-4 pb-3 pt-2">
                  <template v-if="startModel === FREE_START">
                    <UiField label="Persona à l’écran">
                      <UiSegmented v-model="generationMode" label="Persona à l’écran" :options="[{ value: 'without-ambassador', label: 'Sans persona' }, { value: 'with-ambassador', label: 'Avec persona', disabled: !hasAmbassadorProfiles }]" />
                    </UiField>
                    <UiField v-if="generationMode === 'with-ambassador' && hasAmbassadorProfiles" label="Persona choisie" for-id="video-ambassador">
                      <UiSelect id="video-ambassador" v-model="selectedAmbassadorId" :options="ambassadorOptions" />
                    </UiField>
                    <p v-if="!hasAmbassadorProfiles" class="text-xs text-ui-ink-muted">
                      Aucune persona configurée. <NuxtLink to="/profiles/new" class="font-semibold text-ui-ink-2 underline underline-offset-2">En créer une</NuxtLink>
                    </p>
                  </template>

                  <template v-else-if="selectedWidget">
                    <UiField v-if="widgetGenerationType === 'VIDEO'" label="Modèle vidéo" for-id="video-model">
                      <UiSelect id="video-model" v-model="widgetVideoModel" :options="videoModelOptions" />
                    </UiField>

                    <UiField
                      :label="selectedWidget.requiresPersona ? 'Persona' : 'Classer sous le profil'"
                      for-id="video-profile"
                      :hint="selectedWidget.requiresPersona
                        ? (ambassadorProfiles.length ? '' : 'Aucune persona avec face ref disponible.')
                        : 'Sert seulement à retrouver la vidéo dans Mes créations. Sans choix : profil générique « Contenus sans persona ».'"
                    >
                      <UiSelect id="video-profile" v-model="widgetProfileId" :options="profileOptions" />
                    </UiField>

                    <template v-if="selectedWidget.id === 'SCENARIO_BLOG'">
                      <div v-if="artDirectionsList.length" class="space-y-3">
                        <UiField label="Direction artistique" for-id="video-da" :hint="selectedArtDirection ? `${selectedArtDirection.description} Ajoutée en tête de la scène au moment de générer.` : ''">
                          <UiSelect id="video-da" v-model="selectedArtDirectionId" :options="artDirectionOptions" />
                        </UiField>

                        <div v-if="selectedArtDirection?.parameters" class="rounded-ui-ctl border border-ui-line bg-ui-surface p-3">
                          <p class="text-xs font-semibold text-ui-ink">Réglages actuels</p>
                          <p class="mt-1 text-xs leading-relaxed text-ui-ink-2">{{ artDirectionSummary }}</p>
                          <div class="mt-3">
                            <label for="da-change-request" class="text-xs font-semibold text-ui-ink">Changer quelque chose ? (facultatif)</label>
                            <div class="mt-1 flex flex-wrap items-center gap-2">
                              <UiInput
                                id="da-change-request"
                                v-model="artChangeRequest"
                                class="min-w-0 flex-1"
                                maxlength="400"
                                placeholder="Ex. lumière plus sombre, il regarde la caméra"
                                @keydown.enter.prevent="applyArtChangeRequest"
                              />
                              <UiButton variant="secondary" size="sm" :loading="artChangeLoading" :disabled="!artChangeRequest.trim()" @click="applyArtChangeRequest">
                                {{ artChangeLoading ? 'Réglage…' : 'Appliquer' }}
                              </UiButton>
                            </div>
                            <p v-if="artChangeMessage" class="mt-1.5 text-xs text-ui-ink-2" aria-live="polite">{{ artChangeMessage }}</p>
                            <p v-if="artChangeError" class="mt-1.5 text-xs text-ui-danger">{{ artChangeError }}</p>
                          </div>
                          <UiDisclosure title="Régler à la main" class="mt-2">
                            <div class="grid gap-3 sm:grid-cols-2">
                              <UiField v-for="parameter in selectedArtDirection.parameters" :key="parameter.key" :label="parameter.label" :for-id="`da-param-${parameter.key}`">
                                <UiSelect
                                  :id="`da-param-${parameter.key}`"
                                  v-model="artDirectionParams[parameter.key]"
                                  :options="parameter.options.map((option) => ({ value: option.id, label: option.label }))"
                                />
                              </UiField>
                            </div>
                          </UiDisclosure>
                        </div>
                      </div>

                      <div>
                        <UiSwitch v-model="scenarioLockIdentity" label="Verrouiller l’identité de ce persona" />
                        <p class="mt-1.5 text-xs text-ui-ink-muted">{{ lockIdentityHelp }}</p>
                        <p v-if="scenarioLockIdentity && widgetProfileId && !selectedProfileHasFaceRef" class="mt-1.5 text-xs font-semibold text-ui-danger">
                          Ce profil n’a pas de fiche de référence : le verrouillage échouera à la génération.
                        </p>
                      </div>

                      <UiField
                        v-if="widgetVideoModel === 'omniflash'"
                        label="Plans de coupe"
                        for-id="video-broll"
                        hint="Des images qui illustrent ce qui est dit, posées par-dessus la vidéo pendant environ 2 secondes. La voix continue. Chaque plan génère une image (quelques dizaines de centimes)."
                      >
                        <UiSelect id="video-broll" v-model.number="scenarioBrollCount" :options="brollOptions" />
                      </UiField>
                    </template>
                  </template>
                </div>
              </UiDisclosure>
              <p class="pb-3 text-xs text-ui-ink-muted">{{ settingsSummary }}</p>
            </div>
          </div>
        </template>

        <p v-if="errorMessage" class="mt-4 rounded-lg border border-ui-danger-line bg-ui-danger-soft px-3 py-2 text-sm text-ui-danger-ink">{{ errorMessage }}</p>

        <div v-if="videoLayout" class="sticky bottom-0 -mx-5 -mb-5 mt-5 rounded-b-ui-card border-t border-ui-line-soft bg-ui-surface px-5 py-3">
          <UiButton variant="primary" class="w-full sm:w-auto" :disabled="loading || !canGenerate" @click="requestSubmit">
            {{ loading ? 'Génération en cours...' : `Générer${estimatedCostLabel ? ` · ${estimatedCostLabel}` : ''}` }}
          </UiButton>
          <p v-if="!loading && !canGenerate && missingHint" class="mt-2 font-ui-mono text-xs text-ui-ink-muted" aria-live="polite">{{ missingHint }}</p>
        </div>
        <UiButton v-else variant="primary" class="mt-5" :disabled="loading || !canGenerate" @click="requestSubmit">
          {{ loading ? 'Génération en cours...' : (carousel.addingSlide.value ? 'Ajouter la slide' : (editingContentId ? 'Régénérer' : 'Générer')) }}
        </UiButton>
      </section>

      <aside class="self-start rounded-ui-card border border-ui-line bg-ui-surface p-5" :class="videoLayout ? 'lg:sticky lg:top-4' : ''">
        <h2 class="text-lg font-bold text-ui-ink">Résultat</h2>
        <p v-if="!videoLayout" class="mt-2 text-xs text-ui-ink-2">Le rendu apparaît ici après lancement.</p>

        <!-- Génération vidéo en cours -->
        <div v-if="videoPolling.active" class="mt-4 space-y-3">
          <div class="flex items-center gap-3 rounded-ui-card border border-ui-line bg-ui-subtle px-4 py-3">
            <span class="inline-block h-4 w-4 animate-spin rounded-full border-2 border-ui-accent border-t-transparent" />
            <span class="text-sm font-semibold text-ui-ink">Génération vidéo en cours...</span>
          </div>
          <template v-if="videoLayout">
            <UiProgress label="Génération" :value="40" />
            <UiSkeleton :lines="3" />
          </template>
          <p class="text-xs text-ui-ink-muted">La vidéo est générée par {{ videoProviderLabel }} (~60–90 s). Elle apparaîtra ici automatiquement.</p>
          <NuxtLink
            to="/content"
            class="inline-flex items-center gap-1.5 text-xs font-semibold text-ui-accent hover:underline"
          >
            Suivre dans Mes créations →
          </NuxtLink>
        </div>

        <!-- Génération en cours (soumission initiale, image ou avant le polling vidéo) -->
        <div v-else-if="loading" class="mt-4 flex items-center gap-3 rounded-ui-card border border-ui-line bg-ui-subtle px-4 py-3">
          <span class="inline-block h-4 w-4 animate-spin rounded-full border-2 border-ui-accent border-t-transparent" />
          <span class="text-sm font-semibold text-ui-ink">Génération en cours...</span>
        </div>

        <!-- Résultat vidéo prêt -->
        <div v-else-if="videoResult" class="mt-4 space-y-3">
          <template v-if="videoResult.status === 'PENDING' || videoResult.status === 'VALIDATED' || videoResult.status === 'PUBLISHED'">
            <video
              v-if="videoResult.imageUrl"
              :src="videoResult.imageUrl"
              class="w-full rounded-ui-card border border-ui-line object-cover"
              controls
              playsinline
              muted
            />
            <p class="text-xs text-ui-ink-2">Vidéo générée avec succès.</p>
            <NuxtLink to="/content" class="inline-flex items-center gap-1.5 text-xs font-semibold text-ui-accent hover:underline">
              Voir dans Mes créations →
            </NuxtLink>
          </template>
          <template v-else-if="videoResult.status === 'FAILED'">
            <p class="rounded-lg border border-ui-danger-line bg-ui-danger-soft px-3 py-2 text-sm text-ui-danger-ink">
              {{ videoResult.errorMessage || 'La génération a échoué.' }}
            </p>
          </template>
        </div>

        <!-- Résultat image -->
        <div v-else-if="lastResult && mode === 'image'" class="mt-4 space-y-3 rounded-ui-card border border-ui-line bg-ui-subtle p-4 text-sm text-ui-ink">
          <template v-if="lastResult.mode === 'carousel'">
            <p><strong>Mode :</strong> Carrousel</p>
            <p><strong>Slides générées :</strong> {{ lastResult.generatedCount || 0 }} / {{ lastResult.total || 0 }}</p>
            <p><strong>Status :</strong> {{ lastResult.status || '-' }}</p>
            <p v-if="Array.isArray(lastResult.contentIds) && lastResult.contentIds.length">
              <strong>Content IDs :</strong> {{ lastResult.contentIds.join(', ') }}
            </p>
          </template>
          <template v-else>
            <p><strong>Status :</strong> {{ lastResult.status || '-' }}</p>
            <p><strong>Content ID :</strong> {{ lastResult.contentId || '-' }}</p>
            <p v-if="lastResult.model"><strong>Modèle :</strong> {{ lastResult.model }}</p>
          </template>
        </div>

        <UiEmptyState v-else-if="videoLayout" class="mt-4" title="Ta vidéo apparaîtra ici" :text="emptyResultText" />
        <p v-else class="mt-4 text-sm text-ui-ink-muted">Aucun résultat pour le moment.</p>
      </aside>
    </div>

    <!-- Verification avant l ecriture des prompts par Claude (prompt libre : slides de carrousel ou prompt unique). -->
    <StudioReviewDialog
      :open="ideaReview.open"
      title="Claude a-t-il bien compris ton besoin ?"
      :description="ideaReview.target === 'carousel'
        ? 'Claude va s\'appuyer sur ce texte pour écrire les slides. Relis-le et modifie-le si besoin avant de lancer.'
        : 'Claude va s\'appuyer sur ce texte pour écrire le prompt. Relis-le et modifie-le si besoin avant de lancer.'"
      :confirm-label="ideaReview.target === 'carousel' ? 'C\'est bon, écrire les slides' : 'C\'est bon, écrire le prompt'"
      cancel-label="Annuler"
      :confirm-disabled="!ideaReview.draft.trim()"
      @confirm="confirmIdeaReview"
      @cancel="ideaReview.open = false"
    >
      <label for="idea-review-text" class="text-[13px] font-semibold text-ui-ink">Ton besoin</label>
      <UiTextarea
        id="idea-review-text"
        v-model="ideaReview.draft"
        :rows="6"
        class="mt-1.5"
      />
      <ul class="mt-3 list-disc space-y-1 pl-5 text-xs text-ui-ink-2">
        <li>Les images sont créées <strong>sans texte</strong> par défaut.</li>
        <li>Pour du texte sur une image, demande-le clairement, avec la langue (ex : « titre en français : Ma routine du matin »).</li>
        <li v-if="ideaReview.target === 'carousel'">Pense à préciser le nombre de slides ou le ton si ça compte.</li>
      </ul>
    </StudioReviewDialog>

    <!-- Verification avant la generation des images (prompt libre) : c est ici que les credits sont depenses. -->
    <StudioReviewDialog
      :open="generationReview.open"
      :title="generationReviewTitle"
      description="Relis les prompts : une fois lancée, chaque image est facturée. Tu peux revenir modifier avant."
      confirm-label="Lancer la génération"
      cancel-label="Revenir modifier"
      @confirm="confirmGenerationReview"
      @cancel="generationReview.open = false"
    >
      <p class="rounded-ui-ctl bg-ui-accent-soft px-3 py-2 text-sm font-semibold text-ui-accent-ink">
        {{ generationReviewCount }} image{{ generationReviewCount > 1 ? 's' : '' }} à générer, environ {{ generationReviewCost }} $ (tarif Gemini indicatif).
      </p>
      <ol class="mt-3 space-y-2">
        <li
          v-for="(item, index) in generationReviewItems"
          :key="index"
          class="rounded-ui-ctl border border-ui-line bg-ui-subtle p-3"
        >
          <div class="mb-1 flex items-center justify-between gap-2">
            <span class="text-xs font-semibold text-ui-ink-muted">{{ generationReviewItems.length > 1 ? `Slide ${index + 1}` : 'Prompt' }}</span>
            <span
              v-if="item.textHint"
              class="rounded-full px-2 py-0.5 text-[11px] font-bold"
              :class="item.textHint === 'with' ? 'bg-ui-info-soft text-ui-info-ink' : 'bg-ui-subtle text-ui-ink-muted'"
            >
              {{ item.textHint === 'with' ? 'Texte demandé' : 'Sans texte' }}
            </span>
          </div>
          <p class="whitespace-pre-wrap text-sm text-ui-ink">{{ item.text }}</p>
        </li>
      </ol>
      <p v-if="generationReviewAssets" class="mt-3 text-xs text-ui-ink-2">
        {{ generationReviewAssets }} asset{{ generationReviewAssets > 1 ? 's' : '' }} de la bibliothèque joint{{ generationReviewAssets > 1 ? 's' : '' }} à cette image.
      </p>
    </StudioReviewDialog>
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, reactive, ref, watch } from 'vue'
import { useRoute } from 'vue-router'

const { pushToast } = useUiFeedback()
const { user } = useAuthSession()
const activeInfluencerId = useActiveInfluencer()
const route = useRoute()

// La page qui l'affiche fixe le format ('image' ou 'video') ; sans format, il garde les deux (ancien comportement).
const props = defineProps({
  format: { type: String, default: '' },
  title: { type: String, default: '' },
  description: { type: String, default: '' },
})

// Choix exclusifs affiches avec le composant du kit (UiSegmented).
const ENTRY_MODE_OPTIONS = [
  { value: 'free', label: '✍️ Prompt libre' },
  { value: 'widget', label: '🧩 Modèles prêts à l’emploi' },
]
const MEDIA_MODE_OPTIONS = [
  { value: 'image', label: '🖼️ Image' },
  { value: 'video', label: '🎬 Vidéo' },
]
const WIDGET_TYPE_OPTIONS = [
  { value: 'IMAGE', label: '🖼️ Image' },
  { value: 'VIDEO', label: '🎬 Vidéo' },
]
const IMAGE_KIND_OPTIONS = [
  { value: 'single', label: 'Post unique' },
  { value: 'carousel', label: 'Carrousel' },
]

const prompt = ref('')
const mode = ref(props.format === 'video' ? 'video' : 'image')
const entryMode = ref('free')
const imageGenerationKind = ref('single')
const generationMode = ref('without-ambassador')
const selectedAmbassadorId = ref('')
const loading = ref(false)
const errorMessage = ref('')
const lastResult = ref(null)
const showStudioHint = ref(true)
const ambassadorPanelOpen = ref(true)
const editingContentId = ref('')
const editContentPreviewUrl = ref('')
// Modele impose pour la generation video. "auto" conserve la detection par prompt.
const selectedVideoModel = ref('auto')

// Assistant Claude "Prompt libre" (image/video) : idee -> prompt detaille,
// qui remplit le textarea `prompt` existant (celui-ci reste ensuite editable).
const freePromptIdea = ref('')
const freePromptAssistLoading = ref(false)
const freePromptAssistError = ref('')
// Fichiers de reference joints au besoin (images, PDF, textes) : lus par Claude, jamais stockes.
const freePromptAttachments = ref([])

// Seedance n est propose que si le compte est credite (voir SEEDANCE_ENABLED).
const seedanceEnabled = computed(() => Boolean(useRuntimeConfig().public?.seedanceEnabled))

// Veo disparait le 22 octobre 2026 (Google retire ses modeles preview) : le serveur
// dit s il est encore propose, evalue a chaque requete (voir /api/video/models).
const { data: videoModelsData } = await useFetch('/api/video/models', {
  key: 'studio-video-models',
  default: () => ({ veoEnabled: false }),
})
const veoEnabled = computed(() => Boolean(videoModelsData.value?.veoEnabled))

const VIDEO_PROVIDER_LABELS = { veo: 'Veo', kling: 'Kling', seedance: 'Seedance', omniflash: 'Omni Flash' }

/**
 * Nom du fournisseur reellement retenu. Le libelle etait fige sur "Veo", donc
 * choisir Seedance affichait quand meme Veo dans le toast et le panneau.
 */
const videoProviderLabel = computed(() => {
  const fromResult = String(lastResult.value?.model || '').toLowerCase()
  const matched = Object.keys(VIDEO_PROVIDER_LABELS).find((key) => fromResult.startsWith(key))
  if (matched) return VIDEO_PROVIDER_LABELS[matched]

  return VIDEO_PROVIDER_LABELS[selectedVideoModel.value] || 'Le modèle choisi'
})
const CAROUSEL_MIN_PROMPTS = 2
const CAROUSEL_MAX_PROMPTS = 10
let carouselPromptKey = 0

function createCarouselPrompt(initialValue = '') {
  carouselPromptKey += 1
  return {
    id: `carousel-prompt-${carouselPromptKey}`,
    prompt: initialValue,
  }
}

const carouselPrompts = ref([
  createCarouselPrompt(''),
  createCarouselPrompt(''),
])

// Assistant Claude carrousel : idee -> N slides (Claude decide du nombre,
// borne 2-10), remplace carouselPrompts par le resultat.
const carouselIdea = ref('')
const carouselAssistLoading = ref(false)
const carouselAssistError = ref('')

// Suivi asynchrone d'une video en cours (voir useVideoPolling).
const { videoPolling, videoResult, startVideoPolling, clearVideoPolling } = useVideoPolling({ pushToast })

const { data: influencersData } = await useFetch('/api/profiles', {
  key: 'studio-influencers',
})

const selectedProfile = computed(() => {
  const list = Array.isArray(influencersData.value) ? influencersData.value : []
  if (!list.length) return null

  const active = list.find((item) => item.id === activeInfluencerId.value)
  return active || list[0]
})

const primaryInfluencerId = computed(() => selectedProfile.value?.id || '')
const isContentCreator = computed(() => String(user.value?.accountType || '').toUpperCase() === 'CONTENT_CREATOR')
const {
  ambassadors: ambassadorProfiles,
  hasAmbassadors: hasAmbassadorProfiles,
  groups: ambassadorGroups,
} = useAmbassadorSelection(influencersData, activeInfluencerId)
const activeAmbassadorId = computed(() => {
  const activeId = String(activeInfluencerId.value || '')
  if (!activeId) return ''
  const found = ambassadorProfiles.value.find((item) => item.id === activeId)
  return found?.id || ''
})
const wantsAmbassador = computed(() => generationMode.value === 'with-ambassador' && hasAmbassadorProfiles.value)
const resolvedAmbassadorId = computed(() => {
  if (!wantsAmbassador.value) return ''
  return String(selectedAmbassadorId.value || '').trim()
})

const selectedAmbassadorName = computed(() => {
  if (!selectedAmbassadorId.value) return ''
  const found = ambassadorProfiles.value.find((item) => item.id === selectedAmbassadorId.value)
  return found?.name || ''
})

const ambassadorSummary = computed(() => {
  if (generationMode.value === 'without-ambassador') return 'Génération sans ambassadrice'
  if (selectedAmbassadorName.value) return selectedAmbassadorName.value
  if (!hasAmbassadorProfiles.value) return 'Aucune ambassadrice disponible'
  return 'Sélectionner une ambassadrice'
})

const influencersList = computed(() => (Array.isArray(influencersData.value) ? influencersData.value : []))

// Regroupement par type de profil (PERSONA/BRAND/ACTIVITY, ecrit en base --
// voir Decisions Prises 2026-08-10) pour les selects qui listent tous les
// profils sans filtre prealable, comme celui du widget Video Scenario.
const groupedProfiles = computed(() => {
  const groups = { PERSONA: [], BRAND: [], ACTIVITY: [] }
  for (const item of influencersList.value) {
    const key = groups[item.profileType] ? item.profileType : 'ACTIVITY'
    groups[key].push(item)
  }
  return groups
})

// Distinct de videoProviderLabel (qui reflete selectedVideoModel, le flux
// "Prompt libre") : ici on reflete le modele choisi DANS le widget.
const widgetVideoModelLabel = computed(() => VIDEO_PROVIDER_LABELS[widgetVideoModel.value] || 'le modèle choisi automatiquement')

const selectedProfileForWidget = computed(() => influencersList.value.find((item) => item.id === widgetProfileId.value) || null)
const selectedProfileName = computed(() => selectedProfileForWidget.value?.name || '')
const selectedProfileHasFaceRef = computed(() => Boolean(String(selectedProfileForWidget.value?.faceRefPath || '').trim()))

// Widgets: blocs selectionnables qui pre-remplissent un prompt a partir d'un
// template. La generation reutilise ensuite les memes endpoints que le prompt
// libre (/api/generate/image, /api/generate/video).
const { widgets: widgetsList, patterns: patternsList, artDirections: artDirectionsList, artDirectionWidgetIds, loadError: widgetsLoadError, loadWidgets, resolveWidget } = useWidgets()
const { assistFreePrompt, assistWidgetFields, assistCarouselSlides } = usePromptAssist()
const selectedWidgetId = ref('')
const selectedPatternId = ref('')
const widgetGenerationType = ref('IMAGE')
const widgetVideoModel = ref('auto')
const widgetProfileId = ref('')
const widgetInputs = ref({})
const widgetAssetUrls = ref({})
const widgetAssetUploading = ref({})

// Assets de la bibliotheque joints a une image (Prompt libre en post unique, ou
// widget Portrait Studio) : identifiants seulement, le serveur retrouve les fiches.
const libraryAssetIds = ref([])

// Direction artistique de la scene (Video Scenario) et ses reglages : voir useArtDirectionPicker.
const {
  selectedArtDirectionId, selectedArtDirection, artDirectionParams, artChangeRequest, artChangeLoading, artChangeMessage, artChangeError,
  artDirectionSummary, defaultArtParams, applyArtChangeRequest,
} = useArtDirectionPicker({ artDirections: artDirectionsList })

// Assistant Claude widgets (generique, tous les widgets) : idee libre ->
// valeurs pour tous les champs texte du widget selectionne (deja des
// variables 'input', donc affichees et editables via la boucle generique
// ci-dessous une fois generees).
const widgetIdea = ref('')
const widgetFieldsAssistLoading = ref(false)
const widgetFieldsAssistError = ref('')

// Video Scenario uniquement : verrouillage d identite optionnel (independant
// du profil choisi comme proprietaire du contenu -- voir server/data/widgets.js).
const scenarioLockIdentity = ref(false)

// Video Scenario + Omni Flash : nombre d images B-roll posees par-dessus la
// video (0 = aucune, valeur par defaut : chaque image est payante).
const scenarioBrollCount = ref(0)

loadWidgets()

// Modèles proposés : ceux qui savent produire le format de la page.
const visibleWidgets = computed(() => (props.format
  ? widgetsList.value.filter((item) => item.typeGeneration.includes(props.format.toUpperCase()))
  : widgetsList.value))
const selectedWidget = computed(() => widgetsList.value.find((item) => item.id === selectedWidgetId.value) || null)
const widgetInputVariables = computed(() => (selectedWidget.value?.variables || []).filter((item) => item.source === 'input'))
const widgetUploadAssets = computed(() => (selectedWidget.value?.assetsRequis || []).filter((item) => item.source === 'upload'))
const widgetHasLibraryAssets = computed(() => (
  widgetGenerationType.value === 'IMAGE'
  && (selectedWidget.value?.assetsRequis || []).some((item) => item.source === 'library')
))
// 14 images de reference au maximum, face ref et packshot compris.
const librarySlots = computed(() => {
  const widgetMode = entryMode.value === 'widget' && !isEditingMode.value
  const hasFaceRef = widgetMode ? Boolean(selectedWidget.value?.requiresPersona) : Boolean(resolvedAmbassadorId.value)
  const hasPackshot = widgetMode && Boolean(widgetAssetUrls.value.packshot)
  return 14 - (hasFaceRef ? 1 : 0) - (hasPackshot ? 1 : 0)
})

// Widget : le code va dans le champ "scene" (decor), que l assistant et le template utilisent.
function appendAssetCodeToWidgetScene(code) {
  const current = String(widgetInputs.value.decor || '').trimEnd()
  widgetInputs.value = { ...widgetInputs.value, decor: current ? `${current} ${code}` : code }
}

function appendAssetCodeToPrompt(code) {
  const current = prompt.value.trimEnd()
  prompt.value = current ? `${current} ${code}` : code
}
// Patterns cures disponibles pour le widget selectionne (deja filtres par
// type de compte cote serveur, voir useWidgets.js) -- vide pour la plupart
// des widgets tant qu aucun pattern n a ete cure pour eux.
const patternsForSelectedWidget = computed(() => patternsList.value.filter((item) => item.widgetId === selectedWidgetId.value))
// Recettes rangees par famille (champ `groupe` de server/data/promptPatterns.js), dans l'ordre d'apparition.
const patternGroups = computed(() => {
  const groups = new Map()
  for (const pattern of patternsForSelectedWidget.value) {
    const label = pattern.groupe || 'Autres'
    if (!groups.has(label)) groups.set(label, [])
    groups.get(label).push(pattern)
  }
  return [...groups].map(([label, patterns]) => ({ label, patterns }))
})

function selectWidget(widgetId) {
  selectedWidgetId.value = widgetId
  const widget = widgetsList.value.find((item) => item.id === widgetId)
  const wanted = props.format ? props.format.toUpperCase() : ''
  widgetGenerationType.value = (wanted && widget?.typeGeneration?.includes(wanted)) ? wanted : (widget?.typeGeneration?.[0] || 'IMAGE')
  // "Automatique" ne connait pas Omni Flash (voir videoModelSelector.js) : sans
  // ce defaut dedie, ce widget partirait toujours sur Veo par defaut.
  widgetVideoModel.value = widgetId === 'SCENARIO_BLOG' ? 'omniflash' : 'auto'
  widgetProfileId.value = ''
  selectedPatternId.value = ''
  selectedArtDirectionId.value = ''
  widgetInputs.value = {}
  widgetAssetUrls.value = {}
  libraryAssetIds.value = []
  widgetIdea.value = ''
  widgetFieldsAssistError.value = ''
  scenarioLockIdentity.value = false
  scenarioBrollCount.value = 0
}

// Changer de recette invalide les champs deja remplis: un pattern different
// peut porter des consignes differentes (assistHint) pour les memes cles de
// variable, melanger l ancien remplissage avec la nouvelle recette produirait
// un prompt incoherent.
function selectPattern(patternId) {
  selectedPatternId.value = patternId
  widgetInputs.value = {}
  widgetFieldsAssistError.value = ''
}

async function generateFreePromptFromIdea() {
  if (!freePromptIdea.value.trim() || freePromptAssistLoading.value) return

  freePromptAssistLoading.value = true
  freePromptAssistError.value = ''
  try {
    const { prompt: assistedPrompt } = await assistFreePrompt({
      idea: freePromptIdea.value.trim(),
      mediaType: mode.value,
      profileId: wantsAmbassador.value ? resolvedAmbassadorId.value : '',
      contextProfileId: primaryInfluencerId.value,
      libraryAssetIds: mode.value === 'image' && imageGenerationKind.value === 'single' && !editingContentId.value ? libraryAssetIds.value : undefined,
      attachments: freePromptAttachments.value,
    })
    prompt.value = assistedPrompt
  } catch (err) {
    freePromptAssistError.value = err?.data?.statusMessage || err?.message || 'Écriture du prompt impossible.'
  } finally {
    freePromptAssistLoading.value = false
  }
}

// --- Verification avant l ecriture des prompts par Claude ---
const ideaReview = reactive({ open: false, target: 'carousel', draft: '' })

function openIdeaReview(target) {
  const isCarousel = target === 'carousel'
  if (isCarousel ? carouselAssistLoading.value : freePromptAssistLoading.value) return
  ideaReview.target = isCarousel ? 'carousel' : 'free'
  ideaReview.draft = isCarousel ? carouselIdea.value : freePromptIdea.value
  ideaReview.open = true
}

async function confirmIdeaReview() {
  const draft = ideaReview.draft.trim()
  if (!draft) return
  ideaReview.open = false

  // Le besoin relu (et peut-etre corrige) devient le besoin de la page : c est lui que Claude recoit.
  if (ideaReview.target === 'carousel') {
    carouselIdea.value = draft
    await generateCarouselSlidesFromIdea()
  } else {
    freePromptIdea.value = draft
    await generateFreePromptFromIdea()
  }
}

// --- Verification avant la generation des images (prompt libre, image seulement) ---
// Tarif indicatif d une image Gemini (a verifier sur la console Google), le meme que celui du dossier faceless.
const ESTIMATED_IMAGE_COST_USD = 0.134

const generationReview = reactive({ open: false })

// "without" si le prompt dit "no text" ; "with" si le prompt cite du texte a afficher. Sinon aucune etiquette.
function detectTextHint(text) {
  const value = String(text || '')
  if (/\bno text\b/i.test(value)) return 'without'
  if (/\b(reading|headline|title|caption|lettering|written|says|texte|titre)\b/i.test(value)) return 'with'
  return ''
}

const generationReviewItems = computed(() => {
  const prompts = imageGenerationKind.value === 'carousel' ? trimmedCarouselPrompts.value : [prompt.value.trim()]
  return prompts.map((text) => ({ text, textHint: detectTextHint(text) }))
})
const generationReviewCount = computed(() => generationReviewItems.value.length)
const generationReviewCost = computed(() => (generationReviewCount.value * ESTIMATED_IMAGE_COST_USD).toFixed(2).replace('.', ','))
const generationReviewAssets = computed(() => (imageGenerationKind.value === 'single' ? libraryAssetIds.value.length : 0))
const generationReviewTitle = computed(() => (
  imageGenerationKind.value === 'carousel' ? 'Lancer la génération du carrousel ?' : 'Lancer la génération de l\'image ?'
))

// Les generations d images du prompt libre passent par la verification ; widgets, videos et regenerations
// d un contenu existant partent directement comme avant.
function requestSubmit() {
  if (loading.value || !canGenerate.value) return
  const needsReview = mode.value === 'image' && entryMode.value !== 'widget' && !editingContentId.value
  if (needsReview) {
    generationReview.open = true
    return
  }
  submit()
}

async function confirmGenerationReview() {
  generationReview.open = false
  await submit()
}

async function generateCarouselSlidesFromIdea() {
  if (!carouselIdea.value.trim() || carouselAssistLoading.value) return

  carouselAssistLoading.value = true
  carouselAssistError.value = ''
  try {
    const { slides } = await assistCarouselSlides({
      idea: carouselIdea.value.trim(),
      profileId: wantsAmbassador.value ? resolvedAmbassadorId.value : '',
      contextProfileId: primaryInfluencerId.value,
    })
    if (Array.isArray(slides) && slides.length) {
      carouselPrompts.value = slides.map((text) => createCarouselPrompt(text))
    }
  } catch (err) {
    carouselAssistError.value = err?.data?.statusMessage || err?.message || 'Génération des slides impossible.'
  } finally {
    carouselAssistLoading.value = false
  }
}

async function generateWidgetFieldsFromIdea() {
  if (!widgetIdea.value.trim() || widgetFieldsAssistLoading.value || !selectedWidget.value) return

  widgetFieldsAssistLoading.value = true
  widgetFieldsAssistError.value = ''
  try {
    const { fields } = await assistWidgetFields({
      widgetId: selectedWidget.value.id,
      patternId: selectedPatternId.value,
      idea: widgetIdea.value.trim(),
      profileId: widgetProfileId.value,
      libraryAssetIds: widgetHasLibraryAssets.value ? libraryAssetIds.value : undefined,
    })
    widgetInputs.value = { ...widgetInputs.value, ...fields }
  } catch (err) {
    widgetFieldsAssistError.value = err?.data?.statusMessage || err?.message || 'Remplissage des champs impossible.'
  } finally {
    widgetFieldsAssistLoading.value = false
  }
}

async function onWidgetAssetChange(assetKey, event) {
  const file = event.target?.files?.[0]
  if (!file) return

  widgetAssetUploading.value = { ...widgetAssetUploading.value, [assetKey]: true }
  try {
    const formData = new FormData()
    formData.append('file', file)
    const response = await $fetch('/api/upload/widget-asset', { method: 'POST', body: formData })
    widgetAssetUrls.value = { ...widgetAssetUrls.value, [assetKey]: response?.url || '' }
  } catch (err) {
    errorMessage.value = err?.data?.statusMessage || err?.message || "Upload de l'image impossible."
  } finally {
    widgetAssetUploading.value = { ...widgetAssetUploading.value, [assetKey]: false }
  }
}

const canGenerateWidget = computed(() => {
  const widget = selectedWidget.value
  if (!widget) return false
  // Seuls les widgets qui verrouillent une identite (requiresPersona) exigent
  // un profil : les autres (Food Ad, Video Scenario) peuvent rester rattaches
  // au profil generique "Contenus sans persona", auto-cree cote serveur.
  if (widget.requiresPersona && !widgetProfileId.value) return false
  if (widgetInputVariables.value.some((item) => !String(widgetInputs.value[item.key] || '').trim())) return false
  if (widgetUploadAssets.value.some((item) => item.required && !widgetAssetUrls.value[item.key])) return false
  if (widget.id === 'SCENARIO_BLOG' && scenarioLockIdentity.value && !selectedProfileHasFaceRef.value) return false
  return true
})

const isEditingMode = computed(() => Boolean(editingContentId.value))

// ---- Page « Vidéo IA » : un seul menu « Modèle de départ », réglages repliés ----
const videoLayout = computed(() => props.format === 'video' && !isEditingMode.value)
const FREE_START = 'free'
const START_LABELS = {
  PORTRAIT_STUDIO: 'Portrait studio de la persona',
  VLOG_LIFESTYLE: 'Vlog lifestyle (caméra à la main)',
  FOOD_AD: 'Pub food, langue locale',
  UGC_PRODUIT: 'Post UGC pour une marque ou un produit',
  SCENARIO_BLOG: 'Scénario vidéo',
}
const START_HINTS = {
  [FREE_START]: 'Tu décris la scène toi-même, ou Claude l’écrit à partir de ton idée.',
  PORTRAIT_STUDIO: 'Un portrait de ta persona, cadré et éclairé comme en studio.',
  VLOG_LIFESTYLE: 'Une scène filmée à la main, ton lifestyle, la persona parle face caméra.',
  FOOD_AD: 'Une publicité food tournée dans la langue du pays visé.',
  UGC_PRODUIT: 'Un post façon utilisateur pour présenter une marque ou un produit.',
  SCENARIO_BLOG: 'Une scène et un script parlé : persona, podcast, avis, explication.',
}
const startModel = computed({
  get: () => (entryMode.value === 'free' ? FREE_START : selectedWidgetId.value || FREE_START),
  set: (value) => {
    if (value === FREE_START) {
      entryMode.value = 'free'
      return
    }
    entryMode.value = 'widget'
    selectWidget(value)
  },
})
const startModelOptions = computed(() => [
  { value: FREE_START, label: 'Prompt libre' },
  ...visibleWidgets.value.map((widget) => ({ value: widget.id, label: START_LABELS[widget.id] || widget.nom })),
])
const startModelHint = computed(() => START_HINTS[startModel.value] || '')
const recipeOptions = computed(() => [
  { value: '', label: 'Modèle par défaut' },
  ...patternsForSelectedWidget.value.map((pattern) => ({ value: pattern.id, label: pattern.groupe ? `${pattern.groupe} · ${pattern.nom}` : pattern.nom })),
])
const videoModelOptions = computed(() => [
  { value: 'auto', label: 'Automatique (selon le prompt)' },
  ...(veoEnabled.value ? [{ value: 'veo', label: 'Veo' }] : []),
  { value: 'kling', label: 'Kling' },
  ...(seedanceEnabled.value ? [{ value: 'seedance', label: 'Seedance' }] : []),
  ...(selectedWidget.value?.id === 'SCENARIO_BLOG' ? [{ value: 'omniflash', label: 'Omni Flash' }] : []),
])
const profileOptions = computed(() => {
  if (selectedWidget.value?.requiresPersona) {
    return [{ value: '', label: 'Choisir une persona…' }, ...ambassadorProfiles.value.map((item) => ({ value: item.id, label: item.name }))]
  }
  return [
    { value: '', label: 'Aucun profil (contenu générique)' },
    ...groupedProfiles.value.PERSONA.map((item) => ({ value: item.id, label: item.name })),
    ...groupedProfiles.value.BRAND.map((item) => ({ value: item.id, label: `${item.name} (marque)` })),
    ...groupedProfiles.value.ACTIVITY.map((item) => ({ value: item.id, label: item.name })),
  ]
})
const artDirectionOptions = computed(() => [
  { value: '', label: 'Aucune : je décris tout dans la scène' },
  ...artDirectionsList.value.map((item) => ({ value: item.id, label: item.label })),
])
const ambassadorOptions = computed(() => [
  { value: '', label: 'Choisir une persona…' },
  ...ambassadorGroups.value.flatMap((group) => group.items.map((item) => ({ value: item.id, label: group.label ? `${item.name} · ${group.label}` : item.name }))),
])
const brollOptions = [
  { value: 0, label: 'Aucun (par défaut)' },
  { value: 1, label: '1 plan de coupe' },
  { value: 2, label: '2 plans de coupe' },
  { value: 3, label: '3 plans de coupe' },
]
const lockIdentityHelp = computed(() => {
  const name = selectedProfileName.value || 'ce profil'
  if (!scenarioLockIdentity.value) {
    return widgetVideoModel.value === 'omniflash'
      ? 'Le modèle invente librement qui apparaît à l’écran · une seule génération (~1 $).'
      : `Le modèle invente librement qui apparaît à l’écran, via ${widgetVideoModelLabel.value}.`
  }
  return widgetVideoModel.value === 'omniflash'
    ? `Le visage de ${name} est repris à l’identique · génération en 2 étapes (~2 $), avec un risque connu de dérive d’identité et de désynchronisation labiale en début ou fin de vidéo.`
    : `Le visage de ${name} est repris à l’identique, via ${widgetVideoModelLabel.value}.`
})
const settingsSummary = computed(() => {
  if (startModel.value === FREE_START) {
    return generationMode.value === 'with-ambassador' && selectedAmbassadorName.value ? `Avec ${selectedAmbassadorName.value}` : 'Sans persona à l’écran'
  }
  const parts = [VIDEO_PROVIDER_LABELS[widgetVideoModel.value] || 'Modèle automatique']
  parts.push(widgetProfileId.value ? (selectedProfileName.value || 'profil choisi') : 'sans profil')
  if (selectedWidget.value?.id === 'SCENARIO_BLOG') {
    parts.push(selectedArtDirection.value ? selectedArtDirection.value.label : 'sans direction artistique')
    if (scenarioLockIdentity.value) parts.push('identité verrouillée')
    if (widgetVideoModel.value === 'omniflash') parts.push(scenarioBrollCount.value ? `${scenarioBrollCount.value} plan${scenarioBrollCount.value > 1 ? 's' : ''} de coupe` : 'pas de plans de coupe')
  }
  return parts.join(' · ')
})
// Coût affiché seulement quand il est connu (Omni Flash : ~1 $, ~2 $ avec l'identité verrouillée).
const estimatedCostLabel = computed(() => {
  if (startModel.value !== FREE_START && selectedWidget.value?.id === 'SCENARIO_BLOG' && widgetVideoModel.value === 'omniflash') {
    return scenarioLockIdentity.value ? '≈ 2 $' : '≈ 1 $'
  }
  return ''
})
const missingHint = computed(() => {
  if (startModel.value === FREE_START) return prompt.value.trim() ? '' : 'Décris ton besoin ou remplis la scène.'
  const widget = selectedWidget.value
  if (!widget) return 'Choisis un modèle de départ.'
  if (widget.requiresPersona && !widgetProfileId.value) return 'Choisis une persona dans les réglages.'
  const empty = widgetInputVariables.value.filter((item) => !String(widgetInputs.value[item.key] || '').trim())
  if (empty.length) return `Il manque : ${empty.map((item) => item.label).join(', ')}.`
  if (widgetUploadAssets.value.some((item) => item.required && !widgetAssetUrls.value[item.key])) return 'Ajoute l’image de référence demandée.'
  if (widget.id === 'SCENARIO_BLOG' && scenarioLockIdentity.value && !selectedProfileHasFaceRef.value) return 'Le verrouillage demande un profil avec fiche de référence.'
  return ''
})
const emptyResultText = computed(() => {
  const cost = estimatedCostLabel.value ? `Coût estimé : ${estimatedCostLabel.value}. ` : 'Coût à partir d’environ 0,07 $ la seconde. '
  return missingHint.value ? `${cost}Il manque encore : ${missingHint.value.replace(/^Il manque : /, '').replace(/\.$/, '')}.` : `${cost}Tout est prêt, lance la génération.`
})

const trimmedCarouselPrompts = computed(() => (
  carouselPrompts.value.map((item) => String(item?.prompt || '').trim())
))

const canGenerate = computed(() => {
  if (entryMode.value === 'widget' && !isEditingMode.value) {
    return canGenerateWidget.value
  }

  if (mode.value === 'image' && imageGenerationKind.value === 'carousel' && !editingContentId.value) {
    if (carouselPrompts.value.length < CAROUSEL_MIN_PROMPTS || carouselPrompts.value.length > CAROUSEL_MAX_PROMPTS) {
      return false
    }

    if (trimmedCarouselPrompts.value.some((itemPrompt) => !itemPrompt)) {
      return false
    }
  } else if (!prompt.value.trim()) {
    return false
  }

  // Sans profil actif (aucun persona/profil cree sur le compte), le contenu
  // est rattache au profil generique "Contenus sans persona", auto-cree cote
  // serveur -- primaryInfluencerId vide ne bloque donc plus la generation.
  if (wantsAmbassador.value && !resolvedAmbassadorId.value) return false
  return true
})

function addCarouselPrompt() {
  if (carouselPrompts.value.length >= CAROUSEL_MAX_PROMPTS) return
  carouselPrompts.value.push(createCarouselPrompt(''))
}

function removeCarouselPrompt(promptId) {
  if (carouselPrompts.value.length <= CAROUSEL_MIN_PROMPTS) return
  carouselPrompts.value = carouselPrompts.value.filter((item) => item.id !== promptId)
}

watch(
  ambassadorProfiles,
  (list) => {
    if (!list.length) {
      generationMode.value = 'without-ambassador'
      selectedAmbassadorId.value = ''
      return
    }

    if (activeAmbassadorId.value) {
      selectedAmbassadorId.value = activeAmbassadorId.value
      return
    }

    if (!selectedAmbassadorId.value) {
      selectedAmbassadorId.value = list[0].id
    }
  },
  { immediate: true },
)

watch(generationMode, (value) => {
  if (value === 'without-ambassador') {
    selectedAmbassadorId.value = ''
    return
  }

  if (!selectedAmbassadorId.value) {
    selectedAmbassadorId.value = activeAmbassadorId.value || ambassadorProfiles.value[0]?.id || ''
  }
})

watch(mode, (value) => {
  libraryAssetIds.value = []
  if (value !== 'image') {
    imageGenerationKind.value = 'single'
  }
})

watch([imageGenerationKind, entryMode], () => {
  libraryAssetIds.value = []
})

// Les emplacements dependent de la face ref : si la selection ne tient plus, on garde les premiers.
watch(librarySlots, (slots) => {
  if (libraryAssetIds.value.length > slots) libraryAssetIds.value = libraryAssetIds.value.slice(0, slots)
})

function exitEditMode() {
  carousel.reset()
  editingContentId.value = ''
  editContentPreviewUrl.value = ''
  selectedVideoModel.value = 'auto'
  navigateTo(route.path || '/studio')
}

// Modification d un carrousel : changer de slide, en ajouter, en retirer, tout regenerer.
function applyEditContent(editContent, contentId) {
  editingContentId.value = contentId
  prompt.value = String(carousel.draftFor(contentId) ?? editContent?.prompt ?? '')
  editContentPreviewUrl.value = String(editContent?.imageUrl || '').trim()
  mode.value = String(editContent?.format || '').trim().toUpperCase() === 'REEL' ? 'video' : 'image'

  if (editContent?.ambassadorId) {
    generationMode.value = 'with-ambassador'
    selectedAmbassadorId.value = editContent.ambassadorId
  } else {
    generationMode.value = 'without-ambassador'
    selectedAmbassadorId.value = ''
  }
}

const carousel = useCarouselEdit({
  editingContentId,
  prompt,
  errorMessage,
  loading,
  previewUrl: editContentPreviewUrl,
  applyContent: applyEditContent,
  notify: (toast) => pushToast(toast),
})

const editContentIdParam = String(route.query.edit || '').trim()
if (editContentIdParam) {
  try {
    // Rendu serveur (rechargement de la page) : le cookie de session n'est envoyé que par useRequestFetch().
    const editContent = await useRequestFetch()(`/api/content/${editContentIdParam}`)
    carousel.init(editContent)
    applyEditContent(editContent, editContentIdParam)
  } catch (err) {
    errorMessage.value = err?.data?.statusMessage || err?.message || 'Impossible de charger le contenu à modifier.'
  }
}

function dismissStudioHint() {
  showStudioHint.value = false
  if (!process.client) return
  try {
    localStorage.setItem('plotline.studio.hint.dismissed', '1')
  } catch {}
}

if (process.client) {
  try {
    showStudioHint.value = localStorage.getItem('plotline.studio.hint.dismissed') !== '1'
  } catch {
    showStudioHint.value = true
  }
}

async function submitWidget() {
  const widget = selectedWidget.value
  const { finalPrompt } = await resolveWidget({
    widgetId: widget.id,
    patternId: selectedPatternId.value,
    artDirectionId: artDirectionWidgetIds.value.includes(widget.id) ? selectedArtDirectionId.value : undefined,
    artDirectionParams: selectedArtDirection.value?.parameters ? artDirectionParams.value : undefined,
    profileId: widget.requiresPersona ? widgetProfileId.value : undefined,
    inputs: widgetInputs.value,
  })

  const packshotUrl = widgetAssetUrls.value.packshot || ''
  const referenceImageUrl = widgetAssetUrls.value.image_reference || ''

  if (widgetGenerationType.value === 'VIDEO') {
    // Video Scenario : le verrouillage d identite est un choix separe du
    // profil "proprietaire" (case a cocher dediee), pas lie a requiresPersona
    // comme pour les autres widgets.
    const isScenarioWidget = widget.id === 'SCENARIO_BLOG'
    const lockIdentity = isScenarioWidget ? scenarioLockIdentity.value : widget.requiresPersona

    const result = await $fetch('/api/generate/video', {
      method: 'POST',
      body: {
        prompt: finalPrompt,
        influencerId: widgetProfileId.value,
        ambassadorId: lockIdentity ? widgetProfileId.value : null,
        withFaceRef: lockIdentity,
        model: widgetVideoModel.value,
        customReferenceImageUrl: referenceImageUrl || undefined,
        dialogueText: isScenarioWidget ? widgetInputs.value.scriptText : undefined,
        brollCount: isScenarioWidget && widgetVideoModel.value === 'omniflash' ? scenarioBrollCount.value : undefined,
      },
    })
    lastResult.value = result

    if (result?.contentId) {
      startVideoPolling(result.contentId)
      pushToast({
        title: 'Génération lancée',
        message: `${videoProviderLabel.value} génère ta vidéo. Résultat ici dans ~60s.`,
        tone: 'success',
      })
    }
    return
  }

  lastResult.value = await $fetch('/api/generate/image', {
    method: 'POST',
    body: {
      influencerId: widgetProfileId.value,
      ambassadorId: widget.requiresPersona ? widgetProfileId.value : null,
      workflowType: 'free',
      prompt: finalPrompt,
      contentType: 'feed',
      extraReferenceImageUrl: packshotUrl || undefined,
      libraryAssetIds: widgetHasLibraryAssets.value && libraryAssetIds.value.length ? libraryAssetIds.value : undefined,
    },
  })

  pushToast({
    title: 'Génération lancée',
    message: 'Le contenu a bien été envoyé au pipeline.',
    tone: 'success',
  })
}

async function submit() {
  if (loading.value || !canGenerate.value) return

  loading.value = true
  errorMessage.value = ''

  try {
    if (entryMode.value === 'widget' && !isEditingMode.value) {
      await submitWidget()
      return
    }

    const isEditing = Boolean(editingContentId.value)

    if (isEditing && carousel.addingSlide.value) {
      await carousel.submitAdd()
      return
    }

    if (mode.value === 'image') {
      if (isEditing) {
        lastResult.value = await $fetch(`/api/content/${editingContentId.value}/regenerate`, {
          method: 'POST',
          body: { prompt: prompt.value.trim() },
        })
      } else if (imageGenerationKind.value === 'carousel') {
        const prompts = trimmedCarouselPrompts.value
        const successIds = []
        const failures = []
        // Identifiant partage par toutes les slides: c est lui qui permet de les
        // regrouper ensuite dans Mes creations et de les faire defiler.
        const carouselId = `car_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`

        for (let index = 0; index < prompts.length; index += 1) {
          try {
            const response = await $fetch('/api/generate/image', {
              method: 'POST',
              body: {
                influencerId: primaryInfluencerId.value,
                ambassadorId: resolvedAmbassadorId.value || null,
                workflowType: 'free',
                prompt: prompts[index],
                contentType: 'feed',
                carouselId,
                carouselPosition: index + 1,
              },
            })

            if (response?.contentId) {
              successIds.push(response.contentId)
            }
          } catch (err) {
            failures.push({
              index,
              message: err?.data?.statusMessage || err?.message || 'Erreur inconnue',
            })
          }
        }

        lastResult.value = {
          mode: 'carousel',
          status: failures.length ? (successIds.length ? 'partial' : 'failed') : 'processing',
          generatedCount: successIds.length,
          total: prompts.length,
          contentIds: successIds,
        }

        if (!successIds.length) {
          throw new Error(failures[0]?.message || 'Aucune image du carrousel n a pu être générée.')
        }

        if (failures.length) {
          errorMessage.value = `${failures.length} slide(s) sur ${prompts.length} ont échoué. Tu peux relancer après correction des prompts.`
        }
      } else {
        lastResult.value = await $fetch('/api/generate/image', {
          method: 'POST',
          body: {
            influencerId: primaryInfluencerId.value,
            ambassadorId: resolvedAmbassadorId.value || null,
            workflowType: 'free',
            prompt: prompt.value.trim(),
            contentType: 'feed',
            libraryAssetIds: libraryAssetIds.value.length ? libraryAssetIds.value : undefined,
          },
        })
      }
    } else {
      const result = isEditing
        ? await $fetch(`/api/content/${editingContentId.value}/regenerate`, {
            method: 'POST',
            body: { prompt: prompt.value.trim(), model: selectedVideoModel.value },
          })
        : await $fetch('/api/generate/video', {
            method: 'POST',
            body: {
              prompt: prompt.value.trim(),
              influencerId: primaryInfluencerId.value,
              ambassadorId: resolvedAmbassadorId.value || null,
              withFaceRef: wantsAmbassador.value,
              model: selectedVideoModel.value,
            },
          })
      lastResult.value = result

      if (result?.contentId) {
        startVideoPolling(result.contentId)
        pushToast({
          title: isEditing ? 'Régénération lancée' : 'Génération lancée',
          message: `${videoProviderLabel.value} ${isEditing ? 'régénère' : 'génère'} ta vidéo. Résultat ici dans ~60s.`,
          tone: 'success',
        })
      }
    }

    if (mode.value === 'image') {
      pushToast({
        title: isEditing ? 'Régénération lancée' : 'Génération lancée',
        message: isEditing
          ? 'Le contenu a bien été renvoyé au pipeline.'
          : (imageGenerationKind.value === 'carousel'
              ? `Le carrousel est parti en génération (${lastResult.value?.generatedCount || 0} slide(s)).`
              : 'Le contenu a bien été envoyé au pipeline.'),
        tone: 'success',
      })
    }

    if (isEditing && carousel.isCarousel.value) {
      // Carrousel : on reste en modification pour passer a une autre slide.
      carousel.afterRegenerate(prompt.value.trim())
    } else {
      editingContentId.value = ''
      editContentPreviewUrl.value = ''
    }
  } catch (err) {
    errorMessage.value = err?.data?.statusMessage || err?.message || 'Generation impossible.'
  } finally {
    loading.value = false
  }
}
</script>
