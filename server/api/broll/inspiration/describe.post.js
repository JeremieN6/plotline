import { describePinterestImage, isPinterestImageUrl } from '../../../utils/pinterestInspiration.js';

// Lit l image Pinterest choisie en description JSON de la scene (un appel Gemini Flash, environ 0,002 $).
export default defineEventHandler(async (event) => {
  const authModule = await import('../../../utils/auth.js');
  const user = await authModule.requireAuthUser(event);
  const fail = (statusCode, message) => sendError(event, createError({ statusCode, statusMessage: message }));
  if (user.accountType !== 'INFLUENCER_CREATOR') return fail(403, 'L’inspiration Pinterest est réservée aux comptes influenceur.');

  const body = await readBody(event);
  if (!isPinterestImageUrl(body?.imageUrl)) return fail(400, 'Image Pinterest non reconnue.');
  try {
    return { sceneJson: await describePinterestImage(body.imageUrl) };
  } catch (error) {
    return fail(502, String(error?.message || 'Lecture de l’image impossible.'));
  }
});
