# UI.md — Plotline UI kit v1

Référence visuelle : artboard « UI kit Plotline v1 » (canvas Design). Ce fichier fait foi pour l'implémentation.

## Mission pour Claude Code

1. Ajouter les tokens ci-dessous dans la config Tailwind et charger la police Geist (Google Fonts ou `@fontsource/geist-sans` + `geist-mono`).
2. Créer les composants listés dans `components/ui/` (préfixe `Ui`).
3. Remplacer dans **toutes** les pages les éléments natifs ou ad hoc équivalents par ces composants. Ne pas changer la structure des pages, seulement les briques.
4. Pas de couleur en dur dans les pages : uniquement les tokens.
5. Exception : la page « Générateur de personnalité » suit sa maquette dédiée (Main + Generation), à traiter dans une tâche séparée.

## Tokens (tailwind.config)

```js
theme: {
  extend: {
    fontFamily: {
      sans: ['Geist', 'ui-sans-serif', 'system-ui', 'sans-serif'],
      mono: ['"Geist Mono"', 'ui-monospace', 'monospace'],
    },
    colors: {
      bg: '#F7F6F3',
      surface: '#FFFFFF',
      subtle: '#F3F1EC',
      line: { DEFAULT: '#E7E4DE', input: '#E2DED6', soft: '#EFECE6' },
      ink: { DEFAULT: '#1A1917', 2: '#4A4741', muted: '#6B675F' },
      accent: { DEFAULT: '#B9531A', hover: '#8F3F12', soft: '#FBEFE6', ink: '#8F3F12' },
      success: { DEFAULT: '#2F7A4D', soft: '#EAF4EE', ink: '#1F5636' },
      info: { DEFAULT: '#2B5FAA', soft: '#E8EEF8', ink: '#23497F' },
      danger: { DEFAULT: '#B42318', soft: '#FCEDEC', ink: '#8A1C12', line: '#F4C7C2' },
      // Types de contenu (Feed = accent). Luminosités écartées : on les distingue aussi sans la teinte.
      reel: { DEFAULT: '#4B2F9E', soft: '#EFEAFB', ink: '#3A2478' },
      story: { DEFAULT: '#1F9A82', soft: '#E3F3F0', ink: '#075A49' },
    },
    borderRadius: { tag: '6px', ctl: '10px', card: '14px' },
  },
}
```

Espacements : échelle Tailwind standard, utiliser 1, 2, 3, 4, 6, 8, 12 (4 à 48 px).
Focus : `focus-visible:ring-[3px] ring-accent/20 border-accent` sur tous les contrôles.

## Typographie

| Rôle | Taille / graisse | Usage |
|---|---|---|
| page | 24 / 700, tracking -0.01em | h1 de page |
| section | 20 / 700 | h2 de section |
| card | 15 / 600 | titre de carte |
| body | 14 / 400, leading 1.5 | texte courant |
| label | 13 / 600 | labels de champs, casse normale |
| hint | 12 / 400, ink-muted | aides, métadonnées |
| eyebrow | 12 / 600, uppercase, tracking 0.08em, accent | au-dessus du h1 uniquement |
| mono | 12–13 / 500 | compteurs, progressions |

## Composants

| Composant | Props principales | Notes |
|---|---|---|
| `UiButton` | `variant: primary \| dark \| secondary \| ghost \| danger`, `size: md(44) \| sm(40)`, `icon`, `loading`, `disabled` | Un seul `primary` par écran. `dark` = progression (« Valider et continuer »). |
| `UiIconButton` | `icon`, `label` (aria-label obligatoire) | 44×44 |
| `UiField` | `label`, `hint`, `error`, `for` | Wrapper label + slot + aide/erreur |
| `UiInput` | `v-model`, `invalid` | h-11, rounded-ctl |
| `UiTextarea` | `v-model`, `maxlength` | Compteur affiché seulement au-delà de 80 % |
| `UiSelect` | `v-model`, `options` | Chevron custom |
| `UiSlider` | `v-model`, `min`, `max`, `step` | Valeur en mono à droite du label |
| `UiTagInput` | `v-model: string[]`, `tone: default \| danger` | Entrée pour ajouter, × pour retirer. Remplace toutes les textareas « un élément par ligne ». |
| `UiSegmented` | `v-model`, `options` (2 à 4) | Choix exclusifs courts |
| `UiToggleChips` | `v-model: string[]`, `options` | Multi-choix (plateformes…), `aria-pressed` |
| `UiBadge` | `status: ready \| edited \| profile \| review \| running \| error \| empty \| draft \| approved \| generating \| published`, `type: feed \| reel \| story` | Pill 12/600. `type` = pastille de la couleur du type + libellé ; `draft…published` = statuts d'un contenu planifié (`generating` avec spinner, `published` avec coche). Source : `app/utils/contentTypes.js`. |
| `UiProgress` | `value`, `max`, `label` | Barre 6 px |
| `UiSkeleton` | `lines` | Remplace tout « Chargement… » |
| `UiCard` | slots `title`, `actions`, default | Padding 20, en-tête séparé par un filet |
| `UiAlert` | `tone: error \| info`, `title`, slot action | Erreur = quoi, pourquoi, action |
| `UiEmptyState` | `title`, `text`, slot action | Bordure pointillée |
| `UiDrawer` | `v-model:open`, `title`, `description`, `sheet`, slots default et `footer` | Panneau latéral droit (420 px max) : Échap et clic extérieur ferment, le focus reste piégé dans le panneau et revient à l'élément qui l'a ouvert, `aria-labelledby`, défilement de la page bloqué. Bandeau d'actions en bas (slot `footer`). `data-autofocus` désigne le champ qui prend le focus. |
| `UiSwitch` | `v-model: boolean`, `label`, `disabled` | `role="switch"`, `aria-checked`, tout le bouton (≥ 44 px) est la cible. |
| `UiDisclosure` | `title`, `hint`, `open` | Dépliant fermé par défaut ; en-tête bouton, `aria-expanded`, chevron qui pivote. |
| `UiDatePopover` | `v-model` (ISO), `label`, `disabled` | Badge-bouton qui ouvre un sélecteur date + heure ; Échap et clic extérieur ferment. Format affiché : `app/utils/formatDate.js`. |
| `UiMenu` | `items` ({key,label,description?,danger?,disabled?,hint?,to?,separator?}), `selected-key`, `label`, `align`, `trigger-class`, slot `trigger`, événement `select` | Menu d'actions (« ⋯ » par défaut). Flèches, Début, Fin, Échap, clic extérieur ; le focus revient au déclencheur. Le panneau est rendu dans `<body>` en position fixe (une carte en `overflow: hidden` ne peut pas le couper), placé sous le déclencheur et retourné vers le haut s'il manque de place ; un défilement ou un redimensionnement le ferme. Entrées ≥ 44 px, `danger` en rouge séparé par un filet. Une entrée `to` est un lien. `selected-key` (même vide) en fait un menu à choix unique : `role="menuitemradio"`, `aria-checked`, coche et fond doux sur l'entrée choisie ; `description` ajoute une ligne d'aide sous le libellé. `trigger-class` + slot `trigger` servent à la flèche d'un bouton scindé (« Publier ▾ »). |
| `UiAssetThumb` | `url`, `kind`, `actions` ; événements `reimport`, `remove` | Vignette 4:5 d'une image. États : chargement (bloc qui pulse), prête, erreur (fond neutre, icône `image-off`, « Image introuvable », « Réimporter » / « Retirer » si `actions`). `alt=""` toujours (le nom est dans la légende, jamais de texte alternatif visible), `loading="lazy"`, source = miniature `<fichier>.thumb.webp` (320 px pour les illustrations) puis l'original si elle manque. `cover` pour photo et illustration, `contain` sur fond neutre pour maquette et logo. |
| `UiHint` | `label`, slot | « ? » + libellé qui déplie une explication longue (syntaxe) : les textes d’écran restent à 2 lignes. |
| `UiSectionNav` | `items: {key,label,status}[]`, `v-model:active` | États : ready, active, running, error, empty |

## Types, statuts et dates (calendrier, plan éditorial)

- Types : Feed (accent), Reel (violet, `ui-reel`), Story (vert, `ui-story`). Une seule source : `app/utils/contentTypes.js` (`contentTypeOf(format)`). Le texte d'un badge de type utilise `ink` sur `soft` (≥ 4,5:1) ; `DEFAULT` ne sert qu'aux repères (points).
- Statuts d'un contenu planifié : Brouillon (contour pointillé), Approuvé (plein), En génération (pointillé + spinner), Publié (plein + coche).
- Dates : une seule fonction, `formatShortDate` → `mar. 6 oct., 18:00` ; périodes : `formatDateRange` → `6–11 oct.`.

## Règles

- Un seul bouton primary par écran.
- Liste de valeurs → `UiTagInput`, jamais une textarea « un élément par ligne ».
- 2 à 4 choix exclusifs → `UiSegmented` ; au-delà → `UiSelect`.
- Compteur de caractères visible seulement au-delà de 80 % de la limite.
- Labels en casse normale ; l'eyebrow en majuscules est réservé au titre de page.
- Les erreurs disent quoi, pourquoi, et proposent une action.
- Cibles cliquables ≥ 44 px ; focus visible partout ; `<label>` relié à chaque champ.
- Long formulaire → sections + `UiSectionNav`, un bloc affiché à la fois.

## Ordre de migration

1. Tokens + police (impact global immédiat).
2. `UiButton`, `UiField`, `UiInput`, `UiTextarea`, `UiSelect` → remplacement dans toutes les pages.
3. `UiTagInput` → remplacement des textareas multi-lignes (le modèle de données reste `string[]` ; adapter la sérialisation si elle est aujourd'hui en texte séparé par `\n`).
4. `UiCard`, `UiAlert`, `UiBadge`, `UiEmptyState`, `UiSkeleton`.
5. Ne pas toucher à la mise en page des pages dans cette passe.


## Studio : barre de formats et page Vidéo IA (2026-12-19)

- `StudioFormatBar` (`app/components/studio/FormatBar.vue`, source des formats : `app/utils/studioFormats.js`) : barre unique Image · Vidéo IA · Faceless · B-roll (liens, `aria-current="page"`, icônes lucide embarquées), `UiSelect` sous 640 px, ligne d'aide en mono (description + coût indicatif) et « Comparer les formats » (`UiDrawer`). `/studio` renvoie au dernier format ouvert (`localStorage`).
- Page Vidéo IA : un seul menu « Modèle de départ » (`UiSelect`), « Ton idée » puis champs du modèle, « Réglages » (`UiDisclosure` fermé, ligne de résumé visible), `UiSwitch` pour verrouiller l'identité, bouton « Générer » collant avec la raison quand il est inactif, colonne résultat collante avec `UiEmptyState` / `UiProgress` / `UiSkeleton`. Pas de nouveau composant.

## Bibliothèque d'images (2026-12-19)

- `UiAssetThumb` : voir le tableau des composants. Miniatures de 320 px créées à l'import et à la génération (`server/utils/mediaThumbnail.js`, dossier `faceless-assets/<profil>/illustrations/`).
- `LibraryAssetGrid` (`app/components/library/AssetGrid.vue`) : grille partagée (dossier de la persona, panneau de choix d'image). Recherche, filtres par type avec compteurs (`UiToggleChips`, un seul actif), tri, 12 images puis « Voir 12 de plus », 6 colonnes dès 1280 px, 4 dès 768 px, 3 en dessous (`compact` : toujours 3). Carte : vignette, nom sur une ligne (titre complet au survol), badge de type neutre, icône importée / générée, badge « Doublon » si deux noms identiques. Mode `manage` : menu `⋯` (Renommer, Changer le type, Retirer) visible au survol et au focus ; `selectable` : case au survol et barre collante « N sélectionnées · Retirer » ; `pick` : un clic choisit (flèches du clavier dans la grille). « Retirer » est une suppression douce avec « Annuler » pendant 8 s (côté page).
- `StudioAssetField` (champ image d'une scène : zone « Choisir une image » + « Importer », ou miniature 120 px + nom + « Changer » / « Retirer ») et `StudioAssetPickerDrawer` (panneau « Choisir une image », feuille du bas sous 640 px : onglets Bibliothèque avec « Récemment utilisées » et Importer avec dépôt PNG / JPG, nom, type ; l'image importée est choisie d'office). `StudioFacelessImagePicker` les assemble (un seul choix, ou plusieurs pour un défilé).

## Parcours (2026-12-25)

À respecter pour toute nouveauté qui touche un parcours.

1. **Chaque champ a un propriétaire** : par vidéo, par profil (identité active) ou par session. Un champ de profil n’apparaît pas sur l’écran de création : résumé + « Modifier ».
2. **Budget d’écran** : 1 action principale ; au plus 5 champs visibles hors zones repliées ; état initial en 1,5 écran à 1280×800 ; action principale visible sans défilement (collante si besoin).
3. **Chemin nominal** : au plus 3 clics depuis l’entrée du format, 1 seul champ obligatoire. Ne jamais augmenter ce nombre sans arbitrage.
4. **Toute nouveauté arrive avec une valeur par défaut** ; sinon elle est obligatoire et doit être arbitrée.
5. **Pas de doublon** : une fonction existante se réutilise (même composant, autre emplacement).
6. **Dépendances** : un champ conditionnel dépend d’un seul interrupteur.
7. **Zones repliées** : 5 contrôles maximum.
8. **Classer avant de coder** : réglage de profil, étape, action sur un objet existant ou page à part.
9. **Textes d’aide** : 2 lignes maximum, le reste dans un `UiHint`.
10. **Une même fonction, un même composant** (ex. `StudioFacelessInstructions`).

### Fiche de nouveauté (à remplir avant de coder, dans la description de la PR)

```
Nouveauté : <nom>
1. Type : réglage de profil | étape | action sur objet existant | page à part — pourquoi
2. Propriétaire de la donnée : par vidéo | profil | session
3. Valeur par défaut : <laquelle> | aucune (champ obligatoire, à arbitrer)
4. Doublon avec : <fonction existante> | aucun
5. Avant → après : champs visibles, clics du chemin nominal, hauteur initiale
Verdict : OK | OK avec réserve | À arbitrer par Jérémie
```

On s’arrête et on demande pour : un budget dépassé, un nouveau champ obligatoire, une nouvelle étape ou un nouvel écran, un doublon inévitable, tout ajout au chemin nominal. Il n’y a pas encore de contrôle automatique : il ne devra jamais tourner sur la base de production.
