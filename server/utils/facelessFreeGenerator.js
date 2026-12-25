// Scenes libres : Claude compose chaque ecran, un controle automatique mesure la mise en page dans
// Chromium et lui renvoie les defauts a corriger. Aucun autre fournisseur : ni voix, ni image.
import Anthropic from '@anthropic-ai/sdk';

import { AVATAR_PACK_CATALOG } from '../data/facelessAvatarCatalog.js';
import { FACELESS_FONTS } from '../data/facelessThemes.js';
import { FREE_LAYOUT, FREE_SAFE, declarations, freeVars, parseFreeResponse, sanitizeFreeCss, sanitizeFreeHtml } from './facelessFree.js';
import { OPENING_TEMPLATES, hasOpening, withOpeningChoice } from './facelessOpening.js';
import { describeFacelessPersona, facelessPlanModel, sanitizeFacelessPlan, toneTagPromptLines, directionBlock } from './facelessPlanGenerator.js';
import { checkFreePages } from './facelessRenderer.js';
import { TEXT_STYLE_PROMPT_LINES } from './textStyleRules.js';

const MAX_TOKENS = 64000;
const MAX_FIX_PASSES = 2;
const WORDS_PER_SECOND = 2.5;

// Choix propose sous la case : le navigateur envoie la cle, jamais un identifiant de modele.
const FREE_MODELS = { sonnet: 'claude-sonnet-5-6', opus: 'claude-opus-5-5' };
export const resolveFreeModel = (key) => (Object.hasOwn(FREE_MODELS, key) ? FREE_MODELS[key] : facelessPlanModel());

function poseLines(packEntries) {
  const ids = Object.keys(packEntries || {});
  if (!ids.length) return ['Aucun avatar disponible : ecris toujours POSE: aucune.'];
  const described = ids.map((id) => {
    const known = AVATAR_PACK_CATALOG.find((entry) => entry.id === id);
    return `${id} (${packEntries[id].mode === 'body' ? 'buste' : 'tete'}${known ? `, ${known.label}` : ''})`;
  });
  return [
    'AVATAR DU CREATEUR (champ POSE)',
    `Poses disponibles : ${described.join(' ; ')}.`,
    '- Choisis pour CHAQUE ecran ce qui sert le mieux : un buste quand le geste apporte quelque chose (montrer, reflechir, hausser les epaules), une tete quand l ecran a besoin de place, "aucune" quand l avatar gene.',
    '- L expression doit correspondre au SENS de la phrase : jamais de joie sur un probleme. Varie d un ecran a l autre.',
  ];
}

export function buildFreeSystemPrompt({ targetSeconds = 30, persona = null, style, packEntries = null, toneTags = false, openingPhrase = true } = {}) {
  const words = Math.round(targetSeconds * WORDS_PER_SECOND);
  return [
    'Tu es le monteur d une video verticale sans visage filme (1080 x 1920). Tu ecris le script de la voix ET tu COMPOSES chaque ecran toi-meme en HTML + CSS + SVG.',
    ...[describeFacelessPersona(persona)].filter(Boolean),
    `Direction artistique : ${style?.name || 'principale'}.${style?.rules ? ` Regles de montage du createur : ${style.rules}` : ''}`,
    '',
    'CE QUI COMPTE',
    '- Chaque ecran MONTRE l idee de la phrase avec une mise en scene propre a CETTE phrase (objet, interface, schema, metaphore visuelle, elements qui s accumulent ou se transforment), jamais un simple texte dans une boite. Invente : deux ecrans ne doivent pas avoir la meme composition.',
    '- UN seul exemple concret suit toute la video (un meme projet, une meme application) : chaque ecran le fait avancer, au lieu d illustrer sa phrase avec des elements generiques (barres grises, « Ton app »). Cet exemple est une illustration : ne lui prete aucun chiffre ni resultat presente comme reel.',
    `- Environ ${words} mots au total (${targetSeconds} s). Un nouvel ecran tous les 6 a 10 mots.`,
    '- Si le createur fournit deja le script, garde ses phrases MOT POUR MOT et ne fais que le decouper.',
    '- N invente aucun fait, chiffre ou nom absent de ce qu il fournit.',
    ...(toneTags ? toneTagPromptLines() : []),
    ...TEXT_STYLE_PROMPT_LINES,
    '',
    'REGLES TECHNIQUES',
    '- Chaque ecran : des elements en position absolue dans un plan de 1080 x 1920. Aucun <script>, aucune ressource externe, aucune balise <img>.',
    `- Zone utile : x de ${FREE_SAFE.left} a ${FREE_SAFE.right}, y de ${FREE_SAFE.top} a ${FREE_SAFE.bottom}. Remplis-la (au moins 75 % de la hauteur) et centre la composition. Le reste est reserve aux sous-titres et a l avatar : n y mets rien.`,
    '- Couleurs et polices : UNIQUEMENT les variables var(--bg) (fond), var(--ink) (texte sur le fond), var(--card) et var(--cardink) (carte et son texte), var(--accent), var(--ink2), var(--line), var(--danger), var(--ok), var(--r), var(--shadow), var(--font), var(--mono). Ne peins pas le fond de la page.',
    '- Lu sur un telephone : texte court, jamais la phrase entiere, titres de 72 px au moins, tout autre texte de 40 px au moins (28 px seulement pour un detail qu on n a pas besoin de lire). Peu d elements, mais grands.',
    '- Pas de fenetre dans une fenetre : n imbrique pas de cadres les uns dans les autres.',
    '- Animations d entree en CSS (@keyframes), moins de 2 s, etat final lisible. Un element purement decoratif porte data-deco.',
    '- CALAGE SUR LA VOIX : tout element qui illustre un mot porte data-at="mot", recopie EXACTEMENT depuis le SAY de cet ecran (un a trois mots consecutifs). Il reste cache jusqu a ce que le mot soit dit, puis son animation demarre : delais de 0,3 s au plus. Pas sur le tout dernier mot du SAY : l element ne resterait qu un instant. Le fond de la composition (ce qui est la des le debut) ne porte pas data-at : l ecran n est jamais vide au depart.',
    '- SON : sur un element qui porte data-at et dont le mot a une couleur claire, ajoute data-son avec UNE de ces valeurs : erreur, bonne-nouvelle, argent, idee, urgence, ecriture, revelation. Choisis d apres le SENS de la phrase, pas d apres le dessin. Dans le doute, n en mets pas : un son neutre est joue tout seul.',
    '- Prefixe TOUTES les classes, les identifiants et les @keyframes par s suivi du numero de l ecran (s3-carte).',
    '- CSS compact : 2 500 caracteres au plus par ecran.',
    '- CADRE: aucun par defaut. CADRE: ordinateur seulement quand il faut REGARDER un site ou une interface pour comprendre la phrase, sur 3 ecrans au plus par video. Avec ce cadre, ne dessine pas toi-meme de barre ni de fenetre de navigateur.',
    '',
    ...poseLines(packEntries),
    ...(!openingPhrase ? [
      '',
      'OUVERTURE (ECRAN 1)',
      'Le createur ne veut PAS d ecran titre : l ECRAN 1 ne montre ni grande carte ni phrase ecrite en entier. Il montre quelque chose EN TRAIN D AGIR (une interface, une alerte, une action) deja visible a la premiere image, qui bouge tout de suite : aucun data-at sur son element principal. SAY : une accroche de 12 mots au plus.',
    ] : OPENING_TEMPLATES.includes(style?.template) ? [
      '',
      'OUVERTURE (ECRAN 1)',
      'L outil affiche lui-meme le SAY de l ECRAN 1 en tres grand avec l avatar : ce SAY est une accroche de 12 mots au plus qui donne envie de rester, POSE en buste si possible, et un dessin tres simple (il ne sera pas montre).',
    ] : []),
    '',
    'FORMAT DE REPONSE, sans rien d autre (ni JSON, ni balises markdown) :',
    'TITRE: titre court de la video',
    'LEGENDE: legende de publication (2 a 4 lignes)',
    '=== ECRAN 1',
    'SAY: le texte dit pendant cet ecran (une seule ligne)',
    'POSE: identifiant de pose ou aucune',
    'CADRE: aucun ou ordinateur',
    'FOND: main, alt ou dark',
    'IDEE: ce que l ecran montre, en une phrase',
    '<style>...</style>',
    '<div>...</div>',
    '=== ECRAN 2',
    '...',
  ].join('\n');
}

function userPrompt(idea, sourceText, direction) {
  return [
    `Idee ou script de la video :\n${String(idea || '').trim()}`,
    ...(String(sourceText || '').trim() ? [`\nTexte source (matiere premiere) :\n${String(sourceText).trim()}`] : []),
    ...directionBlock(direction),
  ].join('\n');
}

/** Page autonome d un ecran (composition 1080 x 1920 non reduite), pour la mesure. */
function checkPage(scene, style) {
  const font = FACELESS_FONTS[style.font] || FACELESS_FONTS.fredoka;
  const vars = freeVars(style, scene.bg, { font: font.family, mono: 'monospace' });
  return `<!doctype html><html><head><meta charset="utf-8"><style>@font-face{font-family:"${font.family}";src:url("https://faceless.assets/${font.file}") format("truetype");font-weight:${font.weights}}*{box-sizing:border-box;margin:0;padding:0}body{width:1080px;height:1920px;overflow:hidden;background:var(--bg)}:root{${declarations(vars)}}.free-stage{position:relative;width:1080px;height:1920px;color:var(--ink);font-family:var(--font)}${sanitizeFreeCss(scene.css)}</style></head><body><div class="free-stage">${sanitizeFreeHtml(scene.html)}</div></body></html>`;
}

async function askClaude({ system, messages, model, apiKey, createMessage }) {
  const key = String(apiKey || process.env.ANTHROPIC_API_KEY || '').trim();
  if (!createMessage && !key) throw new Error('ANTHROPIC_API_KEY non configuree');
  const request = { model: resolveFreeModel(model), max_tokens: MAX_TOKENS, system, messages };
  // En flux : la reponse est longue (plusieurs minutes), une requete simple serait coupee.
  const response = await (createMessage ? createMessage(request) : new Anthropic({ apiKey: key }).messages.stream(request).finalMessage());
  console.log(`[faceless-free] modele=${request.model} fin=${response?.stop_reason} jetons=${response?.usage?.input_tokens}/${response?.usage?.output_tokens}`);
  return (response?.content || []).filter((block) => block?.type === 'text').map((block) => block.text).join('');
}

/**
 * Renvoie au modele les ecrans qui ont un defaut mesure, deux fois au plus. Une correction qui echoue
 * (ou le controle lui-meme) ne perd jamais les ecrans deja composes.
 */
async function fixLayout(scenes, { style, system, messages, model, apiKey, createMessage, check }) {
  for (let pass = 0; pass < MAX_FIX_PASSES; pass += 1) {
    try {
      const results = await check(scenes.map((scene) => checkPage(scene, style)));
      const report = results.map((issues, index) => ({ index, issues })).filter((row) => row.issues.length);
      console.log(`[faceless-free] controle ${pass + 1} : ${report.length} ecran(s) avec defaut sur ${scenes.length}`);
      if (!report.length) return scenes;
      messages.push({ role: 'user', content: `Un controle automatique a mesure ces defauts de mise en page. Renvoie UNIQUEMENT les ecrans concernes, au meme format et avec le meme numero, en gardant leur idee.\n${report.map((row) => `ECRAN ${row.index + 1} : ${row.issues.join(' | ')}`).join('\n')}` });
      const text = await askClaude({ system, messages, model, apiKey, createMessage });
      messages.push({ role: 'assistant', content: text });
      for (const fixed of parseFreeResponse(text).scenes) {
        if (scenes[fixed.index]) Object.assign(scenes[fixed.index], { css: fixed.css, html: fixed.html });
      }
    } catch (error) {
      console.warn('[faceless-free] correction abandonnee', error?.message);
      return scenes;
    }
  }
  return scenes;
}

function toPlan({ title, caption, scenes }, { captions, packIds, toneTags }) {
  return sanitizeFacelessPlan({
    title,
    caption,
    hashtags: [],
    scenes: scenes.map((scene) => ({ ...scene, avatar: scene.pose ? { expr: scene.pose } : { hidden: true } })),
  }, { captions, packIds, allowTags: toneTags });
}

/** Ecrit un plan entierement compose. `createMessage` et `check` sont injectables (tests). */
export async function generateFreePlan({ idea, sourceText = '', direction = '', persona = null, targetSeconds = 30, captions = true, style, packEntries = null, toneTags = false, model, apiKey, createMessage, check = checkFreePages, openingPhrase = true } = {}) {
  const system = buildFreeSystemPrompt({ targetSeconds, persona, style, packEntries, toneTags, openingPhrase });
  const messages = [{ role: 'user', content: userPrompt(idea, sourceText, direction) }];
  const text = await askClaude({ system, messages, model, apiKey, createMessage });
  messages.push({ role: 'assistant', content: text });
  const parsed = parseFreeResponse(text);
  if (parsed.scenes.length < 2) throw new Error('Claude n a pas compose d ecran exploitable');
  await fixLayout(parsed.scenes, { style, system, messages, model, apiKey, createMessage, check });
  return withOpeningChoice(toPlan(parsed, { captions, packIds: Object.keys(packEntries || {}), toneTags }), { opening: openingPhrase });
}

const blockOf = (scene, index) => [
  `=== ECRAN ${index + 1}`,
  `SAY: ${scene.say}`,
  `POSE: ${scene.avatar?.hidden ? 'aucune' : scene.avatar?.expr || 'aucune'}`,
  `CADRE: ${scene.screen === 'computer' ? 'ordinateur' : 'aucun'}`,
  `FOND: ${scene.bg || 'main'}`,
  `IDEE: ${scene.idea || ''}`,
  `<style>${scene.css || ''}</style>`,
  scene.html || '',
].join('\n');

/** Retouche en langage naturel d un plan compose : Claude ne renvoie que les ecrans qu il change. */
export async function reviseFreePlan({ plan, instruction, persona = null, targetSeconds = 30, captions = true, style, packEntries = null, toneTags = false, model, apiKey, createMessage, check = checkFreePages } = {}) {
  if (!String(instruction || '').trim()) throw new Error('Consigne de retouche vide');
  const system = [
    buildFreeSystemPrompt({ targetSeconds, persona, style, packEntries, toneTags, openingPhrase: hasOpening(plan) }),
    '',
    'RETOUCHE',
    'Tu retouches une video existante. Applique la consigne et renvoie UNIQUEMENT les ecrans modifies, au meme format et avec le meme numero. Ne change un SAY que si la consigne porte sur ce qui est dit.',
  ].join('\n');
  const messages = [{ role: 'user', content: `Video actuelle :\n${plan.scenes.map(blockOf).join('\n')}\n\nConsigne :\n${String(instruction).trim()}` }];
  const text = await askClaude({ system, messages, model, apiKey, createMessage });
  messages.push({ role: 'assistant', content: text });
  const changed = parseFreeResponse(text).scenes.filter((scene) => plan.scenes[scene.index]);
  if (!changed.length) throw new Error('Claude n a modifie aucun ecran, reformule ta consigne');
  const scenes = plan.scenes.map((scene, index) => ({ ...scene, index, pose: scene.avatar?.hidden ? '' : scene.avatar?.expr }));
  for (const scene of changed) Object.assign(scenes[scene.index], scene, { say: scene.say || scenes[scene.index].say, layout: FREE_LAYOUT });
  const edited = changed.map((scene) => scenes[scene.index]).filter((scene) => scene.layout === FREE_LAYOUT);
  await fixLayout(edited, { style, system: buildFreeSystemPrompt({ targetSeconds, persona, style, packEntries, toneTags }), messages: [{ role: 'user', content: `Ecrans a controler :\n${edited.map(blockOf).join('\n')}` }, { role: 'assistant', content: 'Bien recu.' }], model, apiKey, createMessage, check });
  const next = toPlan({ title: plan.title, caption: plan.caption, scenes }, { captions, packIds: Object.keys(packEntries || {}), toneTags });
  return withOpeningChoice({ ...next, hashtags: plan.hashtags || [] }, plan);
}

export const isFreePlan = (plan) => Boolean(plan?.scenes?.some((scene) => scene.layout === FREE_LAYOUT));
