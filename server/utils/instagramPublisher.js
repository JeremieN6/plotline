/**
 * Publication Instagram, extraite de la route HTTP pour etre appelable des deux
 * cotes: l action manuelle de l utilisateur et le publicateur planifie, qui n a
 * pas d event HTTP a sa disposition.
 */

import { UNCERTAIN_MESSAGE, acquirePublishLock, flagLockedPublication, releasePublishLock } from './publicationLock.js';

const GRAPH_API_BASE = 'https://graph.facebook.com/v21.0';
// Attente du traitement d une video : deux controles rapproches pour les clips courts, puis une
// fois par minute, 5 minutes au total (repere de la documentation Meta).
export const CONTAINER_POLL_DELAYS_MS = [10, 20, 30, 60, 60, 60, 60].map((seconds) => seconds * 1000);
// Reprises de l ecriture en base une fois le post en ligne.
const RECORD_RETRY_DELAYS_MS = [1000, 5000, 15000];

const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function isHttpUrl(value) {
  return /^https?:\/\//i.test(String(value || '').trim());
}

/** Instagram telecharge le media lui-meme: l URL doit etre publique et absolue. */
export function resolvePublicMediaUrl(mediaUrl, baseUrl) {
  const raw = String(mediaUrl || '').trim();
  const normalizedBase = String(baseUrl || '').replace(/\/$/, '');

  if (!raw) return '';
  if (isHttpUrl(raw)) return raw;
  if (raw.startsWith('/')) return `${normalizedBase}${raw}`;
  return `${normalizedBase}/api/media/${raw}`;
}


const VIDEO_EXTENSION = /\.(mp4|mov|webm)(\?|$)/i;

/**
 * Corps de la creation du container Instagram selon le format.
 * STORY : media_type STORIES (jamais REELS : une story publiee comme un reel changerait
 * d emplacement), image ou video selon le fichier, sans legende (Instagram n en affiche pas).
 * REEL : media_type REELS. Autre : image simple avec legende.
 */
export function buildContainerPayload({ format, mediaUrl, caption, accessToken }) {
  const normalized = String(format || '').trim().toUpperCase();
  const isVideoFile = VIDEO_EXTENSION.test(String(mediaUrl || ''));

  if (normalized === 'STORY') {
    return isVideoFile
      ? { media_type: 'STORIES', video_url: mediaUrl, access_token: accessToken }
      : { media_type: 'STORIES', image_url: mediaUrl, access_token: accessToken };
  }

  if (normalized === 'REEL') {
    return { media_type: 'REELS', video_url: mediaUrl, caption: caption || '', access_token: accessToken };
  }

  return { image_url: mediaUrl, caption: caption || '', access_token: accessToken };
}

/**
 * Erreur porteuse d un code metier, pour que l appelant decide du statut HTTP
 * ou, cote planifie, de la pertinence d une nouvelle tentative.
 */
function publishError(message, code) {
  const error = new Error(message);
  error.code = code;
  return error;
}

/**
 * Traduit une erreur de l API Graph en erreur metier lisible. `$fetch` ne laisse
 * que "400 Bad Request" dans `message`: la vraie raison est dans `data.error`.
 * Jeton invalide ou expire (code 190, 102) et rejet 4xx (media refuse, droits
 * manquants) sont definitifs; limite de debit, 5xx et reseau meritent un retry.
 */
export function describeGraphError(error) {
  const graph = error?.data?.error || error?.response?._data?.error;
  const httpStatus = Number(error?.statusCode || error?.response?.status || 0);
  if (!graph && !httpStatus) return error;

  const graphCode = Number(graph?.code || 0);
  const detail = String(graph?.error_user_msg || graph?.message || error?.message || '').trim();

  if (graphCode === 190 || graphCode === 102) {
    return publishError(`Jeton Instagram expire ou invalide: reconnectez le compte Instagram (${detail})`, 'TOKEN_EXPIRED');
  }
  const rateLimited = [4, 17, 32, 613].includes(graphCode) || httpStatus === 429;
  if (!rateLimited && httpStatus >= 400 && httpStatus < 500) {
    return publishError(`Instagram a refuse la publication: ${detail}`, 'GRAPH_REJECTED');
  }
  const temporary = publishError(`Instagram indisponible ou limite atteinte: ${detail}`, 'GRAPH_TEMPORARY');
  temporary.rateLimited = rateLimited;
  return temporary;
}

/**
 * Apres l appel de publication : seul un refus explicite d Instagram (rejet, jeton,
 * limite de debit) prouve que rien n est en ligne. Une coupure reseau ou une erreur 5xx
 * ne le prouve pas : republier pourrait faire un doublon.
 */
export function isCertainlyNotPublished(error) {
  return error?.code === 'TOKEN_EXPIRED' || error?.code === 'GRAPH_REJECTED' || error?.rateLimited === true;
}

async function graphFetch(url, options) {
  try {
    return await $fetch(url, options);
  } catch (error) {
    throw describeGraphError(error);
  }
}

async function waitForContainerReady({ containerId, accessToken, sleep }) {
  for (let attempt = 0; attempt <= CONTAINER_POLL_DELAYS_MS.length; attempt += 1) {
    // Un container se lit par son seul identifiant : /{compte}/{container} est refuse (« Unknown path components »).
    const containerStatus = await graphFetch(`${GRAPH_API_BASE}/${containerId}`, {
      method: 'GET',
      query: {
        fields: 'status_code',
        access_token: accessToken,
      },
    });

    if (containerStatus?.status_code === 'FINISHED') {
      return containerStatus;
    }

    if (containerStatus?.status_code === 'ERROR' || containerStatus?.status_code === 'EXPIRED') {
      throw publishError('Le container video Instagram a echoue au traitement', 'CONTAINER_ERROR');
    }

    if (attempt < CONTAINER_POLL_DELAYS_MS.length) {
      await sleep(CONTAINER_POLL_DELAYS_MS[attempt]);
    }
  }

  throw publishError('Le container video Instagram n a pas fini d etre traite a temps', 'CONTAINER_TIMEOUT');
}

/** Le post est en ligne : l ecriture est retentee, le verrou reste tant qu elle echoue. */
async function recordPublished(prisma, contentId, sleep) {
  for (let attempt = 0; ; attempt += 1) {
    try {
      return await prisma.generatedContent.update({
        where: { id: contentId },
        data: { status: 'PUBLISHED', publishedAt: new Date(), errorMessage: null },
        select: {
          id: true,
          status: true,
          publishedAt: true,
          imageUrl: true,
          caption: true,
          platform: true,
          format: true,
        },
      });
    } catch (error) {
      if (attempt >= RECORD_RETRY_DELAYS_MS.length) {
        console.error(`[instagram] contenu ${contentId} PUBLIE mais non enregistre : ${error?.message || error}`);
        throw publishError('Le post est en ligne sur Instagram mais l enregistrement a echoue : ne le republie pas.', 'PUBLISHED_NOT_RECORDED');
      }
      await sleep(RECORD_RETRY_DELAYS_MS[attempt]);
    }
  }
}

/**
 * Publie un contenu deja valide. Ne verifie ni l authentification ni la
 * propriete du contenu: c est a l appelant de l avoir fait.
 *
 * Un verrou atomique empeche deux publications du meme contenu (`guard` ajoute des
 * conditions a sa prise). Echec certain : verrou rendu. Doute apres l appel de
 * publication : le contenu est signale « a verifier » (PUBLICATION_UNCERTAIN) et n est
 * jamais retente.
 */
export async function publishContentToInstagram({ prisma, content, baseUrl, guard, sleep = pause }) {
  const lock = await acquirePublishLock(prisma, content.id, { guard });
  if (!lock) {
    throw publishError('Une publication de ce contenu est deja en cours, ou il n est plus publiable', 'PUBLICATION_IN_PROGRESS');
  }

  let creationId;
  try {
    creationId = await prepareContainer({ content, baseUrl, sleep });
  } catch (error) {
    await releasePublishLock(prisma, content.id, lock);
    throw error;
  }

  let publishResponse;
  try {
    publishResponse = await graphFetch(`${GRAPH_API_BASE}/${content.influencer.instagramAccountId}/media_publish`, {
      method: 'POST',
      body: new URLSearchParams({
        creation_id: creationId,
        access_token: content.influencer.instagramAccessToken,
      }),
      headers: {
        'content-type': 'application/x-www-form-urlencoded',
      },
    });
  } catch (error) {
    if (isCertainlyNotPublished(error)) {
      await releasePublishLock(prisma, content.id, lock);
      throw error;
    }
    console.error(`[instagram] contenu ${content.id} : publication non confirmee (${error?.message || error})`);
    // Si cette ecriture echoue aussi, le verrou reste et le balayage le signalera.
    await flagLockedPublication(prisma, content, lock, UNCERTAIN_MESSAGE).catch(() => {});
    throw publishError(UNCERTAIN_MESSAGE, 'PUBLICATION_UNCERTAIN');
  }

  const updatedContent = await recordPublished(prisma, content.id, sleep);

  return { creationId, publishResponse, content: updatedContent };
}

/** Cree le container et attend qu il soit pret : rien n est encore en ligne. */
async function prepareContainer({ content, baseUrl, sleep }) {
  const instagramAccountId = content?.influencer?.instagramAccountId;
  const instagramAccessToken = content?.influencer?.instagramAccessToken;

  if (!instagramAccountId || !instagramAccessToken) {
    throw publishError('Credentials Instagram manquants', 'MISSING_CREDENTIALS');
  }

  if (!content?.imageUrl) {
    throw publishError('Media manquant', 'MISSING_MEDIA');
  }

  const publicMediaUrl = resolvePublicMediaUrl(content.imageUrl, baseUrl);
  const createPayload = buildContainerPayload({
    format: content.format,
    mediaUrl: publicMediaUrl,
    caption: content.caption,
    accessToken: instagramAccessToken,
  });
  const useVideoContainer = Boolean(createPayload.video_url);

  const createResponse = await graphFetch(`${GRAPH_API_BASE}/${instagramAccountId}/media`, {
    method: 'POST',
    body: new URLSearchParams(createPayload),
    headers: {
      'content-type': 'application/x-www-form-urlencoded',
    },
  });

  const creationId = createResponse?.creation_id || createResponse?.id;
  if (!creationId) {
    throw publishError('Impossible de creer le container Instagram', 'CONTAINER_CREATION_FAILED');
  }

  if (useVideoContainer) {
    await waitForContainerReady({
      containerId: creationId,
      accessToken: instagramAccessToken,
      sleep,
    });
  }

  return creationId;
}
