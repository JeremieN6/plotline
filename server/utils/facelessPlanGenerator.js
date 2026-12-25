/**
 * Video faceless : Claude ecrit le script ET le plan de montage (JSON), a
 * partir d une idee et, si choisi, du profil d une persona (ton, public).
 * Le plan est ensuite nettoye par `sanitizeFacelessPlan` (liste blanche des
 * mises en page, expressions, bruitages) : le moteur de rendu ne recoit jamais
 * une valeur qu il ne sait pas dessiner.
 */

import Anthropic from '@anthropic-ai/sdk';

import { AVATAR_EXPRESSIONS } from './facelessAvatar.js';
import { describeStyleForPrompt, normalizeFacelessStyle } from './facelessStyle.js';
import { buildPersonalityBrief } from './personalityBrief.js';
import { findCatalogEntry } from '../data/facelessAvatarCatalog.js';
import { ILLUSTRATION_KINDS, MAX_ILLUSTRATION_PROMPT, MAX_NEW_PER_VIDEO } from '../data/facelessIllustrations.js';
import { countSpokenTokens, stripEmphasis } from './facelessTimeline.js';
import { extractMontageNotes, montageNotesBlock, stripMontageNotes } from './montageNotes.js';
import { AUDIO_TAGS, normalizeAudioTags, stripAudioTags } from './audioTags.js';
import { findIllustrationByName, hasImageMarkers, hasTierMarkers, resolveImageMarkers, resolveTierMarkers } from './facelessMarkers.js';
import { isLibraryLogoId, libraryLogoIdFor } from './facelessLogoLibrary.js';
import { TIER_LABEL_MAX, TIER_MAX_LOGOS, TIER_MAX_PER_ROW, TIER_MAX_ROWS, sanitizeTiers } from './facelessTierList.js';
import { FREE_LAYOUT, sanitizeFreeFields } from './facelessFree.js';
import { TEXT_STYLE_PROMPT_LINES, stripDashPunctuation } from './textStyleRules.js';
import { FACELESS_LAYOUTS, FACELESS_POSES, FACELESS_SFX, FACELESS_SLIDESHOW_TRANSITIONS, LOGO_STACK_MAX_IMAGES, SLIDESHOW_MAX_IMAGES } from '../data/facelessCatalog.js';
import { FACELESS_SFX_PALETTES } from '../data/facelessSfxPalettes.js';
import { sfxPaletteKey, sfxPaletteNames } from './facelessSfxPlan.js';

const DEFAULT_MODEL = 'claude-sonnet-4-6';
const MAX_TOKENS = 4096;

/** Modele du plan de montage : `FACELESS_PLAN_MODEL`, sinon `ANTHROPIC_MODEL`, sinon le modele par defaut. */
export function facelessPlanModel(env = process.env) {
  return String(env.FACELESS_PLAN_MODEL || env.ANTHROPIC_MODEL || DEFAULT_MODEL).trim() || DEFAULT_MODEL;
}

export const FACELESS_DURATIONS = [20, 30, 45, 60];
// Debit observe d une voix ElevenLabs en francais : ~2,6 mots/s.
const WORDS_PER_SECOND = 2.6;
export const MAX_SCENES = 24;
// Plafond de caracteres dits par video (credits ElevenLabs, ~2 min 15 de voix ; une requete v3 en accepte 5 000).
// 1 400 coupait en silence la derniere scene d'une video de ~1 minute (l'appel a l'action).
export const MAX_SPOKEN_CHARS = 3000;

export function normalizeFacelessDuration(value) {
  const n = Number.parseInt(String(value ?? ''), 10);
  return FACELESS_DURATIONS.includes(n) ? n : 30;
}

function clip(value, max) {
  return String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
}

// Les sauts de ligne voulus dans les cartes sont gardes.
function clipMultiline(value, max) {
  return String(value ?? '').replace(/[ \t]+/g, ' ').replace(/\n{2,}/g, '\n').trim().slice(0, max);
}

// Emoji retires des textes a l ecran : l emoji a sa propre place (autocollant),
// le doubler dans la carte la surcharge.
function withoutEmoji(value) {
  return String(value ?? '').replace(/[\p{Extended_Pictographic}\u{FE0F}\u{200D}]/gu, '').replace(/[ \t]{2,}/g, ' ').trim();
}

/**
 * Pur : description de la persona injectee dans le prompt (vide si aucune).
 * Si la persona a une personnalite enregistree (`persona.personality`), sa voix et sa
 * ligne editoriale sont ajoutees (voir personalityBrief.js) ; `withPersonality: false`
 * les retire, pour les usages purement visuels (composition de la DA).
 */
export function describeFacelessPersona(persona, { withPersonality = true } = {}) {
  if (!persona) return '';
  const lines = [
    persona.name ? `Nom : ${persona.name}` : '',
    persona.gender ? `Genre : ${persona.gender === 'MALE' ? 'homme' : 'femme'}` : '',
    persona.niche ? `Niche : ${persona.niche}` : '',
    persona.style ? `Style / ton : ${persona.style}` : '',
    persona.targetAudience ? `Public : ${persona.targetAudience}` : '',
    persona.description ? `Presentation : ${persona.description}` : '',
  ];
  if (withPersonality) lines.push(buildPersonalityBrief(persona.personality));
  return lines.filter(Boolean).join('\n');
}

/** Pur : bloc de consignes sur l avatar, selon qu il s agit d images du pack ou du dessin (ou d aucun avatar). */
function avatarPromptLines(packEntries, noAvatar = false) {
  if (noAvatar && !Object.keys(packEntries || {}).length) {
    return [
      '- Cette direction artistique n a AUCUN avatar : ne renseigne jamais "avatar" (laisse {}) et ne compte pas sur un personnage a l ecran. La mise en page "avatar" reste utilisable pour l appel a l action : elle n affiche alors que le texte.',
    ];
  }
  const ids = Object.keys(packEntries || {});
  if (ids.length) {
    const lines = ids.map((id) => {
      const entry = findCatalogEntry(id);
      return '  - ' + id + ' : ' + (entry?.label || id) + ' (' + (packEntries[id].mode === 'body' ? 'buste' : 'tête seule') + ')';
    });
    return [
      '- "avatar" : { "beats": [{ "at": 0, "expr": "<id>", "flip": false }, ...] } avec UNIQUEMENT ces images d avatar (un id = une image) :',
      ...lines,
      '  Choisis l image qui correspond à ce qui est dit (tête seule pour une simple réaction, buste quand le geste compte). 1 à 3 beats par scène ; le 1er à "at": 0 ; un beat suivant change d image SUR UN MOT ("at": "mot exact de say"). "flip": true retourne l avatar (varie de temps en temps).',
    ];
  }
  const expressions = Object.keys(AVATAR_EXPRESSIONS).filter((e) => e !== 'blink');
  return [
    '- "avatar" : { "mode": "head"|"body", "pose": ' + FACELESS_POSES.map((p) => '"' + p + '"').join('|') + ', "beats": [{ "at": 0, "expr": "...", "flip": false }, ...] }',
    '  expressions possibles : ' + expressions.join(', ') + '. 1 a 2 beats par scene ; le 1er a "at": 0 ; un beat suivant change d expression SUR UN MOT ("at": "mot exact de say").',
    '  L expression suit l emotion de la phrase. "flip": true retourne l avatar (varie de temps en temps).',
  ];
}

/** Pur : bloc de consignes sur les illustrations du dossier de la persona. */
function illustrationPromptLines(illustrations, maxNew) {
  const ids = Object.keys(illustrations || {});
  const lines = ['', 'ILLUSTRATIONS DISPONIBLES (dossier de la persona)'];
  if (ids.length) {
    for (const id of ids) lines.push('- ' + id + ' : ' + (illustrations[id].label || id) + ' (' + (ILLUSTRATION_KINDS[illustrations[id].kind] || illustrations[id].kind) + ')');
  } else {
    lines.push('- aucune');
  }
  lines.push('Logo ou image du dossier montre PENDANT une scene : si le createur demande d afficher un logo (ou une image de la liste) quand un mot est dit, ecris dans le "say" de la scene, JUSTE APRES ces mots, un marqueur [logo : Nom] (Nom = le libelle de la liste ci-dessus, tel quel, jamais un id). Le marqueur n est ni lu ni affiche : la scene montre alors ce logo ; plusieurs marqueurs dans la meme scene = logos qui s ajoutent un a un (6 au plus). Si le logo demande n est pas dans la liste, ecris quand meme le marqueur : le createur sera prevenu. N utilise ce marqueur que sur demande du createur ou pour une marque qu il cite et dont le logo est dans la liste.');
  lines.push('Mise en page "photo" : une image dans un cadre, pour illustrer concretement ce qui est dit (un lieu, un objet, une situation), jamais pour decorer. Au plus une scene "photo" sur trois.');
  if (ids.length >= 2) {
    lines.push('Mise en page "slideshow" : 2 a 5 images de la liste qui se suivent dans le meme cadre, pour parcourir les etapes d une demo ou d une interface. Au plus UNE scene "slideshow" par video. "images" : [{ "id": id EXACT d une illustration, "at": un mot EXACT du texte dit de la scene qui declenche cette image (vide pour la premiere) }], dans l ordre ou elles apparaissent. Laisse "transition" et "imageSound" vides.');
  }
  if (maxNew > 0) {
    lines.push('Tu peux demander AU PLUS ' + maxNew + ' nouvelle(s) image(s) : a la place de "image", mets "newImage": { "kind": "photo" | "illustration" | "mockup", "prompt": "<description EN ANGLAIS, une phrase concrete, sans visage ni texte>" }. Chaque image coute de l argent : ne la demande que si elle apporte vraiment quelque chose, et prefere reutiliser celles de la liste.');
  } else {
    lines.push('Tu n as PAS le droit de demander de nouvelle image : n utilise que les images de la liste, et si aucune ne convient, n utilise pas la mise en page "photo".');
  }
  return lines;
}

/** Pur : consignes de la mise en page « tier » (classement). Jamais proposee sans classement fourni. */
export function tierPromptLines() {
  return [
    'Mise en page "tier" (classement, tier list) : UNIQUEMENT si le brief ou le texte source DONNE un classement (quel outil, quelle marque ou quel element dans quel niveau). N invente JAMAIS un classement, un niveau, un chiffre ni une raison : sans classement fourni par le createur, n utilise pas cette mise en page. Au plus UNE scene "tier" par video.',
    `  "tiers" : de 2 a ${TIER_MAX_ROWS} rangees [{ "label": le niveau, une LETTRE de tier list, "items": [{ "image": ..., "at": ... }] }], la rangee de tete en premier. "label" : "S", "A", "B", "C", "D" (S = le meilleur, D = le pire, comme une tier list ; ${TIER_LABEL_MAX} caracteres max ; laisse vide pour S, A, B, C). "image" : l id EXACT d une illustration de la liste, ou le NOM de la marque (ex. "Stripe") si c est un outil connu dont le logo est dans la bibliotheque. "at" : un mot EXACT du "say" de la scene qui fait entrer ce logo (le nom de l outil quand il est dit). ${TIER_MAX_PER_ROW} logos par rangee et ${TIER_MAX_LOGOS} au total.`,
    '  Le "say" de la scene annonce chaque logo par son nom, dans l ordre des rangees ("Un, Stripe : ..."), pour que le logo entre au bon moment.',
  ];
}

/** Pur : consignes de ton pour la voix clonee (balises Eleven v3 dans le texte dit). */
export function toneTagPromptLines() {
  return [
    '',
    'TON DE LA VOIX (balises)',
    '- La voix est une voix clonee expressive : tu diriges le ton en mettant des BALISES entre crochets DANS le "say", juste avant les mots concernes, par ex. "[curious] Tu savais que 70 % des mails n arrivent jamais ? [excited] Eh oui !".',
    '- Balises autorisees (en anglais, minuscules, ecrites exactement ainsi) : ' + Object.entries(AUDIO_TAGS).map(([tag, desc]) => '[' + tag + '] (' + desc + ')').join(', ') + '.',
    '- Dirige comme un acteur : l accroche est tranchee et nerveuse, un chiffre ou une revelation peut etre [surprised] ou [serious], un aveu [sighs], une pique [sarcastic]. Un ton par idee, pas par mot.',
    '- 0 a 2 balises par scene, pas dans toutes les scenes : quand le ton ne change pas, n en mets pas. Jamais deux balises collees. Jamais de balise dans text, title, word ou items (elles ne servent qu a la voix).',
    '- Evite le ton mou et neutre : prends position, varie le rythme (phrases courtes, pauses) et la ponctuation (? ! ...) pour que la voix ne soit jamais monotone.',
  ];
}

export function buildFacelessPlanSystemPrompt({ targetSeconds = 30, persona = null, captions = true, style = null, packEntries = null, illustrations = null, maxNew = 0, toneTags = false } = {}) {
  const words = Math.round(targetSeconds * WORDS_PER_SECOND);
  const personaText = describeFacelessPersona(persona);
  const da = style || normalizeFacelessStyle({});
  const noAvatarAtAll = da.avatar.kind === 'none' && !Object.keys(packEntries || {}).length;
  const sfxKey = sfxPaletteKey(da);
  const sfxPaletteLabel = (key) => FACELESS_SFX_PALETTES[key]?.label || 'générale';

  return [
    'Tu es scenariste et monteur de videos verticales "faceless" (TikTok, Reels) pour Plotline.',
    noAvatarAtAll
      ? 'La video : une voix off raconte et des cartes affichent les mots cles dans la direction artistique ci-dessous. Aucun avatar, aucun visage filme.'
      : 'La video : une voix off raconte, un avatar illustre reagit avec des expressions,',
    ...(noAvatarAtAll ? [] : ['et des cartes affichent les mots cles dans la direction artistique ci-dessous. Aucun visage filme.']),
    '',
    'DIRECTION ARTISTIQUE (a respecter)',
    describeStyleForPrompt(da),
    '',
    'SCRIPT',
    `- En francais, environ ${words} mots au total (video d environ ${targetSeconds} s).`,
    '- Ton oral, naturel, comme une vraie personne qui parle a sa communaute : phrases courtes, tutoiement.',
    '- La premiere scene est une ACCROCHE forte (promesse, question, contraste) ; la derniere un appel a l action (s abonner, commenter, suivre la suite).',
    '- Une scene = une ou deux phrases dites ("say"). Les sigles s ecrivent normalement (SPF, DKIM).',
    ...(toneTags ? toneTagPromptLines() : []),
    ...TEXT_STYLE_PROMPT_LINES,
    '- Jamais de chiffres de revenus inventes, de promesse de gain garantie, de fausses statistiques.',
    '- Ne cite aucune marque deposee ni logo.',
    personaText ? `\nPERSONA QUI PARLE (respecte son ton et son public) :\n${personaText}` : '\nPas de persona : narratrice neutre, chaleureuse.',
    '',
    'MONTAGE (par scene)',
    '- "layout" parmi :',
    // "label" (etiquette de produit) n est propose que par le modele Herbier.
    ...Object.entries(FACELESS_LAYOUTS).filter(([key]) => (key !== 'label' || da.template === 'herbier') && (key !== 'slideshow' || Object.keys(illustrations || {}).length >= 2)).map(([key, desc]) => `  - ${key} : ${desc}`),
    '- Varie les mises en page, jamais deux fois la meme d affilee sauf "title" pour des chapitres numerotes.',
    '- Le texte a l ecran RESUME, il ne recopie pas la phrase : 2 a 8 mots par carte. Entoure 1 mot cle de **double asterisques** pour le surligner.',
    '- "emoji" : UN seul emoji pertinent, ou rien. Jamais d emoji dans text, title, word ou items.text (il a deja sa place).',
    ...avatarPromptLines(packEntries, noAvatarAtAll),
    '- "image" (layout photo) : l id EXACT d une illustration disponible ; "frame" facultatif : "polaroid", "plain" ou "bare" (capture seule, centree sans cadre : seulement si le createur le demande, ses captures contiennent deja leur fenetre).',
    '- "bg" : le fond de la scene, "main" (fond principal), "alt" (fond secondaire) ou "dark" (fond sombre). Varie les fonds toutes les 2 ou 3 scenes (jamais plus de 2 scenes "dark" d affilee).',
    '- "items" (layout list) : "at" = un mot EXACT du "say" de la scene, dans l ordre ou il est dit.',
    '- "sfx" : le montage ajoute AUTOMATIQUEMENT les sons d\'interface (une carte qui apparait, un element de liste, un tampon, un clic) : n\'en demande pas. Ne propose un bruitage que pour souligner le SENS d\'un mot (une erreur, un echec, de l\'argent, une bonne nouvelle, une idee), [{ "name": ..., "at": "mot exact" }]. Pas de musique de fond. Regles (le montage retire ce qui les enfreint) : une scene sur 3 au plus, un bruitage au plus par scene ; AUCUN bruitage dans une scene de moins de 2 secondes ; jamais sur le premier mot de la scene (donc "at" = un mot EXACT du "say" qui n\'est pas le premier, jamais 0) ; jamais deux fois le meme bruitage de suite ; sinon, aucun.',
    `Bruitages disponibles pour cette direction artistique (${sfxPaletteLabel(sfxKey)}) :`,
    ...sfxPaletteNames(sfxKey).map((name) => `  - ${name} : ${FACELESS_SFX[name]}`),
    captions
      ? '- "captions": true sur TOUTES les scenes (les sous-titres couvrent toute la video ; le texte a l ecran est un resume, pas ce que dit la voix).'
      : '- "captions": false partout (pas de sous-titres).',
    ...illustrationPromptLines(illustrations, maxNew),
    ...tierPromptLines(),
    '',
    'Reponds uniquement avec un objet JSON brut, sans markdown ni commentaire. Forme exacte :',
    '{"title": string, "caption": string (legende du post, 1 a 3 phrases), "hashtags": [string], "scenes": [{"say": string, "layout": string, "text"?: string, "title"?: string, "number"?: string, "word"?: string, "tab"?: string, "tabTone"?: string, "jp"?: string, "code"?: [string], "compare"?: [{"label": string, "value": string}], "series"?: [{"label": string, "value": string}], "image"?: string, "images"?: [{"id": string, "at": string}], "tiers"?: [{"label": string, "items": [{"image": string, "at": string}]}], "newImage"?: {"kind": string, "prompt": string}, "frame"?: string, "emoji"?: string, "items"?: [{"emoji": string, "text": string, "sub"?: string, "tone"?: string, "at": string}], "bg": string, "avatar": {...}, "sfx": [...], "captions": boolean}]}',
  ].join('\n');
}

/** Longueur maximale du texte source (article, notes) accepte pour une video. */
export const MAX_SOURCE_TEXT = 12000;

/**
 * Pur : nettoie un texte source colle par l utilisateur (article en markdown) :
 * retire le frontmatter, les images et les lignes vides en trop. Ne tronque PAS :
 * l appelant refuse un texte trop long plutot que de le couper en silence.
 */
export function normalizeSourceText(value) {
  return String(value || '')
    .replace(/^\uFEFF/, '')
    .replace(/\r\n/g, '\n')
    .replace(/^---\n[\s\S]*?\n---\n/, '')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** Longueur maximale des directives de montage ecrites par le createur. */
export const MAX_DIRECTION = 6000;

/** Pur : directives du createur (prioritaires sur tes habitudes) ajoutees a la demande. */
export function directionBlock(direction) {
  const text = String(direction || '').trim().slice(0, MAX_DIRECTION);
  if (!text) return [];
  return ['', 'DIRECTIVES DU CREATEUR (prioritaires, a appliquer a la lettre : ton, rythme, position, mises en page, fonds, avatar...) :', text];
}

export function buildFacelessPlanUserPrompt(idea, sourceText = '', direction = '') {
  // Notes de montage `[montage : ...]` : retirees des textes, donnees a part comme consigne prioritaire.
  const ideaPart = extractMontageNotes(idea);
  const sourcePart = extractMontageNotes(normalizeSourceText(sourceText).slice(0, MAX_SOURCE_TEXT));
  const directionPart = extractMontageNotes(direction);
  const notes = [...ideaPart.notes, ...sourcePart.notes, ...directionPart.notes];
  const noteLines = montageNotesBlock(notes);
  const cleanIdea = ideaPart.text.trim();
  const source = sourcePart.text;
  direction = directionPart.text;
  if (!source) return [`Idee de la video :\n${cleanIdea}`, ...directionBlock(direction), ...noteLines].join('\n');

  return [
    'Consigne de la video :',
    cleanIdea || '(aucune consigne : choisis toi-meme l angle le plus fort du texte)',
    '',
    'TEXTE SOURCE (matiere premiere : ce n est ni un script a lire, ni un texte a resumer) :',
    '"""',
    source,
    '"""',
    '',
    'Comment l utiliser :',
    '- Ne fais PAS un resume fidele. Choisis UNE seule idee, la plus tranchee du texte, et construis toute la video autour.',
    '- Ouvre par la prise de position la plus nette du texte, dite a l oral et sans precaution (pas de "il me semble", "probablement", "je ne pretends pas").',
    '- Garde un seul exemple concret du texte. Abandonne le reste, meme interessant : une video courte ne tient pas deux idees.',
    '- Si le texte nuance sa position, garde la position et laisse tomber la nuance. Ne prete jamais a l auteur une opinion qu il n exprime pas, et n invente aucun fait absent du texte.',
    '- Termine par une invitation a lire la suite ou a reagir.',
    ...directionBlock(direction),
    ...noteLines,
  ].join('\n');
}

function sanitizeCue(at) {
  if (typeof at === 'number' && Number.isFinite(at)) return Math.max(0, Math.min(at, 30));
  const text = clip(at, 40);
  return text || 0;
}

function sanitizeAvatar(avatar, layout, packIds = []) {
  // Images du pack : seuls les id disponibles sont acceptes (repli : la premiere tete).
  if (packIds.length) {
    const fallback = packIds.find((id) => findCatalogEntry(id)?.mode === 'head') || packIds[0];
    const packBeats = (Array.isArray(avatar?.beats) ? avatar.beats : []).slice(0, 3).map((beat, i) => ({
      at: i === 0 ? 0 : sanitizeCue(beat?.at),
      expr: packIds.includes(beat?.expr) ? beat.expr : fallback,
      flip: beat?.flip === true,
    }));
    return { beats: packBeats.length ? packBeats : [{ at: 0, expr: fallback, flip: false }] };
  }

  const beats = (Array.isArray(avatar?.beats) ? avatar.beats : [])
    .slice(0, 3)
    .map((beat, i) => ({
      at: i === 0 ? 0 : sanitizeCue(beat?.at),
      expr: AVATAR_EXPRESSIONS[beat?.expr] && beat.expr !== 'blink' ? beat.expr : 'neutral',
      flip: beat?.flip === true,
    }));
  return {
    mode: avatar?.mode === 'body' || (avatar?.mode !== 'head' && layout === 'avatar') ? 'body' : 'head',
    pose: FACELESS_POSES.includes(avatar?.pose) ? avatar.pose : 'idle',
    beats: beats.length ? beats : [{ at: 0, expr: 'neutral', flip: false }],
  };
}

/** Pur : nettoie une scene ; renvoie null si elle n a rien a dire. */
export function sanitizeFacelessScene(raw, { captions = true, packIds = [], illustrationIds = [], newBudget = { left: 0 }, allowTags = false, illustrations = null, notices = null } = {}) {
  // Marqueurs [logo : Nom] du texte dit : retires de la voix, convertis en images du dossier de la persona
  // (seulement quand on connait ce dossier). Un nom introuvable est signale (`notices`), jamais ignore en silence.
  // Marqueurs de classement [classe : Nom -> 1] : la scene devient un classement (rangees par niveau), meme principe.
  let tierFromMarkers = false;
  if (typeof raw?.say === 'string' && hasTierMarkers(raw.say)) {
    const found = resolveTierMarkers(raw.say, illustrations || {});
    if (Array.isArray(notices)) notices.push(...found.notices);
    raw = { ...raw, say: found.say };
    if (found.tiers.length) {
      raw = { ...raw, layout: 'tier', tiers: found.tiers };
      tierFromMarkers = true;
    }
  }
  if (illustrations && typeof raw?.say === 'string' && hasImageMarkers(raw.say)) {
    const found = resolveImageMarkers(raw.say, illustrations, { max: LOGO_STACK_MAX_IMAGES });
    if (Array.isArray(notices)) notices.push(...found.notices);
    raw = { ...raw, say: found.say };
    if (tierFromMarkers) {
      // La scene est deja un classement : les marqueurs de logo sont seulement retires du texte dit.
    } else if (found.images.length === 1) {
      raw = { ...raw, layout: 'photo', image: found.images[0].id, newImage: null, frame: '' };
    } else if (found.images.length > 1) {
      raw = { ...raw, layout: 'slideshow', display: 'stack', images: found.images, transition: '', imageSound: '' };
    }
  }
  if (illustrations && !illustrationIds.length) illustrationIds = Object.keys(illustrations);

  // Les balises de ton ne servent qu a la voix clonee : ailleurs elles seraient LUES a voix haute, on les retire.
  // Les **asterisques** servent au texte a l ecran : dans le texte dit ils finiraient dans les sous-titres.
  const written = stripDashPunctuation(stripEmphasis(stripMontageNotes(raw?.say)));
  const spoken = allowTags ? normalizeAudioTags(written) : stripAudioTags(written);
  const say = allowTags ? normalizeAudioTags(clip(spoken, 400)) : clip(spoken, 320);
  if (!say) return null;

  // Ecran compose par Claude : aucun des champs de mise en page, seulement son HTML nettoye et son avatar.
  const free = raw?.layout === FREE_LAYOUT ? sanitizeFreeFields(raw) : null;
  if (free) {
    const expr = packIds.includes(raw?.avatar?.expr) ? raw.avatar.expr : '';
    return {
      say,
      layout: FREE_LAYOUT,
      ...free,
      // `beats` : c est par lui que le moteur charge l image de la pose.
      avatar: expr && !raw?.avatar?.hidden ? { expr, beats: [{ at: 0, expr }] } : { hidden: true },
      items: [],
      sfx: (Array.isArray(raw?.sfx) ? raw.sfx : []).slice(0, 2)
        .filter((s) => Object.hasOwn(FACELESS_SFX, s?.name))
        .map((s) => ({ name: s.name, at: sanitizeCue(s?.at) })),
      captions: Boolean(captions),
      bg: ['main', 'alt', 'dark'].includes(raw?.bg) ? raw.bg : 'main',
    };
  }

  let layout = FACELESS_LAYOUTS[raw?.layout] ? raw.layout : 'avatar';
  const scene = {
    say,
    layout,
    text: clipMultiline(withoutEmoji(stripDashPunctuation(raw?.text)), 110),
    title: clip(withoutEmoji(stripDashPunctuation(raw?.title)), 40),
    number: clip(raw?.number, 3),
    word: clip(withoutEmoji(stripDashPunctuation(raw?.word)), 30),
    // Onglet de la fenetre (modele Fenetre) : un nom de fichier ou d adresse, ignore ailleurs.
    tab: clip(String(raw?.tab ?? '').replace(/[^\p{L}\p{N}._\-/ ]/gu, ''), 24),
    // Type de la notification du modele Dashboard : 'good' (check vert) ou 'info' (pastille bleue) ; vide = croix rouge.
    tabTone: ['good', 'info'].includes(raw?.tabTone) ? raw.tabTone : '',
    // Caractere(s) japonais du modele Hanko (katakana de l accroche, tampon du mot cle) : 4 au plus, jamais d autre alphabet.
    jp: String(raw?.jp ?? '').replace(/[^぀-ヿ㐀-䶿一-鿿]/g, '').slice(0, 4),
    // Pseudo-code affiche par le modele Editeur (6 lignes courtes), ignore ailleurs.
    code: (Array.isArray(raw?.code) ? raw.code : []).slice(0, 12)
      .map((line) => String(line ?? '').replace(/[\u0000-\u001f\u007f]/g, '').replace(/\s+$/, '').slice(0, 32))
      .filter((line) => line.trim())
      .slice(0, 6),
    emoji: clip(raw?.emoji, 8),
    items: (Array.isArray(raw?.items) ? raw.items : []).slice(0, layout === 'label' ? 8 : 4)
      .map((item) => ({ emoji: clip(item?.emoji, 8), text: clip(withoutEmoji(stripDashPunctuation(item?.text)), 40), sub: clip(withoutEmoji(stripDashPunctuation(item?.sub)), 40), tone: ['avoid', 'good', 'watch'].includes(item?.tone) ? item.tone : '', at: sanitizeCue(item?.at) }))
      .filter((item) => item.text),
    sfx: (Array.isArray(raw?.sfx) ? raw.sfx : []).slice(0, 2)
      .filter((s) => Object.hasOwn(FACELESS_SFX, s?.name))
      .map((s) => ({ name: s.name, at: sanitizeCue(s?.at) })),
    // Les sous-titres couvrent TOUTE la video (le texte a l ecran est un resume, pas ce que dit la voix) :
    // ce n est plus un choix de Claude, c est le reglage du formulaire / de la DA.
    captions: Boolean(captions),
  };

  // Courbe du modele Dashboard : jusqu a 8 points { label, value } (valeurs du script seulement).
  if (layout === 'stat') {
    scene.series = (Array.isArray(raw?.series) ? raw.series : []).slice(0, 8)
      .map((row) => ({ label: clip(withoutEmoji(stripDashPunctuation(row?.label)), 10), value: clip(withoutEmoji(row?.value), 16) }))
      .filter((row) => row.label && row.value);
  }

  // Comparaisons { label, value } (stat : avant / apres, jusqu a 3, le modele Fenetre n en montre que deux ;
  // hook : deux petites cartes de metriques du modele Dashboard).
  if (layout === 'stat' || layout === 'hook') {
    scene.compare = (Array.isArray(raw?.compare) ? raw.compare : []).slice(0, 3)
      .map((row) => ({ label: clip(withoutEmoji(stripDashPunctuation(row?.label)), 24), value: clip(withoutEmoji(row?.value), 24) }))
      .filter((row) => row.label && row.value);
  }

  // Mise en page photo : une illustration du dossier, ou (si autorise, dans la limite du budget) une nouvelle image a generer.
  if (layout === 'photo') {
    scene.image = (illustrationIds.includes(raw?.image) || isLibraryLogoId(raw?.image)) ? raw.image : '';
    scene.newImage = null;
    if (!scene.image && newBudget.left > 0 && raw?.newImage && typeof raw.newImage === 'object') {
      const prompt = clip(raw.newImage.prompt, MAX_ILLUSTRATION_PROMPT);
      if (prompt.length >= 8) {
        scene.newImage = { kind: Object.hasOwn(ILLUSTRATION_KINDS, raw.newImage.kind) && raw.newImage.kind !== 'logo' ? raw.newImage.kind : 'photo', prompt };
        newBudget.left -= 1;
      }
    }
    scene.frame = ['polaroid', 'plain', 'bare'].includes(raw?.frame) ? raw.frame : '';
  }

  // Defile d images : 2 a 5 images du dossier, dans l ordre, chacune declenchee par un mot dit (la premiere des le debut).
  // Une seule image valide : c est une scene photo ; aucune : la scene retombe sur "avatar" (voir plus bas).
  if (layout === 'slideshow') {
    const seen = new Set();
    // Affichage : une image a la fois (defaut) ou images qui s ajoutent (logos, jusqu a 6).
    scene.display = raw?.display === 'stack' ? 'stack' : 'replace';
    scene.images = (Array.isArray(raw?.images) ? raw.images : []).slice(0, 12)
      .map((entry) => ({ id: String(entry?.id ?? entry?.image ?? ''), at: sanitizeCue(entry?.at) }))
      .filter((entry) => (illustrationIds.includes(entry.id) || isLibraryLogoId(entry.id)) && !seen.has(entry.id) && seen.add(entry.id))
      .slice(0, scene.display === 'stack' ? LOGO_STACK_MAX_IMAGES : SLIDESHOW_MAX_IMAGES);
    scene.transition = Object.hasOwn(FACELESS_SLIDESHOW_TRANSITIONS, raw?.transition) ? raw.transition : 'fade';
    scene.imageSound = raw?.imageSound === 'none' ? 'none' : (Object.hasOwn(FACELESS_SFX, raw?.imageSound) ? raw.imageSound : '');
    scene.frame = ['polaroid', 'plain', 'bare'].includes(raw?.frame) ? raw.frame : '';
    if (scene.images.length === 1) {
      layout = 'photo';
      scene.layout = 'photo';
      scene.image = scene.images[0].id;
      scene.newImage = null;
      delete scene.images;
      delete scene.transition;
      delete scene.imageSound;
      delete scene.display;
    }
  }

  // Classement : 2 a 5 rangees de logos (dossier de la persona ou bibliotheque), chacun declenche par un mot dit.
  // « image » peut etre un id ou le NOM d une marque ; un nom introuvable est signale (`notices`), jamais ignore en silence.
  if (layout === 'tier') {
    const isId = (id) => illustrationIds.includes(id) || isLibraryLogoId(id);
    const resolveRef = (ref) => {
      const value = String(ref ?? '').trim();
      if (!value) return '';
      return isId(value) ? value : (findIllustrationByName(value, illustrations || {}) || libraryLogoIdFor(value));
    };
    const rows = (Array.isArray(raw?.tiers) ? raw.tiers : []).slice(0, TIER_MAX_ROWS).map((row) => ({
      label: row?.label,
      items: (Array.isArray(row?.items) ? row.items : []).map((entry) => {
        const ref = entry?.image ?? entry?.id;
        const image = resolveRef(ref);
        if (!image && String(ref ?? '').trim() && Array.isArray(notices)) {
          notices.push(`Logo « ${clip(ref, 40)} » introuvable pour le classement (ni dans le dossier de la persona, ni dans la bibliothèque de logos) : importe-le dans le dossier (type « Logo de marque »).`);
        }
        return { image, at: entry?.at };
      }),
    }));
    scene.tiers = sanitizeTiers(rows, { validImage: isId, cue: sanitizeCue, text: (value, max) => clip(withoutEmoji(stripDashPunctuation(value)), max) });
  }

  // Une mise en page sans son contenu obligatoire retombe sur "avatar".
  const incomplete = (layout === 'hook' && !scene.text)
    || (layout === 'slideshow' && (scene.images || []).length < 2)
    || (layout === 'tier' && !(scene.tiers || []).length)
    || (layout === 'photo' && !scene.image && !scene.newImage)
    || (layout === 'title' && !scene.title)
    || ((layout === 'list' || layout === 'label') && scene.items.length < 2)
    || ((layout === 'word' || layout === 'logo' || layout === 'stat') && !scene.word);
  if (incomplete) {
    layout = 'avatar';
    scene.layout = layout;
    scene.text = scene.text || scene.title || scene.word;
    delete scene.image;
    delete scene.newImage;
    delete scene.images;
    delete scene.tiers;
    delete scene.transition;
    delete scene.imageSound;
    delete scene.display;
    delete scene.frame;
    delete scene.compare;
    delete scene.series;
  }

  scene.avatar = sanitizeAvatar(raw?.avatar, layout, packIds);
  scene.bg = ['main', 'alt', 'dark'].includes(raw?.bg) ? raw.bg : 'main';
  return scene;
}

/** Pur : plan complet nettoye. Leve une erreur si moins de 2 scenes exploitables. */
export function sanitizeFacelessPlan(raw, { captions = true, packIds = [], illustrationIds = [], maxNew = 0, maxScenes = MAX_SCENES, maxChars = MAX_SPOKEN_CHARS, allowTags = false, illustrations = null } = {}) {
  const scenes = [];
  const notices = [];
  const newBudget = { left: Math.max(0, Math.min(Number(maxNew) || 0, MAX_NEW_PER_VIDEO)) };
  let spokenChars = 0;

  for (const candidate of (Array.isArray(raw?.scenes) ? raw.scenes : []).slice(0, maxScenes)) {
    const scene = sanitizeFacelessScene(candidate, { captions, packIds, illustrationIds, newBudget, allowTags, illustrations, notices });
    if (!scene) continue;
    if (spokenChars + stripAudioTags(scene.say).length > maxChars) break;
    // Une scene sans aucun mot (ponctuation seule) casserait la repartition des mots.
    if (!countSpokenTokens(scene.say)) continue;
    spokenChars += stripAudioTags(scene.say).length + 1;
    scenes.push(scene);
  }

  if (scenes.length < 2) throw new Error('Plan de montage inexploitable (moins de 2 scenes)');

  return {
    title: clip(stripDashPunctuation(raw?.title), 80),
    caption: clipMultiline(stripDashPunctuation(raw?.caption), 600),
    hashtags: (Array.isArray(raw?.hashtags) ? raw.hashtags : []).slice(0, 8)
      .map((tag) => clip(tag, 40).replace(/^#?/, '#').replace(/\s+/g, ''))
      .filter((tag) => tag.length > 1),
    theme: 'papercraft-pastel',
    scenes,
    // « Ouverture en grande phrase » coupee par le createur ; absent = active (le reglage suit la video).
    ...(raw?.opening === false ? { opening: false } : {}),
    // Avertissements a montrer au createur (ex. un logo demande qui n est pas dans le dossier) ; absent s il n y en a pas.
    ...(notices.length ? { notices: [...new Set(notices)] } : {}),
  };
}

/** Pur : les nouvelles images demandees par un plan : [{ sceneIndex, kind, prompt }]. */
export function collectNewImageRequests(plan) {
  return (plan?.scenes || [])
    .map((scene, sceneIndex) => (scene?.newImage ? { sceneIndex, kind: scene.newImage.kind, prompt: scene.newImage.prompt } : null))
    .filter(Boolean);
}

/**
 * Pur : range les images generees dans le plan. `results[sceneIndex]` = id de la
 * nouvelle illustration, ou rien si la generation a echoue : la scene retombe
 * alors sur une scene "avatar" avec son texte (la video se fait quand meme).
 */
export function applyNewImages(plan, results) {
  return {
    ...plan,
    scenes: plan.scenes.map((scene, index) => {
      if (!scene.newImage) return scene;
      const { newImage, ...rest } = scene;
      const id = results?.[index];
      if (id) return { ...rest, image: id };
      const { image, frame, ...fallback } = rest;
      return { ...fallback, layout: 'avatar', text: fallback.text || fallback.title || '' };
    }),
  };
}

/** Pur : extrait l objet JSON de la reponse de Claude. */
export function parseFacelessPlanResponse(rawText) {
  const text = String(rawText || '').trim()
    .replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start === -1 || end <= start) throw new Error('Reponse de Claude sans JSON');
  return JSON.parse(text.slice(start, end + 1));
}

async function askClaudeForPlan({ system, userContent, captions, packIds, illustrationIds, illustrations = null, maxNew, allowTags = false, apiKey, createMessage }) {
  const key = String(apiKey || process.env.ANTHROPIC_API_KEY || '').trim();
  if (!createMessage && !key) throw new Error('ANTHROPIC_API_KEY non configuree');

  const request = {
    model: facelessPlanModel(),
    max_tokens: MAX_TOKENS,
    system,
    messages: [{ role: 'user', content: userContent }],
  };
  const response = await (createMessage ? createMessage(request) : new Anthropic({ apiKey: key }).messages.create(request));
  const text = (response?.content || []).filter((b) => b?.type === 'text').map((b) => b.text).join('\n');

  return sanitizeFacelessPlan(parseFacelessPlanResponse(text), { captions, packIds, illustrationIds, maxNew, allowTags, illustrations });
}

/** Appel Claude. `createMessage` est injectable (tests). */
export async function generateFacelessPlan({ idea, sourceText = '', direction = '', persona, targetSeconds, captions = true, style = null, packEntries = null, illustrations = null, maxNew = 0, toneTags = false, apiKey, createMessage } = {}) {
  return askClaudeForPlan({
    system: buildFacelessPlanSystemPrompt({ targetSeconds: normalizeFacelessDuration(targetSeconds), persona, captions, style, packEntries, illustrations, maxNew, toneTags }),
    userContent: buildFacelessPlanUserPrompt(idea, sourceText, direction),
    allowTags: toneTags,
    captions,
    packIds: Object.keys(packEntries || {}),
    illustrationIds: Object.keys(illustrations || {}),
    illustrations: illustrations || {},
    maxNew,
    apiKey,
    createMessage,
  });
}

// --- Retouches --------------------------------------------------------------

/** Pur : le plan tel qu on le montre a Claude (sans champs internes vides). */
export function planForEditing(plan) {
  // Le fond principal est la valeur par defaut : inutile de l afficher a Claude.
  const compact = (value) => (Array.isArray(value) ? value.length > 0 : value !== '' && value != null && value !== false && value !== 'main');
  return {
    title: plan?.title || '',
    caption: plan?.caption || '',
    hashtags: plan?.hashtags || [],
    scenes: (plan?.scenes || []).map((scene) => Object.fromEntries(
      ['say', 'layout', 'text', 'title', 'number', 'word', 'tab', 'tabTone', 'jp', 'code', 'emoji', 'items', 'compare', 'series', 'image', 'images', 'tiers', 'display', 'transition', 'imageSound', 'frame', 'bg', 'avatar', 'sfx']
        .filter((key) => key === 'say' || key === 'layout' || key === 'avatar' || compact(scene[key]))
        .map((key) => [key, scene[key]]),
    )),
  };
}

/**
 * Pur : le texte dit a-t-il change (sinon la voix existante est reutilisee) ?
 * On compare le script COMPLET, tel qu il est lu par la voix : couper une scene
 * en deux sans changer un mot garde la meme voix (les mots se repartissent
 * entre scenes par leur nombre).
 */
/**
 * Pur : "ma voix" : le texte dit est FIGE (c est l enregistrement). Si Claude ou un nettoyage a retouche la
 * forme des mots (un chiffre a la place d un nombre ecrit en lettres, une virgule...) sans en changer le NOMBRE,
 * on remet les mots d origine dans les scenes du nouveau plan (ses coupes entre scenes sont gardees).
 * Si le nombre de mots differe, le plan est rendu tel quel (changement de texte reel : refuse en aval).
 */
export function restoreSpokenText(nextPlan, originalPlan) {
  const tokensOf = (say) => String(say || '').split(/\s+/).filter(Boolean);
  const original = (originalPlan?.scenes || []).flatMap((scene) => tokensOf(scene.say));
  const counts = (nextPlan?.scenes || []).map((scene) => tokensOf(scene.say).length);
  if (!original.length || counts.reduce((sum, n) => sum + n, 0) !== original.length) return nextPlan;

  let cursor = 0;
  return {
    ...nextPlan,
    scenes: nextPlan.scenes.map((scene, i) => {
      const say = original.slice(cursor, cursor + counts[i]).join(' ');
      cursor += counts[i];
      return { ...scene, say };
    }),
  };
}

export function spokenTextChanged(previousPlan, nextPlan) {
  // Les asterisques ne se disent pas : les retirer d une video deja faite ne regenere pas la voix. Comparaison mot a mot
  // (un mot compose uniquement d asterisques changerait le decompte des mots : la, la voix est bien regeneree).
  const spoken = (plan) => (plan?.scenes || []).flatMap((scene) => String(scene.say || '').split(/\s+/).filter(Boolean))
    .map((token) => token.replace(/\*+/g, '')).join(' ');
  return spoken(previousPlan) !== spoken(nextPlan);
}

export function buildFacelessRetouchSystemPrompt({ targetSeconds = 30, persona = null, captions = true, style = null, packEntries = null, illustrations = null, toneTags = false } = {}) {
  return [
    buildFacelessPlanSystemPrompt({ targetSeconds, persona, captions, style, packEntries, illustrations, maxNew: 0, toneTags }),
    '',
    'RETOUCHE',
    'Tu ne crees pas une nouvelle video : tu RETOUCHES un plan existant selon la consigne de l utilisateur.',
    '- Applique la consigne precisement, et ne change RIEN d autre (meme ordre de scenes, memes textes, memes expressions, memes bruitages ailleurs).',
    '- Ne modifie le texte dit ("say") QUE si la consigne porte sur ce qui est dit (script, ton, duree, une phrase precise). Sinon recopie chaque "say" a l identique, caractere pour caractere : la voix deja enregistree sera reutilisee.',
    '- Si tu modifies un "say", verifie que les reperes "at" de cette scene citent toujours des mots exacts de la nouvelle phrase.',
    ...(toneTags ? ['- Une consigne de TON ("plus d energie", "plus tranchant", "moins mou", "etonne-toi sur le chiffre") se traite en changeant les balises de ton et la ponctuation du "say" concerne, et au besoin en reecrivant la phrase pour qu elle prenne position. Tu peux alors modifier le "say" (la voix sera regeneree).'] : []),
    '- "Plus long a l ecran", "trop rapide" sur un element : ajuste son repere "at" (plus tot) ou separe la scene en deux scenes.',
    '- Renvoie le plan COMPLET, dans la meme forme JSON que d habitude.',
  ].join('\n');
}

export function buildFacelessRetouchUserPrompt(plan, instruction) {
  return [
    'Plan actuel :',
    JSON.stringify(planForEditing(plan)),
    '',
    'Consigne de retouche :',
    String(instruction || '').trim(),
  ].join('\n');
}

/** Retouche d un plan par Claude. `createMessage` est injectable (tests). */
export async function retouchFacelessPlan({ plan, instruction, persona, targetSeconds, captions = true, style = null, packEntries = null, illustrations = null, toneTags = false, apiKey, createMessage } = {}) {
  if (!String(instruction || '').trim()) throw new Error('Consigne de retouche vide');
  return askClaudeForPlan({
    system: buildFacelessRetouchSystemPrompt({ targetSeconds: normalizeFacelessDuration(targetSeconds), persona, captions, style, packEntries, illustrations, toneTags }),
    userContent: buildFacelessRetouchUserPrompt(plan, instruction),
    allowTags: toneTags,
    captions,
    packIds: Object.keys(packEntries || {}),
    illustrationIds: Object.keys(illustrations || {}),
    illustrations: illustrations || {},
    maxNew: 0,
    apiKey,
    createMessage,
  });
}
