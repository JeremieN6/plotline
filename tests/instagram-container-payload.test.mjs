import test from 'node:test';
import assert from 'node:assert/strict';
import { buildContainerPayload } from '../server/utils/instagramPublisher.js';

const base = { caption: 'Legende', accessToken: 'T' };

test('une story video part en STORIES, sans legende', () => {
  const p = buildContainerPayload({ ...base, format: 'STORY', mediaUrl: 'https://x/a.mp4' });
  assert.deepEqual(p, { media_type: 'STORIES', video_url: 'https://x/a.mp4', access_token: 'T' });
});

test('une story image part en STORIES avec image_url', () => {
  const p = buildContainerPayload({ ...base, format: 'STORY', mediaUrl: 'https://x/a.jpg' });
  assert.equal(p.media_type, 'STORIES');
  assert.equal(p.image_url, 'https://x/a.jpg');
  assert.equal(p.caption, undefined);
});

test('un reel reste en REELS avec legende, un post en image simple', () => {
  const r = buildContainerPayload({ ...base, format: 'REEL', mediaUrl: 'https://x/a.mp4' });
  assert.equal(r.media_type, 'REELS');
  assert.equal(r.caption, 'Legende');
  const f = buildContainerPayload({ ...base, format: 'FEED', mediaUrl: 'https://x/a.jpg' });
  assert.equal(f.media_type, undefined);
  assert.equal(f.image_url, 'https://x/a.jpg');
});
