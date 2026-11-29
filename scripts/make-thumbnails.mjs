// Cree les miniatures manquantes des medias deja sur le disque. N ecrit que des `*.thumb.webp`, ne touche a aucun
// original ni a la base ; relancable sans risque. Usage : node scripts/make-thumbnails.mjs <dossier des medias>
import { readdir, stat } from 'node:fs/promises';
import { join, relative, resolve } from 'node:path';

import { createThumbnail, thumbnailFileFor, wantsThumbnail } from '../server/utils/mediaThumbnail.js';

const root = resolve(process.argv[2] || process.env.MEDIA_STORAGE_DIR || '');
if (!process.argv[2] && !process.env.MEDIA_STORAGE_DIR) {
  console.error('Dossier des medias manquant : node scripts/make-thumbnails.mjs <dossier>');
  process.exit(1);
}

async function walk(dir) {
  const files = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) files.push(...await walk(full));
    else if (entry.isFile()) files.push(full);
  }
  return files;
}

const counts = { created: 0, present: 0, failed: 0 };
for (const file of await walk(root)) {
  if (!wantsThumbnail(relative(root, file))) continue;
  if (await stat(thumbnailFileFor(file)).catch(() => null)) counts.present += 1;
  else if (await createThumbnail(file)) counts.created += 1;
  else counts.failed += 1;
}
console.log(`miniatures creees : ${counts.created} | deja presentes : ${counts.present} | echecs : ${counts.failed}`);
process.exit(counts.failed ? 1 : 0);
