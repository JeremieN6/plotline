import test from 'node:test';
import assert from 'node:assert/strict';

import {
  BROLL_COST, BROLL_MOTIONS, estimateBrollCost, estimateSegmentSeconds, planFaceClips, sanitizeBrollPlan, segmentSeconds, spokenText, starterBrollPlan, validateBrollPlan,
} from '../server/utils/brollPlan.js';
import {
  buildAudioArgs, buildConcatList, buildFaceSegmentArgs, buildImageSegmentArgs, buildMotionFilter, buildMuxArgs,
} from '../server/utils/brollFfmpeg.js';
import { buildFaceClipPrompt, buildStartImagePrompt } from '../server/utils/brollFace.js';
import { buildBrollSystemPrompt, buildBrollUserMessage, generateBrollPlan, normalizeBrollAnswer } from '../server/utils/brollPlanGenerator.js';
import { buildImagePrompt, produceBrollVideo } from '../server/utils/brollProduction.js';

const demoPlan = () => ({
  title: 'Un an',
  caption: 'Ce que personne ne dit.',
  segments: [
    { kind: 'face', say: 'Un an de création de contenu.', action: 'raises one eyebrow' },
    { kind: 'image', say: 'Un : la régularité bat le talent.', motion: 'pan_right', imagePrompt: 'A paper planner calendar' },
    { kind: 'image', say: 'Deux : les chiffres mentent au début.', motion: 'pan_down', imagePrompt: 'A laptop showing a chart' },
    { kind: 'face', say: 'J’ai failli tout arrêter.', action: 'small shrug' },
    { kind: 'image', say: 'Trois : une seule idée par vidéo.', motion: 'zoom_out', imagePrompt: 'A notebook with a light bulb' },
    { kind: 'face', say: 'Et toi, t’en es où ?', action: '' },
  ],
});

test('sanitizeBrollPlan : types valides, textes bornés, mouvements variés, tirets de ponctuation retirés', () => {
  const plan = sanitizeBrollPlan({
    title: 'T'.repeat(200),
    segments: [
      { kind: 'face', say: 'Salut — toi', action: 'x'.repeat(500) },
      { kind: 'image', say: 'a', imagePrompt: 'p' },
      { kind: 'image', say: 'b', imagePrompt: 'p' },
      { kind: 'n importe quoi', say: 'c', motion: 'inconnu', imagePrompt: 'p' },
    ],
  });
  assert.equal(plan.title.length, 80);
  assert.equal(plan.segments[0].say, 'Salut, toi');
  assert.equal(plan.segments[0].action.length, 200);
  const motions = plan.segments.filter((s) => s.kind === 'image').map((s) => s.motion);
  assert.ok(motions.every((m) => Object.hasOwn(BROLL_MOTIONS, m)));
  assert.notEqual(motions[0], motions[1], 'jamais le même mouvement deux fois de suite');
  assert.equal(plan.segments[3].kind, 'image', 'un type inconnu devient une image');
});

test('sanitizeBrollPlan : entrée absente ou invalide ne lève jamais', () => {
  assert.deepEqual(sanitizeBrollPlan(null).segments, []);
  assert.deepEqual(sanitizeBrollPlan('x').segments, []);
});

test('validateBrollPlan : plan complet valide, puis chaque règle', () => {
  assert.deepEqual(validateBrollPlan(demoPlan(), { hasFaceRef: true }), []);
  assert.match(validateBrollPlan(demoPlan(), { hasFaceRef: false }).join(' '), /fiche de référence/);
  assert.match(validateBrollPlan({ segments: [{ kind: 'image', say: 'a', imagePrompt: 'x' }] }).join(' '), /au moins 3 plans/);
  const noPrompt = demoPlan();
  noPrompt.segments[1].imagePrompt = '';
  noPrompt.segments[2].say = '';
  const errors = validateBrollPlan(noPrompt, { hasFaceRef: true }).join(' ');
  assert.match(errors, /Plan 2 : décris l’image/);
  assert.match(errors, /Plan 3 : écris la phrase/);
});

test('durées : estimation d’après la phrase, durée réelle + souffle', () => {
  assert.equal(segmentSeconds(3.14), 3.34);
  assert.ok(estimateSegmentSeconds('x'.repeat(170)) > 9);
  assert.ok(estimateSegmentSeconds('') >= 1.4);
});

test('planFaceClips : « single » regroupe en tranches consécutives, « separate » un clip par plan (3 s minimum)', () => {
  const durations = [3.3, 2.2, 3.5, 2.1, 2, 1.3];
  const single = planFaceClips(demoPlan(), durations, { strategy: 'single' });
  assert.equal(single.length, 1);
  assert.deepEqual(single[0].parts.map((p) => p.index), [0, 3, 5]);
  assert.deepEqual(single[0].parts.map((p) => p.start), [0, 3.3, 5.4]);
  assert.equal(single[0].seconds, 7, '3,3 + 2,1 + 1,3 = 6,7 s : clip de 7 s');

  const separate = planFaceClips(demoPlan(), durations, { strategy: 'separate' });
  assert.equal(separate.length, 3);
  assert.ok(separate.every((c) => c.seconds >= BROLL_COST.minFaceClipSeconds && c.parts.length === 1));
});

test('planFaceClips : un clip ne dépasse jamais 15 s, le surplus ouvre un second clip', () => {
  const plan = { segments: Array.from({ length: 6 }, () => ({ kind: 'face', say: 'x' })) };
  const clips = planFaceClips(plan, [4, 4, 4, 4, 4, 4], { strategy: 'single' });
  assert.equal(clips.length, 2);
  assert.ok(clips.every((c) => c.seconds <= 15));
  assert.deepEqual(planFaceClips({ segments: [{ kind: 'image', say: 'x' }] }, [3]), []);
});

test('estimateBrollCost : le clip unique coûte moins que des clips séparés ; sans visage, pas d’image de départ', () => {
  const durations = [3.3, 2.2, 3.5, 2.1, 2, 1.3];
  const single = estimateBrollCost(demoPlan(), { strategy: 'single', durations });
  const separate = estimateBrollCost(demoPlan(), { strategy: 'separate', durations });
  assert.ok(single.usd < separate.usd);
  assert.equal(single.faceClipCount, 1);
  assert.equal(single.imageCount, 3);
  assert.equal(single.parts.startImage, BROLL_COST.startImage);
  const noFace = estimateBrollCost({ segments: [{ kind: 'image', say: 'x'.repeat(30) }, { kind: 'image', say: 'y' }, { kind: 'image', say: 'z' }] });
  assert.equal(noFace.parts.startImage, 0);
  assert.equal(noFace.faceClipCount, 0);
});

test('starterBrollPlan et spokenText', () => {
  assert.equal(starterBrollPlan().segments.length, 4);
  const noFace = starterBrollPlan({ hasFaceRef: false });
  assert.equal(noFace.segments.length, 3);
  assert.ok(noFace.segments.every((segment) => segment.kind === 'image'));
  assert.deepEqual(validateBrollPlan({ ...noFace, segments: noFace.segments.map((s) => ({ ...s, say: 'x', imagePrompt: 'y' })) }), []);
  assert.equal(spokenText(demoPlan()).startsWith('Un an de création'), true);
});

test('arguments ffmpeg : plan visage = tranche sans recadrage ni zoom, aucun audio', () => {
  const args = buildFaceSegmentArgs({ input: 'clip.mp4', start: 3.3, duration: 2.1, output: 'p.mp4' });
  assert.deepEqual(args.slice(args.indexOf('-ss'), args.indexOf('-ss') + 2), ['-ss', '3.300']);
  assert.ok(args.includes('-an'));
  const filter = args[args.indexOf('-vf') + 1];
  assert.doesNotMatch(filter, /zoompan|zoom=/);
});

test('arguments ffmpeg : les cinq mouvements existent, les glissements restent dans l’image, le zoom part de 1,15x', () => {
  for (const motion of Object.keys(BROLL_MOTIONS)) {
    const filter = buildMotionFilter(motion, 3);
    assert.match(filter, /fps=24,format=yuv420p$/, motion);
  }
  assert.match(buildMotionFilter('pan_right', 3), /x='\(in_w-720\)\*t\/3\.000'/);
  assert.match(buildMotionFilter('pan_left', 3), /\(1-t\/3\.000\)/);
  assert.match(buildMotionFilter('pan_down', 3), /y='\(in_h-1280\)\*t\/3\.000'/);
  assert.match(buildMotionFilter('zoom_out', 3), /zoompan=z='1\.15-0\.15\*on\/71'/);
  const args = buildImageSegmentArgs({ input: 'i.png', motion: 'zoom_out', duration: 3, output: 'o.mp4' });
  assert.equal(args[args.indexOf('-frames:v') + 1], '72', 'trames bornées (zoompan boucle sinon)');
});

test('arguments ffmpeg : audio calé plan par plan, montage final, liste de concaténation protégée', () => {
  const audio = buildAudioArgs({ voiceFiles: ['a.wav', 'b.wav'], durations: [3.3, 2.2], output: 'v.m4a' });
  const filter = audio[audio.indexOf('-filter_complex') + 1];
  assert.match(filter, /apad=whole_dur=3\.300,atrim=0:3\.300/);
  assert.match(filter, /concat=n=2:v=0:a=1\[aout\]/);
  assert.ok(buildMuxArgs({ video: 'v.mp4', audio: 'a.m4a', output: 'f.mp4' }).includes('+faststart'));
  assert.match(buildConcatList(["C:\\tmp\\it's.mp4"]), /file 'C:\/tmp\/it'\\''s\.mp4'/);
});

test('prompts du plan visage : caméra verrouillée, actions dans l’ordre, aucune parole', () => {
  const persona = { gender: 'FEMALE' };
  const single = buildFaceClipPrompt({ persona, parts: [{ start: 0, duration: 3.3, action: 'raises one eyebrow' }] });
  assert.match(single, /LOCKED-OFF camera/);
  assert.match(single, /no zoom, no push-in, no pull-out/i);
  assert.match(single, /raises one eyebrow/);
  const multi = buildFaceClipPrompt({ persona, parts: [{ start: 0, duration: 3.3, action: 'a' }, { start: 3.3, duration: 2.1, action: '' }] });
  assert.match(multi, /from 0\.0 s to 3\.3 s, a; from 3\.3 s to 5\.4 s, a calm neutral expression/);
  assert.match(buildFaceClipPrompt({ persona: { gender: 'MALE' }, parts: [{ start: 0, duration: 3, action: '' }] }), /^Animate.*He looks straight/);
  assert.match(buildStartImagePrompt(persona), /head and shoulders/);
});

test('prompt d’image : toujours sans visage ni texte, composition adaptée au mouvement', () => {
  const prompt = buildImagePrompt({ motion: 'pan_right', imagePrompt: 'A planner' });
  assert.match(prompt, /no people, no faces/);
  assert.match(prompt, /spread across the full width/);
  assert.match(prompt, /A planner$/);
  assert.match(buildImagePrompt({ motion: 'zoom_out', imagePrompt: 'A notebook' }), /empty space around/);
});

test('générateur : prompt sans plan visage quand la persona n’a pas de fiche, révision avec plan actuel', () => {
  assert.match(buildBrollSystemPrompt({ hasFaceRef: false }), /AUCUN plan visage possible/);
  assert.match(buildBrollSystemPrompt({ hasFaceRef: true }), /Au plus 6 plans visage/);
  assert.match(buildBrollSystemPrompt({}), /CHALLENGER/);
  const message = buildBrollUserMessage({ idea: 'idée', plan: demoPlan(), instruction: 'plus court' });
  assert.match(message, /PLAN ACTUEL/);
  assert.match(message, /MODIFICATION DEMANDEE/);
  assert.doesNotMatch(buildBrollUserMessage({ idea: 'idée' }), /PLAN ACTUEL/);
});

test('générateur : réponse nettoyée, plans visage retirés sans fiche, plan trop court refusé', () => {
  const parsed = { verdict: 'a_preciser', strengths: ['a', 'b', 'c', 'd'], risks: [], questions: ['Pour qui ?'], plan: demoPlan() };
  const withFace = normalizeBrollAnswer(parsed, { hasFaceRef: true });
  assert.equal(withFace.verdict, 'a_preciser');
  assert.equal(withFace.strengths.length, 3);
  assert.equal(withFace.plan.segments.length, 6);
  assert.equal(normalizeBrollAnswer(parsed, { hasFaceRef: false }).plan.segments.every((s) => s.kind === 'image'), true);
  assert.throws(() => normalizeBrollAnswer({ plan: { segments: [{ kind: 'image', say: 'x', imagePrompt: 'y' }] } }, { hasFaceRef: true }), /trop court/);
});

test('générateur : une relance si la première réponse n’est pas du JSON', async () => {
  let calls = 0;
  const answer = await generateBrollPlan({
    idea: 'x',
    hasFaceRef: true,
    createMessage: async () => {
      calls += 1;
      return { content: [{ type: 'text', text: calls === 1 ? 'désolé, pas de JSON' : JSON.stringify({ plan: demoPlan() }) }] };
    },
  });
  assert.equal(calls, 2);
  assert.equal(answer.plan.segments.length, 6);
  await assert.rejects(() => generateBrollPlan({ idea: '' }), /Idee vide/);
});

function fakeDeps(log) {
  return {
    synthesize: async ({ text }) => { log.push(['voix', text]); return { audio: Buffer.from('mp3') }; },
    generateImage: async (prompt, parts, options) => { log.push(['image', options.aspectRatio]); return { data: Buffer.from('png').toString('base64'), mimeType: 'image/png' }; },
    generateStartImage: async () => { log.push(['depart']); return { buffer: Buffer.from('s'), mimeType: 'image/png' }; },
    generateFaceClip: async ({ seconds }) => { log.push(['clip', seconds]); return Buffer.from('mp4'); },
    runFfmpeg: async (args) => { log.push(['ffmpeg', args[args.length - 1].split(/[\\/]/).pop()]); },
    probeDuration: async () => 3,
    readFile: async () => Buffer.from('final'),
    writeFile: async () => {},
  };
}

test('production : ordre voix, images, image de départ, clips, montage ; un seul clip en mode « single »', async () => {
  const log = [];
  const steps = [];
  const result = await produceBrollVideo({
    plan: demoPlan(), persona: { faceRefPath: 'x', gender: 'FEMALE' }, voiceId: 'v', strategy: 'single', onStep: (step) => steps.push(step), deps: fakeDeps(log),
  });
  const kinds = log.map((entry) => entry[0]);
  assert.ok(kinds.lastIndexOf('voix') < kinds.indexOf('image'), 'la voix (peu chère) avant les images');
  assert.ok(kinds.lastIndexOf('image') < kinds.indexOf('depart'), 'les images avant les clips visage (le poste le plus cher)');
  assert.ok(kinds.indexOf('depart') < kinds.indexOf('clip'));
  assert.equal(kinds.filter((k) => k === 'clip').length, 1);
  assert.equal(kinds.filter((k) => k === 'voix').length, 6);
  assert.equal(kinds.filter((k) => k === 'image').length, 3);
  assert.ok(log.filter((entry) => entry[0] === 'image').every((entry) => entry[1] === '9:16'));
  assert.deepEqual(log.find((entry) => entry[0] === 'clip'), ['clip', 10], '3 plans visage de 3,2 s : clip de 10 s');
  assert.equal(result.video.toString(), 'final');
  assert.equal(result.durations.length, 6);
  assert.equal(result.durations[0], 3.2);
  assert.equal(steps[0], 'voix');
  assert.equal(steps.at(-1), 'montage');
});

test('production : un clip par plan visage en mode « separate »', async () => {
  const log = [];
  await produceBrollVideo({ plan: demoPlan(), persona: { faceRefPath: 'x' }, voiceId: 'v', strategy: 'separate', deps: fakeDeps(log) });
  assert.equal(log.filter((entry) => entry[0] === 'clip').length, 3);
});

test('production : une vidéo sans plan visage ne génère ni image de départ ni clip, et n’exige pas de persona', async () => {
  const log = [];
  const plan = { segments: demoPlan().segments.filter((s) => s.kind === 'image') };
  await produceBrollVideo({ plan, persona: null, voiceId: 'v', deps: fakeDeps(log) });
  assert.equal(log.filter((entry) => entry[0] === 'depart' || entry[0] === 'clip').length, 0);
});

test('production : plan visage sans fiche de référence, refus avant les appels payants de clip', async () => {
  const log = [];
  await assert.rejects(
    () => produceBrollVideo({ plan: demoPlan(), persona: { gender: 'FEMALE' }, voiceId: 'v', deps: fakeDeps(log) }),
    /fiche de référence/,
  );
  assert.equal(log.some((entry) => entry[0] === 'clip' || entry[0] === 'depart'), false);
});

// ---- Modes : plan visage en voix off ou parle ----
test('plan visage : voix off par defaut, parle et modele sont gardes, valeurs inconnues ramenees au defaut', async () => {
  const { sanitizeBrollPlan } = await import('../server/utils/brollPlan.js');
  const plan = sanitizeBrollPlan({
    segments: [
      { kind: 'face', say: 'a', action: 'chops an onion' },
      { kind: 'face', say: 'b', speech: 'spoken', model: 'omni' },
      { kind: 'face', say: 'c', speech: 'nimporte', model: 'inconnu' },
      { kind: 'image', say: 'd', imagePrompt: 'x' },
    ],
  });
  assert.equal(plan.segments[0].speech, 'voiceover');
  assert.equal(plan.segments[1].speech, 'spoken');
  assert.equal(plan.segments[2].speech, 'voiceover');
  assert.equal(plan.segments[2].model, 'omni');
  assert.equal(plan.segments[3].speech, undefined);
});

test('validation : 3 plans parles au maximum, Kling refuse tant qu il n est pas branche', async () => {
  const { validateBrollPlan } = await import('../server/utils/brollPlan.js');
  const face = (extra = {}) => ({ kind: 'face', say: 'une phrase', action: '', speech: 'voiceover', model: 'omni', ...extra });
  const image = { kind: 'image', say: 'texte', motion: 'pan_right', imagePrompt: 'a desk' };
  const fourSpoken = { segments: [face({ speech: 'spoken' }), face({ speech: 'spoken' }), face({ speech: 'spoken' }), face({ speech: 'spoken' }), image] };
  assert.ok(validateBrollPlan(fourSpoken, { hasFaceRef: true }).some((e) => /parlés/.test(e)));
  const kling = { segments: [face({ model: 'kling' }), image, image] };
  assert.ok(validateBrollPlan(kling, { hasFaceRef: true }).some((e) => /Kling/.test(e)));
  const ok = { segments: [face({ speech: 'spoken' }), image, image] };
  assert.deepEqual(validateBrollPlan(ok, { hasFaceRef: true }), []);
});

test('un plan parle a son propre clip et ne rejoint jamais le clip partage des plans en voix off', async () => {
  const { planFaceClips, planSpokenClips, estimateBrollCost } = await import('../server/utils/brollPlan.js');
  const face = (speech) => ({ kind: 'face', say: 'une phrase assez courte', action: '', speech, model: 'omni' });
  const image = { kind: 'image', say: 'texte', motion: 'pan_right', imagePrompt: 'x' };
  const plan = { segments: [face('voiceover'), image, face('spoken'), image, face('voiceover')] };
  const shared = planFaceClips(plan, [2, 2, 2, 2, 2], { strategy: 'single' });
  assert.equal(shared.length, 1);
  assert.deepEqual(shared[0].parts.map((part) => part.index), [0, 4]);
  const spoken = planSpokenClips(plan);
  assert.equal(spoken.length, 1);
  assert.equal(spoken[0].index, 2);
  assert.ok(spoken[0].seconds >= 3);
  const withSpoken = estimateBrollCost(plan, { strategy: 'single' });
  const withoutSpoken = estimateBrollCost({ segments: [face('voiceover'), image, face('voiceover'), image, face('voiceover')] }, { strategy: 'single' });
  assert.equal(withSpoken.spokenCount, 1);
  assert.ok(withSpoken.parts.spokenClips > 0);
  assert.ok(withSpoken.usd !== withoutSpoken.usd);
});

test('production : un plan parle n est pas synthetise, a son clip, sa piste audio et sa duree vient de la parole du clip', async () => {
  const plan = demoPlan();
  plan.segments[3] = { kind: 'face', say: 'J’ai failli tout arrêter.', action: 'chops an onion', speech: 'spoken', model: 'omni' };
  const log = [];
  const deps = fakeDeps(log);
  const prompts = [];
  deps.generateFaceClip = async ({ seconds, prompt }) => { log.push(['clip', seconds]); prompts.push(prompt); return Buffer.from('mp4'); };
  const result = await produceBrollVideo({ plan, persona: { faceRefPath: 'x', gender: 'FEMALE' }, voiceId: 'v', strategy: 'single', deps });
  // 6 plans dont 1 parle : 5 syntheses seulement, et la phrase du plan parle n est jamais envoyee a ElevenLabs.
  assert.equal(log.filter((entry) => entry[0] === 'voix').length, 5);
  assert.ok(!log.some((entry) => entry[0] === 'voix' && /failli/.test(entry[1])));
  // Clip partage des plans visage en voix off + un clip PARLE a part.
  assert.equal(log.filter((entry) => entry[0] === 'clip').length, 2);
  assert.ok(prompts.some((prompt) => /Say the quoted text exactly once/.test(prompt) && /J’ai failli tout arrêter\./.test(prompt) && /chops an onion/.test(prompt)));
  assert.ok(prompts.some((prompt) => /mouth closed, no speech/.test(prompt)), 'les plans en voix off restent bouche fermee');
  // Piste audio du clip extraite, duree = parole mesuree + souffle, jamais plus que le clip.
  assert.ok(log.some((entry) => entry[0] === 'ffmpeg' && entry[1] === 'parle-3.wav'));
  assert.equal(result.durations[3], 3, 'parole + souffle = 3,2 s mais le clip (sonde a 3 s) plafonne');
  assert.deepEqual(result.spokenClips.map((entry) => entry.segment), [3]);
  assert.equal(result.estimate.spokenCount, 1);
});
