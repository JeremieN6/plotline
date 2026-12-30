import fs from 'node:fs/promises';
import { resolve as resolvePath } from 'node:path';
import os from 'node:os';
import path from 'node:path';

import { buildFaceClipPrompt, buildKlingSelfiePrompt, buildLipSyncBaseClipPrompt, buildSpokenClipPrompt, generateFaceClip, generateStartImage } from './brollFace.js';
import { isolateVoice } from './elevenLabsIsolation.js';
import { generateKlingSelfieClip } from './klingOmni.js';
import { lipSyncClip } from './klingLipSync.js';
import {
  buildAudioArgs, buildClipAudioArgs, buildConcatArgs, buildConcatList, buildFaceSegmentArgs, buildGainArgs, buildImageSegmentArgs, buildLipSyncAudioArgs, buildMuxArgs,
  buildFrameGrabArgs, buildSpeechTailTrimArgs, buildVoiceTrimArgs, gainToTarget, measureLoudness, probeDuration, runFfmpeg,
} from './brollFfmpeg.js';
import { SUBTITLE_COLORS, SUBTITLE_STYLE, buildAssFile, buildLayerArgs, chunkWords, overlayWindow, silenceDuringFullOverlays } from './brollLayers.js';
import { drawAndRender, renderDrawingPng } from './brollDrawing.js';
import { transcribeWithScribe } from './elevenLabsStt.js';
import { drawingFormat, estimateBrollCost, estimateSegmentSeconds, isDrawingFresh, planFaceClips, planKlingVoiceClips, planLipSyncClips, planSpokenClips, planWithoutThumbs, segmentSeconds, spokenText } from './brollPlan.js';
import { finalizeContentWithVersion } from './contentVersions.js';
import { ELEVENLABS_DEFAULT_MODEL, synthesizeWithTimestamps } from './elevenLabsTts.js';
import { generateImageFromGeminiWithSafetyFallback } from './geminiImageGeneration.js';
import { inBackground } from './facelessVideoJob.js';
import { saveGeneratedVideoBuffer } from './videoGeneration.js';

export const RENDER_SPEC_KIND = 'broll';

/** Pur : mots transcrits -> [{ text, start, end }]. A nombre de mots égal, le texte écrit remplace le texte entendu. */
export function alignSpokenWords(say, heard) {
  const words = (Array.isArray(heard) ? heard : []).filter((word) => (!word.type || word.type === 'word') && String(word.text || '').trim());
  const written = String(say || '').trim().split(/\s+/).filter((token) => /[\p{L}\p{N}]/u.test(token));
  const same = written.length === words.length;
  return words.map((word, index) => ({ text: same ? written[index] : String(word.text).trim(), start: word.start, end: word.end }));
}

// Les images de plan de coupe : des objets et des decors, jamais de visage (le visage vient des plans visage),
// jamais de texte (une image generee ecrit mal et ne se corrige pas).
const IMAGE_STYLE = 'Clean photorealistic photo, soft natural light, shallow depth of field, vertical 9:16 composition, no people, no faces, absolutely no text, no letters, no numbers, no logos.';
const MOTION_COMPOSITION = {
  pan_right: 'Wide composition with the content spread across the full width of the frame.',
  pan_left: 'Wide composition with the content spread across the full width of the frame.',
  pan_down: 'Tall composition with the subject in the middle and elements visible above and below it.',
  pan_up: 'Tall composition with the subject in the middle and elements visible above and below it.',
  zoom_out: 'Centered composition with generous empty space around the subject.',
};

export function buildImagePrompt(segment) {
  return [IMAGE_STYLE, MOTION_COMPOSITION[segment.motion] || '', segment.imagePrompt].filter(Boolean).join(' ');
}

const OVERLAY_STYLE = 'Clean photorealistic close-up photo, soft natural light, simple uncluttered background, square composition, no people, no faces, absolutely no text, no letters, no numbers, no logos.';
export const buildOverlayImagePrompt = (description) => [OVERLAY_STYLE, String(description || '').trim()].filter(Boolean).join(' ');

const defaultDeps = () => ({
  synthesize: synthesizeWithTimestamps,
  generateImage: generateImageFromGeminiWithSafetyFallback,
  // Image dessinee par Claude : l apercu enregistre dans le plan est RENDU tel quel (c est l image de la video) ;
  // sans apercu a jour, Claude dessine au lancement.
  drawImage: async ({ item, overlay }) => {
    const format = drawingFormat(item, { overlay });
    if (isDrawingFresh(item, { overlay })) return renderDrawingPng(item.drawing, format);
    return (await drawAndRender({ description: item.drawingPrompt, format, withThumb: false })).png;
  },
  generateStartImage,
  generateFaceClip,
  lipSync: lipSyncClip,
  generateKlingClip: generateKlingSelfieClip,
  isolateVoice,
  transcribe: transcribeWithScribe,
  runFfmpeg,
  probeDuration,
  measureLoudness,
  readFile: fs.readFile,
  writeFile: fs.writeFile,
});

/**
 * Production de la video B-roll, de la voix au montage. Aucun enregistrement : renvoie le mp4 et un rapport.
 * Ordre voulu : d abord ce qui coute peu (voix, images), ensuite les clips visage (le poste le plus cher),
 * pour qu un echec bon marche ne fasse pas depenser inutilement le plus cher.
 */
export async function produceBrollVideo({ plan, persona = null, voiceId, strategy = 'single', startImage: providedStartImage = null, startScene = null, onStep = () => {}, deps: overrides = {} } = {}) {
  const deps = { ...defaultDeps(), ...overrides };
  const segments = plan.segments;
  const workDir = await fs.mkdtemp(path.join(os.tmpdir(), 'broll-'));
  const file = (name) => path.join(workDir, name);

  // Ramene une voix au niveau commun ; sans mesure exploitable, le fichier reste tel quel.
  const levelVoice = async (input, output) => {
    const gain = gainToTarget(await deps.measureLoudness(input));
    if (Math.abs(gain) < 0.3) return input;
    await deps.runFfmpeg(buildGainArgs({ input, gainDb: gain, output }));
    return output;
  };

  try {
    // 1. Voix : une synthese par phrase, silences de debut et de fin retires, puis la duree de chaque plan.
    onStep('voix');
    const voiceFiles = [];
    const voiceSeconds = [];
    const segmentWords = [];
    for (let index = 0; index < segments.length; index += 1) {
      // Un plan PARLE a sa propre voix (celle du clip, voir plus bas) : rien a synthetiser ici.
      if (segments[index].kind === 'face' && ['spoken', 'klingvoice'].includes(segments[index].speech)) {
        voiceFiles.push(null);
        segmentWords.push([]);
        voiceSeconds.push(Math.max(0.8, estimateSegmentSeconds(segments[index].say) - 0.2));
        continue;
      }
      const synthesis = await deps.synthesize({ text: segments[index].say, voiceId, modelId: ELEVENLABS_DEFAULT_MODEL });
      // Temps des mots recales sur la voix rognee (le silence du debut retire laisse environ 0,04 s avant le premier mot).
      const lead = Math.max(0, (synthesis.words?.[0]?.start ?? 0) - 0.04);
      segmentWords.push((synthesis.words || []).map((word) => ({ text: word.text, start: Math.max(0, word.start - lead), end: Math.max(0, word.end - lead) })));
      await deps.writeFile(file(`voix-${index}.mp3`), synthesis.audio);
      await deps.runFfmpeg(buildVoiceTrimArgs({ input: file(`voix-${index}.mp3`), output: file(`voix-${index}.wav`) }));
      voiceFiles.push(await levelVoice(file(`voix-${index}.wav`), file(`voix-niveau-${index}.wav`)));
      voiceSeconds.push(await deps.probeDuration(file(`voix-${index}.wav`)));
    }
    const durations = voiceSeconds.map((value) => segmentSeconds(value));
    const spokenPlans = planSpokenClips(plan);
    const klingVoicePlans = planKlingVoiceClips(plan);
    const lipSyncPlans = planLipSyncClips(plan, durations);
    const lipSyncFallbacks = [];

    // 2. Images des plans de coupe.
    const imageFiles = {};
    for (let index = 0; index < segments.length; index += 1) {
      if (segments[index].kind !== 'image') continue;
      if (segments[index].imageSource === 'claude') {
        onStep(`dessin ${index + 1}`);
        await deps.writeFile(file(`image-${index}.png`), await deps.drawImage({ item: segments[index], overlay: false }));
        imageFiles[index] = file(`image-${index}.png`);
        continue;
      }
      onStep(`image ${index + 1}`);
      const inline = await deps.generateImage(buildImagePrompt(segments[index]), [], { aspectRatio: '9:16' });
      // L extension doit correspondre au contenu : ffmpeg choisit le decodeur d une image d apres elle.
      const extension = /png/i.test(inline.mimeType || '') ? 'png' : /webp/i.test(inline.mimeType || '') ? 'webp' : 'jpg';
      await deps.writeFile(file(`image-${index}.${extension}`), Buffer.from(inline.data, 'base64'));
      imageFiles[index] = file(`image-${index}.${extension}`);
    }

    // 3. Plans visage : une image de depart, puis un clip par groupe de plans.
    const clips = planFaceClips(plan, durations, { strategy });
    const faceSources = {};
    let startImage = null;
    if (clips.length || spokenPlans.length || lipSyncPlans.length || klingVoicePlans.length) {
      if (!persona?.faceRefPath) throw new Error('Les plans visage demandent une persona avec fiche de référence.');
      onStep('image de départ');
      startImage = providedStartImage || await deps.generateStartImage({ persona, scene: startScene });
      for (let c = 0; c < clips.length; c += 1) {
        onStep(`clip visage ${c + 1}/${clips.length}`);
        const prompt = buildFaceClipPrompt({ persona, parts: clips[c].parts.map((part) => ({ ...part, action: segments[part.index].action })) });
        const clipBuffer = await deps.generateFaceClip({ startImage, seconds: clips[c].seconds, prompt });
        await deps.writeFile(file(`clip-${c}.mp4`), clipBuffer);
        for (const part of clips[c].parts) faceSources[part.index] = { file: file(`clip-${c}.mp4`), start: part.start };
      }
      // Plans PARLES : un clip chacun ; la duree du plan = la parole reelle du clip, sa piste audio remplace la voix off.
      // `isolate` : la voix est d abord separee de la musique que Kling ajoute a son son natif (ElevenLabs).
      const placeSpokenClip = async (index, clipBuffer, { isolate = false } = {}) => {
        await deps.writeFile(file(`parle-${index}.mp4`), clipBuffer);
        const rawAudio = file(`parle-brut-${index}.wav`);
        await deps.runFfmpeg(buildClipAudioArgs({ input: file(`parle-${index}.mp4`), output: rawAudio }));
        let audio = rawAudio;
        if (isolate) {
          try {
            await deps.runFfmpeg(['-y', '-i', rawAudio, '-c:a', 'libmp3lame', '-q:a', '2', file(`parle-brut-${index}.mp3`)]);
            const isolated = await deps.isolateVoice({ audioBuffer: await deps.readFile(file(`parle-brut-${index}.mp3`)) });
            await deps.writeFile(file(`parle-voix-${index}.mp3`), isolated);
            await deps.runFfmpeg(buildClipAudioArgs({ input: file(`parle-voix-${index}.mp3`), output: file(`parle-iso-${index}.wav`), even: true }));
            audio = file(`parle-iso-${index}.wav`);
          } catch (error) {
            // Jamais bloquant : le clip est deja paye. La musique reste, et l echec est dit dans le journal.
            console.warn(`[broll] isolation de la voix echouee pour le plan ${index + 1} : ${error?.message || error}`);
          }
        }
        await deps.runFfmpeg(buildSpeechTailTrimArgs({ input: audio, output: file(`parle-fin-${index}.wav`) }));
        const speechEnd = await deps.probeDuration(file(`parle-fin-${index}.wav`));
        // Silence du DEBUT du clip : il est retire de la voix ET de l image au meme instant (la synchro labiale reste intacte).
        // Avant, il restait dans le plan : un blanc d environ 1 s avant la parole.
        await deps.runFfmpeg(buildVoiceTrimArgs({ input: file(`parle-fin-${index}.wav`), output: file(`parle-net-${index}.wav`) }));
        const speechLength = await deps.probeDuration(file(`parle-net-${index}.wav`));
        const clipLength = await deps.probeDuration(file(`parle-${index}.mp4`));
        const head = Math.max(0, Math.min(speechEnd - speechLength, clipLength - 1));
        durations[index] = Math.min(segmentSeconds(speechLength), Math.max(1, clipLength - head));
        voiceFiles[index] = await levelVoice(file(`parle-net-${index}.wav`), file(`parle-niveau-${index}.wav`));
        faceSources[index] = { file: file(`parle-${index}.mp4`), start: head };
        // Sous-titres : la voix vient du modele vidéo, ses temps de mots sont relus par transcription (crédits ElevenLabs).
        if (plan.subtitles) {
          try {
            const heard = await deps.transcribe({ audio: await deps.readFile(file(`parle-net-${index}.wav`)), filename: 'voix.wav', contentType: 'audio/wav' });
            segmentWords[index] = alignSpokenWords(segments[index].say, heard.words);
          } catch (error) {
            // Jamais bloquant : la video reste livrée, ce plan n a simplement pas de sous-titres.
            console.warn(`[broll] sous-titres impossibles pour le plan ${index + 1} : ${error?.message || error}`);
          }
        }
        return { head, usedSeconds: durations[index] };
      };
      for (let s = 0; s < spokenPlans.length; s += 1) {
        const { index, seconds } = spokenPlans[s];
        onStep(`clip parlé ${s + 1}/${spokenPlans.length}`);
        const prompt = buildSpokenClipPrompt({ persona, say: segments[index].say, action: segments[index].action });
        await placeSpokenClip(index, await deps.generateFaceClip({ startImage, seconds, prompt }));
      }
      // Plans SELFIE KLING : Kling 4.0 Flash dit la phrase (voix de Kling, francais, levres synchronisees), camera a la main.
      // Raccord : le clip suivant PART de la derniere image utile du clip precedent (meme lieu, meme tenue, meme lumiere),
      // au lieu de reprendre l image de depart : la coupe entre deux plans ressemble a une vraie coupe de selfie, pas a un saut en arriere.
      let chainImage = startImage;
      for (let s = 0; s < klingVoicePlans.length; s += 1) {
        const { index, seconds } = klingVoicePlans[s];
        onStep(`clip selfie Kling ${s + 1}/${klingVoicePlans.length}`);
        const prompt = buildKlingSelfiePrompt({ persona, say: segments[index].say, action: segments[index].action });
        const generated = await deps.generateKlingClip({ startImage: chainImage, seconds, prompt, log: (message) => onStep(`kling ${index + 1} : ${message}`) });
        console.log(`[broll] plan ${index + 1} genere par Kling 4.0 Flash (${generated.outputSeconds ?? seconds} s factures)`);
        const placed = await placeSpokenClip(index, generated.video, { isolate: true });
        if (s < klingVoicePlans.length - 1) {
          try {
            const frame = file(`parle-fin-image-${index}.jpg`);
            await deps.runFfmpeg(buildFrameGrabArgs({ input: file(`parle-${index}.mp4`), at: Math.max(0, placed.head + placed.usedSeconds - 0.15), output: frame }));
            const buffer = await deps.readFile(frame);
            if (buffer?.length) chainImage = { buffer, mimeType: 'image/jpeg' };
          } catch (error) {
            // Sans cette image, le clip suivant repart de l image de depart : la video reste faisable.
            console.warn(`[broll] raccord impossible apres le plan ${index + 1} : ${error?.message || error}`);
            chainImage = startImage;
          }
        }
      }
    }

    // 3 bis. Plans SYNCHRONISES : un clip silencieux, puis Kling fait dire la voix ElevenLabs (une seule voix dans la video).
    //        Si Kling echoue, le plan reste montable : le clip silencieux (bouche fermee) sert de voix off, et l echec est signale.
    for (let s = 0; s < lipSyncPlans.length; s += 1) {
      const { index, seconds } = lipSyncPlans[s];
      onStep(`clip synchronisé ${s + 1}/${lipSyncPlans.length}`);
      const prompt = buildLipSyncBaseClipPrompt({ persona, action: segments[index].action });
      const silent = await deps.generateFaceClip({ startImage, seconds, prompt });
      await deps.writeFile(file(`sync-base-${index}.mp4`), silent);
      faceSources[index] = { file: file(`sync-base-${index}.mp4`), start: 0 };
      try {
        await deps.runFfmpeg(buildLipSyncAudioArgs({ input: voiceFiles[index], output: file(`sync-voix-${index}.mp3`) }));
        const audioSeconds = Math.max(await deps.probeDuration(voiceFiles[index]), 2.1);
        const audioBuffer = await deps.readFile(file(`sync-voix-${index}.mp3`));
        const synced = await deps.lipSync({ videoBuffer: silent, audioBuffer, audioSeconds, log: (message) => onStep(`kling ${index + 1} : ${message}`) });
        await deps.writeFile(file(`sync-${index}.mp4`), synced.video);
        faceSources[index] = { file: file(`sync-${index}.mp4`), start: 0 };
        console.log(`[broll] plan ${index + 1} synchronise par Kling (unites facturees : ${synced.unitDeduction ?? 'inconnu'})`);
      } catch (error) {
        console.warn(`[broll] synchro Kling echouee pour le plan ${index + 1} : ${error?.message || error}`);
        lipSyncFallbacks.push({ segment: index, message: String(error?.message || error).slice(0, 300) });
      }
    }

    // 4. Montage : un fichier muet par plan, mis bout a bout, puis la voix.
    onStep('montage');
    const parts = [];
    for (let index = 0; index < segments.length; index += 1) {
      const output = file(`plan-${index}.mp4`);
      if (segments[index].kind === 'face') {
        const source = faceSources[index];
        await deps.runFfmpeg(buildFaceSegmentArgs({ input: source.file, start: source.start, duration: durations[index], output }));
      } else {
        await deps.runFfmpeg(buildImageSegmentArgs({ input: imageFiles[index], motion: segments[index].motion, duration: durations[index], output }));
      }
      parts.push(output);
    }
    await deps.writeFile(file('liste.txt'), buildConcatList(parts));
    await deps.runFfmpeg(buildConcatArgs({ listFile: file('liste.txt'), output: file('muet.mp4') }));
    await deps.runFfmpeg(buildAudioArgs({ voiceFiles, durations, output: file('voix.m4a') }));
    await deps.runFfmpeg(buildMuxArgs({ video: file('muet.mp4'), audio: file('voix.m4a'), output: file('final.mp4') }));
    let finalFile = file('final.mp4');
    let layersError = '';

    // 5. Calques : sous-titres et incrustations. Jamais bloquant : la video deja payee est livree telle quelle si ca echoue.
    const overlayJobs = [];
    segments.forEach((segment, index) => {
      if (segment.kind === 'face') (segment.overlays || []).forEach((overlay) => overlayJobs.push({ ...overlay, index }));
    });
    if (plan.subtitles || overlayJobs.length) {
      try {
        onStep('calques');
        const starts = [];
        durations.reduce((offset, value, index) => { starts[index] = offset; return offset + value; }, 0);
        const total = durations.reduce((sum, value) => sum + value, 0);
        const absolute = segmentWords.map((words, index) => words.map((word) => ({ ...word, start: word.start + starts[index], end: word.end + starts[index] })));
        const images = [];
        const windows = [];
        for (let k = 0; k < overlayJobs.length; k += 1) {
          const job = overlayJobs[k];
          onStep(`incrustation ${k + 1}/${overlayJobs.length}`);
          if (job.imageSource === 'claude') {
            await deps.writeFile(file(`incrustation-${k}.png`), await deps.drawImage({ item: job, overlay: true }));
            images.push(`incrustation-${k}.png`);
          } else {
            const inline = await deps.generateImage(buildOverlayImagePrompt(job.imagePrompt), [], { aspectRatio: '1:1' });
            const extension = /png/i.test(inline.mimeType || '') ? 'png' : /webp/i.test(inline.mimeType || '') ? 'webp' : 'jpg';
            await deps.writeFile(file(`incrustation-${k}.${extension}`), Buffer.from(inline.data, 'base64'));
            images.push(`incrustation-${k}.${extension}`);
          }
          const phraseWords = absolute[job.index]?.length ? absolute[job.index] : [{ text: '', start: starts[job.index] || 0, end: starts[job.index] || 0 }];
          // Plein ecran : l image couvre la video, la voix continue ; les sous-titres se taisent le temps de l image (elle porte deja le texte).
          windows.push({ ...overlayWindow({ cue: job.cue, seconds: job.seconds, words: phraseWords, videoSeconds: total }), full: job.size === 'full' });
        }
        const chunks = plan.subtitles ? silenceDuringFullOverlays(chunkWords(absolute.flat()), windows) : [];
        await deps.writeFile(file('sous-titres.ass'), buildAssFile({ chunks, style: { ...SUBTITLE_STYLE, primary: SUBTITLE_COLORS[plan.subtitleColor] || SUBTITLE_COLORS.white } }));
        await fs.copyFile(resolvePath(process.cwd(), 'resources/faceless/fonts/InterTight.ttf'), file('InterTight.ttf'));
        await deps.runFfmpeg(buildLayerArgs({
          video: 'final.mp4', images, windows, subtitleFile: chunks.length ? 'sous-titres.ass' : '', fontsDir: '.', output: 'calques.mp4', width: 720, height: 1280,
        }), { cwd: workDir });
        finalFile = file('calques.mp4');
      } catch (error) {
        layersError = String(error?.message || error).slice(0, 300);
        console.warn(`[broll] calques non poses : ${layersError}`);
      }
    }
    const video = await deps.readFile(finalFile);

    const total = durations.reduce((sum, value) => sum + value, 0);
    return {
      video,
      durations,
      duration: total,
      estimate: estimateBrollCost(plan, { strategy, durations, startImageProvided: Boolean(providedStartImage) }),
      faceClips: clips.map((clipInfo) => ({ seconds: clipInfo.seconds, segments: clipInfo.parts.map((part) => part.index) })),
      spokenClips: spokenPlans.map((entry) => ({ seconds: entry.seconds, segment: entry.index })),
      klingVoiceClips: klingVoicePlans.map((entry) => ({ seconds: entry.seconds, segment: entry.index })),
      lipSyncClips: lipSyncPlans.map((entry) => ({ seconds: entry.seconds, segment: entry.index })),
      lipSyncFallbacks,
      layersError,
    };
  } finally {
    await fs.rm(workDir, { recursive: true, force: true }).catch(() => {});
  }
}

/** Enregistre la video produite sur le contenu (nouvelle version, statut PENDING pour relecture). */
export async function finalizeBroll(prisma, contentId, { video, plan, voiceId, voiceMode, strategy, durations, estimate, faceClips, spokenClips = [], lipSyncClips = [], lipSyncFallbacks = [], idea }) {
  const videoUrl = await saveGeneratedVideoBuffer(video, 'video_broll');
  await finalizeContentWithVersion(
    prisma,
    contentId,
    { imageUrl: videoUrl, caption: plan.caption || spokenText(plan), status: 'PENDING', errorMessage: null },
    {
      generationModel: 'broll',
      // De quoi comprendre une video plus tard ; les fichiers intermediaires (clips, images, voix) ne sont PAS conserves.
      renderSpec: { kind: RENDER_SPEC_KIND, specVersion: 1, plan: planWithoutThumbs(plan), idea, voiceId, voiceMode, strategy, durations, estimate, faceClips, spokenClips, lipSyncClips, lipSyncFallbacks },
    },
  );
}

/** Lance la production en tache de fond (la requete HTTP repond tout de suite). */
export function runBrollVideoJob({ prisma, contentId, plan, persona, voiceId, voiceMode, strategy, idea, previousStatus, startImage = null, startScene = null }) {
  inBackground(prisma, contentId, previousStatus, async () => {
    const result = await produceBrollVideo({
      plan, persona, voiceId, strategy, startImage, startScene, onStep: (step) => console.log(`[broll] contentId=${contentId} etape=${step}`),
    });
    console.log(`[broll] contentId=${contentId} termine (${result.duration.toFixed(1)} s, ~${result.estimate.usd} $)`);
    await finalizeBroll(prisma, contentId, { ...result, plan, voiceId, voiceMode, strategy, idea });
  });
  return { contentId, status: 'processing', model: 'broll' };
}
