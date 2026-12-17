import test from 'node:test';
import assert from 'node:assert/strict';

import { BROLL_DRAFT_MAX_AGE_MS, parseBrollDraft, serializeBrollDraft } from '../app/utils/brollDraft.js';

const plan = () => ({
  title: 'Un an',
  caption: 'c',
  segments: [
    { kind: 'face', say: 'Salut', action: 'smile' },
    { kind: 'image', say: 'Deux', motion: 'pan_down', imagePrompt: 'A desk' },
    { kind: 'image', say: 'Trois', motion: 'zoom_out', imagePrompt: 'A notebook' },
  ],
});
const critique = { verdict: 'a_preciser', strengths: ['a'], risks: ['b'], questions: ['c', 'd', 'e', 'f'] };

test('aller-retour : plan, idée, persona, critique (3 éléments au plus par liste) et stratégie sont rendus', () => {
  const raw = serializeBrollDraft({ idea: 'mon idée', profileId: 'p1', plan: plan(), critique, faceStrategy: 'separate' }, 1000);
  const back = parseBrollDraft(raw, 2000);
  assert.equal(back.idea, 'mon idée');
  assert.equal(back.profileId, 'p1');
  assert.equal(back.faceStrategy, 'separate');
  assert.equal(back.plan.segments.length, 3);
  assert.equal(back.plan.segments[1].motion, 'pan_down');
  assert.equal(back.critique.verdict, 'a_preciser');
  assert.equal(back.critique.questions.length, 3);
});

test('rien à garder (ni plan ni idée) : aucun enregistrement ; une idée seule suffit', () => {
  assert.equal(serializeBrollDraft({}), null);
  assert.equal(serializeBrollDraft({ idea: '   ', plan: { segments: [] } }), null);
  const ideaOnly = parseBrollDraft(serializeBrollDraft({ idea: 'juste une idée' }, 1000), 2000);
  assert.equal(ideaOnly.plan, null);
  assert.equal(ideaOnly.idea, 'juste une idée');
});

test('relecture sûre : jamais d’exception, brouillon trop ancien ou illisible refusé', () => {
  assert.equal(parseBrollDraft(null), null);
  assert.equal(parseBrollDraft('pas du json'), null);
  assert.equal(parseBrollDraft('[]'), null);
  assert.equal(parseBrollDraft('x'.repeat(130000)), null);
  const raw = serializeBrollDraft({ idea: 'x', plan: plan() }, 1000);
  assert.equal(parseBrollDraft(raw, 1000 + BROLL_DRAFT_MAX_AGE_MS + 1), null);
  assert.ok(parseBrollDraft(raw, 1000 + BROLL_DRAFT_MAX_AGE_MS - 1));
  assert.equal(parseBrollDraft(JSON.stringify({ savedAt: 9999999999999, idea: 'x' }), 1000), null, 'date dans le futur');
});

test('le plan relu est nettoyé comme à la génération (types, mouvements, tirets)', () => {
  const dirty = JSON.stringify({ savedAt: 1000, idea: 'x', plan: { segments: [{ kind: 'bizarre', say: 'a — b', motion: 'nimporte', imagePrompt: 'p' }] } });
  const back = parseBrollDraft(dirty, 2000);
  assert.equal(back.plan.segments[0].kind, 'image');
  assert.equal(back.plan.segments[0].say, 'a, b');
  assert.ok(['pan_right', 'pan_down', 'zoom_out', 'pan_left', 'pan_up'].includes(back.plan.segments[0].motion));
});
