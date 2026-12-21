import { createGeneratedContentRecord } from './video.post.js';
import { getOrCreateDefaultProfile } from '../../utils/defaultProfile.js';
import { isDevWriteBlocked, DEV_WRITE_BLOCKED_MESSAGE } from '../../utils/blobStorage.js';
import { BROLL_FACE_STRATEGIES, estimateBrollCost, sanitizeBrollPlan, spokenText, validateBrollPlan } from '../../utils/brollPlan.js';
import { runBrollVideoJob } from '../../utils/brollProduction.js';
import { resolveElevenLabsApiKey } from '../../utils/elevenLabsTts.js';
import { defaultFacelessStyle, pickStyleSlot } from '../../utils/facelessStyle.js';
import { loadPersonaStyle } from '../../utils/facelessStyleStore.js';
import { resolveVoiceChoice } from '../../utils/facelessVoiceChoice.js';
import { resolveGeminiApiKey } from '../../utils/videoGeneration.js';
import { isStartImageError, parseStartImage } from '../../utils/startImage.js';
import { resolveKlingOmniKey } from '../../utils/klingOmni.js';
import { normalizeStartScene } from '../../utils/brollStartScene.js';

// Plafond de securite : une demande dont l estimation depasse ce montant est refusee avant toute depense.
const MAX_COST_USD = Number.isFinite(Number(process.env.BROLL_MAX_COST_USD)) && String(process.env.BROLL_MAX_COST_USD || '').trim() !== ''
  ? Number(process.env.BROLL_MAX_COST_USD)
  : 3;

// Video B-roll : voix off + plans visage (Omni Flash) + images animees, montes par ffmpeg.
// Reponse immediate en "processing", suivi par /api/content/:id/status comme les autres videos.
// PAYANT : confirmCost obligatoire, et le serveur recalcule l estimation (il ne croit pas celle du navigateur).
export default defineEventHandler(async (event) => {
  const authModule = await import('../../utils/auth.js');
  const user = await authModule.requireAuthUser(event);
  const prismaModule = await import('../../utils/prisma.js');
  const prisma = prismaModule?.prisma || prismaModule?.default?.prisma;
  const body = await readBody(event);
  const fail = (statusCode, message) => sendError(event, createError({ statusCode, statusMessage: message }));

  const plan = sanitizeBrollPlan(body?.plan);
  const strategy = Object.hasOwn(BROLL_FACE_STRATEGIES, body?.faceStrategy) ? body.faceStrategy : 'single';

  let persona = null;
  let style = defaultFacelessStyle();
  const profileId = String(body?.profileId || '').trim();
  if (profileId) {
    const loaded = await loadPersonaStyle(prisma, profileId, user.id);
    if (!loaded) return fail(404, 'Profil introuvable');
    persona = loaded.persona;
    style = pickStyleSlot(loaded.style, body?.styleSlot);
  }

  let startImage = null;
  try {
    startImage = parseStartImage(body?.startImage);
  } catch (error) {
    if (isStartImageError(error)) return fail(400, error.message);
    throw error;
  }

  const startScene = normalizeStartScene(body?.startScene);
  if (body?.startScene?.preset === 'pinterest' && !startScene.sceneJson) {
    return fail(400, 'Inspiration Pinterest : choisis d’abord une image et attends que la scène soit lue.');
  }
  if (startScene.preset === 'pinterest' && user.accountType !== 'INFLUENCER_CREATOR') {
    return fail(403, 'L’inspiration Pinterest est réservée aux comptes influenceur.');
  }
  // La silhouette sert à la description corporelle injectée dans une scène Pinterest.
  if (persona && startScene.preset === 'pinterest') {
    const extra = await prisma.profile.findFirst({ where: { id: persona.id, userId: user.id }, select: { silhouette: true } });
    persona = { ...persona, silhouette: extra?.silhouette };
  }

  const errors = validateBrollPlan(plan, { hasFaceRef: Boolean(persona?.faceRefPath) });
  if (errors.length) return fail(400, errors.join(' '));

  const voice = await resolveVoiceChoice({ body, user, style });
  if (voice.error) return fail(voice.error.statusCode, voice.error.message);

  if (!resolveElevenLabsApiKey()) return fail(503, 'ELEVEN_LABS_API_KEY non configuree');
  if (!resolveGeminiApiKey()) return fail(503, 'GEMINI_API_KEY non configuree');
  if (plan.segments.some((segment) => segment.speech === 'klingvoice') && !resolveKlingOmniKey()) return fail(503, 'KLINGAI_API_KEY_PLOTLINE non configuree');
  // Les medias ne s enregistrent pas en developpement (base partagee) : on le dit AVANT de depenser quoi que ce soit.
  if (isDevWriteBlocked()) return fail(409, DEV_WRITE_BLOCKED_MESSAGE);

  const estimate = estimateBrollCost(plan, { strategy, startImageProvided: Boolean(startImage) });
  if (estimate.usd > MAX_COST_USD) {
    return fail(400, `Coût estimé trop élevé (${estimate.usd} $, plafond ${MAX_COST_USD} $). Retire des plans ou passe en « un seul clip visage ».`);
  }
  if (body?.confirmCost !== true) {
    return fail(400, `Confirmation requise : environ ${estimate.usd} $ (${estimate.faceClipCount} clip(s) visage, ${estimate.imageCount} image(s)) plus les crédits de voix.`);
  }

  const idea = String(body?.idea || '').trim().slice(0, 1500);
  const ownerId = persona?.id || (await getOrCreateDefaultProfile(prisma, user.id)).id;
  const generatedContent = await createGeneratedContentRecord(prisma, {
    influencerId: ownerId,
    brandId: null,
    ambassadorId: null,
    campaignId: null,
    platform: 'INSTAGRAM',
    format: 'REEL',
    status: 'PROCESSING',
    prompt: idea || String(plan.title || spokenText(plan)).slice(0, 200),
  });

  return runBrollVideoJob({
    prisma,
    contentId: generatedContent.id,
    plan,
    persona,
    voiceId: voice.voiceId,
    voiceMode: voice.voiceMode,
    strategy,
    idea,
    startImage,
    startScene,
  });
});
