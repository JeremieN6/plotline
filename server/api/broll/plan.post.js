import { MAX_BROLL_IDEA, MAX_BROLL_INSTRUCTION, generateBrollPlan } from '../../utils/brollPlanGenerator.js';
import { estimateBrollCost, planForClaude, restoreDrawings, sanitizeBrollPlan } from '../../utils/brollPlan.js';
import { loadPersonaStyle } from '../../utils/facelessStyleStore.js';

// Video B-roll, etape « plan » : Claude CHALLENGE l idee puis ecrit le plan (ou le revise sur consigne).
// Texte seulement : quelques centimes, rien n est genere ni enregistre.
export default defineEventHandler(async (event) => {
  const authModule = await import('../../utils/auth.js');
  const user = await authModule.requireAuthUser(event);
  const prismaModule = await import('../../utils/prisma.js');
  const prisma = prismaModule?.prisma || prismaModule?.default?.prisma;
  const body = await readBody(event);

  const idea = String(body?.idea || '').trim();
  const instruction = String(body?.instruction || '').trim();
  const hasPlan = body?.plan && typeof body.plan === 'object';
  if (!idea && !hasPlan) return sendError(event, createError({ statusCode: 400, statusMessage: 'idee requise' }));
  if (idea.length > MAX_BROLL_IDEA) {
    return sendError(event, createError({ statusCode: 400, statusMessage: `Idée trop longue (${MAX_BROLL_IDEA} caractères maximum)` }));
  }
  if (instruction.length > MAX_BROLL_INSTRUCTION) {
    return sendError(event, createError({ statusCode: 400, statusMessage: `Consigne trop longue (${MAX_BROLL_INSTRUCTION} caractères maximum)` }));
  }
  if (hasPlan && !instruction) return sendError(event, createError({ statusCode: 400, statusMessage: 'consigne requise pour réviser un plan' }));

  let persona = null;
  const profileId = String(body?.profileId || '').trim();
  if (profileId) {
    const loaded = await loadPersonaStyle(prisma, profileId, user.id);
    if (!loaded) return sendError(event, createError({ statusCode: 404, statusMessage: 'Profil introuvable' }));
    persona = loaded.persona;
  }
  const hasFaceRef = Boolean(persona?.faceRefPath);

  try {
    const previous = hasPlan ? sanitizeBrollPlan(body.plan) : null;
    const answer = await generateBrollPlan({
      idea,
      direction: String(body?.direction || '').slice(0, 800),
      // Claude ne lit pas le poids des dessins (HTML, CSS, vignette) ; ceux dont l image n a pas change sont remis ensuite.
      plan: previous ? planForClaude(previous) : null,
      instruction,
      persona,
      hasFaceRef,
    });
    if (previous) answer.plan = restoreDrawings(answer.plan, previous);
    return { ...answer, hasFaceRef, estimate: estimateBrollCost(answer.plan) };
  } catch (error) {
    console.warn('[broll] plan impossible', error?.message);
    return sendError(event, createError({ statusCode: 502, statusMessage: 'Claude n’a pas pu écrire le plan, réessaie dans un instant.' }));
  }
});
