import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import { imageToJson } from './imageToJson.js';
import { START_SCENE_MAX_JSON } from './brollStartScene.js';
import { detectAttachmentType } from './promptAttachments.js';

// Lecture d une image Pinterest choisie par l utilisateur : image -> description JSON de la scène (décor, lumière, cadrage, pose,
// tenue ; jamais le visage). L image n est PAS conservée ni utilisée telle quelle : seule la description sert, la persona y est
// injectée au moment de générer. Réservé aux comptes influenceur (règle du projet pour tout ce qui touche Pinterest).

export const PINTEREST_IMAGE_HOST = /^[a-z0-9-]+\.pinimg\.com$/i;
const MAX_BYTES = 6 * 1024 * 1024;

/** Adresse d image Pinterest acceptée (https, hôte pinimg.com, sans identifiants). Pur. */
export function isPinterestImageUrl(value) {
  try {
    const url = new URL(String(value || ''));
    return url.protocol === 'https:' && PINTEREST_IMAGE_HOST.test(url.hostname) && !url.username && !url.password;
  } catch {
    return false;
  }
}

// Limite de cadence par compte : chaque recherche lance un navigateur.
const lastSearch = new Map();
export function searchAllowed(userId, now = Date.now(), gapMs = 8000) {
  const previous = lastSearch.get(userId) || 0;
  if (now - previous < gapMs) return false;
  lastSearch.set(userId, now);
  return true;
}

/** Télécharge l image, la lit (un appel Gemini Flash, environ 0,002 $) et renvoie la description JSON bornée. Leve une erreur lisible. */
export async function describePinterestImage(imageUrl, { fetchImage = fetch, readJson = imageToJson } = {}) {
  if (!isPinterestImageUrl(imageUrl)) throw new Error('Image Pinterest non reconnue.');
  const response = await fetchImage(imageUrl, { redirect: 'error', headers: { referer: 'https://www.pinterest.com/' } });
  if (!response.ok) throw new Error('Image Pinterest introuvable.');
  const buffer = Buffer.from(await response.arrayBuffer());
  if (buffer.length > MAX_BYTES) throw new Error('Image Pinterest trop lourde.');
  const type = detectAttachmentType(buffer);
  if (!type || type.kind !== 'image') throw new Error('Ce n’est pas une image.');

  const file = path.join(os.tmpdir(), `plotline-inspiration-${Date.now()}.${type.mediaType === 'image/png' ? 'png' : 'jpg'}`);
  try {
    await fs.writeFile(file, buffer);
    const json = await readJson(file);
    delete json?.text_ocr;
    if (JSON.stringify(json).length > START_SCENE_MAX_JSON) throw new Error('Scène trop détaillée.');
    return json;
  } finally {
    await fs.rm(file, { force: true }).catch(() => {});
  }
}
