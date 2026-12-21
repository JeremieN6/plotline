import { detectAttachmentType } from './promptAttachments.js';

// Image de depart IMPORTEE pour les plans visage du B-roll (au lieu d une image generee depuis la fiche, ~0,14 $).
// Le client envoie { data: base64 } ; le serveur lit le type REEL sur la signature, jamais le type declare.
// Rien n est stocke : l image ne sert qu a cette video.

export const START_IMAGE_MAX_BYTES = 6 * 1024 * 1024;
const ALLOWED = new Set(['image/jpeg', 'image/png', 'image/webp']);

// Pas de `class` exportee dans server/utils (l auto-import de Nitro la declare deux fois) : fabrique + predicat.
const startImageError = (message) => Object.assign(new Error(message), { isStartImageError: true });
export const isStartImageError = (error) => Boolean(error?.isStartImageError);

/** @returns {{ buffer: Buffer, mimeType: string } | null} null si aucune image n est fournie. Leve une erreur reconnue par isStartImageError sinon. */
export function parseStartImage(raw) {
  if (raw === undefined || raw === null || raw === '' || (typeof raw === 'object' && !raw.data)) return null;
  const compact = String(typeof raw === 'object' ? raw.data : raw).replace(/^data:[^,]*,/, '').replace(/\s+/g, '');
  if (!compact || !/^[A-Za-z0-9+/]*={0,2}$/.test(compact)) throw startImageError('Image de départ illisible.');
  const buffer = Buffer.from(compact, 'base64');
  if (buffer.length > START_IMAGE_MAX_BYTES) throw startImageError('Image de départ trop lourde (6 Mo au maximum).');
  const type = detectAttachmentType(buffer);
  if (!type || !ALLOWED.has(type.mediaType)) throw startImageError('Image de départ : JPG, PNG ou WebP seulement.');
  return { buffer, mimeType: type.mediaType };
}
