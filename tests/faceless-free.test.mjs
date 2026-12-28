import { engineSfx } from '../server/utils/facelessSfxEvents.js';
import { finalizeSfx } from '../server/utils/facelessSfxPlan.js';
import { freeCueSounds } from '../server/utils/facelessFree.js';
import test from 'node:test';
import assert from 'node:assert/strict';

import { freeCueWords, freeGeometry, parseFreeResponse, sanitizeFreeCss, sanitizeFreeHtml, splitKeyframes } from '../server/utils/facelessFree.js';
import { generateFreePlan, resolveFreeModel, reviseFreePlan } from '../server/utils/facelessFreeGenerator.js';
import { sanitizeFacelessPlan } from '../server/utils/facelessPlanGenerator.js';
import { normalizeFacelessStyle } from '../server/utils/facelessStyle.js';
import { layoutFacelessTimelineFromTrack } from '../server/utils/facelessTimeline.js';

const style = normalizeFacelessStyle({});
const packEntries = { sad: { mode: 'head', url: 'https://x/sad.png' }, 'body-shrug': { mode: 'body', url: 'https://x/shrug.png' } };

test('le HTML compose ne peut rien executer ni charger', () => {
  const html = sanitizeFreeHtml('<div class="fx s1-a" onclick="x()" style="background:url(https://evil/a.png)">A<script>alert(1)</script>'
    + '<img src="x" onerror="y()"><iframe src="file:///etc/passwd"></iframe><a href="javascript:z()">lien</a><svg><circle cx="1" cy="1" r="1" fill="url(#g)"/></svg> 2 < 3</div>');
  for (const forbidden of ['script', 'onclick', 'onerror', '<img', 'iframe', 'evil', 'javascript', 'href', '"fx']) assert.ok(!html.includes(forbidden), forbidden);
  assert.ok(html.includes('class="s1-a"'));
  assert.ok(html.includes('fill="url(#g)"'));
  assert.ok(html.includes('2 &lt; 3'));
});

test('le CSS compose perd imports, urls externes et balises', () => {
  const css = sanitizeFreeCss('@import url(https://evil/x.css); .a{background:url("https://evil/y");mask:url(#m)} </style><script>');
  assert.ok(!css.includes('evil') && !css.includes('<') && !css.includes('@import'));
  assert.ok(css.includes('url(#m)'));
});

test('les keyframes sortent de la portee, les accolades restent equilibrees', () => {
  const { keyframes, rest } = splitKeyframes('.a{x:1}@keyframes s1{from{o:0}to{o:1}}.b{y:2}} .c{z:3');
  assert.equal(keyframes, '@keyframes s1{from{o:0}to{o:1}}');
  assert.equal(rest, '.a{x:1}.b{y:2} .c{z:3}');
});

test('l avatar en buste reduit la place de l ecran', () => {
  assert.ok(freeGeometry('body', 'none').scale < freeGeometry('head', 'none').scale);
  assert.ok(freeGeometry('body', 'computer').window.screenHeight < freeGeometry('none', 'computer').window.screenHeight);
  assert.equal(freeGeometry('none', 'none').window, null);
});

const REPLY = `TITRE: Quota
LEGENDE: Une ligne.
=== ECRAN 1
SAY: Vérifie ce que consomme ton app.
POSE: body-shrug
CADRE: aucun
FOND: main
IDEE: jauge
<style>.s1{top:1px}</style>
<div class="s1">A</div>
=== ECRAN 2
SAY: Elle a vidé 80 % du quota.
POSE: inconnue
CADRE: ordinateur
IDEE: réservoir
<style></style>
<div>B</div>
=== ECRAN 3
SAY: coupé
<style>.x{`;

test('la reponse est lue bloc par bloc, un bloc coupe est ignore', () => {
  const parsed = parseFreeResponse(REPLY);
  assert.equal(parsed.title, 'Quota');
  assert.equal(parsed.caption, 'Une ligne.');
  assert.deepEqual(parsed.scenes.map((s) => [s.pose, s.screen]), [['body-shrug', 'none'], ['inconnue', 'computer']]);
});

const reply = (text) => ({ content: [{ type: 'text', text }] });

test('le plan compose corrige les defauts mesures, puis survit au nettoyage du plan', async () => {
  const answers = [REPLY, '=== ECRAN 2\nSAY: x\n<style></style>\n<div>B corrige</div>'];
  let checks = 0;
  const plan = await generateFreePlan({
    idea: 'quota', style, packEntries,
    createMessage: async () => reply(answers.shift()),
    check: async (pages) => { checks += 1; return pages.map((_, i) => (checks === 1 && i === 1 ? ['trop de vide'] : [])); },
  });
  assert.equal(plan.scenes.length, 2);
  assert.equal(plan.scenes[1].html, '<div>B corrige</div>');
  assert.equal(plan.scenes[1].say, 'Elle a vidé 80 % du quota.');
  assert.deepEqual(plan.scenes[0].avatar, { expr: 'body-shrug', beats: [{ at: 0, expr: 'body-shrug' }] });
  assert.deepEqual(plan.scenes[1].avatar, { hidden: true });
  const again = sanitizeFacelessPlan(plan, { packIds: Object.keys(packEntries) });
  assert.deepEqual(again.scenes, plan.scenes);
});

test('une retouche ne change que les ecrans renvoyes', async () => {
  const plan = await generateFreePlan({ idea: 'quota', style, packEntries, createMessage: async () => reply(REPLY), check: async (pages) => pages.map(() => []) });
  const next = await reviseFreePlan({
    plan, instruction: 'change le deuxieme', style, packEntries,
    createMessage: async () => reply('=== ECRAN 2\nSAY: \nPOSE: sad\nCADRE: aucun\n<style></style>\n<div>C</div>'),
    check: async (pages) => pages.map(() => []),
  });
  assert.equal(next.scenes[0].html, plan.scenes[0].html);
  assert.equal(next.scenes[1].html, '<div>C</div>');
  assert.equal(next.scenes[1].say, plan.scenes[1].say);
  assert.equal(next.scenes[1].avatar.expr, 'sad');
});

test('le modele choisi est celui envoye a Claude, jamais un identifiant libre', async () => {
  assert.equal(resolveFreeModel('sonnet'), 'claude-sonnet-5-6');
  assert.equal(resolveFreeModel('opus'), 'claude-opus-5-6');
  assert.equal(resolveFreeModel('claude-autre'), resolveFreeModel(undefined));
  let asked = '';
  await generateFreePlan({ idea: 'quota', style, packEntries, model: 'opus', createMessage: async (request) => { asked = request.model; return reply(REPLY); }, check: async (pages) => pages.map(() => []) });
  assert.equal(asked, 'claude-opus-5-6');
});

test('un element marque data-at est cale sur le mot dit', () => {
  const html = sanitizeFreeHtml('<div data-at="quota">A</div><p data-at="absent">B</p><i data-at="quota">C</i>');
  assert.deepEqual(freeCueWords(html), ['quota', 'absent']);
  const plan = { scenes: [{ layout: 'free', say: 'Elle a vidé le quota.', html, items: [], sfx: [], avatar: { hidden: true } }] };
  const words = ['Elle', 'a', 'vidé', 'le', 'quota.'].map((text, i) => ({ text, start: i, end: i + 0.8 }));
  const [scene] = layoutFacelessTimelineFromTrack(plan, { path: 'x', duration: 5, words }, { leadIn: 0, visualLead: 0 }).scenes;
  assert.deepEqual(scene.cues, [{ word: 'quota', at: 4 }, { word: 'absent', at: 0 }]);
});

test('ecran compose : un son au changement d ecran et a chaque apparition calee, rien sur le premier ecran', () => {
  const scenes = [
    { layout: 'free', start: 0, end: 4, cues: [{ word: 'un', at: 2 }] },
    { layout: 'free', start: 4, end: 10, cues: [{ word: 'deux', at: 0 }, { word: 'trois', at: 2.5 }] },
    { layout: 'free', start: 10, end: 14, cues: [] },
  ];
  const events = engineSfx(scenes, { template: 'dashboard' }, 'tech');
  assert.deepEqual(events.map((e) => e.start), [4.05, 6.5]);
  const kept = finalizeSfx(events, scenes, { paletteKey: 'tech' });
  assert.deepEqual(kept.map((e) => [e.name, e.gain]), [['transitions/whoosh-short', 0.35], ['tech/terminal-blip', 0.5]]);
});

test('ecran compose : le son suit le sens du mot, les sons neutres alternent', () => {
  assert.deepEqual(freeCueSounds('<div data-at="bug" data-son="erreur">x</div><p data-son="argent" data-at="euros">y</p><i data-at="rien" data-son="boum">z</i>'), { bug: 'error', euros: 'money' });
  const at = (s, sound) => ({ word: 'm', at: s, ...(sound ? { sound } : {}) });
  const scenes = [{ layout: 'free', start: 0, end: 30, cues: [at(2), at(4), at(6), at(8, 'error'), at(10, 'error')] }];
  const events = engineSfx([{ layout: 'title', start: 0, end: 0 }, ...scenes], { template: 'dashboard' }, 'tech').filter((e) => e.role !== 'chapter');
  const names = finalizeSfx(events.map((e) => ({ ...e, scene: 0 })), scenes, { paletteKey: 'tech' }).map((e) => e.name);
  assert.deepEqual(names.slice(0, 4), ['tech/terminal-blip', 'ui/pop', 'girly/mouse-click-soft', 'tech/error-buzz']);
  assert.notEqual(names[4], 'tech/error-buzz');
});

test('un dessin reutilise (<use>) est garde, seulement vers une ancre du meme ecran', () => {
  const html = sanitizeFreeHtml('<svg><defs><path id="s1-p" d="M0 0L9 9"/></defs><use href="#s1-p" class="s1-f"/><use xlink:href="#s1-p" x="4"/>'
    + '<use href="https://evil/a.svg#x"/><use href="data:image/svg+xml,x"/><use href="//evil/b#x"/></svg>');
  assert.equal(html.match(/<use href="#s1-p"/g).length, 2);
  assert.ok(html.includes('class="s1-f"') && html.includes('x="4"'));
  assert.ok(!html.includes('evil') && !html.includes('data:'));
  assert.ok(!sanitizeFreeHtml('<circle href="#a" r="1"/>').includes('href'));
  assert.equal(sanitizeFreeHtml('<pre class="s1-code">a</pre>'), '<pre class="s1-code">a</pre>');
});
