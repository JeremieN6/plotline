import { requireFacelessUser } from '../../utils/facelessApi.js';
import { renderScenePreview } from '../../utils/facelessPreview.js';
import { findActiveFacelessSpec } from '../../utils/facelessContent.js';
import { isFacelessRenderSpec, mergePackEntries, styleFromSpec } from '../../utils/facelessVideoJob.js';
import { defaultFacelessStyle, pickStyleSlot, readyIllustrations, readyPackEntries } from '../../utils/facelessStyle.js';
import { loadPersonaStyle } from '../../utils/facelessStyleStore.js';

const MAX_SCENE_JSON = 20000;

// Apercu d UNE scene du plan en cours : une image fixe, rendue avec la DA choisie pour la video, l avatar du pack
// et les images du dossier. Sans voix ni appel payant (ni Claude, ni ElevenLabs, ni Gemini) : un rendu Chromium de
// quelques secondes sur le serveur. Rien n est enregistre.
export default defineEventHandler(async (event) => {
  const user = await requireFacelessUser(event);
  const body = await readBody(event);

  const scene = body?.scene;
  if (!scene || typeof scene !== 'object' || Array.isArray(scene) || JSON.stringify(scene).length > MAX_SCENE_JSON) {
    return sendError(event, createError({ statusCode: 400, statusMessage: 'scene requise' }));
  }

  let style = defaultFacelessStyle();
  let packEntries = null;
  let illustrations = {};
  const profileId = String(body?.profileId || '').trim();
  const contentId = String(body?.contentId || '').trim();
  let prisma = null;
  if (profileId || contentId) {
    const prismaModule = await import('../../utils/prisma.js');
    prisma = prismaModule?.prisma || prismaModule?.default?.prisma;
  }
  if (profileId) {
    const loaded = await loadPersonaStyle(prisma, profileId, user.id, { withPersonality: false });
    if (!loaded) return sendError(event, createError({ statusCode: 404, statusMessage: 'Profil introuvable' }));
    style = pickStyleSlot(loaded.style, body?.styleSlot);
    packEntries = readyPackEntries(style);
    illustrations = readyIllustrations(style);
  }
  // Video deja faite : sa DA figee et ses images, completees par ce qui a ete ajoute au dossier depuis.
  if (contentId) {
    const content = await prisma.generatedContent.findFirst({ where: { id: contentId, influencer: { userId: user.id } }, select: { id: true, imageUrl: true } });
    if (!content) return sendError(event, createError({ statusCode: 404, statusMessage: 'Contenu introuvable' }));
    const spec = await findActiveFacelessSpec(prisma, content);
    if (isFacelessRenderSpec(spec)) {
      const frozen = styleFromSpec(spec);
      style = frozen.style;
      packEntries = mergePackEntries(frozen.packEntries, packEntries);
      illustrations = { ...illustrations, ...(spec.illustrationEntries || {}) };
    }
  }

  try {
    let missing = [];
    const jpeg = await renderScenePreview({
      onMissing: (names) => { missing = names; },
      scene,
      style,
      // Seule la premiere scene du plan prend le dessin d ouverture de la video.
      opening: body?.opening === true,
      noOpening: body?.noOpening === true,
      packEntries: packEntries || readyPackEntries(style),
      illustrations,
    });
    return { image: `data:image/jpeg;base64,${jpeg.toString('base64')}`, missing };
  } catch (error) {
    console.warn('[faceless-scene-preview] apercu impossible', error?.message);
    return sendError(event, createError({ statusCode: 500, statusMessage: 'Aperçu impossible, réessaie dans un instant.' }));
  }
});
