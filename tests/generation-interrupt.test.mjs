import test from 'node:test';
import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';

import { markGenerationFailure } from '../server/utils/contentVersions.js';
import { SERVER_BROWSER_OPTIONS } from '../server/utils/serverBrowser.js';

function flakyPrisma(row, { readFailures = 0, writeFailures = 0 } = {}) {
  const calls = { read: 0, write: 0 };
  return {
    calls,
    generatedContent: {
      findUnique: async () => {
        calls.read += 1;
        if (calls.read <= readFailures) throw new Error('base injoignable');
        return row;
      },
      updateMany: async ({ data }) => {
        calls.write += 1;
        if (calls.write <= writeFailures) throw new Error('base injoignable');
        Object.assign(row, data);
        return { count: 1 };
      },
    },
  };
}

const quietly = async (task) => {
  const original = console.error;
  const logged = [];
  console.error = (message) => logged.push(String(message));
  try {
    return { result: await task(), logged };
  } finally {
    console.error = original;
  }
};

test('echec : l ecriture est reessayee jusqu a passer', async () => {
  const row = { status: 'PROCESSING', imageUrl: 'https://x.test/v.mp4' };
  const prisma = flakyPrisma(row, { writeFailures: 2 });
  const result = await markGenerationFailure(prisma, 'c1', { errorMessage: 'Boom', previousStatus: 'PENDING', retryDelaysMs: [0, 0, 0] });
  assert.deepEqual([result.saved, row.status, prisma.calls.write], [true, 'PENDING', 3]);
});

test('echec : une lecture ratee ne classe pas un contenu avec media en FAILED', async () => {
  const row = { status: 'PROCESSING', imageUrl: 'https://x.test/v.mp4' };
  const prisma = flakyPrisma(row, { readFailures: 1 });
  await markGenerationFailure(prisma, 'c1', { errorMessage: 'Boom', previousStatus: 'PENDING', retryDelaysMs: [0] });
  assert.equal(row.status, 'PENDING');
});

test('echec : si rien ne passe, c est signale et rien ne leve', async () => {
  const row = { status: 'PROCESSING', imageUrl: 'https://x.test/v.mp4' };
  const { result, logged } = await quietly(() => markGenerationFailure(flakyPrisma(row, { writeFailures: 9 }), 'c1', { errorMessage: 'Boom', retryDelaysMs: [0, 0] }));
  assert.equal(result.saved, false);
  assert.equal(row.status, 'PROCESSING');
  assert.match(logged.join('\n'), /contentId=c1 echec NON enregistre/);
});

test('aucun Chromium du serveur ne laisse Playwright arreter le process', async () => {
  assert.deepEqual(
    [SERVER_BROWSER_OPTIONS.handleSIGINT, SERVER_BROWSER_OPTIONS.handleSIGTERM, SERVER_BROWSER_OPTIONS.handleSIGHUP],
    [false, false, false],
  );
  const folder = new URL('../server/utils/', import.meta.url);
  for (const name of await readdir(folder)) {
    if (!name.endsWith('.js') || name === 'twitterSession.js') continue; // session X : navigateur visible, lance a la main
    const source = await readFile(new URL(name, folder), 'utf8');
    for (const call of source.match(/chromium\.launch\([^)]*\)/g) || []) {
      assert.equal(call, 'chromium.launch(SERVER_BROWSER_OPTIONS)', name);
    }
  }
});
