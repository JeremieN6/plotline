import { publishContentToInstagram } from './instagramPublisher.js';
import { pendingAutoNetworks } from './plannedPlatforms.js';
import { publishContentToX } from './xPublisher.js';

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
  influencerId: true,
  caption: true,
  plannedPlatforms: true,
  twitterPublishedAt: true,
  autoPublish: true,
  status: true,
  publishedAt: true,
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

// Echecs X qui meritent une nouvelle tentative (reseau, limite, indisponibilite) ; les autres sont definitifs.
const X_RETRYABLE_CODES = new Set(['X_NETWORK', 'X_UNAVAILABLE', 'X_RATE_LIMIT', 'X_MEDIA_TIMEOUT']);

/**
 * Publication sur X a l heure prevue. Le texte est la legende du contenu, jamais coupe : trop longue
 * pour X, le contenu passe en echec visible. Ne leve jamais.
 */
async function publishXOne(prisma, content) {
  const key = `x:${content.id}`;
  try {
    await publishContentToX({ prisma, content, text: content.caption || '', guard: STILL_DUE });
    attemptsByContentId.delete(key);
    return { id: content.id, network: 'x', outcome: 'published' };
  } catch (error) {
    if (error?.code === 'PUBLICATION_IN_PROGRESS') return null;
    const reason = describePublishFailure(error);
    if (HANDLED_CODES.has(String(error?.code || ''))) {
      attemptsByContentId.delete(key);
      return { id: content.id, network: 'x', outcome: 'uncertain', reason };
    }
    const attempts = (attemptsByContentId.get(key) || 0) + 1;
    attemptsByContentId.set(key, attempts);
    const giveUp = !X_RETRYABLE_CODES.has(String(error?.code || '')) || attempts >= MAX_ATTEMPTS_PER_CONTENT;
    if (giveUp) attemptsByContentId.delete(key);
    return { id: content.id, network: 'x', outcome: giveUp ? 'failed' : 'retry', reason: `Publication X impossible : ${reason}` };
  }
}

/** Echec definitif de X sur un contenu que plus aucun reseau automatique n attend : il rejoint le bandeau « publication ratee ». */
async function failContentAfterX(prisma, content, reason) {
  const result = await prisma.generatedContent.updateMany({
    where: { id: content.id, ...STILL_DUE, twitterPublishedAt: null },
    data: { status: 'FAILED', errorMessage: reason },
  });
  return result.count > 0;
}

/**
 * Un contenu arrive a echeance : X d abord (s il est prevu), puis Instagram. X d abord, car apres
 * Instagram le contenu passe en « Publie » et ne serait plus pris. Les deux reseaux sont independants.
 */
async function publishDue(prisma, content, baseUrl) {
  const plan = pendingAutoNetworks(content);
  const out = [];

  let xFailure = null;
  if (plan.x) {
    const result = await publishXOne(prisma, content);
    if (result) {
      out.push(result);
      if (result.outcome === 'failed' || result.outcome === 'retry') xFailure = result;
    }
  }

  if (plan.legacy || plan.instagram) {
    const result = await publishOne(prisma, content, baseUrl);
    if (result) out.push({ ...result, network: 'instagram' });
    if (xFailure?.outcome === 'failed' && result?.outcome === 'published') {
      await prisma.generatedContent.updateMany({ where: { id: content.id }, data: { errorMessage: xFailure.reason } }).catch(() => {});
    }
  } else if (xFailure?.outcome === 'failed') {
    await failContentAfterX(prisma, content, xFailure.reason);
  } else if (xFailure?.outcome === 'retry') {
    await prisma.generatedContent.updateMany({ where: { id: content.id }, data: { errorMessage: xFailure.reason } }).catch(() => {});
  }

  return out;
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
      results.push(...await publishDue(prisma, content, baseUrl));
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
