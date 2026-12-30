import { sanitizeFreeCss, sanitizeFreeHtml } from './facelessFree.js';
import { stripDashPunctuation } from './textStyleRules.js';

// Video B-roll : une voix off posee sur un montage de PLANS, chacun porte par une phrase.
//  - plan "face"  : la persona a l ecran (clip Omni Flash, camera FIXE). Deux facons, au choix par plan :
//      * "voiceover" (defaut) : bouche fermee, la voix off ElevenLabs est posee dessus ; elle peut faire une ACTION (boire, emincer...) ;
//      * "spoken"             : elle DIT la phrase face camera, avec la voix d Omni Flash (le modele n accepte aucun audio exterieur,
//                               donc cette voix est DIFFERENTE de la voix ElevenLabs) ;
//  - plan "image" : une image generee (objets, decors, jamais de visage ni de texte) animee par ffmpeg.
// Ce fichier est PUR (aucun appel reseau) : il sert au serveur ET a la page (estimation du cout avant de payer).

export const BROLL_MIN_SEGMENTS = 3;
export const BROLL_MAX_SEGMENTS = 10;
export const BROLL_MAX_FACE_SEGMENTS = 6;
export const BROLL_MAX_IMAGE_SEGMENTS = 8;
export const BROLL_MAX_SAY = 180;
export const BROLL_MAX_TOTAL_SAY = 1100;
export const BROLL_MAX_PROMPT = 500;
// Description FRANCAISE d une image dessinee par Claude : elle porte le texte exact a afficher, donc plus longue.
export const BROLL_MAX_DRAWING_PROMPT = 800;
const MAX_THUMB = 60000;
export const BROLL_MAX_ACTION = 200;
export const BROLL_MAX_SPOKEN_SEGMENTS = 3;
export const BROLL_MAX_LIPSYNC_SEGMENTS = 3;
export const BROLL_MAX_KLINGVOICE_SEGMENTS = 3;
export const BROLL_MAX_OVERLAYS = 4;
export const BROLL_MAX_OVERLAYS_PER_SEGMENT = 2;

// Facon dont un plan visage est porte par le son.
export const BROLL_SPEECH_MODES = { voiceover: 'Voix off', spoken: 'Parlé face caméra', lipsync: 'Parlé, même voix (synchro Kling)', klingvoice: 'Parlé selfie, voix Kling' };
// Modele qui produit un plan visage. Omni Flash par defaut ; Kling est propose mais PAS branche (voir validateBrollPlan).

export const BROLL_KINDS = { face: 'Visage', image: 'Image' };

// Mouvements d une image fixe. L ordre sert aussi de rotation par defaut (jamais deux fois le meme de suite).
export const BROLL_MOTIONS = {
  pan_right: 'Glissement vers la droite',
  pan_down: 'Glissement vers le bas',
  zoom_out: 'Zoom arrière lent',
  pan_left: 'Glissement vers la gauche',
  pan_up: 'Glissement vers le haut',
};
const MOTION_ROTATION = Object.keys(BROLL_MOTIONS);
// Choix manuel seulement (jamais dans la rotation ni dans les propositions de Claude) : une image dessinee avec du texte se lit mal quand elle bouge.
export const BROLL_NO_MOTION = 'none';
export const BROLL_MOTION_CHOICES = { ...BROLL_MOTIONS, [BROLL_NO_MOTION]: 'Aucun mouvement' };

// Source d une image : l IA d images (defaut) ou un dessin de Claude (HTML + CSS rendu en image par le navigateur du serveur).
export const BROLL_IMAGE_SOURCES = { ai: 'IA d’images', claude: 'Dessinée par Claude' };
// Formats d un dessin : plan image (et incrustation plein ecran) = 1080 x 1920, petite incrustation = carre.
export const BROLL_DRAWING_FORMATS = { story: { width: 1080, height: 1920 }, square: { width: 1080, height: 1080 } };

// Une voix francaise lit ~20 caracteres par seconde (mesure) : 17 est une estimation prudente, c est un MAJORANT du cout.
export const SPEECH_CHARS_PER_SECOND = 17;
export const SEGMENT_PAD_SECONDS = 0.2;
const MIN_SEGMENT_SECONDS = 1.4;

// Tarifs indicatifs (a verifier sur la console Google) : Omni Flash 12 $ / M de jetons video, 5 792 jetons par seconde a 720p.
export const BROLL_COST = {
  faceClipPerSecond: 0.0695,
  faceClipFixed: 0.01,
  startImage: 0.14,
  image: 0.05,
  // Un dessin de Claude : un appel texte (quelques milliers de jetons) puis un rendu local gratuit. Tarif INDICATIF
  // (3 $ / 15 $ par million de jetons, a verifier) : la route d apercu renvoie les jetons reels de chaque appel.
  drawing: 0.02,
  // Un plan parle depasse souvent un peu sa phrase estimee : marge payee en plus (secondes).
  spokenMarginSeconds: 1,
  // Synchro labiale Kling : tarif NON verifie (a lire dans la console Kling apres le premier essai : `final_unit_deduction`).
  lipSyncPerSecond: 0.12,
  // Kling 4.0 Flash, son natif : 0,6 unite par seconde en 720p (doc Kling du 2026-12-21) ; 1 unite = environ 0,14 $ (deduit d un repere tiers, A VERIFIER).
  klingUnitsPerSecond: 0.6,
  klingUsdPerUnit: 0.14,
  minFaceClipSeconds: 3,
  maxFaceClipSeconds: 15,
};

export const BROLL_FACE_STRATEGIES = {
  single: 'Un seul clip',
  separate: 'Un clip par plan',
};

const clip = (value, max) => String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const round2 = (value) => Math.round(value * 100) / 100;

function normalizeMotion(value, fallback) {
  return Object.hasOwn(BROLL_MOTION_CHOICES, value) ? value : fallback;
}

/** Format du dessin d un plan image ou d une incrustation (`size`). Pur. */
export function drawingFormat(item, { overlay = false } = {}) {
  return overlay && item?.size !== 'full' ? 'square' : 'story';
}

/** Cle d un dessin : le format ET la description qui l ont produit. Une cle differente = apercu perime. Pur. */
export const drawingSourceKey = (format, prompt) => `${format}|${String(prompt || '').replace(/\s+/g, ' ').trim()}`;

/** Pur : le dessin enregistre correspond-il a la description et au format actuels ? */
export function isDrawingFresh(item, { overlay = false } = {}) {
  const drawing = item?.drawing;
  if (item?.imageSource !== 'claude' || !drawing?.html) return false;
  return drawing.source === drawingSourceKey(drawingFormat(item, { overlay }), item.drawingPrompt);
}

/** Dessin nettoye : le HTML et le CSS repassent par les listes blanches de la video faceless (rien d executable). Ne leve jamais. */
export function sanitizeDrawing(raw) {
  const html = sanitizeFreeHtml(raw?.html).trim();
  if (!html) return null;
  const thumb = typeof raw?.thumb === 'string' && /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(raw.thumb) && raw.thumb.length <= MAX_THUMB ? raw.thumb : '';
  return { html, css: sanitizeFreeCss(raw?.css), source: clip(raw?.source, BROLL_MAX_DRAWING_PROMPT + 20), ...(thumb ? { thumb } : {}) };
}

/** Champs de source d image communs aux plans image et aux incrustations. Rien n est ajoute pour « IA d images » (anciens plans identiques). */
function sanitizeImageSource(item, { overlay = false } = {}) {
  const claude = item?.imageSource === 'claude';
  const drawingPrompt = clip(item?.drawingPrompt, BROLL_MAX_DRAWING_PROMPT);
  const drawing = sanitizeDrawing(item?.drawing);
  // Changer de source n efface rien : la description francaise et le dessin restent dans le plan quand on repasse a « IA d images ».
  if (!claude && !drawingPrompt && !drawing) return {};
  return {
    ...(claude ? { imageSource: 'claude' } : {}),
    drawingPrompt,
    ...(claude && overlay && item?.size === 'full' ? { size: 'full' } : {}),
    ...(drawing ? { drawing } : {}),
  };
}

/** Incrustations d un plan visage : petites images posees sur la video au moment d un mot. Ne leve jamais. */
export function sanitizeOverlays(raw) {
  return (Array.isArray(raw) ? raw : []).slice(0, BROLL_MAX_OVERLAYS_PER_SEGMENT).map((item) => ({
    cue: clip(item?.cue, 40),
    imagePrompt: clip(item?.imagePrompt, BROLL_MAX_PROMPT),
    seconds: Math.min(4, Math.max(1.5, Number(item?.seconds) || 2.4)),
    ...sanitizeImageSource(item, { overlay: true }),
  }));
}

/**
 * Plan nettoye : types valides, textes bornes, mouvements varies. Ne leve jamais.
 * Un plan "image" sans description d image ou sans phrase est garde tel quel : `validateBrollPlan` le signale.
 */
export function sanitizeBrollPlan(raw) {
  const source = raw && typeof raw === 'object' ? raw : {};
  const rawSegments = Array.isArray(source.segments) ? source.segments : [];
  const segments = [];
  let lastMotion = '';
  let imageCount = 0;

  for (const item of rawSegments.slice(0, BROLL_MAX_SEGMENTS)) {
    const say = stripDashPunctuation(clip(item?.say, BROLL_MAX_SAY));
    const kind = item?.kind === 'face' ? 'face' : 'image';
    if (kind === 'face') {
      segments.push({
        kind,
        say,
        action: clip(item?.action, BROLL_MAX_ACTION),
        speech: item?.speech === 'spoken' ? 'spoken' : item?.speech === 'lipsync' ? 'lipsync' : item?.speech === 'klingvoice' ? 'klingvoice' : 'voiceover',
        model: 'omni',
        overlays: sanitizeOverlays(item?.overlays),
      });
      lastMotion = '';
      continue;
    }
    // Mouvement par defaut : on tourne dans la liste en evitant de repeter le precedent.
    let fallback = MOTION_ROTATION[imageCount % MOTION_ROTATION.length];
    if (fallback === lastMotion) fallback = MOTION_ROTATION[(imageCount + 1) % MOTION_ROTATION.length];
    const motion = normalizeMotion(item?.motion, fallback);
    imageCount += 1;
    lastMotion = motion;
    segments.push({ kind, say, motion, imagePrompt: clip(item?.imagePrompt, BROLL_MAX_PROMPT), ...sanitizeImageSource(item) });
  }

  return {
    title: clip(source.title, 80),
    caption: stripDashPunctuation(clip(source.caption, 600)),
    // Sous-titres posés sur la vidéo terminée, blancs par défaut ou jaunes.
    subtitles: source.subtitles === true,
    subtitleColor: source.subtitleColor === 'yellow' ? 'yellow' : 'white',
    segments,
  };
}

/** Pur : assez de plans ? Deux suffisent quand les deux sont des selfies parlés (chacun porte sa phrase et son image). */
export function hasEnoughSegments(segments) {
  if (segments.length >= BROLL_MIN_SEGMENTS) return true;
  return segments.length === 2 && segments.every((segment) => segment?.kind === 'face' && segment?.speech === 'klingvoice');
}

/**
 * Erreurs bloquantes d un plan avant generation (messages destines a l utilisateur). Pur.
 * `hasFaceRef` : la persona choisie a une fiche de reference visage (indispensable pour un plan visage).
 */
export function validateBrollPlan(plan, { hasFaceRef = false } = {}) {
  const errors = [];
  const segments = Array.isArray(plan?.segments) ? plan.segments : [];
  if (!hasEnoughSegments(segments)) errors.push(`Il faut au moins ${BROLL_MIN_SEGMENTS} plans.`);
  if (segments.length > BROLL_MAX_SEGMENTS) errors.push(`${BROLL_MAX_SEGMENTS} plans au maximum.`);

  const faceCount = segments.filter((segment) => segment.kind === 'face').length;
  const imageCount = segments.length - faceCount;
  if (faceCount > BROLL_MAX_FACE_SEGMENTS) errors.push(`${BROLL_MAX_FACE_SEGMENTS} plans visage au maximum.`);
  if (imageCount > BROLL_MAX_IMAGE_SEGMENTS) errors.push(`${BROLL_MAX_IMAGE_SEGMENTS} images au maximum.`);
  const spokenCount = segments.filter((segment) => segment.kind === 'face' && segment.speech === 'spoken').length;
  if (spokenCount > BROLL_MAX_SPOKEN_SEGMENTS) errors.push(`${BROLL_MAX_SPOKEN_SEGMENTS} plans parlés au maximum (chacun est un clip payant).`);
  const klingVoiceCount = segments.filter((segment) => segment.kind === 'face' && segment.speech === 'klingvoice').length;
  if (klingVoiceCount > BROLL_MAX_KLINGVOICE_SEGMENTS) errors.push(`${BROLL_MAX_KLINGVOICE_SEGMENTS} plans selfie Kling au maximum (chacun est un clip payant).`);
  const overlayTotal = segments.reduce((sum, segment) => sum + (segment.kind === 'face' ? (segment.overlays || []).length : 0), 0);
  if (overlayTotal > BROLL_MAX_OVERLAYS) errors.push(`${BROLL_MAX_OVERLAYS} incrustations au maximum (chacune est une image payante).`);
  const lipSyncCount = segments.filter((segment) => segment.kind === 'face' && segment.speech === 'lipsync').length;
  if (lipSyncCount > BROLL_MAX_LIPSYNC_SEGMENTS) errors.push(`${BROLL_MAX_LIPSYNC_SEGMENTS} plans synchronisés au maximum (chacun est un clip payant, plus la synchro Kling).`);
  if (faceCount && !hasFaceRef) errors.push('Les plans visage demandent une persona avec fiche de référence : choisis-en une, ou retire les plans visage.');

  segments.forEach((segment, index) => {
    const number = index + 1;
    if (!String(segment?.say || '').trim()) errors.push(`Plan ${number} : écris la phrase dite.`);
    if (segment?.kind === 'face') {
      (segment.overlays || []).forEach((overlay, k) => {
        const text = overlay?.imageSource === 'claude' ? overlay?.drawingPrompt : overlay?.imagePrompt;
        if (!String(text || '').trim()) errors.push(`Plan ${number}, incrustation ${k + 1} : décris l’image.`);
      });
    }
    if (segment?.kind === 'face' && segment?.speech === 'lipsync' && String(segment?.say || '').length < 25) errors.push(`Plan ${number} : une phrase synchronisée doit durer au moins 2 s à voix haute (environ 25 caractères), Kling refuse moins.`);
    if (segment?.kind === 'image') {
      const drawn = segment?.imageSource === 'claude';
      if (!String((drawn ? segment?.drawingPrompt : segment?.imagePrompt) || '').trim()) errors.push(`Plan ${number} : ${drawn ? 'décris l’image à dessiner' : 'décris l’image à générer'}.`);
    }
  });

  const total = segments.reduce((sum, segment) => sum + String(segment?.say || '').length, 0);
  if (total > BROLL_MAX_TOTAL_SAY) errors.push(`Le texte dit est trop long (${total} caractères, ${BROLL_MAX_TOTAL_SAY} au maximum).`);
  return errors;
}

/** Duree estimee d un plan d apres sa phrase, en secondes (avant que la voix existe). */
export function estimateSegmentSeconds(say) {
  const spoken = Math.max(MIN_SEGMENT_SECONDS, String(say || '').trim().length / SPEECH_CHARS_PER_SECOND);
  return round2(spoken + SEGMENT_PAD_SECONDS);
}

/** Duree d un plan = duree reelle de sa phrase (silences retires) + un petit souffle. */
export function segmentSeconds(voiceSeconds) {
  const spoken = Math.max(0.8, Number(voiceSeconds) || 0);
  return round2(spoken + SEGMENT_PAD_SECONDS);
}

const clipSeconds = (seconds) => Math.min(BROLL_COST.maxFaceClipSeconds, Math.max(BROLL_COST.minFaceClipSeconds, Math.ceil(seconds - 1e-6)));

/**
 * Regroupe les plans visage en clips a generer.
 *  - "single"   : les plans visage se partagent un clip (decoupe consecutive), jusqu a 15 s par clip ;
 *  - "separate" : un clip par plan visage (au moins 3 s, le minimum du modele).
 * `durations` : duree de chaque plan (tous types), dans l ordre du plan.
 * Renvoie [{ seconds, parts: [{ index, start, duration }] }] : `start` = debut de la tranche dans le clip.
 */
export function planFaceClips(plan, durations, { strategy = 'single' } = {}) {
  const segments = Array.isArray(plan?.segments) ? plan.segments : [];
  const faces = segments
    .map((segment, index) => ({ segment, index }))
    .filter((entry) => entry.segment.kind === 'face' && !['spoken', 'lipsync', 'klingvoice'].includes(entry.segment.speech))
    .map((entry) => ({ index: entry.index, duration: Number(durations?.[entry.index]) || estimateSegmentSeconds(entry.segment.say) }));
  if (!faces.length) return [];

  const groups = [];
  if (strategy === 'separate') {
    for (const face of faces) groups.push([face]);
  } else {
    let current = [];
    let total = 0;
    for (const face of faces) {
      if (current.length && total + face.duration > BROLL_COST.maxFaceClipSeconds) {
        groups.push(current);
        current = [];
        total = 0;
      }
      current.push(face);
      total += face.duration;
    }
    if (current.length) groups.push(current);
  }

  return groups.map((group) => {
    let offset = 0;
    const parts = group.map((face) => {
      const part = { index: face.index, start: round2(offset), duration: round2(face.duration) };
      offset += face.duration;
      return part;
    });
    return { seconds: clipSeconds(offset), parts };
  });
}

/** Duree demandee au modele pour un plan PARLE : la phrase estimee plus une marge (le modele depasse parfois). */
export function spokenClipSeconds(say) {
  return clipSeconds(estimateSegmentSeconds(say) + BROLL_COST.spokenMarginSeconds);
}

/** Plans visage PARLES : un clip chacun (la parole ne se decoupe pas en tranches). [{ index, seconds }] */
export function planSpokenClips(plan) {
  return (Array.isArray(plan?.segments) ? plan.segments : [])
    .map((segment, index) => ({ segment, index }))
    .filter((entry) => entry.segment.kind === 'face' && entry.segment.speech === 'spoken')
    .map((entry) => ({ index: entry.index, seconds: spokenClipSeconds(entry.segment.say) }));
}

// Marge courte : avec une durée de clip large, Kling étire la phrase pour la remplir (débit lent constaté en essai réel).
const KLING_VOICE_MARGIN_SECONDS = 0.3;

/** Plans visage « selfie Kling » (son natif de Kling 4.0 Flash) : un clip chacun, 3 a 20 s. [{ index, seconds }] */
export function planKlingVoiceClips(plan) {
  return (Array.isArray(plan?.segments) ? plan.segments : [])
    .map((segment, index) => ({ segment, index }))
    .filter((entry) => entry.segment.kind === 'face' && entry.segment.speech === 'klingvoice')
    .map((entry) => ({ index: entry.index, seconds: Math.min(20, Math.max(3, Math.ceil(estimateSegmentSeconds(entry.segment.say) + KLING_VOICE_MARGIN_SECONDS))) }));
}

/** Plans visage a voix UNIQUE synchronisee (Kling) : un clip silencieux chacun, dure comme la voix. [{ index, seconds }] */
export function planLipSyncClips(plan, durations = null) {
  return (Array.isArray(plan?.segments) ? plan.segments : [])
    .map((segment, index) => ({ segment, index }))
    .filter((entry) => entry.segment.kind === 'face' && entry.segment.speech === 'lipsync')
    .map((entry) => ({ index: entry.index, seconds: clipSeconds((Number(durations?.[entry.index]) || estimateSegmentSeconds(entry.segment.say)) + 0.3) }));
}

/**
 * Cout indicatif d une video, avant de payer. `durations` facultatif (sinon estimees d apres les phrases).
 * Une image de depart est generee des qu il y a un plan visage.
 */
export function estimateBrollCost(plan, { strategy = 'single', durations = null, startImageProvided = false } = {}) {
  const segments = Array.isArray(plan?.segments) ? plan.segments : [];
  const effective = segments.map((segment, index) => (durations?.[index] ? Number(durations[index]) : estimateSegmentSeconds(segment.say)));
  const clips = planFaceClips(plan, effective, { strategy });
  const spoken = planSpokenClips(plan);
  const lipSync = planLipSyncClips(plan, effective);
  const klingVoice = planKlingVoiceClips(plan);
  const overlayItems = segments.flatMap((segment) => (segment.kind === 'face' ? (segment.overlays || []).map((item) => ({ overlay: true, item })) : []));
  const overlays = overlayItems.length;
  const slots = [...segments.filter((segment) => segment.kind === 'image').map((item) => ({ overlay: false, item })), ...overlayItems];
  // Un dessin dont l apercu est a jour est deja paye : il n est pas redessine au lancement.
  const drawings = slots.filter((slot) => slot.item.imageSource === 'claude' && !isDrawingFresh(slot.item, { overlay: slot.overlay })).length;
  const images = slots.filter((slot) => slot.item.imageSource !== 'claude').length;

  const price = (seconds) => seconds * BROLL_COST.faceClipPerSecond + BROLL_COST.faceClipFixed;
  const faceClips = clips.reduce((sum, clipInfo) => sum + price(clipInfo.seconds), 0);
  const spokenClips = spoken.reduce((sum, clipInfo) => sum + price(clipInfo.seconds), 0);
  const lipSyncCost = lipSync.reduce((sum, clipInfo) => sum + price(clipInfo.seconds) + clipInfo.seconds * BROLL_COST.lipSyncPerSecond, 0);
  const klingVoiceSeconds = klingVoice.reduce((sum, clipInfo) => sum + clipInfo.seconds, 0);
  const klingUnits = round2(klingVoiceSeconds * BROLL_COST.klingUnitsPerSecond);
  const klingVoiceCost = klingUnits * BROLL_COST.klingUsdPerUnit;
  // Une image de depart importee ne coute rien.
  const startImage = !startImageProvided && (clips.length || spoken.length || lipSync.length || klingVoice.length) ? BROLL_COST.startImage : 0;
  const imageCost = images * BROLL_COST.image;
  const drawingCost = drawings * BROLL_COST.drawing;
  return {
    seconds: round2(effective.reduce((sum, value) => sum + value, 0)),
    faceClipCount: clips.length + spoken.length + lipSync.length + klingVoice.length,
    faceClipSeconds: clips.reduce((sum, clipInfo) => sum + clipInfo.seconds, 0) + spoken.reduce((sum, clipInfo) => sum + clipInfo.seconds, 0) + lipSync.reduce((sum, clipInfo) => sum + clipInfo.seconds, 0) + klingVoiceSeconds,
    klingVoiceCount: klingVoice.length,
    klingUnits,
    lipSyncCount: lipSync.length,
    spokenCount: spoken.length,
    imageCount: images,
    drawingCount: drawings,
    overlayCount: overlays,
    parts: { faceClips: round2(faceClips + spokenClips), spokenClips: round2(spokenClips), lipSync: round2(lipSyncCost), klingVoice: round2(klingVoiceCost), startImage: round2(startImage), images: round2(imageCost), drawings: round2(drawingCost) },
    usd: round2(faceClips + spokenClips + lipSyncCost + klingVoiceCost + startImage + imageCost + drawingCost),
  };
}

/** Plan de depart pour « ecrire soi-meme » : accroche visage, deux images, conclusion visage (trois images sans visage possible). */
export function starterBrollPlan({ hasFaceRef = true } = {}) {
  const image = (motion) => ({ kind: 'image', say: '', motion, imagePrompt: '' });
  return {
    title: '',
    caption: '',
    segments: hasFaceRef
      ? [{ kind: 'face', say: '', action: '', speech: 'voiceover', model: 'omni' }, image('pan_right'), image('pan_down'), { kind: 'face', say: '', action: '', speech: 'voiceover', model: 'omni' }]
      : [image('pan_right'), image('pan_down'), image('zoom_out')],
  };
}

/** Texte dit en une seule chaine (journal, legende de repli). */
export function spokenText(plan) {
  return (plan?.segments || []).map((segment) => String(segment.say || '').trim()).filter(Boolean).join(' ');
}

/** Plan sans le poids des dessins (HTML, CSS, vignette) : ce que Claude lit quand il revise un plan. Pur. */
export function planForClaude(plan) {
  const strip = (item) => {
    if (!item || typeof item !== 'object' || !item.drawing) return item;
    const { drawing, ...rest } = item;
    return rest;
  };
  return { ...plan, segments: (plan?.segments || []).map((segment) => ({ ...strip(segment), ...(segment.overlays ? { overlays: segment.overlays.map(strip) } : {}) })) };
}

/** Pur : remet les dessins d un ancien plan sur un plan revise quand l image n a pas change (meme type, meme description, meme format). */
export function restoreDrawings(revised, previous) {
  const old = previous?.segments || [];
  const keep = (next, prior, overlay) => (next?.imageSource === 'claude' && prior?.drawing && prior.drawingPrompt === next.drawingPrompt && drawingFormat(prior, { overlay }) === drawingFormat(next, { overlay }) ? { ...next, drawing: prior.drawing } : next);
  const segments = (revised?.segments || []).map((segment, index) => {
    const before = old[index];
    if (!before || before.kind !== segment.kind) return segment;
    if (segment.kind === 'face') return { ...segment, overlays: (segment.overlays || []).map((overlay, k) => keep(overlay, before.overlays?.[k], true)) };
    return keep(segment, before, false);
  });
  return { ...revised, segments };
}

/** Pur : plan a enregistrer avec la video, sans les vignettes d apercu (le HTML et le CSS suffisent a comprendre le dessin). */
export function planWithoutThumbs(plan) {
  const strip = (item) => {
    if (!item?.drawing?.thumb) return item;
    const { thumb, ...drawing } = item.drawing;
    return { ...item, drawing };
  };
  return { ...plan, segments: (plan?.segments || []).map((segment) => ({ ...strip(segment), ...(segment.overlays ? { overlays: segment.overlays.map(strip) } : {}) })) };
}
