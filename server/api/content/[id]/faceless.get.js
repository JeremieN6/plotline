import { publicErrorMessage } from '../../../utils/publicationLock.js';
import { isFacelessRenderSpec } from '../../../utils/facelessVideoJob.js';
import { findActiveFacelessSpec } from '../../../utils/facelessContent.js';
import { listRestyleChoices } from '../../../utils/facelessRestyle.js';
import { FACELESS_SCREENS } from '../../../data/facelessThemes.js';
import { loadPersonaStyle } from '../../../utils/facelessStyleStore.js';

let prismaClient;

async function getPrisma() {
  if (prismaClient) return prismaClient;

  const module = await import('../../../utils/prisma.js');
  prismaClient = module?.prisma || module?.default?.prisma;

  if (!prismaClient) {
    throw new Error('Unable to resolve prisma client from server/utils/prisma.js');
  }

  return prismaClient;
}

// Etat d une video faceless pour l ecran de retouche (/studio/faceless?content=...).
export default defineEventHandler(async (event) => {
  const id = String(event.context?.params?.id || '').trim();
  const prisma = await getPrisma();
  const authModule = await import('../../../utils/auth.js');
  const user = await authModule.requireAuthUser(event);

  const content = await prisma.generatedContent.findFirst({
    where: { id, influencer: { userId: user.id } },
    select: { id: true, status: true, imageUrl: true, errorMessage: true, caption: true },
  });
  if (!content) {
    return sendError(event, createError({ statusCode: 404, statusMessage: 'Contenu introuvable' }));
  }

  const spec = await findActiveFacelessSpec(prisma, content);
  const retouchable = isFacelessRenderSpec(spec);
  const loaded = retouchable && spec.personaId ? await loadPersonaStyle(prisma, spec.personaId, user.id, { withPersonality: false }) : null;

  return {
    id: content.id,
    status: content.status,
    imageUrl: content.imageUrl || null,
    errorMessage: publicErrorMessage(content.errorMessage),
    retouchable,
    title: retouchable ? String(spec.plan.title || '') : '',
    caption: content.caption || '',
    canRetouchNow: retouchable && content.status === 'PENDING',
    idea: retouchable ? spec.idea || '' : '',
    sourceArticle: retouchable ? String(spec.sourceArticle || '') : '',
    // Texte dit, une entree par scene (balises de ton comprises), pour le relire avant de retoucher.
    script: retouchable ? spec.plan.scenes.map((scene) => String(scene?.say || '').trim()).filter(Boolean) : [],
    // Plan exact de la version active, pour le modifier directement dans l editeur (sans passer par Claude).
    plan: retouchable ? spec.plan : null,
    template: retouchable ? String(spec.style?.template || 'classic') : 'classic',
    // « Changer de DA » : nom de la DA de cette version, et les DA proposees (profil puis modeles).
    daName: retouchable ? String(spec.style?.name || '') : '',
    daChoices: retouchable ? listRestyleChoices(loaded?.style || null) : [],
    screenChoices: Object.entries(FACELESS_SCREENS).map(([value, label]) => ({ value, label })),
    // Ma propre voix : le texte dit est l enregistrement, il ne peut pas changer.
    ownVoice: retouchable && spec.voiceSource === 'own',
    cloneVoice: retouchable && spec.voice?.source === 'clone',
    personaId: retouchable ? spec.personaId || '' : '',
    retouches: retouchable && Array.isArray(spec.retouches) ? spec.retouches : [],
  };
});
