import test from 'node:test';
import assert from 'node:assert/strict';
import { canAutoPublish, instagramPlanned, pendingAutoNetworks } from '../server/utils/plannedPlatforms.js';
import { keepsInstagramSchedule } from '../server/utils/xPublisher.js';

test('la publication automatique vaut pour Instagram ou X, X jamais pour une story', () => {
  assert.equal(canAutoPublish(['INSTAGRAM'], 'FEED'), true);
  assert.equal(canAutoPublish(['X'], 'FEED'), true);
  assert.equal(canAutoPublish(['X'], 'STORY'), false);
  assert.equal(canAutoPublish(['X', 'INSTAGRAM'], 'STORY'), true);
  assert.equal(canAutoPublish(['TIKTOK'], 'FEED'), false);
});

test('reseaux a publier : sans choix enregistre, Instagram seulement (comportement d origine)', () => {
  assert.deepEqual(pendingAutoNetworks({ plannedPlatforms: null }), { x: false, instagram: true, legacy: true });
});

test('reseaux a publier : X et Instagram, minus ce qui est deja en ligne', () => {
  const base = { plannedPlatforms: ['X', 'INSTAGRAM'], format: 'FEED' };
  assert.deepEqual(pendingAutoNetworks(base), { x: true, instagram: true, legacy: false });
  assert.deepEqual(pendingAutoNetworks({ ...base, twitterPublishedAt: new Date() }), { x: false, instagram: true, legacy: false });
  assert.deepEqual(pendingAutoNetworks({ ...base, format: 'STORY' }), { x: false, instagram: true, legacy: false });
  assert.deepEqual(pendingAutoNetworks({ plannedPlatforms: ['X'], format: 'FEED' }), { x: true, instagram: false, legacy: false });
});

test('apres X, un contenu reste valide seulement si Instagram l attend encore', () => {
  const due = { status: 'VALIDATED', autoPublish: true, scheduledAt: new Date(), publishedAt: null };
  assert.equal(instagramPlanned({ plannedPlatforms: ['X'] }), false);
  assert.equal(keepsInstagramSchedule({ ...due, plannedPlatforms: ['X'] }), false);
  assert.equal(keepsInstagramSchedule({ ...due, plannedPlatforms: ['X', 'INSTAGRAM'] }), true);
  assert.equal(keepsInstagramSchedule({ ...due, plannedPlatforms: null }), true);
});
