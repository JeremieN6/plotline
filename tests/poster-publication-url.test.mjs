import assert from 'node:assert/strict';
import test from 'node:test';

import { posterUrlForMedia, withPosterUrl } from '../server/utils/posterUrl.js';
import { buildManualPublishData, parsePublicationUrl, parseManualPublishInput } from '../server/utils/manualPublication.js';

test('posterUrlForMedia : seulement les videos du disque du serveur', () => {
  assert.equal(posterUrlForMedia('https://x.test/media/generated/a.mp4'), 'https://x.test/media/generated/a.mp4.thumb.webp');
  assert.equal(posterUrlForMedia('https://x.test/media/imports/c/a.mov?v=1'), 'https://x.test/media/imports/c/a.mov.thumb.webp');
  assert.equal(posterUrlForMedia('https://x.test/media/generated/a.jpg'), null);
  assert.equal(posterUrlForMedia('https://abc.public.blob.vercel-storage.com/generated/a.mp4'), null);
  assert.equal(posterUrlForMedia(''), null);
});

test('withPosterUrl : ne touche que les ecritures qui portent un media', () => {
  assert.deepEqual(withPosterUrl({ status: 'PENDING' }), { status: 'PENDING' });
  assert.equal(withPosterUrl({ imageUrl: 'https://x.test/media/generated/a.mp4' }).posterUrl, 'https://x.test/media/generated/a.mp4.thumb.webp');
  assert.equal(withPosterUrl({ imageUrl: 'https://x.test/media/generated/a.png' }).posterUrl, null);
});

test('parsePublicationUrl : facultatif, http(s) seulement', () => {
  assert.equal(parsePublicationUrl(''), null);
  assert.equal(parsePublicationUrl(undefined), null);
  assert.equal(parsePublicationUrl('https://www.tiktok.com/@a/video/1'), 'https://www.tiktok.com/@a/video/1');
  assert.throws(() => parsePublicationUrl('javascript:alert(1)'));
  assert.throws(() => parsePublicationUrl('pas une adresse'));
});

test('publication manuelle : le lien n est ecrit que sur la couverture et seulement s il existe', () => {
  const input = parseManualPublishInput({ publishedAt: '2026-11-01T10:00:00Z', platforms: ['TIKTOK'], publicationUrl: 'https://t.test/v' }, new Date('2026-12-01'));
  assert.equal(buildManualPublishData({}, input).publicationUrl, 'https://t.test/v');
  assert.equal('publicationUrl' in buildManualPublishData({}, input, { isCover: false }), false);
  const without = parseManualPublishInput({ publishedAt: '2026-11-01T10:00:00Z', platforms: ['TIKTOK'] }, new Date('2026-12-01'));
  assert.equal('publicationUrl' in buildManualPublishData({}, without), false);
});
