import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { isAbsoluteHttpUrl, isBlobStorageEnabled, uploadPublicMediaBuffer } from './blobStorage.js';
import { LIBRARY_URL_PREFIX, libraryEntryFor, renderLibraryLogoPng } from './facelessLogoLibrary.js';
import { diskPathForUrl } from './diskStorage.js';
import { ensureStorageDir, resolveMediaPath, toMediaUrl } from './mediaStorage.js';
import { AVATAR_PACK_CATALOG } from '../data/facelessAvatarCatalog.js';

/**
 * Medias du format faceless (voix, images d avatar) : Blob en production,
 * disque local en repli (meme principe que les autres medias du projet).
 */

/**
 * Enregistre un buffer. `folder` : "generated" pour une voix, ou
 * "faceless-assets/<profileId>/avatar" (pack) ou ".../illustrations".
 * @returns {Promise<string>} URL du media
 */
export async function saveFacelessMedia(buffer, { folder = 'generated', extension = 'png', contentType = 'image/png' } = {}) {
  if (isBlobStorageEnabled()) {
    return (await uploadPublicMediaBuffer(folder, extension, buffer, contentType)).url;
  }
  const segments = folder.split('/').filter(Boolean);
  const dir = ensureStorageDir(...segments);
  const filename = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}.${extension}`;
  await writeFile(join(dir, filename), buffer);
  return toMediaUrl(...segments, filename);
}

/** Lit un media enregistre par saveFacelessMedia (URL absolue ou chemin /api/media/...). */
export async function readFacelessMedia(mediaUrl) {
  const url = String(mediaUrl || '').trim();
  if (!url) throw new Error('Adresse de media vide');

  // Logo de la bibliotheque embarquee dans l outil (jamais une adresse venue du texte).
  if (url.startsWith(LIBRARY_URL_PREFIX)) return renderLibraryLogoPng(url.slice(LIBRARY_URL_PREFIX.length));

  const diskFile = diskPathForUrl(url);
  if (diskFile) return readFile(diskFile);

  if (isAbsoluteHttpUrl(url)) {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`Media introuvable (${response.status})`);
    return Buffer.from(await response.arrayBuffer());
  }

  const relative = url.replace(/^\/api\/media\//, '').split('/').map(decodeURIComponent).join('/');
  const absolute = resolveMediaPath(relative);
  if (!absolute) throw new Error('Adresse de media invalide');
  return readFile(absolute);
}

/** Pur : id des images d avatar reellement utilisees par un plan. */
export function usedPackIds(plan, packEntries) {
  const used = new Set();
  for (const scene of plan?.scenes || []) {
    for (const beat of scene?.avatar?.beats || []) {
      if (packEntries[beat?.expr]) used.add(beat.expr);
    }
  }
  return [...used];
}

/** Pur : id des illustrations reellement utilisees par un plan. */
export function usedIllustrationIds(plan, illustrationEntries) {
  const used = new Set();
  for (const scene of plan?.scenes || []) {
    if (scene?.image && (illustrationEntries[scene.image] || libraryEntryFor(scene.image))) used.add(scene.image);
    for (const entry of scene?.images || []) if (entry?.id && (illustrationEntries[entry.id] || libraryEntryFor(entry.id))) used.add(entry.id);
    for (const row of scene?.tiers || []) for (const entry of row?.items || []) if (entry?.image && (illustrationEntries[entry.image] || libraryEntryFor(entry.image))) used.add(entry.image);
  }
  return [...used];
}

const poseName = (id) => `pose « ${AVATAR_PACK_CATALOG.find((item) => item.id === id)?.label || id} »`;
const imageName = (id, entry) => `image « ${entry?.label || id} »`;

/**
 * Lecteur qui ne lit chaque media qu une fois (verification puis montage). `fallbacks` : { adresse: adresse de
 * secours }, ex. une pose regeneree depuis la video retouchee, dont l ancien fichier n est plus lisible.
 */
export function createMediaReader(read = readFacelessMedia, fallbacks = {}) {
  const cache = new Map();
  return (url) => {
    if (!cache.has(url)) {
      cache.set(url, Promise.resolve().then(() => read(url)).catch((error) => {
        if (fallbacks[url] && fallbacks[url] !== url) return read(fallbacks[url]);
        throw error;
      }));
    }
    return cache.get(url);
  };
}

/**
 * Lit les images utilisees par un plan sans s arreter a la premiere illisible.
 * @returns {Promise<{ assets: Map<string, Buffer>, missing: Array<{ type: 'pose'|'image', path: string, name: string }> }>}
 */
export async function collectPlanAssets(plan, packEntries, read = readFacelessMedia, illustrationEntries = {}) {
  const wanted = [
    ...usedPackIds(plan, packEntries).map((id) => ({
      type: 'pose', path: `/avatar/${id}.png`, name: poseName(id), url: packEntries[id].url,
    })),
    ...usedIllustrationIds(plan, illustrationEntries).map((id) => {
      const entry = illustrationEntries[id] || libraryEntryFor(id);
      return { type: 'image', path: `/illustration/${id}.jpg`, name: imageName(id, entry), url: entry.url };
    }),
  ];
  const assets = new Map();
  const missing = [];
  for (const { type, path, name, url } of wanted) {
    try {
      assets.set(path, await read(url));
    } catch (error) {
      console.warn(`[faceless] media illisible (${name}) : ${error?.message}`);
      missing.push({ type, path, name });
    }
  }
  return { assets, missing };
}

/** Pur : message de refus d un montage : ce qui est illisible et quoi faire. */
export function describeUnreadableMedia(missing) {
  const types = new Set(missing.map((item) => item.type));
  const advice = [];
  if (types.has('image')) advice.push('Image : réimporte-la dans le dossier de la persona puis choisis-la dans la scène, ou retire-la.');
  if (types.has('pose')) advice.push('Pose : choisis « Aucun avatar » sur la DA, ou régénère-la dans le dossier de la persona (payant, après avoir réimporté l’image de base).');
  if (types.has('voice')) advice.push('Voix : son fichier ne peut pas être réimporté.');
  advice.push('Les fichiers de l’ancien stockage ne reviendront qu’après son déblocage.');
  return `Fichiers illisibles : ${missing.map((item) => item.name).join(', ')}. ${advice.join(' ')}`;
}

/**
 * Images utilisees par un plan : Map "/avatar/<id>.png" et "/illustration/<id>.jpg" -> Buffer (servies a
 * Chromium). Une image illisible : erreur qui nomme toutes celles qui le sont.
 */
export async function loadPackAssets(plan, packEntries, read = readFacelessMedia, illustrationEntries = {}) {
  const { assets, missing } = await collectPlanAssets(plan, packEntries, read, illustrationEntries);
  if (missing.length) throw new Error(describeUnreadableMedia(missing));
  return assets;
}

/** Pur : les images d avatar qu un montage avec cette DA affichera (« Aucun avatar » : aucune). */
export function drawablePackEntries(style, packEntries) {
  return style?.avatar?.kind === 'none' ? {} : packEntries || {};
}

/**
 * Avant toute depense (voix, nouvelles images) : tout ce que le montage devra relire est-il lisible ?
 * `voice` : lecture de la voix deja enregistree, quand elle sera reutilisee. Renvoie cette voix.
 */
export async function assertPlanMediaReadable({ plan, style, packEntries = {}, illustrations = {}, read = readFacelessMedia, voice = null }) {
  const { missing } = await collectPlanAssets(plan, drawablePackEntries(style, packEntries), read, illustrations);
  let audio = null;
  if (voice) {
    try {
      audio = await voice();
    } catch (error) {
      console.warn(`[faceless] voix enregistree illisible : ${error?.message}`);
      missing.push({ type: 'voice', path: '', name: 'la voix enregistrée de cette vidéo' });
    }
  }
  if (missing.length) {
    throw new Error(`Vidéo non montée, aucune voix ni nouvelle image n’a été générée. ${describeUnreadableMedia(missing)}`);
  }
  return audio;
}
