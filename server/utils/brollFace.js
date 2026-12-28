import { GoogleGenAI } from '@google/genai';

import { readImageSourceBuffer } from './faceRefReader.js';
import { generateImageFromGeminiWithSafetyFallback } from './geminiImageGeneration.js';
import { buildStartScenePrompt } from './brollStartScenePrompt.js';
import { describeOmniFlashError, extractOmniFlashVideoBuffer, resolveGeminiApiKey, waitForOmniFlashInteraction } from './videoGeneration.js';

// Plans VISAGE de la video B-roll : la persona regarde la camera, camera FIXE.
//  - voix off : bouche fermee, la voix ElevenLabs est posee apres coup (le clip n a aucune parole) ;
//  - parle    : la persona dit la phrase elle-meme (voix d Omni Flash, jamais celle d ElevenLabs : le modele n accepte aucun audio).
//
// Deux appels payants, jamais plus :
//  1. une image de depart « tete et epaules » tiree de la fiche de reference (un recadrage serre de la fiche donne un
//     clip qui demarre en gros plan puis recule : essai du 2026-12-15) ;
//  2. un clip Omni Flash par groupe de plans visage (voir planFaceClips).

export const BROLL_FACE_MODEL = String(process.env.BROLL_FACE_MODEL || 'gemini-omni-1.2-flash').trim();
// L image de depart ancre l identite de TOUS les plans visage : on prend le modele le plus fidele (3 Pro), comme les fiches visage.
export const BROLL_START_IMAGE_MODEL = String(process.env.BROLL_START_IMAGE_MODEL || 'gemini-3-pro-image-preview').trim();

const DEFAULT_ACTION = 'a calm neutral expression that slowly turns into a very slight closed-mouth smile, with a small gentle head movement';

const pronounFor = (persona) => (persona?.gender === 'MALE' ? { subject: 'He', possessive: 'His' } : { subject: 'She', possessive: 'Her' });

export function buildStartImagePrompt(persona) {
  const { possessive } = pronounFor(persona);
  return [
    'The reference image is a face reference sheet of ONE person.',
    'Generate ONE single photorealistic portrait of this exact same person (same face, same facial structure, same eye color, same skin with its natural details, same hair color).',
    'Framing: head and shoulders, centered, vertical 9:16, forehead fully visible, camera at eye level, looking straight into the camera.',
    'Plain light grey seamless studio background. A plain white crew-neck t-shirt.',
    `${possessive} hair keeps the length, color and style of the reference, worn loose and natural, NOT tucked behind the ears.`,
    'Neutral relaxed expression, mouth closed.',
    'No text, no panels, no collage, no camera interface, no props.',
  ].join(' ');
}

/** Consigne du clip : camera fixe, puis ce que fait la persona, plan par plan (un clip peut servir plusieurs plans). */
export function buildFaceClipPrompt({ persona, parts }) {
  const { subject, possessive } = pronounFor(persona);
  const actions = parts.map((part) => String(part.action || '').trim() || DEFAULT_ACTION);
  const doing = actions.length === 1
    ? `${subject} does the following: ${actions[0]}.`
    : `Over the clip, in this order: ${parts.map((part, i) => `from ${part.start.toFixed(1)} s to ${(part.start + part.duration).toFixed(1)} s, ${actions[i]}`).join('; ')}.`;
  return [
    'Animate this exact portrait with a completely LOCKED-OFF camera on a tripod: the framing stays identical from the first frame to the last.',
    'No zoom, no push-in, no pull-out, no dolly, no pan, no cut, no change of shot.',
    `${subject} looks straight into the camera, mouth closed, no speech.`,
    doing,
    `${possessive} hair stays exactly as in the image.`,
    `Same face and identity as the reference. No on-screen text, no captions, no phone interface or camera UI.`,
  ].join(' ');
}

/**
 * Consigne du clip SILENCIEUX qui sera synchronise par Kling : la persona a l air de parler calmement face camera,
 * levres a peine entrouvertes, sans aucun son ; Kling redessine ensuite les levres d apres la voix.
 */
export function buildLipSyncBaseClipPrompt({ persona, action = '' }) {
  const { subject, possessive } = pronounFor(persona);
  const doing = String(action || '').trim();
  return [
    'Animate this exact portrait with a completely LOCKED-OFF camera on a tripod: the framing stays identical from the first frame to the last.',
    'No zoom, no push-in, no pull-out, no dolly, no pan, no cut, no change of shot.',
    `${subject} looks straight into the camera with a calm, attentive expression, lips closed or barely parted, small natural head and eye movements, no speech and no sound${doing ? `, while ${doing}` : ''}.`,
    `${possessive} hair stays exactly as in the image. Same face and identity as the reference.`,
    'No on-screen text, no captions, no phone interface or camera UI.',
  ].join(' ');
}

/**
 * Consigne d un clip visage PARLE : la persona dit la phrase une fois, face camera, camera FIXE.
 * Omni Flash joue le texte plus qu il ne le lit : on lui interdit de repeter, d ajouter ou de sauter un mot, et tout texte ecrit.
 */
export function buildSpokenClipPrompt({ persona, say, action = '' }) {
  const { subject, possessive } = pronounFor(persona);
  const doing = String(action || '').trim();
  return [
    'Animate this exact portrait with a completely LOCKED-OFF camera on a tripod: the framing stays identical from the first frame to the last.',
    'No zoom, no push-in, no pull-out, no dolly, no pan, no cut, no change of shot.',
    `${subject} looks straight into the camera and speaks clearly, in French, with natural lip movement synced to the speech${doing ? `, while ${doing}` : ''}.`,
    'Say the quoted text exactly once, word for word, at a calm natural pace. Never repeat a word or a sentence, never add, skip or invent a word, and stop speaking right after the last word.',
    `${possessive} hair stays exactly as in the image. Same face and identity as the reference.`,
    'Do not show subtitles, captions or any on-screen text: the video contains no written words at all, and no phone or camera interface.',
    `Text: "${String(say || '').trim()}"`,
  ].join(' ');
}

/**
 * Clip « selfie parle » de Kling 4.0 Flash (son natif) : selfie a la main qui bouge un peu, fond vivant, voix seule.
 * Le lieu et la tenue viennent de l image de depart. Valide en essai reel (2026-12-21) : visage fidele, francais correct,
 * synchro bonne ; sans cette consigne le modele fige la camera, et il ajoute une musique (retiree ensuite par l isolation de la voix).
 */
export function buildKlingSelfiePrompt({ persona, say, action = '' }) {
  const { subject } = pronounFor(persona);
  const doing = String(action || '').trim();
  // Marche demandée dans « Ce que fait la persona » : la caméra doit suivre les pas, pas seulement trembler sur place.
  const walking = /\b(walk|walks|walking)\b/i.test(doing);
  return [
    '@image_1 is the first frame of a handheld selfie video.',
    `${subject} films ${subject === 'He' ? 'himself' : 'herself'} with a phone held at arm's length, in the place shown in the image, looks into the lens and says in French, in a casual spoken voice: "${String(say || '').trim()}".`,
    'Natural lip sync.',
    'She talks at a lively, fairly fast conversational pace, like an energetic social media video: no slow diction, no long pauses between sentences.'.replace('She', subject),
    walking ? `${subject} is walking forward along the street the whole time: the phone bobs up and down with each step, and the buildings and passers-by scroll past behind.` : '',
    `The phone is NOT steady: gentle natural handheld shake, slight drift and small reframing as ${subject === 'He' ? 'he' : 'she'} talks, head and shoulders move naturally, blinking.`,
    'The background is alive and moves with the phone: blurred passers-by, passing vehicles, wind in leaves and hair, shifting light.',
    doing ? `Meanwhile ${doing}.` : '',
    'Mouth fully visible at all times.',
    'Audio: only the voice and soft ambient sound, absolutely no background music, no soundtrack. No subtitles, no on-screen text.',
  ].filter(Boolean).join(' ');
}

/** Image de depart (UN appel Gemini) a partir de la fiche de reference de la persona. */
export async function generateStartImage({ persona, scene = null, generateImage = generateImageFromGeminiWithSafetyFallback, readSource = readImageSourceBuffer }) {
  const asset = await readSource(persona.faceRefPath);
  // Décor choisi (selfie, podcast, Pinterest) ; sans décor ou en « défaut », le texte historique (fond gris) est conservé.
  const prompt = (scene && buildStartScenePrompt(scene, persona)) || buildStartImagePrompt(persona);
  const inline = await generateImage(prompt, [
    { inlineData: { mimeType: asset.mimeType, data: asset.buffer.toString('base64') } },
  ], { model: BROLL_START_IMAGE_MODEL, aspectRatio: '9:16' });
  return { buffer: Buffer.from(inline.data, 'base64'), mimeType: inline.mimeType || 'image/png' };
}

/** Un clip visage (UN appel Omni Flash) de `seconds` secondes. Renvoie le buffer mp4. */
export async function generateFaceClip({ startImage, seconds, prompt, apiKey = resolveGeminiApiKey(), createClient }) {
  const ai = createClient ? createClient() : new GoogleGenAI({ apiKey, httpOptions: { timeout: 300000 } });
  let interaction;
  try {
    interaction = await ai.interactions.create({
      model: BROLL_FACE_MODEL,
      input: [
        { type: 'image', data: startImage.buffer.toString('base64'), mime_type: startImage.mimeType },
        { type: 'text', text: prompt },
      ],
      response_format: { type: 'video', aspect_ratio: '9:16', duration: `${seconds}s`, resolution: '720p' },
    });
  } catch (error) {
    throw new Error(describeOmniFlashError(error));
  }
  interaction = await waitForOmniFlashInteraction(ai, interaction);
  return extractOmniFlashVideoBuffer(interaction);
}
