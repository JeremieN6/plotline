import test from 'node:test';
import assert from 'node:assert/strict';

import {
  buildHybridPlannerSystemPrompt,
  extractJsonObject,
  generateHybridPlan,
  normalizeReview,
  parseHybridPlannerResponse,
} from '../server/utils/hybridPlanner.js';

const reply = {
  review: { verdict: 'adjust', strengths: ['Accroche claire'], risks: ['Trop de points'], suggestion: 'Garde trois enseignements.' },
  plan: {
    title: 'Un an de creation',
    shots: [
      { kind: 'face', say: 'Un an de creation. Voila ce que personne ne dit.', action: 'raised eyebrow' },
      { kind: 'image', say: 'Un : la regularite bat le talent.', imagePrompt: 'a publishing calendar', motion: 'pan-right' },
    ],
  },
};

test('le prompt dit ce que l outil sait faire : camera fixe, bouche fermee, pas de zoom avant, challenge', () => {
  const prompt = buildHybridPlannerSystemPrompt();
  assert.match(prompt, /camera FIXE/);
  assert.match(prompt, /bouche FERMEE/);
  assert.match(prompt, /rethink/);
  assert.match(prompt, /pan-right/);
  assert.ok(!/zoom-in/.test(prompt));
});

test('extractJsonObject tolere un bloc markdown et du texte autour', () => {
  assert.deepEqual(extractJsonObject('Voila :\n```json\n{"a":1}\n```'), { a: 1 });
  assert.equal(extractJsonObject('rien'), null);
  assert.equal(extractJsonObject('{ pas du json }'), null);
});

test('normalizeReview : verdict inconnu = adjust, listes bornees', () => {
  const review = normalizeReview({ verdict: 'parfait', strengths: ['a', 'b', 'c', 'd'], risks: 'x', suggestion: 'ok' });
  assert.equal(review.verdict, 'adjust');
  assert.equal(review.strengths.length, 3);
  assert.deepEqual(review.risks, []);
});

test('parseHybridPlannerResponse : plan nettoye, cout et duree indicatifs', () => {
  const result = parseHybridPlannerResponse(JSON.stringify(reply));
  assert.equal(result.plan.shots.length, 2);
  assert.equal(result.cost.faceClips, 1);
  assert.equal(result.cost.images, 1);
  assert.ok(result.approxSeconds > 0);
  assert.throws(() => parseHybridPlannerResponse('pas de json'), /illisible/);
  assert.throws(() => parseHybridPlannerResponse(JSON.stringify({ plan: { shots: [] } })), /Plan vide/);
});

test('generateHybridPlan : un seul appel, idee obligatoire, revision avec le plan actuel', async () => {
  let request = null;
  const createMessage = async (req) => {
    request = req;
    return { content: [{ type: 'text', text: JSON.stringify(reply) }] };
  };
  await assert.rejects(() => generateHybridPlan({ idea: '  ', createMessage }), /Idee vide/);
  const result = await generateHybridPlan({ idea: 'Ce que j ai appris', direction: 'plus court', previousPlan: reply.plan, createMessage });
  assert.equal(result.review.verdict, 'adjust');
  assert.match(request.messages[0].content, /PLAN ACTUEL A REVISER/);
  assert.match(request.messages[0].content, /plus court/);
});
