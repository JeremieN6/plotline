import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import sharp from 'sharp';

import { createThumbnail, thumbnailFileFor, thumbnailSideFor, wantsThumbnail } from '../server/utils/mediaThumbnail.js';
import { uploadPublicMediaBuffer } from '../server/utils/blobStorage.js';
import { deleteMediaByUrl } from '../server/utils/mediaCleanup.js';
import { diskPathForUrl } from '../server/utils/diskStorage.js';
import { resolveFfmpegPaths } from '../server/utils/ffmpegBinaries.js';
import { thumbnailUrlFor } from '../app/utils/mediaThumb.js';

const run = promisify(execFile);
const exists = (file) => stat(file).then(() => true, () => false);
const photo = () => sharp({ create: { width: 1080, height: 1920, channels: 3, background: '#b9531a' } }).jpeg().toBuffer();

test('seuls les contenus ont une miniature', () => {
  assert.ok(wantsThumbnail('generated/a.jpg'));
  assert.ok(wantsThumbnail('imports/compte/film.mp4'));
  assert.ok(!wantsThumbnail('generated/voix.mp3'));
  assert.ok(!wantsThumbnail('faceless-assets/p/avatar/a.png'));
  assert.ok(wantsThumbnail('faceless-assets/p/illustrations/a.jpg'));
  assert.equal(thumbnailSideFor('/srv/media/faceless-assets/p/illustrations/a.jpg'), 320);
  assert.equal(thumbnailSideFor('/srv/media/generated/a.jpg'), 640);
  assert.ok(!wantsThumbnail('generated/a.jpg.thumb.webp'));
});

test('adresse de miniature : disque seulement', () => {
  assert.equal(thumbnailUrlFor('https://x.test/media/generated/a.mp4?v=1'), 'https://x.test/media/generated/a.mp4.thumb.webp');
  assert.equal(thumbnailUrlFor('https://abc.public.blob.vercel-storage.com/generated/a.mp4'), '');
  assert.equal(thumbnailUrlFor('/api/media/generated/a.jpg'), '');
  assert.equal(thumbnailUrlFor('https://x.test/media/faceless-assets/p/a.png'), '');
  assert.equal(thumbnailUrlFor('https://x.test/media/generated/a.jpg.thumb.webp'), '');
  assert.equal(thumbnailUrlFor('https://x.test/media/faceless-assets/p/illustrations/a.jpg'), 'https://x.test/media/faceless-assets/p/illustrations/a.jpg.thumb.webp');
  assert.equal(thumbnailUrlFor(''), '');
});

test('image : miniature creee a l enregistrement, original intact, supprimee avec lui', async () => {
  const root = await mkdtemp(join(tmpdir(), 'plotline-thumbs-'));
  const previous = { ...process.env };
  Object.assign(process.env, { MEDIA_STORAGE: 'disk', MEDIA_STORAGE_DIR: root, MEDIA_PUBLIC_BASE_URL: 'https://x.test/media' });
  try {
    const original = await photo();
    const { url } = await uploadPublicMediaBuffer('generated', 'jpg', original, 'image/jpeg');
    const file = diskPathForUrl(url);
    assert.deepEqual(await readFile(file), original);
    const meta = await sharp(await readFile(thumbnailFileFor(file))).metadata();
    assert.deepEqual([meta.format, meta.width, meta.height], ['webp', 360, 640]);
    assert.ok(await deleteMediaByUrl(url));
    assert.equal(await exists(file), false);
    assert.equal(await exists(thumbnailFileFor(file)), false);
  } finally {
    process.env = previous;
    await rm(root, { recursive: true, force: true });
  }
});

test('fichier illisible : pas de miniature, pas d erreur, aucun reste', async () => {
  const root = await mkdtemp(join(tmpdir(), 'plotline-thumbs-'));
  const warn = console.warn;
  console.warn = () => {};
  try {
    await mkdir(join(root, 'generated'));
    const file = join(root, 'generated', 'casse.jpg');
    await writeFile(file, 'pas une image');
    assert.equal(await createThumbnail(file), false);
    assert.equal(await exists(thumbnailFileFor(file)), false);
  } finally {
    console.warn = warn;
    await rm(root, { recursive: true, force: true });
  }
});

test('video : miniature prise dans la video (si ffmpeg est disponible)', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'plotline-thumbs-'));
  try {
    const file = join(root, 'film.mp4');
    try {
      await run(resolveFfmpegPaths().ffmpegPath, ['-v', 'error', '-f', 'lavfi', '-i', 'color=c=red:s=720x1280:d=2', '-pix_fmt', 'yuv420p', file]);
    } catch (error) {
      t.skip(`ffmpeg indisponible : ${error.code}`);
      return;
    }
    assert.equal(await createThumbnail(file), true);
    const meta = await sharp(await readFile(thumbnailFileFor(file))).metadata();
    assert.deepEqual([meta.format, meta.width, meta.height], ['webp', 360, 640]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
