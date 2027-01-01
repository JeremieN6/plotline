import { requireAuthUser } from '../../utils/auth.js';
import { MAX_NICHE_LEAD, generateNiches } from '../../utils/nicheGenerator.js';
import { buildNicheFacts } from '../../utils/nicheFacts.js';

// Un seul appel payant a la fois par compte : un double clic ne doit pas facturer deux fois.
const running = new Set();

/**
 * 3 propositions de niche pour un persona (environ 2 a 3 centimes). Ouvert a tous les comptes connectes.
 * N enregistre rien. `profileId` facultatif : la fiche existante sert a ne pas se contredire.
 */
export default defineEventHandler(async (event) => {
  const user = await requireAuthUser(event);
  const body = (await readBody(event)) || {};

  const lead = String(body.lead || '').trim();
  if (lead.length > MAX_NICHE_LEAD) {
    return sendError(event, createError({ statusCode: 400, statusMessage: `Idée de départ trop longue (${MAX_NICHE_LEAD} caractères maximum)` }));
  }

  let facts = [];
  const profileId = String(body.profileId || '').trim();
  if (profileId) {
    const { prisma } = await import('../../utils/prisma.js');
    const profile = await prisma.profile.findFirst({ where: { id: profileId, userId: user.id }, select: { personality: true } });
    if (!profile) return sendError(event, createError({ statusCode: 404, statusMessage: 'Profil introuvable' }));
    facts = buildNicheFacts(profile.personality);
  }

  if (running.has(user.id)) {
    return sendError(event, createError({ statusCode: 409, statusMessage: 'Une recherche de niche est déjà en cours.' }));
  }
  running.add(user.id);
  try {
    const { proposals, usage } = await generateNiches({ name: body.name, gender: body.gender, lead, avoid: body.avoid, facts });
    console.info('[niche] usage', usage);
    return { proposals };
  } catch (error) {
    if (error?.usage?.calls) console.info('[niche] usage (echec)', error.usage);
    if (!error?.isNicheError) console.error('[niche] echec', error?.message);
    return sendError(event, createError({
      statusCode: error?.isNicheError ? error.status : 500,
      statusMessage: error?.isNicheError ? error.message : 'Recherche de niche impossible',
    }));
  } finally {
    running.delete(user.id);
  }
});
