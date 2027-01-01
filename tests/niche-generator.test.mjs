import test from 'node:test';
import assert from 'node:assert/strict';

import { PERSONALITY_BLOCKS } from '../server/data/personalityBlocks.js';
import { hasWrittenPersonality } from '../server/utils/personality.js';
import { buildPersonalityBrief } from '../server/utils/personalityBrief.js';
import { buildNicheFacts } from '../server/utils/nicheFacts.js';
import {
  NICHE_ANGLES,
  NICHE_MAX,
  buildNicheSystemPrompt,
  buildNicheUserPrompt,
  drawTerritories,
  generateNiches,
  isGenericNiche,
  nicheIssues,
  nicheToEditorialFields,
  normalizeNicheProposal,
  parseNicheProposal,
} from '../server/utils/nicheGenerator.js';
import { saveNicheDetails } from '../server/utils/nicheStore.js';

const TOPICS = ['valise', 'tarif', 'reveil', 'montage', 'contrat', 'metro', 'facture', 'cafe', 'lumiere', 'silence'];
const proposal = (niche, extra = {}) => ({
  niche,
  audience: 'Des jeunes de 20 à 30 ans qui se lancent à leur compte',
  pointOfView: 'Travailler moins est un choix, pas un échec',
  pillars: ['Les prix', 'Les ratés', 'Le bureau du jour', 'Les clients', 'Les outils'],
  postIdeas: TOPICS.map((topic) => `Mon histoire de ${topic}`),
  monetization: 'Des marques de matériel de bureau',
  risk: 'Un public déjà très sollicité',
  ...extra,
});
const answer = (niche, extra) => `Voici :\n${JSON.stringify(proposal(niche, extra))}`;
/** Faux client : `reply(angle, essai)` renvoie le texte de chaque appel, ou leve une erreur. */
const fakeClient = (reply) => {
  const calls = [];
  return { calls, messages: { async create(params) {
    calls.push(params);
    const angle = NICHE_ANGLES.find((item) => params.system.includes(item.hint)).key;
    return { content: [{ type: 'text', text: reply(angle, params.messages.length > 1 ? 2 : 1) }], usage: { input_tokens: 10, output_tokens: 20 } };
  } } };
};
const NICHES = { safe: 'Travailler à son compte depuis un petit appartement', original: 'Réparer les objets que les autres jettent', business: 'Voyager léger avec une seule valise cabine' };

test('une niche vague est refusée, une niche précise est acceptée', () => {
  for (const vague of ['lifestyle', 'Mode et beauté', 'voyage, luxe', '', 'Influenceuse lifestyle']) assert.equal(isGenericNiche(vague), true, vague);
  for (const precise of ['Vie de créatrice indépendante : le travail derrière les jolies photos', 'Restaurer des radios anciennes']) assert.equal(isGenericNiche(precise), false, precise);
});

test('la niche ne contient ni virgule ni tiret de ponctuation et tient dans le champ', () => {
  const { niche } = normalizeNicheProposal(proposal(`Coudre, réparer et porter — sans acheter de neuf pendant une année entière et même un peu plus longtemps.`));
  assert.ok(!/[,;—]/.test(niche));
  assert.ok(niche.length <= NICHE_MAX);
});

test('thèmes et idées en double : la proposition est refusée', () => {
  assert.deepEqual(nicheIssues(normalizeNicheProposal(proposal('Réparer les objets jetés'))), []);
  const issues = nicheIssues(normalizeNicheProposal(proposal('Réparer les objets jetés', { pillars: ['Les prix', 'les prix', 'Les ratés', 'Les clients', 'Les outils'] })));
  assert.equal(issues.length, 1);
});

test('lecture : texte autour du JSON accepté, accents obligatoires', () => {
  assert.deepEqual(parseNicheProposal(answer(NICHES.safe)).issues, []);
  assert.equal(parseNicheProposal('rien').proposal, null);
  const flat = JSON.parse(JSON.stringify(proposal(NICHES.safe)).normalize('NFD').replace(/[\u0300-\u036f]/g, ''));
  assert.match(parseNicheProposal(JSON.stringify(flat)).issues.join(), /accents/);
});

test('une carte par angle ; seule la carte ratée est relancée', async () => {
  const client = fakeClient((angle, attempt) => answer(angle === 'safe' && attempt === 1 ? 'lifestyle' : NICHES[angle]));
  const result = await generateNiches({}, { client });
  assert.deepEqual(result.proposals.map((item) => item.key), ['safe', 'original', 'business']);
  assert.equal(client.calls.length, 4);
  assert.equal(result.usage.calls, 4);
});

test('une panne ou un doublon n empêche pas les autres cartes', async () => {
  const broken = fakeClient((angle) => { if (angle === 'safe') throw new Error('panne'); return answer(NICHES[angle]); });
  assert.equal((await generateNiches({}, { client: broken })).proposals.length, 2);
  const twin = fakeClient((angle) => answer(angle === 'original' ? NICHES.safe : NICHES[angle]));
  assert.equal((await generateNiches({}, { client: twin })).proposals.length, 2);
  await assert.rejects(generateNiches({}, { client: fakeClient(() => { throw new Error('panne'); }) }), (error) => error.isNicheError && error.status === 503);
  await assert.rejects(generateNiches({}, { client: fakeClient(() => '{}') }), (error) => error.isNicheError && error.status === 502 && error.usage.calls === 6);
});

test('point de départ du créateur prioritaire, pistes au hasard seulement sans idée', () => {
  const withLead = buildNicheUserPrompt({ lead: 'le café', territory: 'danse', avoid: ['Déjà vue'] });
  assert.match(withLead, /le café/);
  assert.ok(!withLead.includes('danse'));
  assert.match(withLead, /Déjà vue/);
  assert.match(buildNicheUserPrompt({ territory: 'danse' }), /danse/);
  assert.equal(new Set(drawTerritories(3, () => 0)).size, 3);
});

test('le style et le physique ne sont jamais transmis', () => {
  const prompt = buildNicheUserPrompt({ name: 'Mika', style: 'gothique', gender: 'MALE', silhouette: 'SLIM' });
  assert.ok(!/gothique|SLIM/.test(prompt));
  assert.match(prompt, /au masculin/);
});

test('règles : le physique n est jamais un critère, pas de faux expert', () => {
  const prompt = buildNicheSystemPrompt();
  assert.match(prompt, /JAMAIS son physique/);
  assert.match(prompt, /aucun conseil médical, juridique ou financier/);
  const facts = buildNicheFacts({ blocks: { identity: { occupation: { value: 'Libraire' } }, appearance: { traits: { value: 'Grande et blonde' } } } });
  assert.deepEqual(facts, ['Métier : Libraire']);
});

test('public et thèmes choisis : rangés dans la fiche sans toucher au reste', async () => {
  let saved = null;
  const stored = { kind: 'PERSONA', blocks: { voice: { tone: { value: 'Direct', origin: 'user' } } } };
  const prisma = { profile: {
    async findFirst({ where }) { return where.userId === 'u1' ? { id: 'p1', profileType: 'PERSONA', personality: stored } : null; },
    async update({ data }) { saved = data.personality; },
  } };
  const details = { audience: 'Les débutants', pillars: ['Les prix', 'Les ratés'] };
  assert.equal(await saveNicheDetails(prisma, { profileId: 'p1', userId: 'autre', details }), false);
  assert.equal(await saveNicheDetails(prisma, { profileId: 'p1', userId: 'u1', details: {} }), false);
  assert.equal(saved, null);
  assert.equal(await saveNicheDetails(prisma, { profileId: 'p1', userId: 'u1', details }), true);
  assert.equal(saved.blocks.voice.tone.value, 'Direct');
  assert.deepEqual(saved.blocks.editorial.contentPillars, { value: ['Les prix', 'Les ratés'], origin: 'user' });
  assert.match(buildPersonalityBrief(saved), /Public visé : Les débutants/);
});

test('une niche seule n est pas encore une personnalité', () => {
  const blocks = { editorial: nicheToEditorialFields({ audience: 'Tous', pillars: ['Un thème'] }) };
  assert.equal(hasWrittenPersonality({ blocks }), false);
  assert.equal(hasWrittenPersonality({ blocks: { ...blocks, voice: { tone: { value: 'x' } } } }), true);
  assert.equal(hasWrittenPersonality(null), false);
});

test('le champ Public visé n existe que pour un persona', () => {
  const has = (kind) => PERSONALITY_BLOCKS[kind].some((block) => block.key === 'editorial' && block.fields.some((field) => field.key === 'audience'));
  assert.deepEqual(['PERSONA', 'BRAND', 'ACTIVITY'].map(has), [true, false, false]);
});
