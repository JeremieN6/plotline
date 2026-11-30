import test from 'node:test';
import assert from 'node:assert/strict';

import { canOpen } from '../server/utils/facelessTemplateDashboard.js';
import { buildFacelessHtml } from '../server/utils/facelessTemplate.js';
import { defaultFacelessStyle } from '../server/utils/facelessStyle.js';
import { voiceLeadOptions } from '../server/utils/facelessVideoJob.js';
import { buildScenePreviewPage } from '../server/utils/facelessPreview.js';

const scene = (extra = {}) => ({
  say: 'Un texte dit.', layout: 'hook', text: 'Il a payé un produit **cassé**', start: 0, end: 3, words: [], items: [], sfx: [], beats: [], captionChunks: [], avatar: { beats: [{ at: 0, expr: 'surprised' }] }, bg: 'main', captions: false, ...extra,
});
const style = defaultFacelessStyle('dashboard-bleu', 'MALE', { avatar: 'svg' });
const page = (scenes, options = {}) => buildFacelessHtml({ scenes, duration: 6, voice: [], sfx: [] }, { style, ...options });
const markup = (html) => html.slice(html.indexOf('<body>'), html.indexOf('<div id="captions">'));

test('ouverture : seules les mises en page de texte qui ont quelque chose a ecrire, sans perdre les comparaisons', () => {
  for (const layout of ['hook', 'title', 'avatar']) assert.equal(canOpen(scene({ layout })), true);
  for (const layout of ['list', 'word', 'stat', 'photo', 'logo']) assert.equal(canOpen(scene({ layout })), false);
  assert.equal(canOpen(scene({ text: '', title: '' })), false);
  assert.equal(canOpen(scene({ compare: [{ label: 'a', value: '1' }, { label: 'b', value: '2' }] })), false);
});

test('ouverture : a la premiere image la phrase est entiere (aucun mot qui attend la voix) et l avatar est en place', () => {
  const html = markup(page([scene()]));
  assert.match(html, /class="gh op"/);
  assert.match(html, /<span class="okw">cassé<\/span>/);
  assert.doesNotMatch(html, /class="wd/);
  assert.doesNotMatch(html, /data-enter="rise-soft"/);
  const entries = [...html.matchAll(/data-enter="([a-z-]+)" data-at="([\d.]+)"/g)];
  assert.equal(entries.length, 2);
  assert.ok(entries.every(([, enter, at]) => enter === 'instant' && Number(at) === 0));
});

test('ouverture : la deuxieme scene et l apercu d une scene qui n est pas la premiere gardent leur dessin', () => {
  const two = markup(page([scene(), scene({ start: 3, end: 6 })]));
  assert.equal(two.split('class="gh op"').length, 2);
  assert.doesNotMatch(markup(page([scene()], { opening: false })), /class="gh op"/);
  const preview = (opening) => buildScenePreviewPage(scene(), { style, opening }).html;
  assert.match(markup(preview(true)), /class="gh op"/);
  assert.doesNotMatch(markup(preview(false)), /class="gh op"/);
});

test('ouverture : la voix demarre sans blanc en Dashboard seulement', () => {
  assert.deepEqual(voiceLeadOptions(style), { leadIn: 0 });
  assert.deepEqual(voiceLeadOptions(defaultFacelessStyle('cahier-bleu', 'MALE')), {});
});
