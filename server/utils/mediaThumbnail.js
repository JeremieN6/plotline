// Miniatures des contenus (stockage sur disque seulement) : une petite image `<fichier>.thumb.webp` a cote de
// l original, qui n est jamais modifie. Pour une video, l image est prise a 25 % de la duree, comme l apercu des
// cartes. Best effort : sans miniature, les pages affichent l original.
import { execFile } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { chmod, mkdtemp, rename, rm, unlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';

import { resolveFfmpegPaths } from './ffmpegBinaries.js';

export const THUMBNAIL_SUFFIX = '.thumb.webp';
const THUMBNAIL_MAX_SIDE = 640;
// Les illustrations des dossiers faceless s affichent en petites vignettes de grille : 320 px suffisent.
const ILLUSTRATION_THUMBNAIL_SIDE = 320;
const ILLUSTRATION_PATH = /(^|\/)faceless-assets\/[^/]+\/illustrations\/[^/]+$/;
// Dossiers des contenus affiches en cartes ; les avatars, fiches et references n ont pas de miniature.
const THUMBNAIL_FOLDERS = ['generated', 'imports'];
const IMAGE_FILE = /\.(jpe?g|png|webp)$/i;
const VIDEO_FILE = /\.(mp4|mov|webm)$/i;

const run = promisify(execFile);

/** Pur : ce chemin relatif (ex. "imports/<compte>/photo.jpg") doit-il avoir une miniature ? */
export function wantsThumbnail(pathname) {
  const path = String(pathname || '').replace(/\\/g, '/').replace(/^\/+/, '');
  if (path.endsWith(THUMBNAIL_SUFFIX)) return false;
  const inFolder = THUMBNAIL_FOLDERS.includes(path.split('/')[0]) || ILLUSTRATION_PATH.test(path);
  if (!inFolder) return false;
  return IMAGE_FILE.test(path) || VIDEO_FILE.test(path);
}

/** Pur : cote le plus long de la miniature selon le dossier du fichier. */
export function thumbnailSideFor(file) {
  return ILLUSTRATION_PATH.test(String(file || '').replace(/\\/g, '/')) ? ILLUSTRATION_THUMBNAIL_SIDE : THUMBNAIL_MAX_SIDE;
}

export function thumbnailFileFor(file) {
  return `${file}${THUMBNAIL_SUFFIX}`;
}

async function videoFrame(file, directory) {
  const { ffmpegPath, ffprobePath } = resolveFfmpegPaths();
  let duration = 0;
  try {
    const { stdout } = await run(ffprobePath, ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=nw=1:nk=1', file], { timeout: 30_000 });
    duration = Number(String(stdout).trim()) || 0;
  } catch {
    // Duree inconnue : on prend la premiere image.
  }
  const frame = join(directory, 'frame.png');
  await run(ffmpegPath, ['-v', 'error', '-ss', String(duration * 0.25), '-i', file, '-frames:v', '1', '-y', frame], { timeout: 60_000 });
  return frame;
}

async function renderThumbnail(file) {
  const { default: sharp } = await import('sharp');
  const directory = VIDEO_FILE.test(file) ? await mkdtemp(join(tmpdir(), 'plotline-thumb-')) : '';
  try {
    const side = thumbnailSideFor(file);
    const source = directory ? await videoFrame(file, directory) : file;
    return await sharp(source)
      .rotate() // orientation EXIF des photos de telephone
      .resize({ width: side, height: side, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 74 })
      .toBuffer();
  } finally {
    if (directory) await rm(directory, { recursive: true, force: true }).catch(() => {});
  }
}

/**
 * Cree la miniature d un fichier deja ecrit. Ne leve jamais : un echec ne doit pas faire echouer un import ni une
 * generation.
 * @returns {Promise<boolean>} true si la miniature a ete ecrite
 */
export async function createThumbnail(file) {
  const target = thumbnailFileFor(file);
  const temp = `${target}.${randomBytes(6).toString('hex')}.tmp`;
  try {
    await writeFile(temp, await renderThumbnail(file));
    await chmod(temp, 0o644);
    await rename(temp, target);
    return true;
  } catch (error) {
    await unlink(temp).catch(() => {});
    console.warn('[thumbnail] miniature non creee', { code: error?.code, message: String(error?.message || '').slice(0, 200) });
    return false;
  }
}
