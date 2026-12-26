import { requireFacelessPersona } from '../../../utils/facelessApi.js';
import { updateProfileStyle } from '../../../utils/facelessStyleStore.js';
import { normalizeCreateDefaults } from '../../../utils/facelessCreateDefaults.js';

// « Enregistrer comme défaut » du panneau de style : valeurs proposées à la prochaine vidéo de cette identité.
export default defineEventHandler(async (event) => {
  const { prisma, user, persona, style } = await requireFacelessPersona(event, event.context?.params?.profileId);
  const createDefaults = normalizeCreateDefaults(await readBody(event));
  if (!createDefaults) {
    return sendError(event, createError({ statusCode: 400, statusMessage: 'réglages manquants' }));
  }
  if (createDefaults.styleSlot > (style.alternates || []).length) {
    return sendError(event, createError({ statusCode: 400, statusMessage: 'DA inconnue pour ce profil' }));
  }
  try {
    await updateProfileStyle(prisma, persona.id, user.id, (current) => ({ ...current, createDefaults }));
  } catch (error) {
    console.warn('[faceless-create-defaults] enregistrement impossible', error?.message);
    return sendError(event, createError({ statusCode: 500, statusMessage: 'Enregistrement impossible' }));
  }
  return { saved: true, createDefaults };
});
