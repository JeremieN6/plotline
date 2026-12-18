import test from 'node:test';
import assert from 'node:assert/strict';

import { buildFacelessHtml } from '../server/utils/facelessTemplate.js';
import { defaultFacelessStyle } from '../server/utils/facelessStyle.js';

const scene = (frame) => ({
  layout: 'photo', image: 'p', frame, start: 0, end: 3, voiceStart: 0, voiceEnd: 2, words: [], say: 'Un texte', beats: [], items: [], sfx: [], captions: false, bg: 'main',
});
const illustrations = { p: { kind: 'screenshot', label: 'p', url: 'mem://p' } };
const render = (preset, frame, extra = {}) => buildFacelessHtml(
  { duration: 3, scenes: [scene(frame)], captions: [], sfx: [] },
  { style: { ...defaultFacelessStyle(preset, 'MALE'), ...extra }, illustrations },
);

for (const preset of ['papercraft', 'dashboard-bleu', 'fenetre-orange', 'cahier-vert', 'editeur-cyan']) {
  test(`capture seule (${preset}) : image centrée dans la zone libre, sans carte ni appareil`, () => {
    const html = render(preset, 'bare', { screen: 'computer', screenFrame: true });
    assert.ok(html.includes('max-width:100%;max-height:100%;object-fit:contain'));
    assert.ok(!html.includes('class="dv-box'));
    assert.ok(!html.includes('class="win'));
    assert.ok(!html.includes('class="photo '));
  });
}

test('sans « capture seule », le rendu habituel est conservé', () => {
  const html = render('dashboard-bleu', '', { screen: 'computer', screenFrame: true });
  assert.ok(!html.includes('object-fit:contain;border-radius:20px'));
});

test('capture seule : aucun arrondi, ombre ni bordure sur l’image', () => {
  const html = render('dashboard-bleu', 'bare');
  const tag = html.match(/<img[^>]*object-fit:contain[^>]*>/)[0];
  assert.ok(!/radius|shadow|border|outline|filter/.test(tag));
});

test('capture seule : petite animation d’apparition (fondu + léger zoom)', () => {
  const html = render('papercraft', 'bare');
  assert.ok(html.includes('data-enter="shot-in"'));
  assert.ok(html.includes("'shot-in'"));
});

test('capture seule : l’avatar reste affiché devant la capture (sauf s’il est masqué ou absent de la DA)', () => {
  const withAvatar = (extra, over = {}) => buildFacelessHtml(
    { duration: 3, scenes: [{ ...scene('bare'), ...over }], captions: [], sfx: [] },
    { style: { ...defaultFacelessStyle('dashboard-bleu', 'MALE'), ...extra }, illustrations },
  );
  const svg = { avatar: { ...defaultFacelessStyle('dashboard-bleu', 'MALE').avatar, kind: 'svg' } };
  assert.ok(withAvatar(svg).includes('class="avatar'));
  assert.ok(!withAvatar(svg, { avatar: { hidden: true } }).includes('class="avatar'));
  assert.ok(!render('dashboard-bleu', 'bare').includes('class="avatar'));
});

test('première image : les éléments qui entrent tout de suite sont déjà en place', () => {
  const html = render('papercraft', 'bare');
  assert.ok(html.includes('"firstFrame":true'));
});
