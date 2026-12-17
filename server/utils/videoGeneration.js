import fs from 'node:fs/promises';
import path from 'node:path';

import { GoogleGenAI } from '@google/genai';

import { isBlobStorageEnabled, uploadPublicMediaBuffer } from './blobStorage.js';
import { finalizeContentWithVersion, markGenerationFailure } from './contentVersions.js';
import { readImageSourceBuffer } from './faceRefReader.js';
import { generateImageFromGeminiWithSafetyFallback } from './geminiImageGeneration.js';
import { validatePersonAndUpperBody } from './imageValidation.js';
import { generateVideoFromImageAndPrompt, generateVideoFromTextPrompt } from './klingGenerator.js';
import { getGeneratedDir, toMediaUrl } from './mediaStorage.js';
import { resolveAspectRatio } from './aspectRatio.js';
import { generateSeedanceVideo, isSeedanceEnabled } from './seedanceGenerator.js';
import { selectVideoModel } from './videoModelSelector.js';
import { isVeoEnabled, VEO_RETIRED_MESSAGE } from './veoAvailability.js';
import { splitScriptIntoSegments } from './scriptSegmentation.js';
import { buildFirstSegmentPrompt, buildContinuationPrompt } from './omniFlashPrompts.js';
import { isSpeechVerificationEnabled, verifySegmentSpeech } from './speechVerification.js';
import { applyBrollToBuffer } from './brollGeneration.js';
import { compactSilences, isSilenceCompactionEnabled } from './silenceCompaction.js';

// Chaque regeneration coute une generation Omni Flash de plus : on plafonne par
// segment ET par video pour qu une parole obstinement fautive ne vide pas le solde.
// Prudent par defaut (2) ; OMNIFLASH_MAX_SPEECH_RETRIES le releve ou le coupe (0).
const MAX_SPEECH_ATTEMPTS_PER_SEGMENT = 3;
const MAX_SPEECH_RETRIES_PER_VIDEO = Number.isFinite(Number(process.env.OMNIFLASH_MAX_SPEECH_RETRIES))
  && String(process.env.OMNIFLASH_MAX_SPEECH_RETRIES || '').trim() !== ''
  ? Math.max(0, Number(process.env.OMNIFLASH_MAX_SPEECH_RETRIES))
  : 2;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function normalizeErrorMessage(error, providerLabel = '') {
  if (!error) return 'Unknown error';
  if (typeof error === 'string') return error;

  const statusMessage = String(error?.statusMessage || '').trim();
  if (statusMessage) return statusMessage;

  const message = String(error?.message || '').trim();

  // "fetch failed" ne dit pas quel service est injoignable: on le precise, avec
  // la cause reseau sous-jacente quand elle est disponible.
  if (message.toLowerCase() === 'fetch failed') {
    const cause = String(error?.cause?.code || error?.cause?.message || '').trim();
    const target = providerLabel ? ` (${providerLabel})` : '';
    return `Service de generation video injoignable${target}${cause ? ` — ${cause}` : ''}`;
  }

  if (message) return message;

  try {
    return JSON.stringify(error);
  } catch {
    return 'Unknown error';
  }
}

function isModelAvailabilityError(error) {
  const message = normalizeErrorMessage(error).toLowerCase();
  return (
    message.includes('not found')
    || message.includes('is not supported')
    || message.includes('unsupported')
    || message.includes('permission')
    || message.includes('access')
    || message.includes('failed precondition')
  );
}

export function resolveGeminiApiKey(runtimeConfig) {
  return String(
    runtimeConfig?.geminiApiKey
    || runtimeConfig?.veoApiKey
    || process.env.GEMINI_API_KEY
    || process.env.VEO_API_KEY
    || ''
  ).trim();
}

function withApiKeyInUrl(rawUrl, apiKey) {
  const url = String(rawUrl || '').trim();
  if (!url) return '';

  try {
    const parsed = new URL(url);
    if (!parsed.searchParams.has('key')) {
      parsed.searchParams.set('key', apiKey);
    }
    return parsed.toString();
  } catch {
    return url;
  }
}

// Sans ce passage par le Blob, la video restait sur le disque de la machine
// qui genere: avec une base partagee entre local et prod, elle etait
// introuvable depuis l autre environnement.
export async function saveGeneratedVideoBuffer(buffer, filePrefix = 'video') {
  if (isBlobStorageEnabled()) {
    const uploaded = await uploadPublicMediaBuffer('generated', 'mp4', buffer, 'video/mp4');
    return uploaded.url;
  }

  const filename = `${filePrefix}_${Date.now()}.mp4`;
  const outputPath = path.join(getGeneratedDir(), filename);
  await fs.writeFile(outputPath, buffer);
  return toMediaUrl('generated', filename);
}

async function downloadVeoVideoToGenerated(videoUri, apiKey) {
  const attempts = [videoUri, withApiKeyInUrl(videoUri, apiKey)].filter(Boolean);
  let lastStatus = 0;

  for (const attemptUrl of attempts) {
    const response = await fetch(attemptUrl);
    lastStatus = response.status;
    if (!response.ok) {
      continue;
    }

    const buffer = Buffer.from(await response.arrayBuffer());
    return saveGeneratedVideoBuffer(buffer, 'video_veo');
  }

  throw new Error(`Veo video download failed (status ${lastStatus})`);
}

async function requestVeoVideo({ prompt, apiKey, faceRefImage, aspectRatio }) {
  const ai = new GoogleGenAI({ apiKey });
  const modelCandidates = [
    'veo-3.1-generate-001',
    'veo-3.1-generate-preview',
    'veo-3.1-fast-generate-preview',
    'veo-3.1-lite-generate-preview',
  ];

  let operation;
  let usedModel = modelCandidates[0];
  let lastModelError = null;

  for (const modelName of modelCandidates) {
    try {
      operation = await ai.models.generateVideos({
        model: modelName,
        prompt,
        image: faceRefImage
          ? { imageBytes: faceRefImage.base64, mimeType: faceRefImage.mimeType }
          : undefined,
        config: {
          aspectRatio,
          durationSeconds: 8,
        },
      });
      usedModel = modelName;
      lastModelError = null;
      break;
    } catch (error) {
      lastModelError = error;
      if (!isModelAvailabilityError(error) || modelName === modelCandidates[modelCandidates.length - 1]) {
        throw error;
      }
    }
  }

  if (!operation) {
    throw lastModelError || new Error('Veo generation could not be started');
  }

  const operationName = String(operation?.name || '').trim();
  if (!operationName) {
    throw new Error('Veo generation did not return an operation name');
  }

  while (!operation?.done) {
    await sleep(5000);
    operation = await ai.operations.getVideosOperation({ operation });
  }

  if (operation?.error) {
    throw new Error(`Veo generation failed: ${JSON.stringify(operation.error)}`);
  }

  const responsePayload = operation?.response || {};
  const videoUri = String(
    responsePayload?.videos?.[0]?.uri
    || responsePayload?.generatedVideos?.[0]?.video?.uri
    || ''
  ).trim();

  if (!videoUri) {
    throw new Error(`Veo response missing video uri: ${JSON.stringify(responsePayload)}`);
  }

  const localVideoUrl = await downloadVeoVideoToGenerated(videoUri, apiKey);

  return {
    jobId: String(operation?.name || ''),
    videoUrl: localVideoUrl,
    status: 'completed',
    model: usedModel,
  };
}

// Modele sorti le 27/08/2026 (disponibilite generale) : gestion d erreur plus
// explicite que pour Veo/Kling, car quota et activation du modele sur le
// projet Google Cloud sont les deux causes d echec les plus probables dans les
// premieres semaines suivant sa sortie.
export function describeOmniFlashError(error) {
  const rawMessage = normalizeErrorMessage(error, 'Omni Flash');
  const message = rawMessage.toLowerCase();

  if (message.includes('quota') || message.includes('rate limit') || message.includes('429') || message.includes('resource_exhausted')) {
    return `Quota Omni Flash depasse — reessayer plus tard ou verifier les quotas du projet Google Cloud (${rawMessage})`;
  }

  if (isModelAvailabilityError(error)) {
    return `Modele gemini-omni-1.1-flash indisponible ou pas encore active sur ce projet Google Cloud (${rawMessage})`;
  }

  if (message.includes('content_blocked') || message.includes('input blocked')) {
    // Observe en test reel sur un persona pourtant adulte ("photorealistic
    // children") : ressemble a un faux positif du classifieur de securite sur
    // l image de depart generee (qui varie a chaque appel), pas a un vrai
    // souci de contenu. Une nouvelle tentative repart d une image differente.
    return `Contenu bloque par le filtre de securite Omni Flash, probablement un faux positif sur l image de depart generee — reessayer repart d une image differente (${rawMessage})`;
  }

  return rawMessage;
}

// L API Interactions peut repondre de facon synchrone ou asynchrone selon la
// charge: on gere les deux, sans supposer que `interactions.get` existe.
// Une requete de statut isolee qui echoue (timeout reseau, hoquet transitoire)
// ne doit pas faire perdre toute une generation deja payee cote Google : on
// retente quelques fois avant d abandonner reellement.
export async function waitForOmniFlashInteraction(ai, interaction) {
  let attempts = 0;
  let consecutiveErrors = 0;

  while (interaction && interaction.status && interaction.status !== 'completed' && attempts < 60) {
    if (interaction.status === 'failed' || interaction.status === 'error') {
      throw new Error(`Omni Flash generation failed: ${JSON.stringify(interaction?.error || interaction).slice(0, 500)}`);
    }

    if (typeof ai.interactions.get !== 'function' || !interaction.name) {
      break;
    }

    await sleep(5000);
    attempts += 1;

    try {
      interaction = await ai.interactions.get({ name: interaction.name });
      consecutiveErrors = 0;
    } catch (error) {
      consecutiveErrors += 1;
      if (consecutiveErrors >= 5) {
        throw new Error(describeOmniFlashError(error));
      }
    }
  }

  return interaction;
}

export function extractOmniFlashVideoBuffer(interaction) {
  const base64Video = String(interaction?.output_video?.data || '').trim();
  if (!base64Video) {
    throw new Error(`Reponse Omni Flash sans output_video.data exploitable: ${JSON.stringify(interaction).slice(0, 500)}`);
  }

  return Buffer.from(base64Video, 'base64');
}

// `compact` : uniquement quand le clip contient de la parole -- un plan muet est
// entierement "silence" et ne doit jamais etre coupe.
async function extractOmniFlashVideoUrl(interaction, { compact = false, broll = null } = {}) {
  let buffer = extractOmniFlashVideoBuffer(interaction);
  // Clip unique : on ne rogne que le debut et la fin (voir silenceCompaction.js).
  if (compact && isSilenceCompactionEnabled()) buffer = await compactSilences(buffer, { edgesOnly: true });
  // Plans de coupe : toujours APRES la compaction (les instants detectes se lisent sur la video finale).
  if (broll) buffer = await applyBrollToBuffer(buffer, broll);
  return saveGeneratedVideoBuffer(buffer, 'video_omniflash');
}

// Sans image de depart : un seul appel texte, le modele invente librement qui
// apparait a l ecran. C est le mode le plus fiable observe a ce jour --
// lip-sync propre, moins cher, aucun artefact de raccord -- au prix de ne pas
// controler l identite visuelle. Adapte a un contenu qui n a pas besoin de
// continuite de personnage (ex. illustrer un article de blog), pas a un
// compte influenceur ou l identite doit rester reconnaissable.
async function requestOmniFlashSingleTurn({ scenePrompt, dialogueText, ai, model, aspectRatio, brollCount = 0 }) {
  const text = dialogueText
    ? buildFirstSegmentPrompt(scenePrompt, dialogueText)
    : scenePrompt;

  let interaction;
  try {
    interaction = await ai.interactions.create({
      model,
      input: text,
      response_format: { type: 'video', aspect_ratio: aspectRatio },
    });
  } catch (error) {
    throw new Error(describeOmniFlashError(error));
  }
  interaction = await waitForOmniFlashInteraction(ai, interaction);

  const videoUrl = await extractOmniFlashVideoUrl(interaction, {
    compact: Boolean(dialogueText),
    broll: dialogueText && brollCount ? { count: brollCount, scriptText: dialogueText } : null,
  });
  return { jobId: String(interaction?.id || ''), videoUrl, status: 'completed', model };
}

// Avec une image de depart : un appel unique (image + texte demandant de
// parler) verrouille l identite mais ne produit qu une voix off -- d apres la
// doc officielle et un test reel, Omni Flash ne synchronise les levres que
// via son mecanisme documente "multi-turn voice extension", qui etend une
// INTERACTION VIDEO precedente via previous_interaction_id. Tour 1 : scene
// silencieuse (image + decor), identite verrouillee. Tour 2 : meme
// interaction etendue en lui demandant de parler.
//
// A savoir avant de reutiliser ce mode : sur plusieurs tests reels, l identite
// derive d un tour a l autre (le tour 2 ne se re-ancre pas sur l image
// d origine) et des artefacts de raccord audio/bouche apparaissent en debut
// et fin de clip -- non corriges par ajustement de prompt. Cout : deux
// generations Omni Flash au lieu d une (~2$ au lieu de ~1$ par video a ce
// jour). Le tour 2 ne rallonge pas la duree du tour 1 (memes durees, testees
// a l identique) : raccourcir le tour 1 pour economiser romprait
// probablement la duree utilisable du tour 2.
async function requestOmniFlashTwoTurn({ scenePrompt, dialogueText, ai, model, aspectRatio, faceRefImage, brollCount = 0 }) {
  const silentSceneText = `Animate this exact scene naturally: ${scenePrompt}. The person looks toward the camera with subtle natural movement. Do NOT make the person speak or open their mouth in this clip.`;

  let turn1;
  try {
    turn1 = await ai.interactions.create({
      model,
      input: [
        { type: 'image', data: faceRefImage.base64, mime_type: faceRefImage.mimeType || 'image/jpeg' },
        { type: 'text', text: silentSceneText },
      ],
      response_format: { type: 'video', aspect_ratio: aspectRatio },
    });
  } catch (error) {
    throw new Error(describeOmniFlashError(error));
  }
  turn1 = await waitForOmniFlashInteraction(ai, turn1);

  const dialogue = String(dialogueText || '').trim();
  if (!dialogue) {
    const videoUrl = await extractOmniFlashVideoUrl(turn1);
    return { jobId: String(turn1?.id || ''), videoUrl, status: 'completed', model };
  }

  let turn2;
  try {
    turn2 = await ai.interactions.create({
      model,
      previous_interaction_id: turn1.id,
      input: `Make the person in this video say clearly, in French, with natural lip movement precisely synced to every word — the mouth must keep moving in sync all the way through the very last word, with no silent or static mouth movement at any point. Do not show subtitles, captions or any on-screen text: the video must contain no written words at all. Text: "${dialogue}"`,
      response_format: { type: 'video', aspect_ratio: aspectRatio },
    });
  } catch (error) {
    throw new Error(describeOmniFlashError(error));
  }
  turn2 = await waitForOmniFlashInteraction(ai, turn2);

  const videoUrl = await extractOmniFlashVideoUrl(turn2, {
    compact: true,
    broll: brollCount ? { count: brollCount, scriptText: dialogue } : null,
  });
  return { jobId: String(turn2?.id || ''), videoUrl, status: 'completed', model };
}

// Un seul appel Omni Flash, chaine ou non sur une interaction precedente.
// Contrairement a extractOmniFlashVideoUrl(), ne pousse rien sur le Blob: seule
// la video du DERNIER segment est persistee (voir requestOmniFlashMultiSegment).
async function requestOmniFlashSegmentBuffer({ ai, model, aspectRatio, text, previousInteractionId }) {
  let interaction;
  try {
    interaction = await ai.interactions.create({
      model,
      ...(previousInteractionId ? { previous_interaction_id: previousInteractionId } : {}),
      input: text,
      response_format: { type: 'video', aspect_ratio: aspectRatio },
    });
  } catch (error) {
    throw new Error(describeOmniFlashError(error));
  }
  interaction = await waitForOmniFlashInteraction(ai, interaction);

  return {
    interactionId: String(interaction?.id || ''),
    buffer: extractOmniFlashVideoBuffer(interaction),
  };
}

// Enchaine plusieurs segments de 10s via previous_interaction_id (documente par
// Google pour Omni 1.1 : extension par tranches de 10s, jusqu a 40s cumules,
// donc 4 segments) pour couvrir un script trop long pour un seul appel
// single-turn. Volontairement reserve aux generations SANS face ref : c est le
// seul mode qui rend proprement a ce jour (decision du 2026-09-09) --
// verrouiller l identite ici reintroduirait le probleme de lip-sync/derive
// deja rencontre avec requestOmniFlashTwoTurn.
//
// Chaque interaction renvoie la video CUMULATIVE depuis le debut (10s, puis
// 20s, 30s, 40s), pas seulement son propre clip -- constate en test reel : une
// premiere version concatenait les 4 sorties et produisait 100s (10+20+30+40)
// avec le debut de la scene rejoue a t=0, 10, 30 et 60s. La video finale est
// donc simplement celle du DERNIER segment, sans aucun assemblage ffmpeg.
// Les segments intermediaires servent uniquement a construire la chaine.
async function requestOmniFlashMultiSegment({ scenePrompt, dialogueText, ai, model, aspectRatio, brollCount = 0 }) {
  const { segments, truncatedWordCount } = splitScriptIntoSegments(dialogueText);

  if (truncatedWordCount > 0) {
    console.warn(`[omniflash] script tronque de ${truncatedWordCount} mot(s) au-dela de 4 segments (plafond Google de 40s cumules).`);
  }

  let previousInteractionId;
  let lastResult = null;
  const verifySpeech = isSpeechVerificationEnabled();
  let retryBudget = MAX_SPEECH_RETRIES_PER_VIDEO;

  for (const [index, segmentText] of segments.entries()) {
    const text = index === 0
      ? buildFirstSegmentPrompt(scenePrompt, segmentText)
      : buildContinuationPrompt(segmentText, scenePrompt);

    let best = null;

    // Une nouvelle tentative repart de la MEME interaction precedente : seuls
    // les segments defectueux sont regeneres, jamais ceux deja valides.
    for (let attempt = 1; ; attempt++) {
      console.log(`[omniflash] segment ${index + 1}/${segments.length}${attempt > 1 ? ` (tentative ${attempt})` : ''}...`);

      let result;
      try {
        result = await requestOmniFlashSegmentBuffer({
          ai,
          model,
          aspectRatio,
          text,
          previousInteractionId,
        });
      } catch (error) {
        // Le message brut ne dit pas quel segment a echoue dans une chaine de 4:
        // sans ce contexte, diagnostiquer une chaine longue revient a tout rejouer.
        throw new Error(`Segment ${index + 1}/${segments.length} : ${normalizeErrorMessage(error, 'Omni Flash')}`);
      }

      const verdict = verifySpeech
        ? await verifySegmentSpeech({ ai, videoBuffer: result.buffer, segmentIndex: index, expectedText: segmentText })
        : null;

      if (!best || (verdict && verdict.wordErrorRate < (best.verdict?.wordErrorRate ?? Infinity))) {
        best = { result, verdict };
      }

      if (!verdict || verdict.ok) break;

      console.warn(`[omniflash] segment ${index + 1} : parole non conforme (ecart ${Math.round(verdict.wordErrorRate * 100)}%), entendu : "${verdict.heardText}"`);

      if (retryBudget <= 0 || attempt >= MAX_SPEECH_ATTEMPTS_PER_SEGMENT) {
        console.warn(`[omniflash] segment ${index + 1} : meilleure tentative conservee (ecart ${Math.round(best.verdict.wordErrorRate * 100)}%).`);
        break;
      }

      retryBudget -= 1;
    }

    lastResult = best.result;
    console.log(`[omniflash] segment ${index + 1}/${segments.length} termine (interaction ${lastResult.interactionId}).`);
    previousInteractionId = lastResult.interactionId;
  }

  let finalBuffer = isSilenceCompactionEnabled() ? await compactSilences(lastResult.buffer) : lastResult.buffer;
  if (brollCount) finalBuffer = await applyBrollToBuffer(finalBuffer, { count: brollCount, scriptText: dialogueText });
  const videoUrl = await saveGeneratedVideoBuffer(finalBuffer, 'video_omniflash_multi');

  return { jobId: lastResult.interactionId, videoUrl, status: 'completed', model };
}

async function requestOmniFlashVideo({ scenePrompt, dialogueText, apiKey, aspectRatio, faceRefImage, brollCount = 0 }) {
  // Le timeout par defaut du SDK est de 1 minute par requete HTTP -- confirme
  // en lisant le SDK (`@google/genai`) apres un echec reel sur un test a 4
  // segments: `new GoogleGenAI({ apiKey, timeout })` ignorait silencieusement
  // ce `timeout` de premier niveau depuis le debut (le constructeur ne lit que
  // `options.httpOptions`, jamais `options.timeout`) -- CHAQUE appel Omni
  // Flash tournait donc reellement sur le defaut de 60s du SDK, jamais sur les
  // 120s vises par le commentaire d origine. Un chainage a 2 segments l a
  // rendu visible: la 2e interaction (avec previous_interaction_id) a mis plus
  // de 60s a demarrer et a echoue en "client-side timeout". Fixe en passant
  // par la bonne forme, `httpOptions.timeout`, alignee sur le budget deja
  // tolere par waitForOmniFlashInteraction (60 tentatives x 5s = 300s).
  const ai = new GoogleGenAI({ apiKey, httpOptions: { timeout: 300000 } });
  const model = 'gemini-omni-1.1-flash';

  if (faceRefImage) {
    return requestOmniFlashTwoTurn({ scenePrompt, dialogueText, ai, model, aspectRatio, faceRefImage, brollCount });
  }

  const { segments } = splitScriptIntoSegments(dialogueText);
  if (segments.length > 1) {
    return requestOmniFlashMultiSegment({ scenePrompt, dialogueText, ai, model, aspectRatio, brollCount });
  }

  return requestOmniFlashSingleTurn({ scenePrompt, dialogueText, ai, model, aspectRatio, brollCount });
}

export const SUPPORTED_VIDEO_MODELS = ['veo', 'kling', 'seedance', 'omniflash'];

export function isSupportedVideoModel(value) {
  return SUPPORTED_VIDEO_MODELS.includes(String(value || '').trim().toLowerCase());
}

export function resolveVideoModelOrThrow({ prompt, withFaceRef, influencer, runtimeConfig, forcedModel }) {
  // Un modele impose (choisi depuis "Modifier") court-circuite la detection
  // automatique par mots-cles, qui reste le comportement par defaut.
  const normalizedForced = String(forcedModel || '').trim().toLowerCase();
  const model = isSupportedVideoModel(normalizedForced)
    ? normalizedForced
    : selectVideoModel(prompt);

  if (withFaceRef && !String(influencer?.faceRefPath || '').trim()) {
    throw createError({ statusCode: 409, statusMessage: 'Aucune face ref disponible pour ce profil actif' });
  }

  // Garde serveur (comme Seedance) : une requete forgee ou un ancien ecran qui
  // demanderait encore Veo ne doit pas partir vers un modele que Google a retire.
  if (model === 'veo' && !isVeoEnabled()) {
    throw createError({ statusCode: 503, statusMessage: VEO_RETIRED_MESSAGE });
  }

  if (model === 'veo' || model === 'omniflash') {
    const geminiApiKey = resolveGeminiApiKey(runtimeConfig);
    if (!geminiApiKey) {
      throw createError({ statusCode: 500, statusMessage: 'GEMINI_API_KEY non configuree' });
    }
  }

  if (model === 'seedance') {
    // Garde serveur meme si le studio ne propose plus le choix: une requete
    // forgee ne doit pas partir consommer des credits qui n existent pas.
    if (!isSeedanceEnabled()) {
      throw createError({
        statusCode: 503,
        statusMessage: 'Seedance est hors service (credits epuises). Choisissez Kling.',
      });
    }

    const seedanceApiKey = String(runtimeConfig.seedanceApiKey || process.env.SEEDANCE_API_KEY || '').trim();
    if (!seedanceApiKey) {
      throw createError({ statusCode: 500, statusMessage: 'SEEDANCE_API_KEY non configuree' });
    }
  }

  return model;
}

// L'image de reference brute (fiche 3 panneaux front/45°/profil) n'est pas exploitable
// telle quelle comme premiere image d'une video: le modele video tente d'animer la
// composition entiere (glitchs, cadrage qui saute d'un panneau a l'autre). Exactement
// comme le fait deja le workflow Reel/Pinterest, on genere d'abord une SEULE photo nette
// (le visage de l'ambassadrice appliqué a la scene decrite), validee comme un portrait
// unique, et c'est CETTE image propre qui sert de point de depart a la video.
async function generateCleanStartFrame({ prompt, faceRefImage }) {
  const framePrompt = `Generate a single photorealistic still photograph capturing the opening moment of the scene described below. This must be ONE natural static photo — not a sequence, not a multi-panel composite, not a collage, not a reference sheet. Render it exactly as a single camera frame would look at the very start of the described action, before any of the described movement happens.\n\nScene description:\n${prompt}`;

  let inlineData;
  let imageMime = 'image/jpeg';
  let generatedBuffer = null;
  let validation = { personCount: 0, upperBodyVisible: false, reason: '' };

  for (let attempt = 1; attempt <= 3; attempt += 1) {
    inlineData = await generateImageFromGeminiWithSafetyFallback(framePrompt, [
      { inlineData: { mimeType: faceRefImage.mimeType, data: faceRefImage.base64 } },
    ]);
    imageMime = inlineData.mimeType || 'image/jpeg';
    generatedBuffer = Buffer.from(inlineData.data, 'base64');

    validation = await validatePersonAndUpperBody(generatedBuffer, imageMime);

    // On verifie qu un sujet est bien rendu, pas qu il soit seul: une scene peut
    // legitimement comporter plusieurs personnes (une estheticienne et sa cliente,
    // par exemple). Exiger "exactement une personne" faisait echouer ces prompts.
    if (validation.personCount >= 1 && validation.upperBodyVisible) {
      break;
    }

    if (attempt === 3) {
      throw new Error(
        `Impossible de générer une image de départ nette pour la vidéo : aucun sujet clairement visible après 3 essais. Raison: ${validation.reason || 'inconnue'}`,
      );
    }
  }

  return {
    base64: generatedBuffer.toString('base64'),
    mimeType: imageMime,
  };
}

async function prepareVideoStartFrame({ influencer, prompt }) {
  const faceRefPath = String(influencer?.faceRefPath || '').trim();
  if (!faceRefPath) {
    return null;
  }

  const asset = await readImageSourceBuffer(faceRefPath);
  const faceRefImage = {
    base64: asset.buffer.toString('base64'),
    mimeType: asset.mimeType,
  };

  return await generateCleanStartFrame({ prompt, faceRefImage });
}

// generateCleanStartFrame() ne connait deja que "une image + un prompt", sans
// notion de persona: seule prepareVideoStartFrame() est couplee a
// influencer.faceRefPath. Cette variante sert les widgets sans persona (ex.
// FOOD_AD), dont la reference vient d'un upload ponctuel plutot que d'une
// PersonaBible.
async function prepareVideoStartFrameFromUrl({ imageUrl, prompt }) {
  const url = String(imageUrl || '').trim();
  if (!url) {
    return null;
  }

  const asset = await readImageSourceBuffer(url);
  const referenceImage = {
    base64: asset.buffer.toString('base64'),
    mimeType: asset.mimeType,
  };

  return await generateCleanStartFrame({ prompt, faceRefImage: referenceImage });
}

/** Appelle le fournisseur choisi et normalise sa reponse. */
async function requestProviderVideo({ model, prompt, aspectRatio, startFrame, runtimeConfig, scenePrompt, dialogueText, brollCount = 0 }) {
  if (model === 'veo') {
    return await requestVeoVideo({
      prompt,
      apiKey: resolveGeminiApiKey(runtimeConfig),
      faceRefImage: startFrame,
      aspectRatio,
    });
  }

  if (model === 'seedance') {
    return await generateSeedanceVideo({ prompt, aspectRatio, startFrame, runtimeConfig });
  }

  if (model === 'omniflash') {
    return await requestOmniFlashVideo({
      // A defaut de decor/script distincts (callers existants qui ne les
      // fournissent pas), le prompt complet fait office de scene et le
      // dialogue reste vide -- le tour 2 est alors saute (voir requestOmniFlashVideo).
      scenePrompt: scenePrompt || prompt,
      dialogueText,
      apiKey: resolveGeminiApiKey(runtimeConfig),
      aspectRatio,
      faceRefImage: startFrame,
      brollCount,
    });
  }

  const klingResult = startFrame
    ? await generateVideoFromImageAndPrompt({ prompt, imageBase64: startFrame.base64, aspectRatio })
    : await generateVideoFromTextPrompt(prompt, aspectRatio);

  return {
    jobId: klingResult?.taskId || '',
    videoUrl: klingResult?.videoUrl || '',
  };
}

export async function runVideoGenerationJob({ prisma, runtimeConfig, contentId, prompt, model, withFaceRef, influencer, previousStatus, scenePrompt, dialogueText, customReferenceImageUrl, brollCount = 0 }) {
  // Le cadrage demande dans le prompt fait foi. Le repli ne s applique que si
  // le prompt ne se prononce pas: aucun format n est impose a la place de l auteur.
  const aspectRatio = resolveAspectRatio(prompt);

  // Aucun fournisseur video n est attendu dans la requete HTTP: tous demandent
  // d une a plusieurs minutes, et Kling sonde jusqu a quinze minutes. Derriere un
  // proxy la requete serait coupee bien avant la fin, laissant le contenu bloque
  // en PROCESSING alors que la video aboutit cote fournisseur. On repond donc
  // "processing" tout de suite, et le frontend suit via /api/content/:id/status.
  (async () => {
    try {
      const startFrame = customReferenceImageUrl
        ? await prepareVideoStartFrameFromUrl({ imageUrl: customReferenceImageUrl, prompt })
        : withFaceRef
          ? await prepareVideoStartFrame({ influencer, prompt })
          : null;
      const providerResult = await requestProviderVideo({ model, prompt, aspectRatio, startFrame, runtimeConfig, scenePrompt, dialogueText, brollCount });
      const resolvedVideoUrl = String(providerResult?.videoUrl || '').trim();

      // Sans URL exploitable, le contenu resterait en PROCESSING indefiniment:
      // on le marque en echec pour que l utilisateur puisse relancer.
      if (!resolvedVideoUrl) {
        throw new Error('Le fournisseur a repondu sans URL de video exploitable');
      }

      await finalizeContentWithVersion(
        prisma,
        contentId,
        { imageUrl: resolvedVideoUrl, status: 'PENDING' },
        { generationModel: providerResult?.model || model },
      );
    } catch (error) {
      // Une generation ratee ne doit pas emporter le rendu precedent: s il est
      // toujours la, le contenu retrouve son statut et reste visible.
      await markGenerationFailure(prisma, contentId, {
        errorMessage: normalizeErrorMessage(error, model),
        previousStatus,
      });
    }
  })();

  return {
    model,
    jobId: null,
    contentId,
    status: 'processing',
  };
}
