import test from 'node:test';
import assert from 'node:assert/strict';

import { checkXText } from '../server/utils/xText.js';
import { decryptToken, encryptToken } from '../server/utils/xTokens.js';
import { X_SCOPES, buildAuthorizeUrl, createPkce } from '../server/utils/xApi.js';
import { RECONNECT_MESSAGE, getXAccess, saveXConnection } from '../server/utils/xConnection.js';
import { publishContentToX, sniffMediaType } from '../server/utils/xPublisher.js';
import {
  X_INTERRUPTED_MESSAGE,
  X_UNCERTAIN_MESSAGE,
  buildPublishLock,
  lockDate,
  lockNetwork,
  sweepStalePublications,
} from '../server/utils/publicationLock.js';

const SECRET = 'secret-de-test';
const ENV = { X_CLIENT_ID: 'client-de-test', X_CLIENT_SECRET: SECRET };
const noSleep = async () => {};

const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(64)]);
const mp4 = (size) => {
  const buffer = Buffer.alloc(size);
  buffer.write('ftypisom', 4, 'latin1');
  return buffer;
};

function matches(row, where = {}) {
  return Object.entries(where).every(([key, condition]) => {
    if (key === 'OR') return condition.some((branch) => matches(row, branch));
    const value = row[key] ?? null;
    if (condition === null) return value === null;
    if (condition instanceof Date || typeof condition !== 'object') return value === condition;
    if ('in' in condition) return condition.in.includes(value);
    if ('startsWith' in condition) return typeof value === 'string' && value.startsWith(condition.startsWith);
    if ('lt' in condition) return value instanceof Date && value < condition.lt;
    if ('not' in condition) return value !== null && !value.startsWith(condition.not.startsWith);
    throw new Error(`condition inconnue ${JSON.stringify(condition)}`);
  });
}

function table(rows) {
  return {
    rows,
    findUnique: async ({ where }) => {
      const row = rows.find((item) => matches(item, where));
      return row ? { ...row } : null;
    },
    findMany: async ({ where }) => rows.filter((item) => matches(item, where)).map((item) => ({ ...item })),
    updateMany: async ({ where, data }) => {
      const targets = rows.filter((item) => matches(item, where));
      targets.forEach((item) => Object.assign(item, data));
      return { count: targets.length };
    },
    update: async ({ where, data }) => {
      const row = rows.find((item) => matches(item, where));
      Object.assign(row, data);
      return { ...row };
    },
    upsert: async ({ where, create, update }) => {
      const row = rows.find((item) => matches(item, where));
      if (row) Object.assign(row, update);
      else rows.push({ ...create });
    },
    deleteMany: async () => ({ count: rows.splice(0).length }),
  };
}

const connection = (overrides = {}) => ({
  profileId: 'p1',
  xUserId: '42',
  username: 'usagi',
  accessTokenEnc: encryptToken('acces-1', SECRET),
  refreshTokenEnc: encryptToken('renouvellement-1', SECRET),
  expiresAt: new Date(Date.now() + 2 * 3600_000),
  refreshLockedAt: null,
  ...overrides,
});

const contentRow = (overrides = {}) => ({
  id: 'c1',
  influencerId: 'p1',
  imageUrl: 'media.png',
  status: 'VALIDATED',
  publishedAt: null,
  twitterPublishedAt: null,
  scheduledAt: null,
  autoPublish: false,
  errorMessage: null,
  ...overrides,
});

const fakePrisma = ({ contents = [contentRow()], connections = [connection()] } = {}) => ({
  generatedContent: table(contents),
  xConnection: table(connections),
  profile: table([{ id: 'p1' }]),
});

const reply = (status, body) => ({ ok: status < 400, status, json: async () => body });

/** Faux X : `routes` surcharge une etape ; chaque appel est consigne. */
function fakeX(routes = {}) {
  const calls = [];
  const fetchImpl = async (url, options = {}) => {
    const path = url.replace('https://api.x.com/2', '');
    calls.push({ path, options });
    const key = Object.keys(routes).find((route) => path.startsWith(route));
    if (key) return routes[key](options);
    if (path === '/tweets') return reply(201, { data: { id: '999' } });
    if (path === '/media/upload' || path.endsWith('/initialize')) return reply(200, { data: { id: 'm1' } });
    return reply(200, { data: { id: 'm1' } });
  };
  return { calls, fetchImpl, paths: () => calls.map((call) => call.path) };
}

const publish = (prisma, x, { text = 'Bonjour', media = PNG, content } = {}) => publishContentToX({
  prisma,
  content: content || { ...prisma.generatedContent.rows[0] },
  text,
  env: ENV,
  fetchImpl: x.fetchImpl,
  readMedia: async () => media,
  sleep: noSleep,
});

async function quietly(run) {
  const original = console.error;
  console.error = () => {};
  try {
    return await run();
  } finally {
    console.error = original;
  }
}

test('longueur X : emoji et japonais comptent double, un lien compte 23, rien n est coupe', () => {
  assert.equal(checkXText('abc é').length, 5);
  assert.equal(checkXText('👩‍👩‍👧 🇫🇷').length, 5);
  assert.equal(checkXText('日本').length, 4);
  assert.equal(checkXText('Voir https://exemple.com/une/adresse/tres/longue?a=1.').length, 5 + 23 + 1);
  assert.equal(checkXText('sur plotline.sassify.fr demain').length, 4 + 23 + 7);
  assert.equal(checkXText('Fin de phrase.Et la suite, v2.0').hasLink, false);
  assert.equal(checkXText('moi@exemple.com').hasLink, false);
  const long = checkXText('a'.repeat(281));
  assert.equal(long.tooLong, true);
  assert.equal(long.text.length, 281);
  assert.equal(checkXText('  a\r\nb  ').text, 'a\nb');
});

test('jetons : chiffres, illisibles avec un autre secret ou apres modification', () => {
  const sealed = encryptToken('jeton-tres-secret', SECRET);
  assert.ok(!sealed.includes('jeton-tres-secret'));
  assert.equal(decryptToken(sealed, SECRET), 'jeton-tres-secret');
  assert.throws(() => decryptToken(sealed, 'autre'));
  assert.throws(() => decryptToken(`${sealed.slice(0, -4)}AAAA`, SECRET));
});

test('adresse d autorisation : PKCE S256, toutes les autorisations, espaces en %20', () => {
  const pkce = createPkce();
  const url = buildAuthorizeUrl({ clientId: 'id', redirectUri: 'https://site/api/twitter/callback', state: pkce.state, challenge: pkce.challenge });
  assert.ok(url.startsWith('https://x.com/i/oauth2/authorize?response_type=code'));
  assert.ok(url.includes('code_challenge_method=S256'));
  assert.ok(url.includes(`scope=${X_SCOPES.map(encodeURIComponent).join('%20')}`));
  assert.ok(!url.includes('+'));
  assert.notEqual(pkce.verifier, pkce.challenge);
});

test('jeton expire : renouvele une fois, et le nouveau jeton de renouvellement est enregistre', async () => {
  const prisma = fakePrisma({ connections: [connection({ expiresAt: new Date(Date.now() - 1000) })] });
  const x = fakeX({ '/oauth2/token': () => reply(200, { access_token: 'acces-2', refresh_token: 'renouvellement-2', expires_in: 7200 }) });
  const access = await getXAccess(prisma, 'p1', { env: ENV, fetchImpl: x.fetchImpl, sleep: noSleep });
  assert.equal(access.accessToken, 'acces-2');
  const row = prisma.xConnection.rows[0];
  assert.equal(decryptToken(row.refreshTokenEnc, SECRET), 'renouvellement-2');
  assert.equal(row.refreshLockedAt, null);
  assert.ok(x.calls[0].options.headers.authorization.startsWith('Basic '));
  await getXAccess(prisma, 'p1', { env: ENV, fetchImpl: x.fetchImpl, sleep: noSleep });
  assert.equal(x.calls.length, 1);
});

test('renouvellement deja en cours : pas de second appel, on attend le jeton du premier', async () => {
  const prisma = fakePrisma({ connections: [connection({ expiresAt: new Date(Date.now() - 1000), refreshLockedAt: new Date() })] });
  const x = fakeX();
  const sleep = async () => {
    Object.assign(prisma.xConnection.rows[0], { accessTokenEnc: encryptToken('acces-2', SECRET), expiresAt: new Date(Date.now() + 3600_000), refreshLockedAt: null });
  };
  const access = await getXAccess(prisma, 'p1', { env: ENV, fetchImpl: x.fetchImpl, sleep });
  assert.equal(access.accessToken, 'acces-2');
  assert.equal(x.calls.length, 0);
});

test('autorisation retiree : demande de reconnexion et verrou rendu', async () => {
  const prisma = fakePrisma({ connections: [connection({ expiresAt: new Date(Date.now() - 1000) })] });
  const x = fakeX({ '/oauth2/token': () => reply(400, { error: 'invalid_request' }) });
  await assert.rejects(getXAccess(prisma, 'p1', { env: ENV, fetchImpl: x.fetchImpl, sleep: noSleep }), { code: 'X_RECONNECT', message: RECONNECT_MESSAGE });
  assert.equal(prisma.xConnection.rows[0].refreshLockedAt, null);
});

test('un compte X ne peut pas etre relie a deux profils', async () => {
  const prisma = fakePrisma();
  const tokens = { accessToken: 'a', refreshToken: 'r', expiresIn: 7200, scopes: '' };
  await assert.rejects(
    saveXConnection(prisma, { profileId: 'p2', account: { id: '42', username: 'usagi' }, tokens, secret: SECRET }),
    { code: 'X_ACCOUNT_TAKEN' },
  );
  assert.equal(prisma.xConnection.rows.length, 1);
});

test('image : envoi puis post avec le texte exact, publication enregistree', async () => {
  const prisma = fakePrisma();
  const x = fakeX();
  const result = await publish(prisma, x, { text: 'Texte exact' });
  assert.deepEqual(x.paths(), ['/media/upload', '/tweets']);
  assert.equal(x.calls[0].options.body.get('media_category'), 'tweet_image');
  assert.deepEqual(JSON.parse(x.calls[1].options.body), { text: 'Texte exact', media: { media_ids: ['m1'] } });
  assert.equal(result.url, 'https://x.com/usagi/status/999');
  const row = prisma.generatedContent.rows[0];
  assert.equal(row.status, 'PUBLISHED');
  assert.equal(row.twitterPostId, '999');
  assert.ok(row.twitterPublishedAt instanceof Date);
  assert.equal(row.errorMessage, null);
});

test('video : morceaux de 4 Mo, puis attente du traitement avant le post', async () => {
  const prisma = fakePrisma();
  let checks = 0;
  const x = fakeX({
    '/media/upload/m1/finalize': () => reply(200, { data: { id: 'm1', processing_info: { state: 'pending', check_after_secs: 1 } } }),
    '/media/upload?command=STATUS': () => {
      checks += 1;
      return reply(200, { data: { processing_info: { state: checks < 2 ? 'in_progress' : 'succeeded', check_after_secs: 1 } } });
    },
  });
  await publish(prisma, x, { media: mp4(9 * 1024 * 1024) });
  assert.deepEqual(x.paths(), [
    '/media/upload/initialize',
    '/media/upload/m1/append', '/media/upload/m1/append', '/media/upload/m1/append',
    '/media/upload/m1/finalize',
    '/media/upload?command=STATUS&media_id=m1', '/media/upload?command=STATUS&media_id=m1',
    '/tweets',
  ]);
  assert.deepEqual(JSON.parse(x.calls[0].options.body), { media_category: 'tweet_video', media_type: 'video/mp4', total_bytes: 9 * 1024 * 1024 });
  assert.equal(x.calls[3].options.body.get('segment_index'), '2');
});

test('texte trop long : aucun appel a X, contenu intact', async () => {
  const prisma = fakePrisma();
  const x = fakeX();
  await assert.rejects(publish(prisma, x, { text: 'a'.repeat(281) }), { code: 'X_TEXT' });
  assert.equal(x.calls.length, 0);
  assert.equal(prisma.generatedContent.rows[0].errorMessage, null);
});

test('echec du media ou refus du post : verrou rendu, contenu toujours publiable', async () => {
  for (const routes of [
    { '/media/upload': () => reply(500, {}) },
    { '/tweets': () => reply(403, { detail: 'duplicate content' }) },
    { '/tweets': () => reply(429, { errors: [{ message: 'Rate limit exceeded' }] }) },
  ]) {
    const prisma = fakePrisma();
    await assert.rejects(publish(prisma, fakeX(routes)));
    const row = prisma.generatedContent.rows[0];
    assert.equal(row.status, 'VALIDATED');
    assert.equal(row.errorMessage, null);
    assert.equal(row.twitterPublishedAt, null);
  }
});

test('post non confirme (coupure, 500 ou reponse sans identifiant) : a verifier, jamais retente', async () => {
  for (const tweets of [
    () => { throw new Error('coupure'); },
    () => reply(503, {}),
    () => reply(201, {}),
  ]) {
    const prisma = fakePrisma();
    const x = fakeX({ '/tweets': tweets });
    await quietly(() => assert.rejects(publish(prisma, x), { code: 'PUBLICATION_UNCERTAIN' }));
    const row = prisma.generatedContent.rows[0];
    assert.equal(row.status, 'FAILED');
    assert.equal(row.errorMessage, X_UNCERTAIN_MESSAGE);
    assert.equal(x.paths().filter((path) => path === '/tweets').length, 1);
  }
});

test('double envoi impossible, et rien ne part si X a deja ce contenu', async () => {
  const stale = contentRow();
  for (const overrides of [{ errorMessage: buildPublishLock(new Date(), 'X') }, { twitterPublishedAt: new Date() }]) {
    const prisma = fakePrisma({ contents: [contentRow(overrides)] });
    const x = fakeX();
    await assert.rejects(publish(prisma, x, { content: stale }), { code: 'PUBLICATION_IN_PROGRESS' });
    assert.equal(x.calls.length, 0);
  }
});

test('deja sur Instagram : publiable sur X ; Instagram programme : le contenu reste valide', async () => {
  const published = fakePrisma({ contents: [contentRow({ status: 'PUBLISHED', publishedAt: new Date() })] });
  await publish(published, fakeX());
  assert.ok(published.generatedContent.rows[0].twitterPublishedAt);

  const scheduled = fakePrisma({ contents: [contentRow({ autoPublish: true, scheduledAt: new Date(Date.now() + 3600_000) })] });
  const result = await publish(scheduled, fakeX());
  assert.equal(result.status, 'VALIDATED');
  assert.equal(scheduled.generatedContent.rows[0].status, 'VALIDATED');
  assert.ok(scheduled.generatedContent.rows[0].twitterPublishedAt);
});

test('verrou X abandonne : signale meme si le contenu est deja sur Instagram', async () => {
  const old = new Date(Date.now() - 3600_000);
  const lock = buildPublishLock(old, 'X');
  assert.equal(lockNetwork(lock), 'X');
  assert.equal(lockNetwork(buildPublishLock(old)), 'INSTAGRAM');
  assert.equal(lockDate(lock).getTime(), old.getTime());

  const prisma = fakePrisma({ contents: [contentRow({ status: 'PUBLISHED', publishedAt: old, errorMessage: lock })] });
  assert.equal(await sweepStalePublications(prisma), 1);
  assert.equal(prisma.generatedContent.rows[0].errorMessage, X_INTERRUPTED_MESSAGE);

  const recent = fakePrisma({ contents: [contentRow({ errorMessage: buildPublishLock(new Date(), 'X') })] });
  assert.equal(await sweepStalePublications(recent), 0);
});

test('type de media lu sur la signature', () => {
  assert.equal(sniffMediaType(PNG), 'image/png');
  assert.equal(sniffMediaType(mp4(32)), 'video/mp4');
  assert.equal(sniffMediaType(Buffer.from('<html>pas un media</html>')), '');
});
