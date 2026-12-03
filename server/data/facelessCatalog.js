/**
 * Catalogue du format "video faceless" : voix proposees, bruitages connus,
 * mises en page et expressions que Claude a le droit d utiliser.
 */

// Voix ElevenLabs "premade" qui parlent francais (verifie sur le compte le
// 2026-10-08). La premiere est la voix par defaut.
export const FACELESS_VOICES = [
  { id: 'cgSgspJ2msm6clMCkdW9', label: 'Jessica — jeune, pétillante', gender: 'female' },
  { id: 'FGY2WhTYpPnrIDTdsKH5', label: 'Laura — enthousiaste, piquante', gender: 'female' },
  { id: 'EXAVITQu4vr4xnSDxMaL', label: 'Sarah — posée, rassurante', gender: 'female' },
  { id: 'XrExE9yKIg1WjnnlVkGX', label: 'Matilda — pédagogue, énergique', gender: 'female' },
  { id: 'Xb7hH8MSUJpSbSDYk0k2', label: 'Alice — claire, éducative', gender: 'female' },
  { id: 'bIHbv24MWmeRgasZH58o', label: 'Will — détendu, optimiste', gender: 'male' },
  { id: 'iP95p4xoKVk53GoZ742B', label: 'Chris — naturel, accessible', gender: 'male' },
  { id: 'cjVigY5qzO86Huf0OWal', label: 'Eric — calme, confiant', gender: 'male' },
  { id: 'JBFqnCBsd6RMkjVDRZzb', label: 'George — conteur chaleureux', gender: 'male' },
];

export const DEFAULT_FACELESS_VOICE_ID = FACELESS_VOICES[0].id;

export function findFacelessVoice(voiceId) {
  return FACELESS_VOICES.find((voice) => voice.id === voiceId) || null;
}

// Bruitages generiques. Les fichiers vivent dans FACELESS_SFX_DIR (non suivis
// par Git : licence du pack a verifier avant toute distribution). Un fichier
// absent est simplement ignore au mixage.
export const FACELESS_SFX = {
  'paper/paper-cutout-place': 'papier pose (apparition d une carte)',
  'paper/paper-slide': 'papier qui glisse (entree laterale)',
  'paper/paper-flip': 'page tournee (nouveau chapitre)',
  'paper/sticker-peel': 'autocollant decolle (element de liste)',
  'paper/stamp-thump': 'tampon (affirmation forte)',
  'paper/scissors-snip': 'coup de ciseaux (coupe, rupture)',
  'paper/pencil-scribble': 'crayon (on note, on ecrit)',
  'paper/swish-soft': 'souffle doux (transition)',
  'girly/sparkle-twinkle': 'scintillement (bonne nouvelle)',
  'girly/sparkle-wand': 'baguette magique (revelation)',
  'girly/kawaii-pop': 'pop mignon (apparition)',
  'girly/heart-boop': 'coeur (amour, communaute)',
  'girly/cash-cute': 'caisse mignonne (argent gagne)',
  'girly/coin-spin': 'piece qui tourne (argent)',
  'girly/chime-ding-soft': 'ding doux (idee, validation)',
  'girly/harp-gliss': 'harpe (reve, projection)',
  'girly/cute-boing': 'boing (surprise legere)',
  'girly/mouse-click-soft': 'clic de souris',
  'ui/pop': 'pop (apparition rapide)',
  'transitions/whoosh-short': 'whoosh court (changement de sujet)',
  'fail-error/nope': 'nope (erreur a eviter)',
  'tension/clock-ticking-a': 'horloge (urgence)',
  'tech/key-tap': 'frappe de touche (on tape, on ecrit)',
  'tech/terminal-blip': 'bip de terminal (une ligne s affiche)',
  'tech/confirm': 'confirmation, deux notes montantes (c est valide)',
  'tech/error-buzz': 'buzz grave (ca echoue)',
  'tech/boot-sweep': 'balayage montant (demarrage, revelation)',
  'tech/data-tick': 'tic sec (une donnee, un chiffre)',
  'impact/hit': 'impact sourd (affirmation tranchante)',
};

export const FACELESS_LAYOUTS = {
  hook: 'accroche : grande carte de texte (champ text) + emoji optionnel, avatar tete en bas',
  title: 'chapitre : number (ex "1") + title + text court + emoji optionnel',
  list: 'liste : title + items [{emoji, text, at}] (2 a 4 items) qui apparaissent sur un mot',
  avatar: 'avatar en buste qui monte du bas + courte carte text en haut ; ideal pour l appel a l action',
  word: 'un seul mot (champ word, 12 caracteres max) en tres grand + emoji optionnel',
  photo: 'image dans un cadre (polaroid) pour illustrer concretement ce qui est dit : champ image (id d une illustration disponible) + champ text (legende de 1 a 5 mots)',
  slideshow: 'defile d images : 2 a 5 images du dossier qui se suivent dans le meme cadre (champ images [{id, at}] : id d une illustration disponible, at = mot EXACT du texte dit qui declenche l image, vide pour la premiere) + champ text facultatif (legende) ; pour parcourir les etapes d une demo ou d une interface',
  tier: 'classement (tier list) : champ tiers = 2 a 5 rangees [{label, items: [{image, at}]}], label = niveau ("1" a "4" par defaut, 12 caracteres max), image = id EXACT d une illustration disponible, at = mot EXACT du texte dit qui fait entrer le logo ; 8 logos au plus, 3 par rangee ; UNIQUEMENT un classement que le brief ou le texte source donne, jamais invente (modeles Fenetre et Dashboard ; ailleurs : logos qui defilent)',
  logo: 'carte de nom pour une marque, un outil ou un service cite (champ word = le nom, emoji = son icone, tres courts)',
  label: 'etiquette de produit decryptee ligne par ligne (modele Herbier seulement) : title = libelle, tab = contenance ("Shampoing · 250 ml"), items [{text: ingredient dans l ordre de l etiquette, tone: avoid|good|watch, sub: mot court de la pastille, at}] (4 a 8), text = verdict',
  stat: 'chiffre cle : word = le chiffre (8 caracteres max, ex "×15", "4 s", "-30 %"), text court facultatif, compare facultatif [{label, value}] (2 ou 3, ex "sans cache" / "27,9 ms") ; UNIQUEMENT des chiffres presents dans le script ou le texte source, jamais inventes',
};

export const FACELESS_POSES = ['idle', 'wave', 'point'];

// Defile d images : animation du passage d une image a la suivante, et nombre maximal d images.
export const FACELESS_SLIDESHOW_TRANSITIONS = { fade: 'Fondu', cut: 'Coupe franche', zoom: 'Zoom', wipe: 'Balayage' };
export const SLIDESHOW_MAX_IMAGES = 5;

// Defile d images, mode d affichage : une image a la fois (la suivante REMPLACE la precedente, par defaut) ou images qui
// S'AJOUTENT cote a cote au fil de la voix (logos de marques). Le second n est dessine que par les modeles qui le
// declarent (`logoStack` dans le registre ENGINES de facelessTemplate.js) ; les autres retombent sur « une a la fois ».
export const FACELESS_SLIDESHOW_DISPLAYS = { replace: 'Une image à la fois (la suivante remplace la précédente)', stack: 'Les images s’ajoutent côte à côte (logos)' };
export const LOGO_STACK_MAX_IMAGES = 6;
