import { publishContentToInstagram } from './instagramPublisher.js';

/**
 * Publication des contenus arrives a leur date planifiee.
 *
 * Jusqu ici `scheduledAt` etait ecrit par la route de planification et affiche
 * dans le calendrier, mais personne ne le relisait: planifier ne publiait rien.
 */

// Nombre de contenus traites par passage. Les publier en serie (et non en
// parallele) evite de saturer l API Graph, et un container video peut prendre
// jusqu a une minute a lui seul.
const MAX_PUBLICATIONS_PER_RUN = 5;

// Au dela, on cesse de reessayer automatiquement et on marque le contenu en
// echec: mieux vaut un echec visible qu une boucle silencieuse sur l API Graph.
const MAX_ATTEMPTS_PER_CONTENT = 3;

// Compteur en memoire du process: volontairement non persiste, un redemarrage
// redonne donc sa chance a un contenu. On veut seulement eviter de marteler
// l API tant que le process tourne.
const attemptsByContentId = new Map();

const CONTENT_SELECT = {
  id: true,
  caption: true,
  imageUrl: true,
  format: true,
  platform: true,
  scheduledAt: true,
  influencer: {
    select: {
      instagramAccountId: true,
      instagramAccessToken: true,
    },
  },
};

/**
 * TikTok est une valeur de plateforme valide en base mais n a aucune route de
 * publication: on le dit explicitement plutot que de laisser le contenu attendre
 * indefiniment une publication qui n arrivera jamais.
 */
export function resolvePublishTarget(platform) {
  const normalized = String(platform || '').trim().toUpperCase();

  if (normalized === 'INSTAGRAM' || normalized === 'BOTH') {
    return { supported: true, target: 'instagram' };
  }

  if (normalized === 'TIKTOK') {
    return {
      supported: false,
      reason: 'La publication automatique TikTok n est pas disponible: publiez depuis l application TikTok.',
    };
  }

  return { supported: false, reason: `Plateforme de publication inconnue: ${platform}` };
}

/** Une panne reseau merite une nouvelle tentative, pas une config manquante. */
export function isRetryableFailure(error) {
  const permanentCodes = new Set([
    'MISSING_CREDENTIALS',
    'MISSING_MEDIA',
    'CONTAINER_ERROR',
    'CONTAINER_CREATION_FAILED',
    'TOKEN_EXPIRED',
    'GRAPH_REJECTED',
  ]);

  return !permanentCodes.has(String(error?.code || ''));
}

export function describePublishFailure(error) {
  const message = String(error?.message || '').trim();
  return message || 'Publication planifiee impossible';
}

/** Contenus valides dont l heure de publication est passee. */
export async function findDuePublications(prisma, now = new Date()) {
  return await prisma.generatedContent.findMany({
    where: {
      status: 'VALIDATED',
      publishedAt: null,
      // Opt-in : une date sans publication automatique n est qu un repere de calendrier.
      autoPublish: true,
      scheduledAt: { not: null, lte: now },
    },
    orderBy: { scheduledAt: 'asc' },
    take: MAX_PUBLICATIONS_PER_RUN,
    select: CONTENT_SELECT,
  });
}

/** Date de la prochaine publication automatique en attente (ou null). Une seule lecture. */
export async function findNextDuePublication(prisma) {
  const next = await prisma.generatedContent.findFirst({
    where: { status: 'VALIDATED', publishedAt: null, autoPublish: true, scheduledAt: { not: null } },
    orderBy: { scheduledAt: 'asc' },
    select: { scheduledAt: true },
  });
  return next?.scheduledAt || null;
}

/**
 * Conditions qui doivent encore etre vraies au moment de publier (le contenu a pu
 * etre deprogramme ou retire depuis la lecture).
 */
const STILL_DUE = { status: 'VALIDATED', autoPublish: true, scheduledAt: { not: null } };

// Issues deja consignees par la publication elle-meme (ou verrou volontairement garde) :
// rien a ecrire ici, une ecriture effacerait le verrou et permettrait un doublon.
const HANDLED_CODES = new Set(['PUBLICATION_UNCERTAIN', 'PUBLISHED_NOT_RECORDED']);

async function publishOne(prisma, content, baseUrl) {
  const target = resolvePublishTarget(content.platform);

  if (!target.supported) {
    const result = await prisma.generatedContent.updateMany({
      where: { id: content.id, ...STILL_DUE },
      data: { status: 'FAILED', errorMessage: target.reason },
    });
    return result.count ? { id: content.id, outcome: 'unsupported', reason: target.reason } : null;
  }

  try {
    // La date planifiee n est jamais effacee : le calendrier positionne les contenus dessus.
    await publishContentToInstagram({ prisma, content: { ...content, status: 'VALIDATED' }, baseUrl, guard: STILL_DUE });
    attemptsByContentId.delete(content.id);
    return { id: content.id, outcome: 'published' };
  } catch (error) {
    if (error?.code === 'PUBLICATION_IN_PROGRESS') return null;

    const errorMessage = describePublishFailure(error);
    if (HANDLED_CODES.has(String(error?.code || ''))) {
      attemptsByContentId.delete(content.id);
      return { id: content.id, outcome: 'uncertain', reason: errorMessage };
    }

    const attempts = (attemptsByContentId.get(content.id) || 0) + 1;
    attemptsByContentId.set(content.id, attempts);

    const giveUp = !isRetryableFailure(error) || attempts >= MAX_ATTEMPTS_PER_CONTENT;

    await prisma.generatedContent.update({
      where: { id: content.id },
      data: { errorMessage, ...(giveUp ? { status: 'FAILED' } : {}) },
    }).catch(() => {});

    if (giveUp) {
      attemptsByContentId.delete(content.id);
    }

    return { id: content.id, outcome: giveUp ? 'failed' : 'retry', reason: errorMessage };
  }
}

/**
 * Un seul passage. Ne leve jamais: l appelant est une boucle de fond ou un cron,
 * qui ne doivent pas s arreter parce qu une publication a echoue.
 */
export async function runScheduledPublications({ prisma, baseUrl, now = new Date() }) {
  const results = [];

  try {
    const dueContents = await findDuePublications(prisma, now);

    for (const content of dueContents) {
      const result = await publishOne(prisma, content, baseUrl);
      if (result) results.push(result);
    }
  } catch (error) {
    return {
      checked: results.length,
      results,
      error: describePublishFailure(error),
    };
  }

  return { checked: results.length, results };
}
