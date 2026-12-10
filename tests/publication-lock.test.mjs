import test from 'node:test';
import assert from 'node:assert/strict';

import {
  INTERRUPTED_MESSAGE,
  UNCERTAIN_MESSAGE,
  UNCERTAIN_PREFIX,
  buildPublishLock,
  isPublishLock,
  publicErrorMessage,
  sweepStalePublications,
} from '../server/utils/publicationLock.js';
import { CONTAINER_POLL_DELAYS_MS, publishContentToInstagram } from '../server/utils/instagramPublisher.js';
import { runScheduledPublications } from '../server/utils/scheduledPublisher.js';

// Sous-ensemble de Prisma utilise par la publication (aucune base reelle).
function matches(row, where = {}) {
  return Object.entries(where).every(([key, condition]) => {
    if (key === 'OR') return condition.some((branch) => matches(row, branch));
    const value = row[key] ?? null;
    if (condition === null) return value === null;
    if (condition instanceof Date || typeof condition !== 'object') return value === condition;
    if ('in' in condition) return condition.in.includes(value);
    if ('startsWith' in condition) return typeof value === 'string' && value.startsWith(condition.startsWith);
    if ('lte' in condition) return value instanceof Date && value <= condition.lte;
    if ('not' in condition) {
      if (condition.not === null) return value !== null;
      if (typeof condition.not === 'object') return value !== null && !value.startsWith(condition.not.startsWith);
      return value !== condition.not;
    }
    throw new Error(`condition inconnue ${JSON.stringify(condition)}`);
  });
}

function fakePrisma(rows, { failRecord = 0 } = {}) {
  const state = new Map(rows.map((row) => [row.id, { ...row }]));
  let failures = failRecord;
  return {
    state,
    generatedContent: {
      findMany: async ({ where }) => [...state.values()].filter((row) => matches(row, where)).map((row) => ({ ...row })),
      updateMany: async ({ where, data }) => {
        const targets = [...state.values()].filter((row) => matches(row, where));
        targets.forEach((row) => Object.assign(row, data));
        return { count: targets.length };
      },
      update: async ({ where, data }) => {
        if (data.status === 'PUBLISHED' && failures > 0) {
          failures -= 1;
          throw new Error('base injoignable');
        }
        const row = state.get(where.id);
        Object.assign(row, data);
        return { ...row };
      },
    },
  };
}

const DATE = new Date('2026-08-10T09:00:00Z');
const NOW = new Date('2026-08-10T10:00:00Z');
const row = (extra = {}) => ({
  id: 'c1', status: 'VALIDATED', platform: 'INSTAGRAM', format: 'REEL', caption: 'x', imageUrl: 'https://m/v.mp4',
  publishedAt: null, errorMessage: null, autoPublish: true, scheduledAt: DATE,
  influencer: { instagramAccountId: 'ig', instagramAccessToken: 'jeton' }, ...extra,
});

/** Faux Graph : `publish` decide de la reponse de media_publish. */
function fakeGraph({ publish = () => ({ id: 'post' }), status = () => 'FINISHED' } = {}) {
  const calls = { create: 0, publish: 0, status: 0 };
  globalThis.$fetch = async (url) => {
    if (url.endsWith('/media_publish')) { calls.publish += 1; return publish(); }
    if (url.endsWith('/media')) { calls.create += 1; return { id: 'container' }; }
    // Le vrai Graph refuse /{compte}/{container} : le container se lit par son seul identifiant.
    assert.ok(url.endsWith('/v21.0/container'), `adresse de statut refusee par Instagram : ${url}`);
    calls.status += 1;
    return { status_code: status(calls.status) };
  };
  return calls;
}

const noSleep = async () => {};
const publish = (prisma, extra = {}) => publishContentToInstagram({ prisma, content: { ...prisma.state.get('c1') }, baseUrl: 'https://p.test', sleep: noSleep, ...extra });

test('publication reussie : PUBLISHED, verrou rendu, date planifiee intacte', async () => {
  const calls = fakeGraph();
  const prisma = fakePrisma([row()]);
  await publish(prisma);
  const saved = prisma.state.get('c1');
  assert.equal(saved.status, 'PUBLISHED');
  assert.equal(saved.errorMessage, null);
  assert.deepEqual(saved.scheduledAt, DATE);
  assert.equal(calls.publish, 1);
});

test('double appel : un contenu verrouille n est pas publie une seconde fois', async () => {
  const calls = fakeGraph();
  const prisma = fakePrisma([row({ errorMessage: buildPublishLock(NOW) })]);
  await assert.rejects(publish(prisma), { code: 'PUBLICATION_IN_PROGRESS' });
  assert.equal(calls.create, 0);
});

test('post en ligne mais base en panne : ecriture reprise, sinon verrou garde et planificateur muet', async () => {
  fakeGraph();
  const recovered = fakePrisma([row()], { failRecord: 2 });
  await publish(recovered);
  assert.equal(recovered.state.get('c1').status, 'PUBLISHED');

  const calls = fakeGraph();
  const lost = fakePrisma([row()], { failRecord: 99 });
  await assert.rejects(publish(lost), { code: 'PUBLISHED_NOT_RECORDED' });
  assert.ok(isPublishLock(lost.state.get('c1').errorMessage));
  await assert.rejects(publish(lost), { code: 'PUBLICATION_IN_PROGRESS' });
  assert.equal(calls.publish, 1);
});

test('media_publish sans reponse claire : a verifier, jamais retente', async () => {
  const calls = fakeGraph({ publish: () => { throw Object.assign(new Error('503'), { statusCode: 503 }); } });
  const prisma = fakePrisma([row()]);
  const summary = await runScheduledPublications({ prisma, baseUrl: 'https://p.test', now: NOW });
  assert.equal(summary.results[0].outcome, 'uncertain');
  const saved = prisma.state.get('c1');
  assert.equal(saved.status, 'FAILED');
  assert.equal(saved.errorMessage, UNCERTAIN_MESSAGE);
  assert.deepEqual(saved.scheduledAt, DATE);
  assert.equal((await runScheduledPublications({ prisma, baseUrl: 'https://p.test', now: NOW })).results.length, 0);
  assert.equal(calls.publish, 1);
});

test('refus explicite d Instagram : rien en ligne, verrou rendu, echec definitif lisible', async () => {
  fakeGraph({ publish: () => { throw Object.assign(new Error('400'), { statusCode: 400, data: { error: { code: 9004, message: 'refuse' } } }); } });
  const prisma = fakePrisma([row()]);
  const summary = await runScheduledPublications({ prisma, baseUrl: 'https://p.test', now: NOW });
  assert.equal(summary.results[0].outcome, 'failed');
  assert.match(prisma.state.get('c1').errorMessage, /refuse/);
  assert.ok(!prisma.state.get('c1').errorMessage.startsWith(UNCERTAIN_PREFIX));
});

test('video longue a traiter : prete au dernier controle, 5 minutes d attente au total', async () => {
  const calls = fakeGraph({ status: (n) => (n > CONTAINER_POLL_DELAYS_MS.length ? 'FINISHED' : 'IN_PROGRESS') });
  const prisma = fakePrisma([row()]);
  const waits = [];
  await publish(prisma, { sleep: async (ms) => waits.push(ms) });
  assert.equal(waits.reduce((sum, ms) => sum + ms, 0), 300_000);
  assert.equal(calls.publish, 1);

  fakeGraph({ status: () => 'EXPIRED' });
  const expired = fakePrisma([row()]);
  await assert.rejects(publish(expired), { code: 'CONTAINER_ERROR' });
  assert.equal(expired.state.get('c1').errorMessage, null);
});

test('verrou abandonne : signale apres 20 min, sans republication ; une date est ajoutee au besoin', async () => {
  const old = new Date(NOW.getTime() - 30 * 60_000);
  const prisma = fakePrisma([
    row({ id: 'mort', errorMessage: buildPublishLock(old) }),
    row({ id: 'a-la-main', scheduledAt: null, errorMessage: buildPublishLock(old) }),
    row({ id: 'recent', errorMessage: buildPublishLock(new Date(NOW.getTime() - 60_000)) }),
    row({ id: 'sur-x', status: 'PUBLISHED', errorMessage: buildPublishLock(old) }),
  ]);
  assert.equal(await sweepStalePublications(prisma, { now: NOW }), 3);
  assert.equal(prisma.state.get('mort').status, 'FAILED');
  assert.equal(prisma.state.get('mort').errorMessage, INTERRUPTED_MESSAGE);
  assert.deepEqual(prisma.state.get('mort').scheduledAt, DATE);
  assert.deepEqual(prisma.state.get('a-la-main').scheduledAt, old);
  assert.ok(isPublishLock(prisma.state.get('recent').errorMessage));
  assert.equal(prisma.state.get('sur-x').status, 'PUBLISHED');
});

test('le marqueur de verrou n est jamais montre comme une erreur', () => {
  assert.equal(publicErrorMessage(buildPublishLock(NOW)), null);
  assert.equal(publicErrorMessage('Boom'), 'Boom');
});
