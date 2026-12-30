import { spawn } from 'node:child_process';

import { resolveFfmpegPaths } from './ffmpegBinaries.js';

// Montage de la video B-roll avec ffmpeg. Les constructeurs d arguments sont PURS (testes) ;
// `runFfmpeg` / `probeDuration` sont les seuls a lancer un processus.

export const BROLL_WIDTH = 720;
export const BROLL_HEIGHT = 1280;
export const BROLL_FPS = 24;
// Les images sont agrandies de 20 % avant un glissement : la fenetre de 720x1280 a de la marge pour bouger.
const PAN_SCALE = 1.2;
// Zoom arriere : on part de 1,15x (jamais plus : un depart tres zoome est laid) et on revient a 1x.
const ZOOM_START = 1.15;

const FILL = `scale=${BROLL_WIDTH}:${BROLL_HEIGHT}:force_original_aspect_ratio=increase,crop=${BROLL_WIDTH}:${BROLL_HEIGHT}`;
const ENCODE = ['-c:v', 'libx264', '-crf', '18', '-preset', 'veryfast'];
const quiet = ['-v', 'error', '-y'];

const seconds = (value) => Number(value).toFixed(3);

/** Voix d une phrase : silences de debut et de fin retires, mono 44,1 kHz (wav). */
export function buildVoiceTrimArgs({ input, output }) {
  const filter = [
    'silenceremove=start_periods=1:start_threshold=-42dB:start_silence=0.04',
    'areverse',
    'silenceremove=start_periods=1:start_threshold=-42dB:start_silence=0.08',
    'areverse',
    'aresample=44100',
  ].join(',');
  return [...quiet, '-i', input, '-af', filter, '-ac', '1', output];
}

/** Une image (jpeg) du clip a l instant `at` : sert de premiere image au clip suivant, pour que deux clips se raccordent. */
export function buildFrameGrabArgs({ input, at, output }) {
  return [...quiet, '-ss', String(Math.max(0, Number(at) || 0)), '-i', input, '-frames:v', '1', '-q:v', '2', output];
}

/** Piste audio d un clip visage PARLE (la voix d Omni Flash), mono 44,1 kHz, niveau ramene vers celui d une voix off. */
export function buildClipAudioArgs({ input, output, even = false }) {
  // `even` : la voix native de Kling baisse au fil du clip ; elle est d abord égalisée dans le temps.
  const level = even ? 'dynaudnorm=f=150:g=9:p=0.9:m=8,' : '';
  return [...quiet, '-i', input, '-vn', '-af', `${level}loudnorm=I=-16:TP=-1.5:LRA=11,aresample=44100`, '-ac', '1', output];
}

/**
 * Fin de la parole d un clip parle : on ne retire QUE les silences de fin (ceux du debut gardent la synchro avec l image),
 * la duree du fichier obtenu = debut silencieux + parole.
 */
export function buildSpeechTailTrimArgs({ input, output }) {
  const filter = 'areverse,silenceremove=start_periods=1:start_threshold=-42dB:start_silence=0.08,areverse';
  return [...quiet, '-i', input, '-af', filter, '-ac', '1', output];
}

// Niveau cible de TOUTES les voix de la video (voix off et voix des plans parles) : sans lui, un plan parle sort jusqu a 4 dB plus fort.
export const VOICE_TARGET_LUFS = -18;
const MAX_GAIN_DB = 12;

/** Gain (dB) qui ramene un niveau mesure (LUFS) vers la cible, borne ; 0 si la mesure est inutilisable. Pur. */
export function gainToTarget(measuredLufs, target = VOICE_TARGET_LUFS) {
  if (measuredLufs === null || measuredLufs === undefined) return 0;
  const measured = Number(measuredLufs);
  if (!Number.isFinite(measured) || measured < -60) return 0;
  return Math.max(-MAX_GAIN_DB, Math.min(MAX_GAIN_DB, target - measured));
}

/** Lit le niveau integre (LUFS) dans la sortie d une passe `loudnorm=print_format=json`. Pur ; null si introuvable. */
export function parseLoudnorm(stderr) {
  const match = /"input_i"\s*:\s*"(-?[0-9.]+|-inf)"/.exec(String(stderr || ''));
  if (!match) return null;
  const value = Number(match[1]);
  return Number.isFinite(value) ? value : null;
}

/** Passe de mesure du niveau d une piste (aucun fichier ecrit). */
export function buildLoudnessProbeArgs({ input }) {
  return ['-hide_banner', '-nostats', '-y', '-i', input, '-af', 'loudnorm=I=-16:TP=-1.5:LRA=11:print_format=json', '-f', 'null', '-'];
}

/** Applique un gain (dB) sans jamais depasser la crete autorisee. */
export function buildGainArgs({ input, gainDb, output }) {
  return [...quiet, '-i', input, '-af', `volume=${Number(gainDb).toFixed(2)}dB,alimiter=limit=0.89`, '-ac', '1', output];
}

/** Voix envoyee a Kling : mp3 mono, rallongee de silence jusqu a `minSeconds` (Kling refuse moins de 2 s d audio). */
export function buildLipSyncAudioArgs({ input, output, minSeconds = 2.1 }) {
  return [...quiet, '-i', input, '-af', `apad=whole_dur=${seconds(minSeconds)}`, '-ac', '1', '-b:a', '128k', output];
}

/** Tranche d un clip visage : le debut est gardee, le cadrage ne change jamais (aucun zoom, aucun recadrage). */
export function buildFaceSegmentArgs({ input, start = 0, duration, output }) {
  return [
    ...quiet,
    '-ss', seconds(start), '-i', input, '-t', seconds(duration), '-an',
    '-vf', `${FILL},fps=${BROLL_FPS},format=yuv420p`,
    ...ENCODE, output,
  ];
}

/** Filtre de mouvement d une image fixe sur `duration` secondes. Pur. */
export function buildMotionFilter(motion, duration) {
  const frames = Math.max(2, Math.round(duration * BROLL_FPS));
  const big = (value) => Math.round(value);
  const bigW = big(BROLL_WIDTH * PAN_SCALE);
  const bigH = big(BROLL_HEIGHT * PAN_SCALE);
  const base = `scale=${bigW}:${bigH}:force_original_aspect_ratio=increase:flags=lanczos,crop=${bigW}:${bigH}`;
  const t = seconds(duration);
  switch (motion) {
    // Image fixe : un texte qui glisse ou zoome se lit mal (images dessinees par Claude).
    case 'none':
      return `${FILL},fps=${BROLL_FPS},format=yuv420p`;
    case 'pan_left':
      return `${base},crop=${BROLL_WIDTH}:${BROLL_HEIGHT}:x='(in_w-${BROLL_WIDTH})*(1-t/${t})':y='(in_h-${BROLL_HEIGHT})/2',fps=${BROLL_FPS},format=yuv420p`;
    case 'pan_down':
      return `${base},crop=${BROLL_WIDTH}:${BROLL_HEIGHT}:x='(in_w-${BROLL_WIDTH})/2':y='(in_h-${BROLL_HEIGHT})*t/${t}',fps=${BROLL_FPS},format=yuv420p`;
    case 'pan_up':
      return `${base},crop=${BROLL_WIDTH}:${BROLL_HEIGHT}:x='(in_w-${BROLL_WIDTH})/2':y='(in_h-${BROLL_HEIGHT})*(1-t/${t})',fps=${BROLL_FPS},format=yuv420p`;
    case 'zoom_out': {
      // zoompan travaille sur une image deux fois plus grande pour rester net.
      const zw = BROLL_WIDTH * 2;
      const zh = BROLL_HEIGHT * 2;
      const prep = `scale=${zw}:${zh}:force_original_aspect_ratio=increase:flags=lanczos,crop=${zw}:${zh}`;
      return `${prep},zoompan=z='${ZOOM_START}-${(ZOOM_START - 1).toFixed(2)}*on/${Math.max(1, frames - 1)}':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=${frames}:s=${BROLL_WIDTH}x${BROLL_HEIGHT}:fps=${BROLL_FPS},format=yuv420p`;
    }
    case 'pan_right':
    default:
      return `${base},crop=${BROLL_WIDTH}:${BROLL_HEIGHT}:x='(in_w-${BROLL_WIDTH})*t/${t}':y='(in_h-${BROLL_HEIGHT})/2',fps=${BROLL_FPS},format=yuv420p`;
  }
}

/** Plan image : une image fixe animee pendant `duration` secondes. */
export function buildImageSegmentArgs({ input, motion, duration, output }) {
  const frames = Math.max(2, Math.round(duration * BROLL_FPS));
  const args = [...quiet, '-loop', '1', '-framerate', String(BROLL_FPS), '-i', input, '-an', '-vf', buildMotionFilter(motion, duration)];
  // zoompan produit ses propres images : on borne le nombre de trames, sinon ffmpeg boucle indefiniment.
  args.push('-frames:v', String(frames), ...ENCODE, output);
  return args;
}

/** Assemble les plans muets (liste ffconcat) sans les re-encoder. */
export function buildConcatArgs({ listFile, output }) {
  return [...quiet, '-f', 'concat', '-safe', '0', '-i', listFile, '-c', 'copy', output];
}

/**
 * Piste audio : chaque phrase est calee dans la duree de son plan (silence ajoute ou coupe), puis tout est mis bout a bout.
 * `voiceFiles` et `durations` : meme ordre que les plans.
 */
export function buildAudioArgs({ voiceFiles, durations, output }) {
  const inputs = voiceFiles.flatMap((file) => ['-i', file]);
  const chains = voiceFiles.map((_, index) => `[${index}]apad=whole_dur=${seconds(durations[index])},atrim=0:${seconds(durations[index])},asetpts=N/SR/TB[a${index}]`);
  const labels = voiceFiles.map((_, index) => `[a${index}]`).join('');
  const filter = `${chains.join(';')};${labels}concat=n=${voiceFiles.length}:v=0:a=1[aout]`;
  return [...quiet, ...inputs, '-filter_complex', filter, '-map', '[aout]', '-c:a', 'aac', '-b:a', '160k', output];
}

/** Video finale : plans + voix, h264/aac, demarrage rapide. */
export function buildMuxArgs({ video, audio, output }) {
  return [...quiet, '-i', video, '-i', audio, '-map', '0:v', '-map', '1:a', '-c:v', 'libx264', '-crf', '18', '-preset', 'medium', '-c:a', 'aac', '-b:a', '160k', '-shortest', '-movflags', '+faststart', output];
}

/** Liste ffconcat : les chemins sont proteges (apostrophes). */
export function buildConcatList(files) {
  return files.map((file) => `file '${String(file).replace(/\\/g, '/').replace(/'/g, "'\\''")}'`).join('\n') + '\n';
}

function run(binary, args, { capture = false, cwd } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(binary, args, { windowsHide: true, ...(cwd ? { cwd } : {}) });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk) => { stdout += chunk; });
    child.stderr.on('data', (chunk) => { stderr += chunk; });
    child.on('error', reject);
    child.on('close', (code) => {
      if (code === 0) resolve(capture ? stderr : stdout);
      else reject(new Error(`ffmpeg a echoue (code ${code}) : ${stderr.trim().slice(-400)}`));
    });
  });
}

export function runFfmpeg(args, options = {}) {
  return run(resolveFfmpegPaths().ffmpegPath, args, options);
}

/** Niveau integre (LUFS) d un fichier audio, ou null si la mesure echoue. */
export async function measureLoudness(file) {
  try {
    return parseLoudnorm(await run(resolveFfmpegPaths().ffmpegPath, buildLoudnessProbeArgs({ input: file }), { capture: true }));
  } catch {
    return null;
  }
}

/** Duree d un fichier audio ou video, en secondes. */
export async function probeDuration(file) {
  const out = await run(resolveFfmpegPaths().ffprobePath, ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file]);
  const value = Number(String(out).trim());
  if (!Number.isFinite(value)) throw new Error('Duree illisible');
  return value;
}
