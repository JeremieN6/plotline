// INVENTAIRE EN LECTURE SEULE : ou la base garde-t-elle des adresses de fichiers chez Vercel Blob ?
// Ne modifie rien, ne telecharge aucun fichier (la liste du stockage est lue par l API, metadonnees seulement).
// Il parcourt TOUTES les colonnes texte et JSON de la base : une colonne ajoutee plus tard est vue sans le toucher.
// Usage : node scripts/inventory-blob-urls.mjs [--json sortie.json]
import { writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const { prisma } = await import(pathToFileURL(join(process.cwd(), 'server/utils/prisma.js')).href);
const { list } = createRequire(join(process.cwd(), 'package.json'))('@vercel/blob');

const BLOB_URL = /https:\/\/[a-z0-9]+\.public\.blob\.vercel-storage\.com\/[^"'\s)\\<>]+/gi;
const SAFE_IDENT = /^[A-Za-z0-9_]+$/;

const columns = await prisma.$queryRawUnsafe(`
  select table_name::text as "table", column_name::text as "column", data_type::text as "type"
  from information_schema.columns
  where table_schema = 'public' and data_type in ('text', 'character varying', 'json', 'jsonb', 'ARRAY')
  order by table_name, ordinal_position`);

const perColumn = [];
const urlToColumns = new Map();
for (const { table, column, type } of columns) {
  if (!SAFE_IDENT.test(table) || !SAFE_IDENT.test(column)) continue;
  const rows = await prisma.$queryRawUnsafe(
    `select "${column}"::text as value from "${table}" where "${column}"::text like '%blob.vercel-storage.com%'`,
  );
  if (!rows.length) continue;
  const found = new Set();
  let occurrences = 0;
  for (const row of rows) {
    for (const url of String(row.value).match(BLOB_URL) || []) {
      occurrences += 1;
      found.add(url);
      const key = `${table}.${column}`;
      if (!urlToColumns.has(url)) urlToColumns.set(url, new Set());
      urlToColumns.get(url).add(key);
    }
  }
  perColumn.push({ table, column, type, rows: rows.length, occurrences, uniqueUrls: found.size });
}

// Le stockage lui-meme (metadonnees) : quels fichiers existent, quels fichiers sont references.
const stored = new Map();
let cursor;
do {
  const page = await list({ cursor, limit: 1000 });
  for (const blob of page.blobs) stored.set(blob.pathname, blob.size);
  cursor = page.hasMore ? page.cursor : undefined;
} while (cursor);

const pathOf = (url) => decodeURIComponent(new URL(url).pathname.replace(/^\//, ''));
const referencedPaths = new Set();
const missing = [];
for (const url of urlToColumns.keys()) {
  const path = pathOf(url);
  if (stored.has(path)) referencedPaths.add(path);
  else missing.push({ path, columns: [...urlToColumns.get(url)] });
}
const unreferenced = [...stored].filter(([path]) => !referencedPaths.has(path));

const mb = (bytes) => `${(bytes / 1048576).toFixed(1)} Mo`;
console.log(`Colonnes texte et JSON examinees : ${columns.length}`);
console.log('\nColonnes qui contiennent des adresses Vercel :');
for (const c of perColumn) {
  console.log(`  ${`${c.table}.${c.column}`.padEnd(40)} ${c.type.padEnd(8)} ${String(c.rows).padStart(4)} ligne(s)  ${String(c.uniqueUrls).padStart(4)} fichier(s) distinct(s)`);
}
console.log(`\nAdresses distinctes dans la base : ${urlToColumns.size}`);
console.log(`Fichiers dans le stockage : ${stored.size} (${mb([...stored.values()].reduce((a, b) => a + b, 0))})`);
console.log(`  references par la base : ${referencedPaths.size} (${mb([...referencedPaths].reduce((s, p) => s + stored.get(p), 0))})`);
console.log(`  NON references (orphelins ou usage hors base) : ${unreferenced.length} (${mb(unreferenced.reduce((s, [, size]) => s + size, 0))})`);
console.log(`Adresses de la base ABSENTES du stockage (fichier deja supprime) : ${missing.length}`);

const orphanGroups = new Map();
for (const [path, size] of unreferenced) {
  const parts = path.split('/');
  const key = parts.length > 2 ? parts.slice(0, 2).join('/') : parts[0];
  const group = orphanGroups.get(key) || { count: 0, bytes: 0 };
  group.count += 1;
  group.bytes += size;
  orphanGroups.set(key, group);
}
if (orphanGroups.size) {
  console.log('\nFichiers non references, par dossier :');
  for (const [key, g] of [...orphanGroups].sort((a, b) => b[1].bytes - a[1].bytes)) console.log(`  ${key.padEnd(48)} ${String(g.count).padStart(4)} fichier(s)  ${mb(g.bytes)}`);
}
if (missing.length) {
  console.log('\nAdresses dont le fichier n existe plus (extrait) :');
  for (const m of missing.slice(0, 10)) console.log(`  ${m.path.slice(0, 60)}  <- ${m.columns.join(', ')}`);
}

const jsonIndex = process.argv.indexOf('--json');
if (jsonIndex > -1 && process.argv[jsonIndex + 1]) {
  writeFileSync(process.argv[jsonIndex + 1], JSON.stringify({
    perColumn,
    urls: [...urlToColumns].map(([url, cols]) => ({ path: pathOf(url), columns: [...cols], exists: stored.has(pathOf(url)), size: stored.get(pathOf(url)) ?? null })),
    unreferenced: unreferenced.map(([path, size]) => ({ path, size })),
  }, null, 2));
  console.log(`\nDetail ecrit dans ${process.argv[jsonIndex + 1]}`);
}
await prisma.$disconnect();
