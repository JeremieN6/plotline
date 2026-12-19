import { MAX_IDEA_CHAT_MESSAGE, askBrollIdeaChat } from '../../utils/brollIdeaChat.js';
import { MAX_BROLL_IDEA } from '../../utils/brollPlanGenerator.js';
import { loadPersonaStyle } from '../../utils/facelessStyleStore.js';

// Video B-roll, « Discuter avec Claude » : aide a trouver l idee quand le champ est vide.
// Texte seulement (1 a 2 centimes l echange) : rien n est genere ni enregistre, la discussion reste dans la page.
export default defineEventHandler(async (event) => {
  const authModule = await import('../../utils/auth.js');
  const user = await authModule.requireAuthUser(event);
  const prismaModule = await import('../../utils/prisma.js');
  const prisma = prismaModule?.prisma || prismaModule?.default?.prisma;
  const body = await readBody(event);

  const message = String(body?.message || '').trim();
  if (!message) return sendError(event, createError({ statusCode: 400, statusMessage: 'message requis' }));
  if (message.length > MAX_IDEA_CHAT_MESSAGE) {
    return sendError(event, createError({ statusCode: 400, statusMessage: `Message trop long (${MAX_IDEA_CHAT_MESSAGE} caractères maximum)` }));
  }

  let persona = null;
  const profileId = String(body?.profileId || '').trim();
  if (profileId) {
    const loaded = await loadPersonaStyle(prisma, profileId, user.id);
    if (!loaded) return sendError(event, createError({ statusCode: 404, statusMessage: 'Profil introuvable' }));
    persona = loaded.persona;
  }

  try {
    return await askBrollIdeaChat({
      message,
      history: body?.history,
      currentIdea: String(body?.currentIdea || '').slice(0, MAX_BROLL_IDEA),
      persona,
      hasFaceRef: Boolean(persona?.faceRefPath),
    });
  } catch (error) {
    console.warn('[broll-idea-chat] reponse impossible', error?.message);
    return sendError(event, createError({ statusCode: 502, statusMessage: 'Claude n’a pas pu répondre, réessaie dans un instant.' }));
  }
});
