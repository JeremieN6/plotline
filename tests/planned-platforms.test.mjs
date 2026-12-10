import test from 'node:test';
import assert from 'node:assert/strict';
import { canAutoPublish, normalizePlannedPlatforms } from '../server/utils/plannedPlatforms.js';

test('normalizePlannedPlatforms : liste blanche, majuscules, sans doublon', () => {
  assert.deepEqual(normalizePlannedPlatforms(['x', 'Instagram', 'INSTAGRAM', 'myspace', '', null]), ['X', 'INSTAGRAM']);
  assert.deepEqual(normalizePlannedPlatforms([]), []);
  assert.equal(normalizePlannedPlatforms(undefined), undefined);
  assert.equal(normalizePlannedPlatforms('INSTAGRAM'), undefined);
});

test('canAutoPublish : Instagram ou X (stories comprises)', () => {
  assert.equal(canAutoPublish(['TIKTOK', 'INSTAGRAM']), true);
  assert.equal(canAutoPublish(['X', 'TIKTOK']), true);
  assert.equal(canAutoPublish(['TIKTOK', 'YOUTUBE']), false);
  assert.equal(canAutoPublish([]), false);
  assert.equal(canAutoPublish(undefined), false);
});
