import test from 'node:test';
import assert from 'node:assert/strict';
import { extractMontageNotes, hasMontageNotes, stripMontageNotes } from '../server/utils/montageNotes.js';
import { MAX_DIRECTION, buildFacelessPlanUserPrompt, facelessPlanModel, sanitizeFacelessPlan } from '../server/utils/facelessPlanGenerator.js';

test('une note de montage est retiree du texte et gardee avec le passage qui la precede', () => {
  const { text, notes } = extractMontageNotes('Premier client perdu. [montage : fond sombre] Voici pourquoi.');
  assert.equal(text, 'Premier client perdu. Voici pourquoi.');
  assert.deepEqual(notes, [{ note: 'fond sombre', after: 'Premier client perdu.' }]);
});

test('une note placee au debut vaut pour le debut de la video', () => {
  const { notes } = extractMontageNotes('[montage : accroche tres grande] Stop.');
  assert.equal(notes[0].after, '');
  assert.ok(hasMontageNotes('a [Montage : x] b'));
  assert.ok(!hasMontageNotes('rien ici'));
});

test('le prompt donne les notes a part et ne laisse aucun crochet dans les textes', () => {
  const prompt = buildFacelessPlanUserPrompt('Idee', 'Intro courte. [montage : liste de 3 elements] Suite du texte.', 'Ton direct [montage : sans avatar]');
  assert.match(prompt, /NOTES DE MONTAGE DU CREATEUR/);
  assert.match(prompt, /liste de 3 elements/);
  assert.match(prompt, /Au debut de la video : sans avatar|Apres le passage/);
  assert.ok(!/Intro courte\. \[montage/.test(prompt));
});

test('sans note, le prompt est inchange', () => {
  const prompt = buildFacelessPlanUserPrompt('Idee simple');
  assert.equal(prompt, 'Idee de la video :\nIdee simple');
});

test('un texte dit ne contient jamais de note', () => {
  assert.equal(stripMontageNotes('Bonjour [montage : zoom] tout le monde'), 'Bonjour tout le monde');
  const plan = sanitizeFacelessPlan({ scenes: [{ layout: 'avatar', say: 'Bonjour [montage : zoom] a tous.' }, { layout: 'avatar', say: 'Deuxieme scene.' }] }, {});
  assert.ok(!JSON.stringify(plan).includes('montage'));
});

test('limite des directives et modele du plan', () => {
  assert.equal(MAX_DIRECTION, 6000);
  assert.equal(facelessPlanModel({}), 'claude-sonnet-4-6');
  assert.equal(facelessPlanModel({ ANTHROPIC_MODEL: 'a' }), 'a');
  assert.equal(facelessPlanModel({ ANTHROPIC_MODEL: 'a', FACELESS_PLAN_MODEL: 'b' }), 'b');
});
