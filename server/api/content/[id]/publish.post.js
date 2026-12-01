import { publishContentToInstagram } from '../../../utils/instagramPublisher.js';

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

// Les echecs previsibles de la publication portent un code metier: on le traduit
// en statut HTTP plutot que de tout remonter en 500.
const ERROR_STATUS_BY_CODE = {
  MISSING_CREDENTIALS: 400,
  MISSING_MEDIA: 400,
  TOKEN_EXPIRED: 400,
  GRAPH_REJECTED: 400,
  PUBLICATION_IN_PROGRESS: 409,
  PUBLICATION_UNCERTAIN: 502,
  PUBLISHED_NOT_RECORDED: 500,
};

// Au-dela, la reponse part « en cours » et la publication continue en arriere-plan
// (le proxy coupe une requete vers 60 s, une video peut prendre plusieurs minutes).
const HTTP_WAIT_MS = 40_000;

/** Echec survenu apres la reponse HTTP : personne ne le verrait, il va au bandeau « publication ratee ». */
async function recordBackgroundFailure(prisma, content, error) {
  console.error(`[instagram] contenu ${content.id} : echec en arriere-plan (${error?.message || error})`);
  // Deja consigne par la publication, ou verrou garde expres.
  if (['PUBLICATION_UNCERTAIN', 'PUBLISHED_NOT_RECORDED', 'PUBLICATION_IN_PROGRESS'].includes(String(error?.code || ''))) return;
  const errorMessage = String(error?.message || 'Publication Instagram impossible');
  await prisma.generatedContent.updateMany({
    where: { id: content.id, status: 'VALIDATED', publishedAt: null },
    data: { status: 'FAILED', errorMessage, scheduledAt: content.scheduledAt || new Date() },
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
    const runtimeConfig = useRuntimeConfig();

    const content = await prisma.generatedContent.findFirst({
      where: {
        id,
        influencer: {
          is: {
            userId: user.id,
          },
        },
      },
      select: {
        id: true,
        imageUrl: true,
        caption: true,
        status: true,
        publishedAt: true,
        scheduledAt: true,
        format: true,
        influencer: {
          select: {
            instagramAccountId: true,
            instagramAccessToken: true,
          },
        },
      },
    });

    if (!content) {
      return sendError(event, createError({ statusCode: 404, statusMessage: 'Contenu introuvable' }));
    }

    if (content.publishedAt) {
      return sendError(event, createError({ statusCode: 409, statusMessage: 'Ce contenu est deja publie sur Instagram' }));
    }

    // Un contenu deja publie sur X (statut PUBLISHED, publishedAt vide) peut encore partir sur Instagram.
    if (content.status !== 'VALIDATED' && content.status !== 'PUBLISHED') {
      return sendError(event, createError({ statusCode: 403, statusMessage: 'Le contenu doit être validé avant publication' }));
    }

    const baseUrl = runtimeConfig.baseUrl || process.env.BASE_URL || 'http://localhost:3000';
    const publication = publishContentToInstagram({ prisma, content, baseUrl });
    let timer;
    const result = await Promise.race([
      publication,
      new Promise((resolve) => { timer = setTimeout(() => resolve(null), HTTP_WAIT_MS); }),
    ]).finally(() => clearTimeout(timer));

    if (!result) {
      publication.catch((error) => recordBackgroundFailure(prisma, content, error));
      return { success: true, pending: true };
    }

    return {
      success: true,
      creationId: result.creationId,
      publishResponse: result.publishResponse,
      content: result.content,
    };
  } catch (err) {
    if (err?.code === 'P2025') {
      return sendError(event, createError({ statusCode: 404, statusMessage: 'Contenu introuvable' }));
    }

    const mappedStatus = ERROR_STATUS_BY_CODE[String(err?.code || '')];
    if (mappedStatus) {
      return sendError(event, createError({ statusCode: mappedStatus, statusMessage: err.message }));
    }

    return sendError(
      event,
      createError({
        statusCode: 500,
        statusMessage: 'Publication Instagram impossible',
        data: {
          code: err?.code,
          message: err?.message,
        },
      }),
    );
  }
});
