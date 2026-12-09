import { keepsInstagramSchedule, publishContentToX } from '../../../utils/xPublisher.js';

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

const ERROR_STATUS_BY_CODE = {
  X_TEXT: 400,
  X_NOT_CONFIGURED: 503,
  X_NOT_CONNECTED: 400,
  X_RECONNECT: 400,
  X_REJECTED: 400,
  X_MEDIA_REJECTED: 400,
  X_MEDIA_TIMEOUT: 504,
  X_RATE_LIMIT: 429,
  X_NETWORK: 502,
  X_HTTP: 502,
  X_UNAVAILABLE: 503,
  PUBLICATION_IN_PROGRESS: 409,
  PUBLICATION_UNCERTAIN: 502,
  PUBLISHED_NOT_RECORDED: 500,
};

// Au-dela, la reponse part « en cours » et la publication continue en arriere-plan (video longue).
const HTTP_WAIT_MS = 40_000;

/** Echec survenu apres la reponse HTTP, sans rien de publie : il est consigne pour rester visible. */
async function recordBackgroundFailure(prisma, content, error) {
  console.error(`[x] contenu ${content.id} : echec en arriere-plan (${error?.message || error})`);
  if (['PUBLICATION_UNCERTAIN', 'PUBLISHED_NOT_RECORDED', 'PUBLICATION_IN_PROGRESS'].includes(String(error?.code || ''))) return;
  const errorMessage = `Publication X impossible : ${error?.message || 'erreur inconnue'}`;
  // Contenu seulement valide : il rejoint le bandeau « publication ratee ». S il est deja publie ailleurs, ou
  // attend une publication Instagram programmee, son statut ne change pas.
  const flag = content.status === 'VALIDATED' && !keepsInstagramSchedule(content);
  await prisma.generatedContent.updateMany({
    where: { id: content.id, status: content.status, twitterPublishedAt: null },
    data: flag
      ? { status: 'FAILED', errorMessage, scheduledAt: content.scheduledAt || new Date() }
      : { errorMessage },
  }).catch(() => {});
}

export default defineEventHandler(async (event) => {
  try {
    const id = event.context?.params?.id;
    if (!id) {
      return sendError(event, createError({ statusCode: 400, statusMessage: 'Parametre id requis' }));
    }

    const prisma = await getPrisma();
    const authModule = await import('../../../utils/auth.js');
    const user = await authModule.requireAuthUser(event);

    // Le texte publie est celui que l utilisateur a lu et valide, jamais reconstruit ni coupe.
    const body = await readBody(event);
    if (typeof body?.text !== 'string') {
      return sendError(event, createError({ statusCode: 400, statusMessage: 'Texte du post requis' }));
    }

    const content = await prisma.generatedContent.findFirst({
      where: { id, influencer: { is: { userId: user.id } } },
      select: {
        id: true,
        influencerId: true,
        imageUrl: true,
        status: true,
        publishedAt: true,
        scheduledAt: true,
        autoPublish: true,
        plannedPlatforms: true,
        format: true,
        twitterPublishedAt: true,
      },
    });

    if (!content) {
      return sendError(event, createError({ statusCode: 404, statusMessage: 'Contenu introuvable' }));
    }
    if (content.twitterPublishedAt) {
      return sendError(event, createError({ statusCode: 409, statusMessage: 'Ce contenu est deja publie sur X' }));
    }
    // Un contenu deja publie sur Instagram (statut PUBLISHED) peut encore partir sur X.
    if (content.status !== 'VALIDATED' && content.status !== 'PUBLISHED') {
      return sendError(event, createError({ statusCode: 403, statusMessage: 'Le contenu doit etre valide avant publication' }));
    }

    const publication = publishContentToX({ prisma, content, text: body.text });
    let timer;
    const result = await Promise.race([
      publication,
      new Promise((resolve) => { timer = setTimeout(() => resolve(null), HTTP_WAIT_MS); }),
    ]).finally(() => clearTimeout(timer));

    if (!result) {
      publication.catch((error) => recordBackgroundFailure(prisma, content, error));
      return { success: true, pending: true };
    }

    return { success: true, postId: result.postId, url: result.url, status: result.status };
  } catch (err) {
    const mappedStatus = ERROR_STATUS_BY_CODE[String(err?.code || '')];
    if (mappedStatus) {
      // `statusMessage` est limite par HTTP (pas d accents surs) : le message complet est dans `data`.
      return sendError(event, createError({
        statusCode: mappedStatus,
        statusMessage: err.message,
        data: { code: err.code, message: err.message },
      }));
    }
    if (err?.statusCode) return sendError(event, err);

    return sendError(
      event,
      createError({
        statusCode: 500,
        statusMessage: 'Publication X impossible',
        data: { code: err?.code, message: err?.message },
      }),
    );
  }
});
