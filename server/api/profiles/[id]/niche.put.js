import { requireAuthUser } from '../../../utils/auth.js';
import { normalizeNicheValue } from '../../../utils/niche.js';
import { saveNicheDetails } from '../../../utils/nicheStore.js';

const MAX_NICHE_COLUMN = 300;

/**
 * Change la niche d un profil du compte. `details` (public et themes de la proposition choisie) les remplace dans la
 * personnalite ; sans `details`, seule la niche change.
 */
export default defineEventHandler(async (event) => {
  const user = await requireAuthUser(event);
  const body = (await readBody(event)) || {};
  const id = String(event.context?.params?.id || '').trim();
  const niche = normalizeNicheValue(body.niche || '');

  if (!niche) return sendError(event, createError({ statusCode: 400, statusMessage: 'Écris une niche avant d’enregistrer.' }));
  if (niche.length > MAX_NICHE_COLUMN) {
    return sendError(event, createError({ statusCode: 400, statusMessage: `Niche trop longue (${MAX_NICHE_COLUMN} caractères maximum)` }));
  }

  const { prisma } = await import('../../../utils/prisma.js');
  const { count } = await prisma.profile.updateMany({ where: { id, userId: user.id }, data: { niche } });
  if (!count) return sendError(event, createError({ statusCode: 404, statusMessage: 'Profil introuvable' }));

  const detailsSaved = body.details ? await saveNicheDetails(prisma, { profileId: id, userId: user.id, details: body.details }) : false;
  return { niche, detailsSaved };
});
