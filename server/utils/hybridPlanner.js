import Anthropic from '@anthropic-ai/sdk';
import { describeFacelessPersona } from './facelessPlanGenerator.js';
import { HYBRID, HYBRID_MOTIONS, estimateHybridCost, normalizeHybridPlan } from './hybridVideo.js';
import { TEXT_STYLE_PROMPT_LINES } from './textStyleRules.js';

const DEFAULT_MODEL = 'claude-sonnet-4-6';
const MAX_TOKENS = 2200;
export const MAX_HYBRID_IDEA = 2000;
const WORDS_PER_SECOND = 2.5;

const clip = (value, max) => String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, max);

/**
 * Pur : consignes de Claude. Il a DEUX roles : (1) challenger l idee du createur (pas d approbation
 * automatique) en tenant compte de ce que l outil sait bien faire ; (2) proposer le plan de plans.
 */
export function buildHybridPlannerSystemPrompt({ persona = null, maxShots = HYBRID.MAX_SHOTS } = {}) {
  const personaText = describeFacelessPersona(persona);
  return [
    'Tu es scenariste et monteur de videos verticales courtes (TikTok, Reels) au format HYBRIDE : des plans VISAGE de la persona (un clip video genere, payant) alternes avec des IMAGES ANIMEES (images fixes avec un mouvement), une voix off continue par-dessus.',
    'Le createur te donne une idee. Tu fais DEUX choses : tu la CHALLENGES honnetement, puis tu proposes un plan de plans.',
    '',
    'CE QUE L OUTIL SAIT BIEN FAIRE (n impose jamais rien d autre) :',
    `- Plan "face" : le visage de la persona, ${HYBRID.FACE_CLIP_SECONDS} s maximum, camera FIXE, bouche FERMEE : la persona ne parle jamais a l ecran, elle reagit (sourcil leve, haussement d epaules, leger sourire, regard). Chaque plan visage coute un clip : ${HYBRID.MAX_FACE_SHOTS} au plus, 1 a 3 suffisent. Le premier plan est tres souvent un plan visage (accroche).`,
    `- Plan "image" : une image fixe generee (decor, objet, ecran, schema ; jamais un visage, jamais de texte lisible) animee par UN mouvement parmi : ${HYBRID_MOTIONS.join(', ')}. Deux plans image de suite ne reprennent pas le meme mouvement.`,
    '- La voix lit une phrase par plan ; chaque plan dure sa phrase plus 0,2 s. Phrases COURTES : 6 a 10 mots (environ 2 a 4 s). Un plan visage ne depasse pas 4 s, donc 9 mots maximum.',
    `- Au plus ${maxShots} plans, 12 a 20 s au total. Pas de sous-titres, pas de texte a l ecran.`,
    '',
    'COMMENT CHALLENGER (review) :',
    '- verdict : "go" (l idee tient telle quelle), "adjust" (a ajuster, tu le fais dans le plan) ou "rethink" (l idee ne marche pas dans ce format : dis pourquoi et propose un autre angle).',
    '- strengths : 1 a 3 points forts reels ; risks : 0 a 3 risques concrets (accroche faible, trop de choses a dire, image impossible a generer sans texte, sujet qui exige des preuves visuelles, plan visage inutile...).',
    '- suggestion : une phrase sur ce que tu as change ou ce que tu conseilles. Franc : ne fais pas de compliment vide, ne change rien pour changer.',
    '',
    'FORMAT DE SORTIE : JSON brut uniquement, sans markdown :',
    '{"review":{"verdict":"go|adjust|rethink","strengths":["..."],"risks":["..."],"suggestion":"..."},',
    ' "plan":{"title":"...","caption":"legende courte, mots que le public cherche, sans hashtag","shots":[',
    '   {"kind":"face","say":"phrase dite","action":"mouvement du visage en anglais, discret"},',
    '   {"kind":"image","say":"phrase dite","imagePrompt":"image a generer, en anglais, concrete, sans visage ni texte","motion":"pan-right"}]}}',
    'Si le verdict est "rethink", le plan reste fourni (meilleure tentative).',
    ...TEXT_STYLE_PROMPT_LINES,
    personaText ? `\nPERSONA QUI APPARAIT :\n${personaText}` : '',
  ].filter((line) => line !== '').join('\n');
}

/** Pur : tolere un bloc ```json et du texte autour ; renvoie null si aucun objet JSON. */
export function extractJsonObject(text) {
  const raw = String(text || '');
  const start = raw.indexOf('{');
  const end = raw.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  try {
    return JSON.parse(raw.slice(start, end + 1));
  } catch {
    return null;
  }
}

/** Pur : verdict et listes bornees (jamais de texte libre non nettoye vers l ecran). */
export function normalizeReview(raw) {
  const verdict = ['go', 'adjust', 'rethink'].includes(raw?.verdict) ? raw.verdict : 'adjust';
  const list = (value, max) => (Array.isArray(value) ? value : []).map((item) => clip(item, 220)).filter(Boolean).slice(0, max);
  return {
    verdict,
    strengths: list(raw?.strengths, 3),
    risks: list(raw?.risks, 3),
    suggestion: clip(raw?.suggestion, 400),
  };
}

/**
 * Pur : reponse de Claude -> { review, plan, notices, cost }. Leve si le JSON est inutilisable ou si le
 * plan ne contient aucun plan valide.
 */
export function parseHybridPlannerResponse(text) {
  const data = extractJsonObject(text);
  if (!data) throw new Error('Reponse du planificateur illisible');
  const { plan, notices } = normalizeHybridPlan(data.plan);
  if (!plan.shots.length) throw new Error('Plan vide');
  const totalWords = plan.shots.reduce((sum, shot) => sum + shot.say.split(/\s+/).length, 0);
  return {
    review: normalizeReview(data.review),
    plan,
    notices,
    cost: estimateHybridCost(plan),
    approxSeconds: Math.round(totalWords / WORDS_PER_SECOND + plan.shots.length * HYBRID.TAIL_SECONDS),
  };
}

/** Appel Claude (texte seulement, quelques centimes). `createMessage` est injectable (tests). */
export async function generateHybridPlan({ idea, direction = '', previousPlan = null, persona = null, apiKey, createMessage } = {}) {
  const cleanIdea = String(idea || '').trim().slice(0, MAX_HYBRID_IDEA);
  if (!cleanIdea) throw new Error('Idee vide');
  const key = String(apiKey || process.env.ANTHROPIC_API_KEY || '').trim();
  if (!createMessage && !key) throw new Error('ANTHROPIC_API_KEY non configuree');

  const blocks = [
    `IDEE DU CREATEUR :\n${cleanIdea}`,
    String(direction || '').trim() ? `DIRECTIVES DU CREATEUR (prioritaires) :\n${String(direction).trim().slice(0, 1500)}` : '',
    previousPlan?.shots?.length ? `PLAN ACTUEL A REVISER (change seulement ce que demandent les directives) :\n${JSON.stringify(previousPlan).slice(0, 6000)}` : '',
  ].filter(Boolean);

  const request = {
    model: String(process.env.ANTHROPIC_MODEL || DEFAULT_MODEL).trim() || DEFAULT_MODEL,
    max_tokens: MAX_TOKENS,
    system: buildHybridPlannerSystemPrompt({ persona }),
    messages: [{ role: 'user', content: blocks.join('\n\n') }],
  };
  const response = await (createMessage ? createMessage(request) : new Anthropic({ apiKey: key }).messages.create(request));
  const text = (response?.content || []).filter((block) => block?.type === 'text').map((block) => block.text).join('\n');
  return parseHybridPlannerResponse(text);
}
