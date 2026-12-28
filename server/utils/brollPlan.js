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
export const BROLL_MAX_ACTION = 200;
export const BROLL_MAX_SPOKEN_SEGMENTS = 3;
export const BROLL_MAX_LIPSYNC_SEGMENTS = 3;
export const BROLL_MAX_KLINGVOICE_SEGMENTS = 3;
export const BROLL_MAX_OVERLAYS = 4;
export const BROLL_MAX_OVERLAYS_PER_SEGMENT = 2;

// Facon dont un plan visage est porte par le son.
export const BROLL_SPEECH_MODES = { voiceover: 'Voix off', spoken: 'Parlé face caméra', lipsync: 'Parlé, même voix (synchro Kling)', klingvoice: 'Parlé selfie, voix Kling' };
// Modele qui produit un plan visage. Omni Flash par defaut ; Kling est propose mais PAS branche (voir validateBrollPlan).
export const BROLL_FACE_MODELS = { omni: 'Omni Flash', kling: 'Kling (pas encore disponible)' };

// Couleur des sous-titres, choisie par video. `ass` : &HAABBGGRR (format ffmpeg, bleu et rouge inverses). Contour noir pour toutes.
export const BROLL_SUBTITLE_COLORS = {
  yellow: { label: 'Jaune', ass: '&H0000F0FF' },
  white: { label: 'Blanc', ass: '&H00FFFFFF' },
  green: { label: 'Vert', ass: '&H009DFF5C' },
  pink: { label: 'Rose', ass: '&H00C67AFF' },
};
export const BROLL_DEFAULT_SUBTITLE_COLOR = 'yellow';
/** Couleur connue, sinon le jaune (plans et brouillons d avant ce reglage). Pur. */
export const normalizeSubtitleColor = (value) => (Object.hasOwn(BROLL_SUBTITLE_COLORS, String(value)) ? String(value) : BROLL_DEFAULT_SUBTITLE_COLOR);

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
  return Object.hasOwn(BROLL_MOTIONS, value) ? value : fallback;
}

/** Incrustations d un plan visage : petites images posees sur la video au moment d un mot. Ne leve jamais. */
export function sanitizeOverlays(raw) {
  return (Array.isArray(raw) ? raw : []).slice(0, BROLL_MAX_OVERLAYS_PER_SEGMENT).map((item) => ({
    cue: clip(item?.cue, 40),
    imagePrompt: clip(item?.imagePrompt, BROLL_MAX_PROMPT),
    seconds: Math.min(4, Math.max(1.5, Number(item?.seconds) || 2.4)),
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
        model: item?.model === 'kling' ? 'kling' : 'omni',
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
    segments.push({ kind, say, motion, imagePrompt: clip(item?.imagePrompt, BROLL_MAX_PROMPT) });
  }

  return {
    title: clip(source.title, 80),
    caption: stripDashPunctuation(clip(source.caption, 600)),
    // Sous-titres posés sur la vidéo terminée (voix off et plans synchronisés ; pas les plans « parlés » d Omni, sans temps de mots).
    subtitles: source.subtitles === true,
    subtitleColor: normalizeSubtitleColor(source.subtitleColor),
    segments,
  };
}

/**
 * Erreurs bloquantes d un plan avant generation (messages destines a l utilisateur). Pur.
 * `hasFaceRef` : la persona choisie a une fiche de reference visage (indispensable pour un plan visage).
 */
export function validateBrollPlan(plan, { hasFaceRef = false } = {}) {
  const errors = [];
  const segments = Array.isArray(plan?.segments) ? plan.segments : [];
  if (segments.length < BROLL_MIN_SEGMENTS) errors.push(`Il faut au moins ${BROLL_MIN_SEGMENTS} plans.`);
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
        if (!String(overlay?.imagePrompt || '').trim()) errors.push(`Plan ${number}, incrustation ${k + 1} : décris l’image.`);
      });
    }
    if (segment?.kind === 'face' && segment?.speech === 'lipsync' && String(segment?.say || '').length < 25) errors.push(`Plan ${number} : une phrase synchronisée doit durer au moins 2 s à voix haute (environ 25 caractères), Kling refuse moins.`);
    if (segment?.kind === 'face' && segment?.model === 'kling') errors.push(`Plan ${number} : Kling n’est pas encore branché, choisis Omni Flash.`);
    if (segment?.kind === 'image' && !String(segment?.imagePrompt || '').trim()) errors.push(`Plan ${number} : décris l’image à générer.`);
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

/** Plans visage « selfie Kling » (son natif de Kling 4.0 Flash) : un clip chacun, 3 a 20 s. [{ index, seconds }] */
export function planKlingVoiceClips(plan) {
  return (Array.isArray(plan?.segments) ? plan.segments : [])
    .map((segment, index) => ({ segment, index }))
    .filter((entry) => entry.segment.kind === 'face' && entry.segment.speech === 'klingvoice')
    .map((entry) => ({ index: entry.index, seconds: Math.min(20, Math.max(3, Math.ceil(estimateSegmentSeconds(entry.segment.say) + BROLL_COST.spokenMarginSeconds))) }));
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
  const overlays = segments.reduce((sum, segment) => sum + (segment.kind === 'face' ? (segment.overlays || []).length : 0), 0);
  const images = segments.filter((segment) => segment.kind === 'image').length + overlays;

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
  return {
    seconds: round2(effective.reduce((sum, value) => sum + value, 0)),
    faceClipCount: clips.length + spoken.length + lipSync.length + klingVoice.length,
    faceClipSeconds: clips.reduce((sum, clipInfo) => sum + clipInfo.seconds, 0) + spoken.reduce((sum, clipInfo) => sum + clipInfo.seconds, 0) + lipSync.reduce((sum, clipInfo) => sum + clipInfo.seconds, 0) + klingVoiceSeconds,
    klingVoiceCount: klingVoice.length,
    klingUnits,
    lipSyncCount: lipSync.length,
    spokenCount: spoken.length,
    imageCount: images,
    overlayCount: overlays,
    parts: { faceClips: round2(faceClips + spokenClips), spokenClips: round2(spokenClips), lipSync: round2(lipSyncCost), klingVoice: round2(klingVoiceCost), startImage: round2(startImage), images: round2(imageCost) },
    usd: round2(faceClips + spokenClips + lipSyncCost + klingVoiceCost + startImage + imageCost),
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
