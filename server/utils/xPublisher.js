// Publication d un contenu valide sur X par l API officielle : media (une image ou une video), puis le post.
// Meme regle que pour Instagram : un verrou empeche le double envoi, et si X ne confirme pas la creation du
// post, le contenu est signale « a verifier » et n est JAMAIS retente tout seul.
import sharp from 'sharp';

import { checkXText, X_TEXT_LIMIT } from './xText.js';
import { readFacelessMedia } from './facelessMedia.js';
import {
  X_NETWORK,
  X_UNCERTAIN_MESSAGE,
  acquirePublishLock,
  flagLockedPublication,
  releasePublishLock,
} from './publicationLock.js';
import { X_API_BASE, xError, xRequest } from './xApi.js';
import { getXAccess } from './xConnection.js';
import { instagramPlanned } from './plannedPlatforms.js';

export const X_IMAGE_MAX_BYTES = 5 * 1024 * 1024;
const GIF_MAX_BYTES = 15 * 1024 * 1024;
const CHUNK_BYTES = 4 * 1024 * 1024;
// Attente maximale du traitement d une video par X.
const PROCESSING_MAX_MS = 5 * 60_000;
const RECORD_RETRY_DELAYS_MS = [1000, 5000, 15000];

const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Type reel du fichier, lu sur sa signature (jamais sur l extension). */
export function sniffMediaType(buffer) {
  if (!buffer || buffer.length < 12) return '';
  const ascii = (from, to) => buffer.subarray(from, to).toString('latin1');
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return 'image/jpeg';
  if (buffer[0] === 0x89 && ascii(1, 4) === 'PNG') return 'image/png';
  if (ascii(0, 4) === 'GIF8') return 'image/gif';
  if (ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') return 'image/webp';
  if (ascii(4, 8) === 'ftyp') return ascii(8, 12) === 'qt  ' ? 'video/quicktime' : 'video/mp4';
  if (buffer.readUInt32BE(0) === 0x1a45dfa3) return 'video/webm';
  return '';
}

/** Une image trop lourde pour X est convertie en JPEG (l original n est pas modifie). */
async function fitImage(buffer, type) {
  if (buffer.length <= X_IMAGE_MAX_BYTES) return { buffer, type };
  for (const quality of [90, 80, 70]) {
    const smaller = await sharp(buffer)
      .rotate()
      .resize({ width: 4096, height: 4096, fit: 'inside', withoutEnlargement: true })
      .flatten({ background: '#ffffff' })
      .jpeg({ quality })
      .toBuffer();
    if (smaller.length <= X_IMAGE_MAX_BYTES) return { buffer: smaller, type: 'image/jpeg' };
  }
  throw xError('Image trop lourde pour X (5 Mo au maximum)', 'X_MEDIA_REJECTED');
}

function fileForm(buffer, type, fields) {
  const form = new FormData();
  for (const [key, value] of Object.entries(fields)) form.append(key, String(value));
  form.append('media', new Blob([buffer], { type }), 'media');
  return form;
}

async function waitForProcessing({ call, mediaId, info, sleep }) {
  let current = info;
  let waited = 0;
  while (current && current.state !== 'succeeded') {
    if (current.state === 'failed') throw xError('X n a pas réussi à traiter la vidéo', 'X_MEDIA_REJECTED');
    const delay = Math.min(Math.max(Number(current.check_after_secs) || 5, 1), 60) * 1000;
    if (waited + delay > PROCESSING_MAX_MS) throw xError('X n a pas fini de traiter la vidéo à temps', 'X_MEDIA_TIMEOUT');
    await sleep(delay);
    waited += delay;
    const status = await call(`${X_API_BASE}/media/upload?command=STATUS&media_id=${encodeURIComponent(mediaId)}`);
    current = status?.data?.processing_info || null;
  }
}

/** Envoie le media et renvoie son identifiant. Rien n est encore publie. */
export async function uploadXMedia({ accessToken, buffer, fetchImpl, sleep = pause }) {
  const type = sniffMediaType(buffer);
  if (!type) throw xError('Format de média non pris en charge par X', 'X_MEDIA_REJECTED');
  const call = (url, { headers, ...options } = {}) => xRequest(url, {
    fetchImpl,
    timeoutMs: 120_000,
    ...options,
    headers: { authorization: `Bearer ${accessToken}`, ...headers },
  });
  const mediaIdOf = (body) => {
    const id = String(body?.data?.id || '');
    if (!id) throw xError('X n a pas renvoyé d identifiant pour le média', 'X_MEDIA_REJECTED');
    return id;
  };

  if (type.startsWith('image/')) {
    const gif = type === 'image/gif';
    if (gif && buffer.length > GIF_MAX_BYTES) throw xError('GIF trop lourd pour X (15 Mo au maximum)', 'X_MEDIA_REJECTED');
    const image = gif ? { buffer, type } : await fitImage(buffer, type);
    return mediaIdOf(await call(`${X_API_BASE}/media/upload`, {
      method: 'POST',
      body: fileForm(image.buffer, image.type, { media_category: gif ? 'tweet_gif' : 'tweet_image' }),
    }));
  }

  const mediaId = mediaIdOf(await call(`${X_API_BASE}/media/upload/initialize`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ media_category: 'tweet_video', media_type: type, total_bytes: buffer.length }),
  }));
  for (let index = 0, offset = 0; offset < buffer.length; index += 1, offset += CHUNK_BYTES) {
    await call(`${X_API_BASE}/media/upload/${mediaId}/append`, {
      method: 'POST',
      body: fileForm(buffer.subarray(offset, offset + CHUNK_BYTES), 'application/octet-stream', { segment_index: index }),
    });
  }
  const finalized = await call(`${X_API_BASE}/media/upload/${mediaId}/finalize`, { method: 'POST' });
  await waitForProcessing({ call, mediaId, info: finalized?.data?.processing_info, sleep });
  return mediaId;
}

/** Seule une reponse 4xx (hors delai 408) prouve que le post n a pas ete cree. */
export const isCertainlyNotPosted = (error) => error?.code === 'X_HTTP'
  && error.status >= 400 && error.status < 500 && error.status !== 408;

/** Message lisible pour un refus de X. */
export function describeXRefusal(error) {
  if (error?.code !== 'X_HTTP') return error;
  const detail = error.message;
  if (error.status === 401) return xError(`X a refusé l’autorisation : reconnecte le compte X (${detail})`, 'X_RECONNECT', 401);
  if (error.status === 429) return xError(`Limite de X atteinte : réessaie plus tard (${detail})`, 'X_RATE_LIMIT', 429);
  return xError(`X a refusé la publication : ${detail}`, 'X_REJECTED', error.status);
}

/**
 * Une publication Instagram automatique attend encore ce contenu : il doit rester « Validé », sinon le
 * planificateur (qui ne prend que les contenus valides) ne la ferait jamais.
 */
export const keepsInstagramSchedule = (content) => content.status === 'VALIDATED'
  && !content.publishedAt && content.autoPublish === true && Boolean(content.scheduledAt)
  && instagramPlanned(content);

/** Le post est en ligne : l ecriture est retentee, le verrou reste tant qu elle echoue. */
async function recordPosted(prisma, content, postId, sleep) {
  const data = {
    twitterPublishedAt: new Date(),
    twitterPostId: postId,
    errorMessage: null,
    ...(keepsInstagramSchedule(content) ? {} : { status: 'PUBLISHED' }),
  };
  for (let attempt = 0; ; attempt += 1) {
    try {
      return await prisma.generatedContent.update({ where: { id: content.id }, data, select: { id: true, status: true } });
    } catch (error) {
      if (attempt >= RECORD_RETRY_DELAYS_MS.length) {
        console.error(`[x] contenu ${content.id} PUBLIE (post ${postId}) mais non enregistre : ${error?.message || error}`);
        throw xError('Le post est en ligne sur X mais l’enregistrement a échoué : ne le republie pas.', 'PUBLISHED_NOT_RECORDED');
      }
      await sleep(RECORD_RETRY_DELAYS_MS[attempt]);
    }
  }
}

/**
 * Ne verifie ni l authentification ni la propriete du contenu : a l appelant de l avoir fait.
 * `text` est le texte exact montre et valide par l utilisateur ; il n est jamais coupe.
 */
export async function publishContentToX({
  prisma, content, text, guard = {}, env = process.env, fetchImpl, readMedia = readFacelessMedia, sleep = pause,
}) {
  const checked = checkXText(text);
  const hasMedia = Boolean(String(content.imageUrl || '').trim());
  if (checked.tooLong) throw xError(`Texte trop long pour X : ${checked.length} caractères sur ${X_TEXT_LIMIT}`, 'X_TEXT');
  if (!checked.text && !hasMedia) throw xError('Rien à publier : ni texte ni média', 'X_TEXT');

  const lock = await acquirePublishLock(prisma, content.id, { network: X_NETWORK, guard });
  if (!lock) throw xError('Une publication de ce contenu est déjà en cours, ou il n’est plus publiable', 'PUBLICATION_IN_PROGRESS');

  let access;
  let mediaId = null;
  try {
    access = await getXAccess(prisma, content.influencerId, { env, fetchImpl, sleep });
    if (hasMedia) {
      let buffer;
      try {
        buffer = await readMedia(content.imageUrl);
      } catch (error) {
        throw xError(`Média illisible : ${error?.message}`, 'X_MEDIA_REJECTED');
      }
      mediaId = await uploadXMedia({ accessToken: access.accessToken, buffer, fetchImpl, sleep });
    }
  } catch (error) {
    // Rien n est publie a ce stade.
    await releasePublishLock(prisma, content.id, lock);
    throw describeXRefusal(error);
  }

  let postId = '';
  try {
    const body = await xRequest(`${X_API_BASE}/tweets`, {
      fetchImpl,
      method: 'POST',
      headers: { authorization: `Bearer ${access.accessToken}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        ...(checked.text ? { text: checked.text } : {}),
        ...(mediaId ? { media: { media_ids: [mediaId] } } : {}),
      }),
    });
    postId = String(body?.data?.id || '');
    if (!postId) throw xError('Réponse de X sans identifiant de post', 'X_NETWORK');
  } catch (error) {
    if (isCertainlyNotPosted(error)) {
      await releasePublishLock(prisma, content.id, lock);
      throw describeXRefusal(error);
    }
    console.error(`[x] contenu ${content.id} : publication non confirmee (${error?.message || error})`);
    // Si cette ecriture echoue aussi, le verrou reste et le balayage le signalera.
    await flagLockedPublication(prisma, content, lock, X_UNCERTAIN_MESSAGE).catch(() => {});
    throw xError(X_UNCERTAIN_MESSAGE, 'PUBLICATION_UNCERTAIN');
  }

  const saved = await recordPosted(prisma, content, postId, sleep);
  return {
    postId,
    url: `https://x.com/${access.username}/status/${postId}`,
    status: saved?.status || content.status,
  };
}
