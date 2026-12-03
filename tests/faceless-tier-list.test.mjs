import test from 'node:test';
import assert from 'node:assert/strict';

import {
  TIER_FIRST_AT, TIER_LAND_SECONDS, TIER_MAX_LOGOS, TIER_MAX_PER_ROW, TIER_MAX_ROWS, flattenTiers, inkOn, lighten, rebuildTiers, sanitizeTiers,
  tierArrival, tierDefaultLabel, tierGlideFrom, tierLandingAt, tierLayout, tierListHtml, tierRowColors,
} from '../server/utils/facelessTierList.js';
import { buildFacelessPlanSystemPrompt, sanitizeFacelessPlan, sanitizeFacelessScene, MAX_SCENES } from '../server/utils/facelessPlanGenerator.js';
import { layoutFacelessTimelineFromTrack, resolveTierCues } from '../server/utils/facelessTimeline.js';
import { buildFacelessHtml, tiersAsSlideshow } from '../server/utils/facelessTemplate.js';
import { engineSfx, sceneSoundEvents } from '../server/utils/facelessSfxEvents.js';
import { finalizeSfx } from '../server/utils/facelessSfxPlan.js';
import { usedIllustrationIds } from '../server/utils/facelessMedia.js';
import { defaultFacelessStyle } from '../server/utils/facelessStyle.js';
import { FACELESS_LAYOUTS } from '../server/data/facelessCatalog.js';
import { FACELESS_SFX_PALETTES } from '../server/data/facelessSfxPalettes.js';
import { incompleteReason, sceneFieldsFor, tierLogoCount } from '../app/utils/facelessSceneFields.js';
import { MAX_PLAN_SCENES, tierStarterPlan } from '../app/utils/facelessStarterPlan.js';

const ids = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j'];
const validImage = (id) => ids.includes(id) || id.startsWith('lib-');
const illustrations = Object.fromEntries(ids.map((id) => [id, { kind: 'logo', label: id, url: 'mem://' + id }]));

const row = (label, ...images) => ({ label, items: images.map((image, k) => ({ image, at: k === 0 ? '' : 'mot' })) });

test('sanitizeTiers : limites 5 rangees / 3 par rangee / 8 au total, sans doublon, images invalides ecartees', () => {
  const many = [
    row('1', 'a', 'b', 'c', 'd'), row('2', 'e', 'f', 'g'), row('3', 'h', 'i'), row('4', 'j'), row('5', 'a'), row('6', 'b'),
  ];
  const out = sanitizeTiers(many, { validImage });
  assert.ok(out.length <= TIER_MAX_ROWS);
  assert.ok(out.every((r) => r.items.length <= TIER_MAX_PER_ROW));
  assert.ok(flattenTiers(out).length <= TIER_MAX_LOGOS);
  // un logo n apparait qu une fois
  const images = flattenTiers(out).map(({ item }) => item.image);
  assert.equal(new Set(images).size, images.length);

  const mixed = sanitizeTiers([row('1', 'a', 'zzz', 'a', 'b')], { validImage });
  assert.deepEqual(mixed[0].items.map((i) => i.image), ['a', 'b']);
});

test('sanitizeTiers : cas limites (1 seul logo, rangee vide, libelles par defaut numeriques)', () => {
  assert.deepEqual(sanitizeTiers([row('1', 'a')], { validImage }), [], 'un seul logo : le classement est refuse');
  assert.deepEqual(sanitizeTiers([row('1', 'zzz'), row('2', 'yyy')], { validImage }), []);
  assert.deepEqual(sanitizeTiers('pas un tableau', { validImage }), []);
  assert.deepEqual(sanitizeTiers(null, { validImage }), []);

  // libelles vides : numeriques ; une rangee vide est supprimee MAIS les suivantes gardent leur numero d origine
  const out = sanitizeTiers([row('', 'a'), { label: '', items: [] }, row('', 'b'), row('', 'c')], { validImage });
  assert.deepEqual(out.map((r) => r.label), ['S', 'B', 'C']);
  assert.equal(tierDefaultLabel(0), 'S');

  // libelle libre : 12 caracteres, espaces nettoyes
  const long = sanitizeTiers([row('  Incontournable absolu  ', 'a', 'b')], { validImage });
  assert.ok(long[0].label.length <= 12);
  assert.equal(long[0].label, 'Incontournab');
});

test('sanitizeFacelessScene : classement valide, noms de marques resolus, repli sur « avatar » sous 2 logos', () => {
  const ok = sanitizeFacelessScene({
    say: 'Un, Stripe. Deux, Paddle.', layout: 'tier', title: 'Outils',
    tiers: [{ label: '1', items: [{ image: 'Stripe', at: 'Stripe' }] }, { label: '', items: [{ image: 'lib-paddle', at: 'Paddle' }] }],
  }, { illustrationIds: ids, illustrations });
  assert.equal(ok.layout, 'tier');
  assert.deepEqual(ok.tiers.map((r) => r.items[0].image), ['lib-stripe', 'lib-paddle']);
  assert.equal(ok.tiers[1].label, 'A');

  const notices = [];
  const unknown = sanitizeFacelessScene({
    say: 'Un, Stripe. Deux, Zorglub.', layout: 'tier',
    tiers: [{ label: '1', items: [{ image: 'Stripe', at: 'Stripe' }] }, { label: '2', items: [{ image: 'Zorglub', at: 'Zorglub' }] }],
  }, { illustrationIds: ids, illustrations, notices });
  assert.equal(unknown.layout, 'avatar', 'un seul logo valide');
  assert.equal(unknown.tiers, undefined);
  assert.ok(notices.some((n) => n.includes('Zorglub')), 'le nom introuvable est signale');

  const none = sanitizeFacelessScene({ say: 'Texte.', layout: 'tier', tiers: [] }, { illustrationIds: ids });
  assert.equal(none.layout, 'avatar');
  // un repere `at` qui n est pas dans le texte est garde tel quel (le chronometrage le replace entre ses voisins)
  const off = sanitizeFacelessScene({ say: 'Texte.', layout: 'tier', tiers: [row('1', 'a', 'b')] }, { illustrationIds: ids });
  assert.equal(off.tiers[0].items[1].at, 'mot');
});

test('le plan nettoye garde la scene tier et ne la propose qu avec un classement (prompt)', () => {
  const plan = sanitizeFacelessPlan({ scenes: [
    { say: 'Quel outil ?', layout: 'hook', text: 'Quel outil ?' },
    { say: 'Un, a. Deux, b.', layout: 'tier', tiers: [row('1', 'a'), row('2', 'b')] },
  ] }, { illustrationIds: ids, illustrations });
  assert.equal(plan.scenes[1].layout, 'tier');
  assert.equal(plan.scenes[0].tiers, undefined);

  const prompt = buildFacelessPlanSystemPrompt({ style: defaultFacelessStyle('fenetre-orange', 'MALE'), illustrations: {} });
  assert.match(prompt, /Mise en page "tier"/);
  assert.match(prompt, /N invente JAMAIS un classement/);
  assert.ok(FACELESS_LAYOUTS.tier);
});

test('geometrie : tout tient dans la zone, rangees <= 220 px, cases sans chevauchement, quel que soit le contenu', () => {
  const boxes = [{ w: 784, h: 916 }, { w: 792, h: 900 }, { w: 792, h: 840 }, { w: 600, h: 600 }];
  for (const box of boxes) {
    for (const rows of [2, 3, 4, 5]) {
      for (const per of [1, 2, 3]) {
        const tiers = Array.from({ length: rows }, (_, r) => ({ label: String(r + 1), items: Array.from({ length: per }, (_, k) => ({ image: `i${r}${k}`, at: 0 })) }));
        const g = tierLayout(tiers, box);
        assert.equal(g.rows.length, rows);
        assert.ok(g.rowH <= 220);
        for (const r of g.rows) {
          assert.ok(r.y >= 0 && r.y + r.h <= box.h, `rangee hors zone (${rows}x${per})`);
          assert.equal(r.slots.length, per);
          for (const s of r.slots) {
            assert.ok(s.x >= g.labelW && s.x + s.size <= box.w, `case hors zone en largeur (${rows}x${per})`);
            assert.ok(s.y >= r.y && s.y + s.size <= r.y + r.h, 'case hors de sa rangee');
          }
        }
        // les rangees ne se chevauchent pas, le bac est sous la derniere et dans la zone
        for (let i = 1; i < g.rows.length; i += 1) assert.ok(g.rows[i].y >= g.rows[i - 1].y + g.rows[i - 1].h);
        const last = g.rows[g.rows.length - 1];
        assert.ok(g.bin.y >= last.y + last.h && g.bin.y + g.bin.h <= box.h && g.bin.x >= 0 && g.bin.x + g.bin.w <= box.w);
      }
    }
  }
  assert.deepEqual(tierLayout([], { w: 100, h: 100 }).rows, []);
});

test('trajectoire : le logo part du centre du bac vers le centre de sa case', () => {
  const g = tierLayout([row('1', 'a'), row('2', 'b')], { w: 784, h: 900 });
  const { dx, dy } = tierGlideFrom(g.rows[0].slots[0], g.bin);
  const slot = g.rows[0].slots[0];
  assert.ok(Math.abs(slot.x + slot.size / 2 + dx - (g.bin.x + g.bin.w / 2)) <= 1);
  assert.ok(Math.abs(slot.y + slot.size / 2 + dy - (g.bin.y + g.bin.h / 2)) <= 1);
  assert.ok(dy > 0, 'le bac est sous les rangees : le logo monte');
});

test('instants : jamais avant 0,3 s, bruitage a l arrivee + fin du glissement', () => {
  assert.equal(tierArrival(0), TIER_FIRST_AT);
  assert.equal(tierArrival(2.5), 2.5);
  assert.equal(tierLandingAt(2.5), Number((2.5 + TIER_LAND_SECONDS).toFixed(3)));
});

test('couleurs : une par rangee, derivees de l accent ; texte lisible', () => {
  const colors = tierRowColors(4, '#e8420c');
  assert.equal(colors.length, 4);
  assert.equal(colors[0], '#e8420c');
  assert.equal(new Set(colors).size, 4);
  assert.deepEqual(tierRowColors(0, '#fff'), []);
  assert.equal(lighten('#000000', 1), '#ffffff');
  assert.equal(inkOn('#ffffff'), '#0f172a');
  assert.equal(inkOn('#101010'), '#ffffff');
});

test('chronometrage : l ordre d arrivee est celui de la VOIX, pas celui des rangees (S cite en dernier)', () => {
  const words = 'En C Chargebee trop lourd En A Lemon Squeezy gere la TVA Et Stripe simple'.split(' ').map((text, i) => ({ text, start: i * 0.4, end: i * 0.4 + 0.35 }));
  const at = (text) => words.find((w) => w.text === text).start;
  const tiers = [{ label: 'S', items: [{ image: 's', at: 'Stripe' }] }, { label: 'A', items: [{ image: 'a', at: 'Lemon Squeezy' }] }, { label: 'C', items: [{ image: 'c', at: 'Chargebee' }] }];
  const flat = flattenTiers(resolveTierCues(tiers, words)).map(({ item }) => item.at);
  assert.deepEqual(flat, [at('Stripe'), at('Lemon'), at('Chargebee')]);
});

test('chronometrage : mots declencheurs apres le precedent, repere hors texte entre voisins, parts egales sans mot', () => {
  const words = 'Quel outil ? Un Stripe simple Deux Lemon Squeezy gere la TVA Trois Chargebee lourd Quatre Paddle long'.split(' ')
    .map((text, i) => ({ text, start: i * 0.4, end: i * 0.4 + 0.35 }));
  const start = (text) => words.find((w) => w.text === text).start;

  const tiers = [
    { label: '1', items: [{ image: 'a', at: 'Stripe' }] },
    { label: '2', items: [{ image: 'b', at: 'Lemon Squeezy' }] },
    { label: '3', items: [{ image: 'c', at: 'Chargebee' }, { image: 'd', at: 'introuvable' }] },
    { label: '4', items: [{ image: 'e', at: 'Paddle' }] },
  ];
  const out = resolveTierCues(tiers, words);
  const flat = flattenTiers(out).map(({ item }) => item.at);
  assert.equal(flat[0], start('Stripe'));
  assert.equal(flat[1], start('Lemon'));
  assert.equal(flat[2], start('Chargebee'));
  assert.ok(flat[3] > 0 && flat[3] <= words[words.length - 1].end, 'repere hors texte : reste dans la voix');
  // les libelles et la structure sont conserves
  assert.deepEqual(out.map((r) => r.label), ['1', '2', '3', '4']);
  assert.deepEqual(out.map((r) => r.items.length), [1, 1, 2, 1]);

  const even = flattenTiers(resolveTierCues([row('1', 'a'), row('2', 'b'), row('3', 'c')].map((r) => ({ ...r, items: r.items.map((i) => ({ ...i, at: '' })) })), words)).map(({ item }) => item.at);
  assert.equal(new Set(even).size, 3);
  assert.ok(even[0] < even[1] && even[1] < even[2] && even[2] <= words[words.length - 1].end);
});

test('timeline : les instants des logos sont relatifs a la scene', () => {
  const plan = {
    scenes: [
      { say: 'Debut. Un a puis deux b.', layout: 'tier', tiers: [{ label: '1', items: [{ image: 'a', at: 'a' }] }, { label: '2', items: [{ image: 'b', at: 'b' }] }], captions: false, items: [], sfx: [], avatar: { beats: [] } },
      { say: 'Fin.', layout: 'avatar', items: [], sfx: [], avatar: { beats: [] }, captions: false },
    ],
  };
  const track = { path: 'x', duration: 4, words: 'Debut. Un a puis deux b. Fin.'.split(' ').map((text, i) => ({ text, start: i * 0.4, end: i * 0.4 + 0.35 })) };
  const timeline = layoutFacelessTimelineFromTrack(plan, track, { leadIn: 0, gap: 0, tail: 0.5, visualLead: 0.3 });
  const first = timeline.scenes[0];
  const times = flattenTiers(first.tiers).map(({ item }) => item.at);
  assert.equal(times.length, 2);
  assert.ok(times[0] > 0 && times[1] > times[0] && times[1] < first.end - first.start);
});

test('modeles : Fenetre et Dashboard dessinent le classement, les autres retombent sur des logos sans erreur', () => {
  const scene = {
    say: 'Texte.', layout: 'tier', title: 'Outils', start: 0, end: 12, words: [], items: [], sfx: [], beats: [], captionChunks: [], avatar: { beats: [] }, bg: 'main', captions: false,
    tiers: [{ label: '1', items: [{ image: 'a', at: 1 }, { image: 'b', at: 3 }] }, { label: '2', items: [{ image: 'c', at: 6 }] }, { label: '3', items: [{ image: 'd', at: 9 }] }],
  };
  for (const preset of ['fenetre-orange', 'dashboard-bleu']) {
    for (const screen of ['none', 'computer', 'phone']) {
      const html = buildFacelessHtml({ scenes: [scene], duration: 12, voice: [], sfx: [] }, { style: { ...defaultFacelessStyle(preset, 'MALE'), screen }, illustrations });
      assert.match(html, /class="tier-board"/, `${preset}/${screen}`);
      assert.equal((html.match(/data-enter="tier-glide"/g) || []).length, 4, `${preset}/${screen} : un logo anime par logo`);
      assert.match(html, /data-from-x="-?\d+" data-from-y="-?\d+"/);
      assert.match(html, /data-at="9"/);
      assert.ok(!html.includes('data-cycle="'), 'pas de defile');
    }
  }
  const presets = ['papercraft-pastel', 'cahier-vert', 'editeur-cyan', 'brutal-fluo', 'herbier-terracotta', 'hanko-rouge', 'journal-violet'];
  for (const preset of presets) {
    const html = buildFacelessHtml({ scenes: [scene], duration: 12, voice: [], sfx: [] }, { style: defaultFacelessStyle(preset, 'MALE'), illustrations });
    assert.ok(!html.includes('tier-board'), `${preset} ne dessine pas les rangees`);
    assert.match(html, /data-cycle="a,b,c,d"|logo-tile/, `${preset} : repli en logos`);
  }
  const stacked = tiersAsSlideshow(scene, { stack: true });
  assert.equal(stacked.layout, 'slideshow');
  assert.equal(stacked.display, 'stack');
  assert.deepEqual(stacked.images.map((i) => i.id), ['a', 'b', 'c', 'd']);
  assert.equal(stacked.__orig, scene);
  assert.equal(tiersAsSlideshow(scene).display, 'replace');
});

test('rendu : des libelles et des noms tres longs ne sortent pas du HTML (echappes, limites de la zone)', () => {
  const tiers = [{ label: '<b>Incontournable</b>', items: [{ image: 'a', at: 1 }] }, { label: '2', items: [{ image: 'b', at: 2 }] }];
  const html = tierListHtml(tiers, { w: 784, h: 900 }, { fx: (inner) => inner, url: (id) => `/i/${id}.jpg`, colors: tierRowColors(2, '#4f46e5') });
  assert.ok(!html.includes('<b>Incontournable'), 'libelle echappe');
  assert.match(html, /&lt;b&gt;/);
  assert.match(html, /data-fit-w=/);
  assert.equal(tierListHtml([], { w: 10, h: 10 }, { fx: (x) => x, url: (x) => x }), '');
});

test('sons : un bruitage de placement par logo, ecart reduit entre logos d un meme classement', () => {
  const scene = { layout: 'tier', start: 0, end: 14, tiers: [{ label: '1', items: [{ image: 'a', at: 2 }] }, { label: '2', items: [{ image: 'b', at: 2.8 }, { image: 'c', at: 8 }] }] };
  const events = sceneSoundEvents(scene);
  assert.deepEqual(events.map((e) => e.role), ['place', 'place', 'place']);
  assert.deepEqual(events.map((e) => e.at), [tierLandingAt(2), tierLandingAt(2.8), tierLandingAt(8)]);

  // chaque palette a un son pour ce role
  for (const palette of Object.values(FACELESS_SFX_PALETTES)) assert.ok(palette.byRole.place, 'son de placement');
  const sfx = engineSfx([scene], defaultFacelessStyle('fenetre-orange', 'MALE'), 'tech');
  assert.equal(sfx.length, 3);
  assert.ok(sfx.every((s) => s.name === FACELESS_SFX_PALETTES.tech.byRole.place));

  // 0,8 s entre deux logos : garde (l ecart de 1,8 s ne s applique pas a un meme classement) ; meme son de suite aussi
  const kept = finalizeSfx(sfx, [{ ...scene, words: [] }], { paletteKey: 'tech' });
  assert.equal(kept.length, 3);
  // deux sons de listes a 0,8 s restent, eux, soumis a l ecart minimal
  const list = [
    { name: 'tech/terminal-blip', start: 2, scene: 0, cued: true, engine: true, role: 'item', weight: 1 },
    { name: 'tech/terminal-blip', start: 2.8, scene: 0, cued: true, engine: true, role: 'item', weight: 1 },
  ];
  assert.equal(finalizeSfx(list, [{ start: 0, end: 14, words: [] }], { paletteKey: 'tech' }).length, 1);
  // un logo de classement a 0,2 s d un autre son d un AUTRE role reste soumis a l ecart de 1,8 s
  const mixed = [
    { name: 'ui/pop', start: 2, scene: 0, cued: true, engine: true, role: 'place', weight: 1.1 },
    { name: 'tech/confirm', start: 2.2, scene: 0, cued: true, engine: true, role: 'strong', weight: 1 },
  ];
  assert.equal(finalizeSfx(mixed, [{ start: 0, end: 14, words: [] }], { paletteKey: 'tech' }).length, 1);
});

test('medias : les logos d un classement sont lus au montage (dossier et bibliotheque)', () => {
  const plan = { scenes: [{ layout: 'tier', tiers: [{ label: '1', items: [{ image: 'a' }, { image: 'lib-stripe' }] }, { label: '2', items: [{ image: 'inconnu' }] }] }] };
  const used = usedIllustrationIds(plan, illustrations);
  assert.deepEqual(used.sort(), ['a', 'lib-stripe']);
});

test('editeur : champs du classement, limites miroir du serveur, avertissement sous 2 logos', () => {
  const fenetre = sceneFieldsFor('tier', 'fenetre');
  assert.equal(fenetre.kind, 'tier');
  assert.equal(fenetre.tier.drawn, true);
  assert.equal(sceneFieldsFor('tier', 'dashboard').tier.drawn, true);
  assert.equal(sceneFieldsFor('tier', 'journal').tier.drawn, false);
  assert.equal(sceneFieldsFor('tier', 'classic').tier.drawn, false);
  assert.equal(fenetre.tier.maxRows, TIER_MAX_ROWS);
  assert.equal(fenetre.tier.maxLogos, TIER_MAX_LOGOS);
  assert.equal(fenetre.tier.maxPerRow, TIER_MAX_PER_ROW);
  assert.equal(sceneFieldsFor('hook', 'fenetre').tier, null);
  assert.ok(fenetre.tab, 'onglet de la fenetre');

  assert.equal(tierLogoCount({ tiers: [row('1', 'a', 'b'), row('2', 'a')] }), 2, 'logos distincts');
  assert.match(incompleteReason({ layout: 'tier', tiers: [row('1', 'a')] }, 'fenetre'), /au moins 2 logos/);
  assert.equal(incompleteReason({ layout: 'tier', tiers: [row('1', 'a', 'b')] }, 'fenetre'), '');
  assert.match(incompleteReason({ layout: 'tier' }, 'fenetre'), /au moins 2 logos/);
});

test('trame « classement » : accroche, classement a 4 rangees numerotees, fin ; rien n est invente', () => {
  const plan = tierStarterPlan();
  assert.deepEqual(plan.scenes.map((s) => s.layout), ['hook', 'tier', 'avatar']);
  assert.deepEqual(plan.scenes[1].tiers.map((r) => r.label), ['S', 'A', 'B', 'C']);
  assert.ok(plan.scenes[1].tiers.every((r) => r.items.length === 0));
  assert.ok(plan.scenes.length <= MAX_PLAN_SCENES && MAX_PLAN_SCENES === MAX_SCENES);
  // une trame vide ne produit aucune scene (rien a dire) : pas de depense possible sans texte
  assert.equal(sanitizeFacelessScene(plan.scenes[1], {}), null);
});

test('rebuildTiers : reconstruit les rangees depuis la liste a plat', () => {
  const tiers = [row('1', 'a', 'b'), row('2', 'c')];
  const flat = flattenTiers(tiers).map((entry) => ({ ...entry, item: { ...entry.item, at: 9 } }));
  const out = rebuildTiers(tiers, flat);
  assert.deepEqual(out.map((r) => r.items.length), [2, 1]);
  assert.ok(flattenTiers(out).every(({ item }) => item.at === 9));
  assert.equal(tiers[0].items[0].at, '', 'l original est intact');
});

test('marqueur [classe : Nom -> N] : retire de la voix, rangees par niveau, repere = mot dit juste avant', async () => {
  const { hasTierMarkers, resolveTierMarkers } = await import('../server/utils/facelessMarkers.js');
  const say = 'Un, Stripe [classe : Stripe -> S] : simple. Deux, Lemon Squeezy [classe : Lemon Squeezy -> a]. Trois, Paddle [classe : Paddle → 4] et PayPal [classe : PayPal -> C].';
  assert.equal(hasTierMarkers(say), true);
  assert.equal(hasTierMarkers('Texte [logo : Claude] sans classement.'), false);
  const out = resolveTierMarkers(say, {});
  assert.ok(!out.say.includes('[') && !out.say.includes('classe'));
  assert.equal(out.say, 'Un, Stripe: simple. Deux, Lemon Squeezy. Trois, Paddle et PayPal.');
  assert.deepEqual(out.tiers.map((r) => r.label), ['S', 'A', 'C']);
  assert.deepEqual(out.tiers[0].items, [{ image: 'lib-stripe', at: 'Stripe' }]);
  assert.deepEqual(out.tiers[1].items, [{ image: 'lib-lemonsqueezy', at: 'Lemon Squeezy' }]);
  assert.deepEqual(out.tiers[2].items.map((i) => i.image), ['lib-paddle', 'lib-paypal']);
  assert.deepEqual(out.notices, []);

  // niveau invalide et logo introuvable : signales, jamais ignores en silence
  const bad = resolveTierMarkers('Un [classe : Stripe -> 9] et Zorglub [classe : Zorglub -> 2].', {});
  assert.equal(bad.tiers.length, 0);
  assert.equal(bad.notices.length, 2);

  // dans la scene : classement complet, texte dit nettoye ; sans classement valide la scene garde sa mise en page
  const notices = [];
  const scene = sanitizeFacelessScene({ say, layout: 'avatar' }, { illustrationIds: ids, illustrations, notices });
  assert.equal(scene.layout, 'tier');
  assert.equal(scene.say, 'Un, Stripe: simple. Deux, Lemon Squeezy. Trois, Paddle et PayPal.');
  assert.deepEqual(scene.tiers.map((r) => r.label), ['S', 'A', 'C']);
  const none = sanitizeFacelessScene({ say: 'Un [classe : Zorglub -> 1].', layout: 'avatar' }, { illustrationIds: ids, illustrations, notices });
  assert.equal(none.layout, 'avatar');
  assert.ok(!none.say.includes('['));
});
