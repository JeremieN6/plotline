import test from 'node:test';
import assert from 'node:assert/strict';
import { shuffleVideoCandidates } from '../server/utils/pinterestVideoScraper.js';

const A = 'a'.repeat(32);
const B = 'b'.repeat(32);
const urls = [
  `https://v1.pinimg.com/hls/${A}_720w.m3u8`,
  `https://v1.pinimg.com/hls/${A}.m3u8`,
  `https://v1.pinimg.com/hls/${B}.m3u8`,
];

test('les adresses d une meme video restent groupees, liste maitresse en tete', () => {
  const out = shuffleVideoCandidates(urls, () => 0.99);
  assert.deepEqual(out, [urls[1], urls[0], urls[2]]);
});

test('le tirage change la video qui passe en premier, sans rien perdre', () => {
  const out = shuffleVideoCandidates(urls, () => 0);
  assert.equal(out[0], urls[2]);
  assert.equal(out.length, 3);
});
