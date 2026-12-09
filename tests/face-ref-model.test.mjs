import test from 'node:test';
import assert from 'node:assert/strict';

import {
  FACE_REF_DEFAULT_FALLBACK_MODEL,
  FACE_REF_DEFAULT_MODEL,
  FACE_REF_IMAGE_SIZE,
  FACE_REF_OUTPUT_RULES,
  isTransientServerError,
  resolveFaceRefModels,
  runWithFaceRefFallback,
  shouldFallbackToSecondary,
  withFaceRefRules,
} from '../server/utils/faceRefModel.js';

const apiError = (status, message) => Object.assign(new Error(message || `HTTP ${status}`), { status });
const noParts = (finishReason) => Object.assign(new Error(`Gemini returned no parts. finishReason=${finishReason}`), { name: 'GeminiNoPartsError', finishReason });

test('modeles : defauts 3 Pro puis Nano Banana 3 ; variables d environnement ; valeur invalide = defaut', () => {
  assert.deepEqual(resolveFaceRefModels({}), { primary: 'gemini-3-pro-image-preview', fallback: 'gemini-nano-banana-3' });
  assert.equal(FACE_REF_DEFAULT_MODEL, 'gemini-3-pro-image-preview');
  assert.equal(FACE_REF_DEFAULT_FALLBACK_MODEL, 'gemini-nano-banana-3');
  assert.deepEqual(
    resolveFaceRefModels({ FACE_REF_MODEL: ' gemini-3-pro-image-preview ', FACE_REF_FALLBACK_MODEL: 'gemini-3.1-flash-image' }),
    { primary: 'gemini-3-pro-image-preview', fallback: 'gemini-3.1-flash-image' },
  );
  assert.deepEqual(resolveFaceRefModels({ FACE_REF_MODEL: 'models/../x y', FACE_REF_FALLBACK_MODEL: '' }), resolveFaceRefModels({}));
  assert.equal(FACE_REF_IMAGE_SIZE, '1K');
});

test('bascule : modele introuvable ou retire, quota, serveur en echec', () => {
  assert.equal(shouldFallbackToSecondary(apiError(404, 'models/gemini-nano-banana-3 is not found for API version v1beta')), true);
  assert.equal(shouldFallbackToSecondary(new Error('{"error":{"code":400,"message":"model is not supported for generateContent"}}')), true);
  assert.equal(shouldFallbackToSecondary(apiError(429, 'RESOURCE_EXHAUSTED: quota exceeded')), true);
  assert.equal(shouldFallbackToSecondary(apiError(503, 'The model is overloaded. Please try again later.')), true);
  assert.equal(shouldFallbackToSecondary(apiError(500, 'INTERNAL')), true);
  assert.equal(shouldFallbackToSecondary(new Error('{"error":{"code":503,"status":"UNAVAILABLE"}}')), true);
});

test('pas de bascule : refus de securite, image absente, credit ou plafond epuise, requete invalide', () => {
  assert.equal(shouldFallbackToSecondary(noParts('IMAGE_SAFETY')), false);
  assert.equal(shouldFallbackToSecondary(noParts('IMAGE_OTHER')), false);
  assert.equal(shouldFallbackToSecondary(new Error('Gemini did not return any image part')), false);
  assert.equal(shouldFallbackToSecondary(apiError(429, 'Your project has exceeded its monthly spending cap')), false);
  assert.equal(shouldFallbackToSecondary(apiError(402, 'Your prepayment credits are depleted')), false);
  assert.equal(shouldFallbackToSecondary(apiError(400, 'Invalid argument: image too large')), false);
  assert.equal(shouldFallbackToSecondary(apiError(403, 'API key not valid')), false);
  assert.equal(shouldFallbackToSecondary(null), false);
});

test('nouvelle tentative : seulement pour une erreur du serveur', () => {
  assert.equal(isTransientServerError(apiError(503)), true);
  assert.equal(isTransientServerError(apiError(429)), false);
  assert.equal(isTransientServerError(apiError(404)), false);
  assert.equal(isTransientServerError(noParts('IMAGE_SAFETY')), false);
});

test('orchestration : le principal reussit, aucun secours', async () => {
  const calls = [];
  const out = await runWithFaceRefFallback({ primary: 'A', fallback: 'B', sleep: async () => {}, generate: async (m) => { calls.push(m); return 'ok'; } });
  assert.deepEqual(calls, ['A']);
  assert.deepEqual(out, { result: 'ok', model: 'A', fellBack: false });
});

test('orchestration : modele introuvable -> un seul secours, avertissement journalise', async () => {
  const calls = [];
  const warnings = [];
  const out = await runWithFaceRefFallback({
    primary: 'A', fallback: 'B', sleep: async () => {}, warn: (m) => warnings.push(m),
    generate: async (m) => { calls.push(m); if (m === 'A') throw apiError(404, 'not found'); return 'ok-B'; },
  });
  assert.deepEqual(calls, ['A', 'B']);
  assert.deepEqual(out, { result: 'ok-B', model: 'B', fellBack: true });
  assert.equal(warnings.length, 1);
  assert.match(warnings[0], /secours B/);
});

test('orchestration : erreur 503 -> une nouvelle tentative sur le principal, puis secours ; si elle passe, pas de secours', async () => {
  let attempts = 0;
  const slept = [];
  const recovered = await runWithFaceRefFallback({
    primary: 'A', fallback: 'B', sleep: async (ms) => { slept.push(ms); },
    generate: async (m) => { attempts += 1; if (attempts === 1) throw apiError(503); return `ok-${m}`; },
  });
  assert.deepEqual(recovered, { result: 'ok-A', model: 'A', fellBack: false });
  assert.equal(slept.length, 1);

  const calls = [];
  const out = await runWithFaceRefFallback({
    primary: 'A', fallback: 'B', sleep: async () => {},
    generate: async (m) => { calls.push(m); if (m === 'A') throw apiError(503); return 'ok-B'; },
  });
  assert.deepEqual(calls, ['A', 'A', 'B']);
  assert.equal(out.fellBack, true);
});

test('orchestration : IMAGE_SAFETY ou plafond atteint -> aucune bascule, l erreur remonte', async () => {
  for (const error of [noParts('IMAGE_SAFETY'), apiError(429, 'monthly spending cap exceeded'), apiError(400, 'bad request')]) {
    const calls = [];
    await assert.rejects(
      () => runWithFaceRefFallback({ primary: 'A', fallback: 'B', sleep: async () => {}, generate: async (m) => { calls.push(m); throw error; } }),
      (thrown) => thrown === error,
    );
    assert.deepEqual(calls, ['A']);
  }
});

test('orchestration : un seul secours, jamais de boucle ; secours identique au principal = aucune bascule', async () => {
  const calls = [];
  await assert.rejects(() => runWithFaceRefFallback({
    primary: 'A', fallback: 'B', sleep: async () => {},
    generate: async (m) => { calls.push(m); throw apiError(404, 'not found'); },
  }));
  assert.deepEqual(calls, ['A', 'B']);

  const same = [];
  await assert.rejects(() => runWithFaceRefFallback({
    primary: 'A', fallback: 'A', sleep: async () => {},
    generate: async (m) => { same.push(m); throw apiError(404, 'not found'); },
  }));
  assert.deepEqual(same, ['A']);
});

test('consignes : pas de texte ni de vetement ajoute, mise en page laissee au prompt de la methode', () => {
  assert.match(FACE_REF_OUTPUT_RULES, /NO text of any kind/);
  assert.match(FACE_REF_OUTPUT_RULES, /captions, labels, titles, view names/);
  assert.match(FACE_REF_OUTPUT_RULES, /never add/);
  assert.match(FACE_REF_OUTPUT_RULES, /layout described above/);
  const out = withFaceRefRules('Prompt de la fiche.');
  assert.ok(out.startsWith('Prompt de la fiche.'));
  assert.ok(out.endsWith(FACE_REF_OUTPUT_RULES));
  assert.equal(withFaceRefRules(''), FACE_REF_OUTPUT_RULES);
});
