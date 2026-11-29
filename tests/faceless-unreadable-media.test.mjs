import assert from 'node:assert/strict';
import test from 'node:test';

import { assertPlanMediaReadable, collectPlanAssets, createMediaReader, loadPackAssets } from '../server/utils/facelessMedia.js';
import { loadPreviewAssets } from '../server/utils/facelessPreview.js';
import { replacementUrls } from '../server/utils/facelessVideoJob.js';

const plan = {
  scenes: [
    { avatar: { beats: [{ expr: 'happy' }] }, image: 'ill_1' },
    { avatar: { beats: [{ expr: 'sad' }] } },
  ],
};
const pack = { happy: { mode: 'head', url: 'old/happy' }, sad: { mode: 'head', url: 'ok/sad' } };
const illustrations = { ill_1: { kind: 'logo', label: 'Cursor', url: 'old/cursor' } };
const read = async (url) => {
  if (url.startsWith('old/')) throw new Error('Media introuvable (403)');
  return Buffer.from(url);
};

test('medias illisibles : tous releves, nommes, sans arreter la lecture des autres', async () => {
  const { assets, missing } = await collectPlanAssets(plan, pack, read, illustrations);
  assert.deepEqual([...assets.keys()], ['/avatar/sad.png']);
  assert.deepEqual(missing.map((m) => m.name), ['pose « Content »', 'image « Cursor »']);
  await assert.rejects(loadPackAssets(plan, pack, read, illustrations), /pose « Content », image « Cursor »/);
});

test('apercu : un media illisible devient une image vide et il est signale', async () => {
  let reported;
  const assets = await loadPreviewAssets(plan, pack, read, illustrations, (names) => { reported = names; });
  assert.equal(assets.size, 3);
  assert.equal(assets.get('/avatar/happy.png').subarray(1, 4).toString(), 'PNG');
  assert.equal(reported.length, 2);
});

test('avant depense : refus clair, voix illisible comprise ; « Aucun avatar » ne lit aucune pose', async () => {
  const base = { plan, packEntries: pack, illustrations: {}, read };
  await assert.rejects(
    assertPlanMediaReadable({ ...base, style: { avatar: { kind: 'pack' } }, voice: async () => { throw new Error('403'); } }),
    /aucune voix ni nouvelle image.*pose « Content », la voix enregistrée/,
  );
  const audio = await assertPlanMediaReadable({ ...base, style: { avatar: { kind: 'none' } }, voice: async () => Buffer.from('mp3') });
  assert.equal(audio.toString(), 'mp3');
});

test('pose regeneree : sert de secours a l adresse illisible figee dans la video ; chaque media lu une fois', async () => {
  const fallbacks = replacementUrls(pack, { happy: { url: 'ok/new' }, sad: { url: 'ok/sad' } });
  assert.deepEqual(fallbacks, { 'old/happy': 'ok/new' });
  const calls = [];
  const reader = createMediaReader((url) => { calls.push(url); return read(url); }, fallbacks);
  assert.equal((await reader('old/happy')).toString(), 'ok/new');
  await reader('old/happy');
  assert.deepEqual(calls, ['old/happy', 'ok/new']);
});
