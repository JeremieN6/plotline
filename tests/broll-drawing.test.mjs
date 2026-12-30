import test from 'node:test';
import assert from 'node:assert/strict';

import {
  BROLL_COST, drawingFormat, drawingSourceKey, estimateBrollCost, isDrawingFresh, planForClaude, planWithoutThumbs, restoreDrawings, sanitizeBrollPlan, sanitizeDrawing, validateBrollPlan,
} from '../server/utils/brollPlan.js';
import { buildMotionFilter } from '../server/utils/brollFfmpeg.js';
import { buildLayerFilter, silenceDuringFullOverlays } from '../server/utils/brollLayers.js';
import { buildDrawingSystemPrompt, drawingPageHtml, generateDrawing, parseDrawingResponse, renderDrawingPng } from '../server/utils/brollDrawing.js';
import { produceBrollVideo } from '../server/utils/brollProduction.js';

const image = (extra = {}) => ({ kind: 'image', say: 'Une phrase.', motion: 'pan_right', imagePrompt: 'a desk', ...extra });
const drawn = (extra = {}) => image({ imagePrompt: '', imageSource: 'claude', drawingPrompt: 'Une conversation de groupe où Karim répond : ouais c’est lourd 🔥', motion: 'none', ...extra });

test('un ancien plan (sans source d image) ressort identique : aucun champ en plus', () => {
  const old = { title: 't', caption: '', subtitles: false, segments: [image(), { kind: 'face', say: 'ok', action: '', speech: 'voiceover', model: 'omni', overlays: [{ cue: 'ok', imagePrompt: 'a cup', seconds: 2.4 }] }] };
  const clean = sanitizeBrollPlan(old);
  assert.deepEqual(clean.segments[0], image());
  assert.deepEqual(clean.segments[1].overlays[0], { cue: 'ok', imagePrompt: 'a cup', seconds: 2.4 });
  assert.equal(Object.hasOwn(clean.segments[0], 'imageSource'), false);
});

test('source « Dessinée par Claude » : champs gardes, plein ecran seulement pour une incrustation dessinee', () => {
  const clean = sanitizeBrollPlan({ segments: [drawn(), { kind: 'face', say: 'ok', overlays: [{ cue: 'ok', imageSource: 'claude', drawingPrompt: 'Un chiffre : 49 €', size: 'full' }, { cue: 'x', imagePrompt: 'a cup', size: 'full' }] }] });
  assert.equal(clean.segments[0].imageSource, 'claude');
  assert.equal(clean.segments[0].motion, 'none');
  assert.equal(clean.segments[1].overlays[0].size, 'full');
  assert.equal(Object.hasOwn(clean.segments[1].overlays[1], 'size'), false, 'taille ignoree pour une image IA');
});

test('changer de source n efface ni la description francaise ni le dessin', () => {
  const html = '<div>Karim</div>';
  const back = sanitizeBrollPlan({ segments: [image({ drawingPrompt: 'Une conversation', drawing: { html, css: 'div{color:red}', source: 'story|Une conversation' } })] });
  assert.equal(back.segments[0].drawingPrompt, 'Une conversation');
  assert.equal(back.segments[0].drawing.html, html);
  assert.equal(back.segments[0].imageSource, undefined, 'repasse a l IA d images');
});

test('un dessin avec script, image externe ou adresse est nettoye (criterion : rien d executable)', () => {
  const drawing = sanitizeDrawing({ html: '<div onclick="x()">Salut<script>alert(1)</script><img src="https://evil.test/a.png"><a href="javascript:1">l</a></div>', css: 'div{background:url(https://evil.test/a.png)} @import "x.css";' });
  assert.ok(!/script|onclick|<img|evil|javascript/i.test(drawing.html));
  assert.ok(!/evil|@import/i.test(drawing.css));
  assert.equal(sanitizeDrawing({ html: '<script>1</script>' }), null);
  assert.equal(sanitizeDrawing({ html: '<div>x</div>', thumb: 'data:text/html;base64,AAAA' }).thumb, undefined);
});

test('aperçu a jour seulement si description ET format sont inchanges', () => {
  const key = drawingSourceKey('story', 'Une conversation');
  const item = drawn({ drawingPrompt: 'Une conversation', drawing: { html: '<div>x</div>', css: '', source: key } });
  assert.equal(isDrawingFresh(item), true);
  assert.equal(isDrawingFresh({ ...item, drawingPrompt: 'Autre' }), false);
  const overlay = { imageSource: 'claude', drawingPrompt: 'Un chiffre', drawing: { html: '<div>x</div>', source: drawingSourceKey('square', 'Un chiffre') } };
  assert.equal(isDrawingFresh(overlay, { overlay: true }), true);
  assert.equal(isDrawingFresh({ ...overlay, size: 'full' }, { overlay: true }), false, 'plein ecran = autre format = apercu perime');
  assert.equal(drawingFormat({ size: 'full' }, { overlay: true }), 'story');
  assert.equal(drawingFormat({}, { overlay: true }), 'square');
  assert.equal(drawingFormat({}, { overlay: false }), 'story');
});

test('cout : une image dessinee ne compte plus 0,05 $ ; un apercu a jour n est pas recompte', () => {
  const plain = estimateBrollCost({ segments: [image(), image(), image()] });
  const withDrawing = estimateBrollCost({ segments: [image(), image(), drawn()] });
  assert.equal(plain.imageCount, 3);
  assert.equal(withDrawing.imageCount, 2);
  assert.equal(withDrawing.drawingCount, 1);
  assert.equal(withDrawing.parts.drawings, Math.round(BROLL_COST.drawing * 100) / 100);
  const key = drawingSourceKey('story', drawn().drawingPrompt);
  const paid = estimateBrollCost({ segments: [image(), image(), drawn({ drawing: { html: '<div>x</div>', css: '', source: key } })] });
  assert.equal(paid.drawingCount, 0);
});

test('validation : une image dessinee exige sa description francaise', () => {
  const segments = [image(), image(), drawn({ drawingPrompt: '' })];
  assert.ok(validateBrollPlan({ segments }).some((error) => /dessiner/.test(error)));
  assert.deepEqual(validateBrollPlan({ segments: [image(), image(), drawn()] }), []);
});

test('revision par Claude : il ne lit pas le poids des dessins, ils reviennent si l image est inchangee', () => {
  const key = drawingSourceKey('story', 'Une conversation');
  const before = { segments: [drawn({ drawingPrompt: 'Une conversation', drawing: { html: '<div>x</div>', css: '', source: key, thumb: 'data:image/jpeg;base64,AAAA' } }), image()] };
  assert.equal(Object.hasOwn(planForClaude(before).segments[0], 'drawing'), false);
  const same = restoreDrawings({ segments: [drawn({ drawingPrompt: 'Une conversation' }), image()] }, before);
  assert.equal(same.segments[0].drawing.html, '<div>x</div>');
  const changed = restoreDrawings({ segments: [drawn({ drawingPrompt: 'Autre chose' }), image()] }, before);
  assert.equal(Object.hasOwn(changed.segments[0], 'drawing'), false);
  assert.equal(Object.hasOwn(planWithoutThumbs(before).segments[0].drawing, 'thumb'), false);
});

test('« Aucun mouvement » : image fixe, jamais proposee par la rotation automatique', () => {
  assert.match(buildMotionFilter('none', 3), /^scale=720:1280.*crop=720:1280,fps=24,format=yuv420p$/);
  const plan = sanitizeBrollPlan({ segments: [image({ motion: undefined }), image({ motion: undefined }), image({ motion: undefined }), image({ motion: undefined }), image({ motion: undefined }), image({ motion: undefined })] });
  assert.ok(plan.segments.every((segment) => segment.motion !== 'none'));
});

test('plein ecran : l image couvre la video, les sous-titres se taisent pendant', () => {
  const filter = buildLayerFilter({ windows: [{ start: 1, end: 3, full: true }, { start: 4, end: 5 }] });
  assert.match(filter, /\[1:v\]scale=720:1280:force_original_aspect_ratio=increase,crop=720:1280/);
  assert.match(filter, /overlay=0:0:enable='between\(t,1\.000,3\.000\)'/);
  assert.match(filter, /\[2:v\]scale=216:-1/);
  const chunks = [{ start: 0, end: 1.5, text: 'a' }, { start: 1.4, end: 2.2, text: 'b' }, { start: 3.5, end: 4, text: 'c' }, { start: 0.5, end: 4, text: 'long' }];
  const out = silenceDuringFullOverlays(chunks, [{ start: 1, end: 3, full: true }]);
  assert.deepEqual(out.map((chunk) => [chunk.text, chunk.start, chunk.end]), [['a', 0, 1], ['c', 3.5, 4], ['long', 0.5, 1], ['long', 3, 4]]);
  assert.equal(silenceDuringFullOverlays(chunks, [{ start: 1, end: 3 }]), chunks, 'petite incrustation : sous-titres intacts');
});

test('consignes de Claude : texte exact, format, pas de logo ; reponse lue sans HTML dangereux', () => {
  const story = buildDrawingSystemPrompt('story');
  assert.match(story, /1080 x 1920/);
  assert.match(story, /EXACTEMENT/);
  assert.match(story, /AUCUN logo/);
  assert.match(story, /260 px du bas/);
  assert.match(buildDrawingSystemPrompt('square'), /1080 x 1080[\s\S]*TRES PETITE/);
  const parsed = parseDrawingResponse('```html\n<style>.a{color:red}</style>\n<div class="a">Salut <script>1</script></div>\n```');
  assert.equal(parsed.css, '.a{color:red}');
  assert.ok(!/script/.test(parsed.html));
  assert.equal(parseDrawingResponse('désolé'), null);
  assert.match(drawingPageHtml({ html: '<div>é</div>', css: '' }, 'square'), /width:1080px;height:1080px/);
});

test('generateDrawing : jetons reels cumules, une relance si la reponse est inexploitable', async () => {
  const answers = ['Désolé, je ne peux pas.', '<style>.a{}</style><div class="a">Karim : ouais c’est lourd 🔥</div>'];
  const requests = [];
  const createMessage = async (request) => {
    requests.push(request);
    return { content: [{ type: 'text', text: answers.shift() }], usage: { input_tokens: 700, output_tokens: 1500 } };
  };
  const result = await generateDrawing({ description: 'Une conversation', format: 'story', createMessage });
  assert.match(result.html, /Karim : ouais c’est lourd 🔥/);
  assert.equal(requests.length, 2);
  assert.equal(result.usage.calls, 2);
  assert.equal(result.usage.inputTokens, 1400);
  assert.equal(result.usage.outputTokens, 3000);
  assert.ok(result.usage.costUsd > 0);
  await assert.rejects(() => generateDrawing({ description: '  ', createMessage }), /vide/);
});

test('rendu reel : accents et emoji, script et image externe sans effet', async () => {
  const png = await renderDrawingPng({ html: '<div style="width:1080px;height:1080px;background:#111;color:#fff;font-size:80px">é à ç 🔥<script>1</script><img src="https://evil.test/a.png"></div>', css: '' }, 'square');
  assert.equal(png.subarray(1, 4).toString(), 'PNG');
  const { default: sharp } = await import('sharp');
  const meta = await sharp(png).metadata();
  assert.deepEqual([meta.width, meta.height], [1080, 1080]);
});

test('production : une image dessinee passe par le dessin (jamais par l IA d images), apercu a jour rendu tel quel', async () => {
  const log = [];
  const key = drawingSourceKey('story', 'Une conversation');
  const plan = {
    title: 't', caption: '', subtitles: false,
    segments: [
      drawn({ drawingPrompt: 'Une conversation', drawing: { html: '<div>x</div>', css: '', source: key } }),
      image(),
      drawn({ say: 'Troisième.', drawingPrompt: 'Un chiffre' }),
    ],
  };
  const deps = {
    synthesize: async ({ text }) => { log.push(['voix', text]); return { audio: Buffer.from('mp3') }; },
    generateImage: async (prompt, parts, options) => { log.push(['image', options.aspectRatio]); return { data: Buffer.from('png').toString('base64'), mimeType: 'image/png' }; },
    drawImage: async ({ item, overlay }) => { log.push(['dessin', item.drawingPrompt, overlay, isDrawingFresh(item, { overlay })]); return Buffer.from('png'); },
    runFfmpeg: async (args) => { log.push(['ffmpeg', args[args.length - 1].split(/[\\/]/).pop()]); },
    probeDuration: async () => 3,
    measureLoudness: async () => null,
    readFile: async () => Buffer.from('final'),
    writeFile: async () => {},
  };
  await produceBrollVideo({ plan, persona: null, voiceId: 'v', strategy: 'single', deps });
  assert.deepEqual(log.filter((entry) => entry[0] === 'image'), [['image', '9:16']], 'une seule image IA : le plan 2');
  assert.deepEqual(log.filter((entry) => entry[0] === 'dessin').map((entry) => [entry[1], entry[2], entry[3]]), [['Une conversation', false, true], ['Un chiffre', false, false]]);
});
