import { MAX_HYBRID_IDEA, generateHybridPlan } from '../../utils/hybridPlanner.js';
import { loadPersonaStyle } from '../../utils/facelessStyleStore.js';

// "Plan hybride a valider" : Claude challenge l idee puis propose le plan de plans (visage / image,
// phrases, mouvements). Texte seulement : quelques centimes, aucune video ni image ni voix generee,
// rien d enregistre. Le createur relit et corrige avant de lancer la production (cout affiche avant).
export default defineEventHandler(async (event) => {
  const authModule = await import('../../utils/auth.js');
  const user = await authModule.requireAuthUser(event);
  const prismaModule = await import('../../utils/prisma.js');
  const prisma = prismaModule?.prisma || prismaModule?.default?.prisma;
  const body = await readBody(event);

  const idea = String(body?.idea || '').trim();
  if (!idea) return sendError(event, createError({ statusCode: 400, statusMessage: 'idee requise' }));
  if (idea.length > MAX_HYBRID_IDEA) {
    return sendError(event, createError({ statusCode: 400, statusMessage: `Idee trop longue (${MAX_HYBRID_IDEA} caracteres maximum)` }));
  }

  let persona = null;
  const profileId = String(body?.profileId || '').trim();
  if (profileId) {
    const loaded = await loadPersonaStyle(prisma, profileId, user.id);
    if (!loaded) return sendError(event, createError({ statusCode: 404, statusMessage: 'Profil introuvable' }));
    persona = loaded.persona;
  }

  try {
    return await generateHybridPlan({
      idea,
      direction: String(body?.direction || '').slice(0, 1500),
      previousPlan: body?.plan && typeof body.plan === 'object' ? body.plan : null,
      persona,
    });
  } catch (error) {
    console.warn('[hybride-plan] plan impossible', error?.message);
    return sendError(event, createError({ statusCode: 502, statusMessage: 'Claude n a pas pu écrire le plan, réessaie ou reformule.' }));
  }
});
