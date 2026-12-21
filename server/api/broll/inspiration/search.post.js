import { scrapePinterestImageCandidates } from '../../../utils/pinterestScraper.js';
import { searchAllowed } from '../../../utils/pinterestInspiration.js';

// Inspiration Pinterest du B-roll : images candidates d un mot-cle (aucun enregistrement, aucun cout).
export default defineEventHandler(async (event) => {
  const authModule = await import('../../../utils/auth.js');
  const user = await authModule.requireAuthUser(event);
  const fail = (statusCode, message) => sendError(event, createError({ statusCode, statusMessage: message }));
  if (user.accountType !== 'INFLUENCER_CREATOR') return fail(403, 'L’inspiration Pinterest est réservée aux comptes influenceur.');

  const body = await readBody(event);
  const query = String(body?.query || '').trim().slice(0, 120);
  if (!query) return fail(400, 'Écris un mot-clé (par exemple « baddie podcast studio »).');
  if (!searchAllowed(user.id)) return fail(429, 'Une recherche à la fois : réessaie dans quelques secondes.');

  try {
    const results = await scrapePinterestImageCandidates(query, { limit: 8 });
    return { results };
  } catch (error) {
    console.warn('[broll] recherche Pinterest echouee :', error?.message || error);
    return fail(502, 'Pinterest n’a pas répondu. Réessaie dans un instant.');
  }
});
