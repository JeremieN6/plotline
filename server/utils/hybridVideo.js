/**
 * Video hybride : plans VISAGE de la persona (clip Omni 1.2 Flash, camera fixe, bouche fermee)
 * alternes avec des images animees (Nano Banana + mouvement ffmpeg), une voix par-dessus.
 * Tout ce fichier est PUR (aucun appel reseau, aucun fichier) : il decide du plan, des durees,
 * des couts et construit les arguments ffmpeg. Les appels payants vivent ailleurs.
 *
 * Decisions du createur (2026-12-15/16, essai Madison) :
 *  - un plan visage ne bouge JAMAIS : camera fixe, aucun zoom ni travelling ;
 *  - les images animees ont des mouvements de formes DIFFERENTES (jamais un zoom avant) ;
 *  - chaque plan dure sa phrase + 0,2 s, aucun blanc.
 */

export const HYBRID = {
  /** Duree du clip visage genere (champ response_format.duration d Omni 1.2 : "4s", de "3s" a "15s"). */
  FACE_CLIP_SECONDS: 4,
  MAX_SHOTS: 10,
  MAX_FACE_SHOTS: 4,
  TAIL_SECONDS: 0.2,
  MIN_SHOT_SECONDS: 1.2,
  MAX_IMAGE_SHOT_SECONDS: 6,
  WIDTH: 720,
  HEIGHT: 1280,
  FPS: 24,
  /** Tarifs indicatifs mesures le 2026-12-15/16 (a reverifier sur la console Google). */
  FACE_CLIP_COST_USD: 0.29,
  IMAGE_COST_USD: 0.05,
};

/** Mouvements d image autorises. Pas de zoom avant : juge laid par le createur. */
export const HYBRID_MOTIONS = ['pan-right', 'pan-down', 'zoom-out', 'pan-left', 'pan-up'];

export const HYBRID_MOTION_LABELS = {
  'pan-right': 'Glissement vers la droite',
  'pan-left': 'Glissement vers la gauche',
  'pan-down': 'Glissement vers le bas',
  'pan-up': 'Glissement vers le haut',
  'zoom-out': 'Zoom arriere lent',
};

const clip = (value, max) => String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, max);

/**
 * Pur : nettoie un plan (venu de Claude ou de l editeur). Renvoie { plan, notices }.
 * - kind : 'face' | 'image' (autre = image) ; au plus MAX_SHOTS plans, MAX_FACE_SHOTS visages ;
 * - un plan sans phrase est ignore ; un plan image sans description aussi ;
 * - mouvement inconnu = suivant de la liste, jamais le meme que le plan image precedent.
 */
export function normalizeHybridPlan(rawPlan) {
  const notices = [];
  const rawShots = Array.isArray(rawPlan?.shots) ? rawPlan.shots : [];
  const shots = [];
  let faces = 0;
  let lastMotion = '';
  let motionCursor = 0;

  for (const raw of rawShots) {
    if (shots.length >= HYBRID.MAX_SHOTS) {
      notices.push(`Plan limite a ${HYBRID.MAX_SHOTS} plans : les suivants sont ignores.`);
      break;
    }
    const say = clip(raw?.say, 220);
    if (!say) continue;
    const kind = raw?.kind === 'face' ? 'face' : 'image';

    if (kind === 'face') {
      if (faces >= HYBRID.MAX_FACE_SHOTS) {
        notices.push(`Au plus ${HYBRID.MAX_FACE_SHOTS} plans visage (un plan visage coute un clip video) : un plan visage en trop est ignore.`);
        continue;
      }
      faces += 1;
      shots.push({ kind, say, action: clip(raw?.action, 140) });
      continue;
    }

    const imagePrompt = clip(raw?.imagePrompt, 300);
    if (!imagePrompt) {
      notices.push('Un plan image sans description est ignore.');
      continue;
    }
    let motion = HYBRID_MOTIONS.includes(raw?.motion) ? raw.motion : '';
    if (!motion || motion === lastMotion) {
      do {
        motion = HYBRID_MOTIONS[motionCursor % HYBRID_MOTIONS.length];
        motionCursor += 1;
      } while (motion === lastMotion);
    }
    lastMotion = motion;
    shots.push({ kind, say, imagePrompt, motion });
  }

  return {
    plan: { title: clip(rawPlan?.title, 120), caption: clip(rawPlan?.caption, 400), shots },
    notices,
  };
}

/**
 * Pur : duree de chaque plan = duree de sa phrase + 0,2 s (aucun blanc). Un plan visage ne peut pas
 * depasser le clip genere (4 s) ; un plan image est plafonne. `phraseSeconds` : duree mesuree de
 * chaque phrase de voix, dans l ordre des plans.
 */
export function computeShotDurations(shots, phraseSeconds) {
  return shots.map((shot, index) => {
    const spoken = Number(phraseSeconds?.[index]);
    const wanted = (Number.isFinite(spoken) && spoken > 0 ? spoken : 0) + HYBRID.TAIL_SECONDS;
    const max = shot.kind === 'face' ? HYBRID.FACE_CLIP_SECONDS : HYBRID.MAX_IMAGE_SHOT_SECONDS;
    return Math.round(Math.min(Math.max(wanted, HYBRID.MIN_SHOT_SECONDS), max) * 100) / 100;
  });
}

/** Pur : cout indicatif AVANT toute generation (la page l affiche, confirmation obligatoire). */
export function estimateHybridCost(plan) {
  const shots = Array.isArray(plan?.shots) ? plan.shots : [];
  const faceClips = shots.filter((shot) => shot.kind === 'face').length;
  const images = shots.filter((shot) => shot.kind !== 'face').length;
  const voiceChars = shots.reduce((sum, shot) => sum + String(shot.say || '').length, 0);
  const totalUsd = Math.round((faceClips * HYBRID.FACE_CLIP_COST_USD + images * HYBRID.IMAGE_COST_USD) * 100) / 100;
  return { faceClips, images, voiceChars, totalUsd };
}

/** Pur : corps `response_format` d Omni 1.2 Flash pour un clip visage (champ de duree verifie en reel). */
export function buildFaceClipResponseFormat() {
  return {
    type: 'video',
    aspect_ratio: '9:16',
    duration: `${HYBRID.FACE_CLIP_SECONDS}s`,
    resolution: '720p',
  };
}

/**
 * Pur : prompt d un plan visage. Camera FIXE, bouche fermee, aucune parole (la voix vient d ailleurs).
 * `outfit` et `hair` evitent les epaules nues inventees et les coiffures qui changent.
 */
export function buildFaceClipPrompt({ action = '', outfit = 'a plain white t-shirt', hair = 'hair worn loose, falling in front of the shoulders' } = {}) {
  const movement = clip(action, 140) || 'a very slight, natural change of expression';
  return [
    'Head-and-shoulders portrait of the exact person in the attached image, looking at the camera.',
    `She wears ${outfit}; ${hair}. Plain light grey background, soft natural light.`,
    `Subtle natural motion only: ${movement}. Her mouth stays closed, she does not speak.`,
    'Locked-off camera on a tripod: the framing stays strictly identical from the first to the last frame.',
    'No zoom, no push-in, no pan, no travelling, no change of shot.',
    'No text, no subtitles, no phone or camera interface on screen.',
  ].join(' ');
}

/** Pur : expression ffmpeg `zoompan` d un mouvement d image, sur `frames` images. */
export function buildMotionFilter(motion, seconds, { width = HYBRID.WIDTH, height = HYBRID.HEIGHT, fps = HYBRID.FPS } = {}) {
  const frames = Math.max(2, Math.round(seconds * fps));
  const progress = `on/${frames - 1}`;
  const zoomIn = 1.2; // les glissements agrandissent l image de 20 % pour avoir de la marge
  const common = `d=${frames}:s=${width}x${height}:fps=${fps}`;
  switch (motion) {
    case 'pan-left':
      return `zoompan=z=${zoomIn}:x='(iw-iw/zoom)*(1-${progress})':y='(ih-ih/zoom)/2':${common}`;
    case 'pan-down':
      return `zoompan=z=${zoomIn}:x='(iw-iw/zoom)/2':y='(ih-ih/zoom)*${progress}':${common}`;
    case 'pan-up':
      return `zoompan=z=${zoomIn}:x='(iw-iw/zoom)/2':y='(ih-ih/zoom)*(1-${progress})':${common}`;
    case 'zoom-out':
      return `zoompan=z='1.15-0.15*${progress}':x='(iw-iw/zoom)/2':y='(ih-ih/zoom)/2':${common}`;
    case 'pan-right':
    default:
      return `zoompan=z=${zoomIn}:x='(iw-iw/zoom)*${progress}':y='(ih-ih/zoom)/2':${common}`;
  }
}

/** Pur : arguments ffmpeg d un plan IMAGE -> mp4 muet (l image est mise a grande taille avant le mouvement). */
export function buildImageShotArgs({ imagePath, motion, seconds, outputPath }) {
  const filter = [
    `scale=${HYBRID.WIDTH * 2}:${HYBRID.HEIGHT * 2}:force_original_aspect_ratio=increase`,
    `crop=${HYBRID.WIDTH * 2}:${HYBRID.HEIGHT * 2}`,
    buildMotionFilter(motion, seconds),
    'format=yuv420p',
  ].join(',');
  return ['-y', '-loop', '1', '-framerate', String(HYBRID.FPS), '-i', imagePath, '-t', String(seconds), '-vf', filter, '-r', String(HYBRID.FPS), '-an', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', outputPath];
}

/** Pur : arguments ffmpeg d un plan VISAGE -> mp4 muet coupe a la duree voulue (debut garde, aucun recadrage anime). */
export function buildFaceShotArgs({ clipPath, seconds, outputPath }) {
  const filter = `scale=${HYBRID.WIDTH}:${HYBRID.HEIGHT}:force_original_aspect_ratio=increase,crop=${HYBRID.WIDTH}:${HYBRID.HEIGHT},fps=${HYBRID.FPS},format=yuv420p`;
  return ['-y', '-i', clipPath, '-t', String(seconds), '-vf', filter, '-an', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', outputPath];
}

/**
 * Pur : piste voix unique. Chaque phrase demarre 0,1 s apres le debut de son plan et est completee de
 * silence jusqu a la duree exacte du plan (la voix reste calee sur les images, sans derive).
 */
export function buildVoiceTrackArgs({ phrasePaths, shotSeconds, outputPath }) {
  const inputs = phrasePaths.flatMap((path) => ['-i', path]);
  const parts = phrasePaths.map((_, index) => `[${index}:a]adelay=100|100,apad=whole_dur=${shotSeconds[index]},atrim=0:${shotSeconds[index]},asetpts=PTS-STARTPTS[a${index}]`);
  const concat = `${phrasePaths.map((_, index) => `[a${index}]`).join('')}concat=n=${phrasePaths.length}:v=0:a=1[out]`;
  return ['-y', ...inputs, '-filter_complex', [...parts, concat].join(';'), '-map', '[out]', '-c:a', 'aac', '-b:a', '160k', outputPath];
}

/** Pur : contenu du fichier liste pour le concat demuxer (les chemins sont echappes). */
export function buildConcatList(paths) {
  return paths.map((path) => `file '${String(path).replace(/'/g, "'\\''")}'`).join('\n');
}

/** Pur : assemblage final video + voix (la piste audio des clips visage est toujours ignoree). */
export function buildAssemblyArgs({ listPath, voicePath, outputPath }) {
  return ['-y', '-f', 'concat', '-safe', '0', '-i', listPath, '-i', voicePath, '-map', '0:v', '-map', '1:a', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-c:a', 'aac', '-b:a', '160k', '-shortest', '-movflags', '+faststart', outputPath];
}
