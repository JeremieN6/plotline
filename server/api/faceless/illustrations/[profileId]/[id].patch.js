import { requireFacelessPersona } from '../../../../utils/facelessApi.js';
import { updateIllustration } from '../../../../utils/facelessStyle.js';
import { updateProfileStyle } from '../../../../utils/facelessStyleStore.js';
import { ILLUSTRATION_KINDS } from '../../../../data/facelessIllustrations.js';

// Renomme une illustration du dossier et/ou change son type. L'image et son adresse ne changent pas.
export default defineEventHandler(async (event) => {
  const { prisma, user, persona, style } = await requireFacelessPersona(event, event.context?.params?.profileId);
  const id = String(event.context?.params?.id || '');
  const body = (await readBody(event)) || {};

  if (!(style.illustrations || []).some((item) => item.id === id)) {
    return sendError(event, createError({ statusCode: 404, statusMessage: 'Illustration introuvable' }));
  }
  const label = body.label == null ? null : String(body.label).replace(/\s+/g, ' ').trim();
  if (label !== null && !label) {
    return sendError(event, createError({ statusCode: 400, statusMessage: 'Le nom ne peut pas être vide' }));
  }
  if (body.kind != null && !Object.hasOwn(ILLUSTRATION_KINDS, body.kind)) {
    return sendError(event, createError({ statusCode: 400, statusMessage: 'Type inconnu' }));
  }
  if (label === null && body.kind == null) {
    return sendError(event, createError({ statusCode: 400, statusMessage: 'Rien à modifier' }));
  }

  await updateProfileStyle(prisma, persona.id, user.id, (current) => updateIllustration(current, id, { label, kind: body.kind }));
  return { updated: true, id };
});
