import test from 'node:test';
import assert from 'node:assert/strict';

import {
  HYBRID,
  HYBRID_MOTIONS,
  buildAssemblyArgs,
  buildConcatList,
  buildFaceClipPrompt,
  buildFaceClipResponseFormat,
  buildImageShotArgs,
  buildMotionFilter,
  buildVoiceTrackArgs,
  computeShotDurations,
  estimateHybridCost,
  normalizeHybridPlan,
} from '../server/utils/hybridVideo.js';

const plan = {
  title: 'Un an de creation',
  shots: [
    { kind: 'face', say: 'Un an de creation de contenu.', action: 'raised eyebrow' },
    { kind: 'image', say: 'Un : la regularite bat le talent.', imagePrompt: 'a publishing calendar', motion: 'pan-right' },
    { kind: 'image', say: 'Deux : les chiffres mentent.', imagePrompt: 'a stats curve', motion: 'pan-right' },
    { kind: 'face', say: 'Et toi, t en es ou ?' },
  ],
};

test('normalizeHybridPlan : garde les plans valides, ecarte ceux sans phrase ni description', () => {
  const { plan: clean, notices } = normalizeHybridPlan({
    shots: [
      { kind: 'face', say: '  Salut  ' },
      { kind: 'image', say: 'Sans description' },
      { kind: 'image', say: '', imagePrompt: 'x' },
      { kind: 'image', say: 'ok', imagePrompt: 'a notebook' },
    ],
  });
  assert.equal(clean.shots.length, 2);
  assert.equal(clean.shots[0].say, 'Salut');
  assert.equal(notices.length, 1);
});

test('normalizeHybridPlan : deux plans image de suite n ont jamais le meme mouvement, aucun zoom avant', () => {
  const { plan: clean } = normalizeHybridPlan(plan);
  const images = clean.shots.filter((shot) => shot.kind === 'image');
  assert.notEqual(images[0].motion, images[1].motion);
  for (const motion of HYBRID_MOTIONS) assert.ok(!/zoom-in|push/.test(motion));
  const { plan: unknown } = normalizeHybridPlan({ shots: [{ kind: 'image', say: 'a', imagePrompt: 'b', motion: 'zoom-in' }] });
  assert.ok(HYBRID_MOTIONS.includes(unknown.shots[0].motion));
});

test('normalizeHybridPlan : plafonds de plans et de plans visage signales', () => {
  const faces = Array.from({ length: 6 }, (_, i) => ({ kind: 'face', say: `phrase ${i}` }));
  const { plan: clean, notices } = normalizeHybridPlan({ shots: faces });
  assert.equal(clean.shots.length, HYBRID.MAX_FACE_SHOTS);
  assert.ok(notices.length >= 1);

  const many = Array.from({ length: 14 }, (_, i) => ({ kind: 'image', say: `p${i}`, imagePrompt: 'x' }));
  assert.equal(normalizeHybridPlan({ shots: many }).plan.shots.length, HYBRID.MAX_SHOTS);
});

test('computeShotDurations : phrase + 0,2 s, bornee (visage <= clip genere, minimum 1,2 s)', () => {
  const shots = [{ kind: 'face' }, { kind: 'image' }, { kind: 'face' }, { kind: 'image' }];
  assert.deepEqual(computeShotDurations(shots, [3.14, 2.0, 9, 0.3]), [3.34, 2.2, 4, 1.2]);
  assert.deepEqual(computeShotDurations(shots, [1, 8]).slice(0, 2), [1.2, 6]);
});

test('estimateHybridCost : un clip par plan visage, une image par plan image', () => {
  const cost = estimateHybridCost(plan);
  assert.equal(cost.faceClips, 2);
  assert.equal(cost.images, 2);
  assert.equal(cost.totalUsd, 0.68);
  assert.ok(cost.voiceChars > 0);
});

test('buildFaceClipResponseFormat : champ de duree verifie en reel (chaine avec "s")', () => {
  assert.deepEqual(buildFaceClipResponseFormat(), { type: 'video', aspect_ratio: '9:16', duration: '4s', resolution: '720p' });
});

test('buildFaceClipPrompt : camera fixe, bouche fermee, vetement et coiffure precises', () => {
  const prompt = buildFaceClipPrompt({ action: 'a shrug' });
  assert.match(prompt, /Locked-off camera on a tripod/);
  assert.match(prompt, /No zoom, no push-in/);
  assert.match(prompt, /mouth stays closed/);
  assert.match(prompt, /white t-shirt/);
  assert.match(prompt, /in front of the shoulders/);
  assert.match(prompt, /a shrug/);
});

test('buildMotionFilter : un filtre par mouvement, tous differents, aucun zoom avant', () => {
  const filters = HYBRID_MOTIONS.map((motion) => buildMotionFilter(motion, 3));
  assert.equal(new Set(filters).size, HYBRID_MOTIONS.length);
  for (const filter of filters) {
    assert.match(filter, /^zoompan=/);
    assert.match(filter, /d=72:s=720x1280:fps=24/);
  }
  assert.match(buildMotionFilter('zoom-out', 2), /z='1\.15-0\.15\*/);
});

test('buildImageShotArgs / buildAssemblyArgs : la voix remplace toujours l audio des clips', () => {
  const args = buildImageShotArgs({ imagePath: 'a.png', motion: 'pan-down', seconds: 2.2, outputPath: 'o.mp4' });
  assert.ok(args.includes('-an'));
  assert.equal(args.at(-1), 'o.mp4');
  const final = buildAssemblyArgs({ listPath: 'l.txt', voicePath: 'v.m4a', outputPath: 'f.mp4' });
  assert.deepEqual(final.slice(final.indexOf('-map'), final.indexOf('-map') + 4), ['-map', '0:v', '-map', '1:a']);
});

test('buildVoiceTrackArgs : chaque phrase est calee sur la duree de son plan', () => {
  const args = buildVoiceTrackArgs({ phrasePaths: ['1.mp3', '2.mp3'], shotSeconds: [3.34, 2.19], outputPath: 'v.m4a' });
  const graph = args[args.indexOf('-filter_complex') + 1];
  assert.match(graph, /apad=whole_dur=3\.34/);
  assert.match(graph, /apad=whole_dur=2\.19/);
  assert.match(graph, /concat=n=2:v=0:a=1\[out\]/);
});

test('buildConcatList : echappe les apostrophes', () => {
  assert.equal(buildConcatList(['/tmp/a.mp4', "/tmp/it's.mp4"]), "file '/tmp/a.mp4'\nfile '/tmp/it'\\''s.mp4'");
});
