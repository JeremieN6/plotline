import test from 'node:test';
import assert from 'node:assert/strict';

import { hasOpening, withOpeningChoice } from '../server/utils/facelessOpening.js';
import { sanitizeFacelessPlan } from '../server/utils/facelessPlanGenerator.js';
import { layoutFacelessTimelineFromTrack } from '../server/utils/facelessTimeline.js';
import { buildFacelessHtml } from '../server/utils/facelessTemplate.js';
import { normalizeFacelessStyle } from '../server/utils/facelessStyle.js';
import { buildFreeSystemPrompt } from '../server/utils/facelessFreeGenerator.js';

const raw = {
  scenes: [
    { layout: 'free', say: 'Tu utilises mal cet outil', html: '<div class="s1-a">Alerte</div>', css: '.s1-a{font-size:120px}' },
    { layout: 'avatar', say: 'Voici pourquoi en une phrase', text: 'Pourquoi' },
  ],
};
const words = raw.scenes.flatMap((s) => s.say.split(' ')).map((text, i) => ({ text, start: i * 0.3, end: i * 0.3 + 0.25 }));
const style = normalizeFacelessStyle({ template: 'dashboard' });
const html = (noOpening) => {
  const plan = sanitizeFacelessPlan(raw);
  return buildFacelessHtml(layoutFacelessTimelineFromTrack(plan, { words, duration: 4 }), { style, noOpening });
};

test('ouverture : active par defaut, coupee seulement sur demande explicite, et le choix suit le plan', () => {
  assert.equal('opening' in sanitizeFacelessPlan(raw), false);
  const off = sanitizeFacelessPlan({ ...raw, opening: false });
  assert.equal(off.opening, false);
  assert.equal(hasOpening(off), false);
  assert.equal(hasOpening(sanitizeFacelessPlan(raw)), true);
  assert.equal(withOpeningChoice(sanitizeFacelessPlan(raw), off).opening, false);
  assert.equal('opening' in withOpeningChoice(sanitizeFacelessPlan(raw), {}), false);
});

test('ouverture coupee : l ecran compose de la premiere scene est garde et deja en mouvement', () => {
  assert.ok(!html(false).includes('s1-a'), 'avec ouverture, la grande phrase remplace le dessin');
  assert.ok(html(true).includes('s1-a'));
  assert.ok(html(true).includes('"firstFrame":false'));
  assert.ok(html(true).includes('"headStart":0.5'));
  assert.ok(html(false).includes('"headStart":0'));
});

test('ouverture coupee : Claude est prevenu qu il ne faut pas d ecran titre', () => {
  assert.ok(buildFreeSystemPrompt({ style, openingPhrase: false }).includes('ne veut PAS d ecran titre'));
  assert.ok(!buildFreeSystemPrompt({ style }).includes('ne veut PAS d ecran titre'));
});
