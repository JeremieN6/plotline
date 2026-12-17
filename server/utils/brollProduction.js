import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import { buildFaceClipPrompt, buildSpokenClipPrompt, generateFaceClip, generateStartImage } from './brollFace.js';
import {
  buildAudioArgs, buildClipAudioArgs, buildConcatArgs, buildConcatList, buildFaceSegmentArgs, buildImageSegmentArgs, buildMuxArgs, buildSpeechTailTrimArgs,
  buildVoiceTrimArgs, probeDuration, runFfmpeg,
} from './brollFfmpeg.js';
import { estimateBrollCost, estimateSegmentSeconds, planFaceClips, planSpokenClips, segmentSeconds, spokenText } from './brollPlan.js';
import { finalizeContentWithVersion } from './contentVersions.js';
import { ELEVENLABS_DEFAULT_MODEL, synthesizeWithTimestamps } from './elevenLabsTts.js';
import { generateImageFromGeminiWithSafetyFallback } from './geminiImageGeneration.js';
import { inBackground } from './facelessVideoJob.js';
import { saveGeneratedVideoBuffer } from './videoGeneration.js';

export const RENDER_SPEC_KIND = 'broll';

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

const defaultDeps = () => ({
  synthesize: synthesizeWithTimestamps,
  generateImage: generateImageFromGeminiWithSafetyFallback,
  generateStartImage,
  generateFaceClip,
  runFfmpeg,
  probeDuration,
  readFile: fs.readFile,
  writeFile: fs.writeFile,
});

/**
 * Production de la video B-roll, de la voix au montage. Aucun enregistrement : renvoie le mp4 et un rapport.
 * Ordre voulu : d abord ce qui coute peu (voix, images), ensuite les clips visage (le poste le plus cher),
 * pour qu un echec bon marche ne fasse pas depenser inutilement le plus cher.
 */
export async function produceBrollVideo({ plan, persona = null, voiceId, strategy = 'single', onStep = () => {}, deps: overrides = {} } = {}) {
  const deps = { ...defaultDeps(), ...overrides };
  const segments = plan.segments;
  const workDir = await fs.mkdtemp(path.join(os.tmpdir(), 'broll-'));
  const file = (name) => path.join(workDir, name);

  try {
    // 1. Voix : une synthese par phrase, silences de debut et de fin retires, puis la duree de chaque plan.
    onStep('voix');
    const voiceFiles = [];
    const voiceSeconds = [];
    for (let index = 0; index < segments.length; index += 1) {
      // Un plan PARLE a sa propre voix (celle du clip, voir plus bas) : rien a synthetiser ici.
      if (segments[index].kind === 'face' && segments[index].speech === 'spoken') {
        voiceFiles.push(null);
        voiceSeconds.push(Math.max(0.8, estimateSegmentSeconds(segments[index].say) - 0.2));
        continue;
      }
      const synthesis = await deps.synthesize({ text: segments[index].say, voiceId, modelId: ELEVENLABS_DEFAULT_MODEL });
      await deps.writeFile(file(`voix-${index}.mp3`), synthesis.audio);
      await deps.runFfmpeg(buildVoiceTrimArgs({ input: file(`voix-${index}.mp3`), output: file(`voix-${index}.wav`) }));
      voiceFiles.push(file(`voix-${index}.wav`));
      voiceSeconds.push(await deps.probeDuration(file(`voix-${index}.wav`)));
    }
    const durations = voiceSeconds.map((value) => segmentSeconds(value));
    const spokenPlans = planSpokenClips(plan);

    // 2. Images des plans de coupe.
    const imageFiles = {};
    for (let index = 0; index < segments.length; index += 1) {
      if (segments[index].kind !== 'image') continue;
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
    if (clips.length || spokenPlans.length) {
      if (!persona?.faceRefPath) throw new Error('Les plans visage demandent une persona avec fiche de référence.');
      onStep('image de départ');
      const startImage = await deps.generateStartImage({ persona });
      for (let c = 0; c < clips.length; c += 1) {
        onStep(`clip visage ${c + 1}/${clips.length}`);
        const prompt = buildFaceClipPrompt({ persona, parts: clips[c].parts.map((part) => ({ ...part, action: segments[part.index].action })) });
        const clipBuffer = await deps.generateFaceClip({ startImage, seconds: clips[c].seconds, prompt });
        await deps.writeFile(file(`clip-${c}.mp4`), clipBuffer);
        for (const part of clips[c].parts) faceSources[part.index] = { file: file(`clip-${c}.mp4`), start: part.start };
      }
      // Plans PARLES : un clip chacun ; la duree du plan = la parole reelle du clip, sa piste audio remplace la voix off.
      for (let s = 0; s < spokenPlans.length; s += 1) {
        const { index, seconds } = spokenPlans[s];
        onStep(`clip parlé ${s + 1}/${spokenPlans.length}`);
        const prompt = buildSpokenClipPrompt({ persona, say: segments[index].say, action: segments[index].action });
        const clipBuffer = await deps.generateFaceClip({ startImage, seconds, prompt });
        await deps.writeFile(file(`parle-${index}.mp4`), clipBuffer);
        await deps.runFfmpeg(buildClipAudioArgs({ input: file(`parle-${index}.mp4`), output: file(`parle-${index}.wav`) }));
        await deps.runFfmpeg(buildSpeechTailTrimArgs({ input: file(`parle-${index}.wav`), output: file(`parle-fin-${index}.wav`) }));
        const speechEnd = await deps.probeDuration(file(`parle-fin-${index}.wav`));
        const clipLength = await deps.probeDuration(file(`parle-${index}.mp4`));
        durations[index] = Math.min(segmentSeconds(speechEnd), Math.max(1, clipLength));
        voiceFiles[index] = file(`parle-${index}.wav`);
        faceSources[index] = { file: file(`parle-${index}.mp4`), start: 0 };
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
    const video = await deps.readFile(file('final.mp4'));

    const total = durations.reduce((sum, value) => sum + value, 0);
    return {
      video,
      durations,
      duration: total,
      estimate: estimateBrollCost(plan, { strategy, durations }),
      faceClips: clips.map((clipInfo) => ({ seconds: clipInfo.seconds, segments: clipInfo.parts.map((part) => part.index) })),
      spokenClips: spokenPlans.map((entry) => ({ seconds: entry.seconds, segment: entry.index })),
    };
  } finally {
    await fs.rm(workDir, { recursive: true, force: true }).catch(() => {});
  }
}

/** Enregistre la video produite sur le contenu (nouvelle version, statut PENDING pour relecture). */
export async function finalizeBroll(prisma, contentId, { video, plan, voiceId, voiceMode, strategy, durations, estimate, faceClips, spokenClips = [], idea }) {
  const videoUrl = await saveGeneratedVideoBuffer(video, 'video_broll');
  await finalizeContentWithVersion(
    prisma,
    contentId,
    { imageUrl: videoUrl, caption: plan.caption || spokenText(plan), status: 'PENDING', errorMessage: null },
    {
      generationModel: 'broll',
      // De quoi comprendre une video plus tard ; les fichiers intermediaires (clips, images, voix) ne sont PAS conserves.
      renderSpec: { kind: RENDER_SPEC_KIND, specVersion: 1, plan, idea, voiceId, voiceMode, strategy, durations, estimate, faceClips, spokenClips },
    },
  );
}

/** Lance la production en tache de fond (la requete HTTP repond tout de suite). */
export function runBrollVideoJob({ prisma, contentId, plan, persona, voiceId, voiceMode, strategy, idea, previousStatus }) {
  inBackground(prisma, contentId, previousStatus, async () => {
    const result = await produceBrollVideo({
      plan, persona, voiceId, strategy, onStep: (step) => console.log(`[broll] contentId=${contentId} etape=${step}`),
    });
    console.log(`[broll] contentId=${contentId} termine (${result.duration.toFixed(1)} s, ~${result.estimate.usd} $)`);
    await finalizeBroll(prisma, contentId, { ...result, plan, voiceId, voiceMode, strategy, idea });
  });
  return { contentId, status: 'processing', model: 'broll' };
}
