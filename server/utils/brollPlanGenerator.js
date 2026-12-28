import Anthropic from '@anthropic-ai/sdk';

import { describeFacelessPersona } from './facelessPlanGenerator.js';
import {
  BROLL_MAX_FACE_SEGMENTS, BROLL_MAX_IMAGE_SEGMENTS, BROLL_MAX_SAY, BROLL_MAX_SPOKEN_SEGMENTS, BROLL_MIN_SEGMENTS, BROLL_MOTIONS, SPEECH_CHARS_PER_SECOND, normalizeSubtitleColor, sanitizeBrollPlan,
} from './brollPlan.js';
import { TEXT_STYLE_PROMPT_LINES, stripDashPunctuation } from './textStyleRules.js';

const DEFAULT_MODEL = 'claude-sonnet-4-6';
const MAX_TOKENS = 2200;
export const MAX_BROLL_IDEA = 1500;
export const MAX_BROLL_INSTRUCTION = 800;
const MAX_CRITIQUE_ITEMS = 3;

const clip = (value, max) => String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, max);

/** Pur : prompt systeme. `hasFaceRef` : sans fiche de reference, aucun plan visage n est possible. */
export function buildBrollSystemPrompt({ persona = null, hasFaceRef = false } = {}) {
  const motions = Object.entries(BROLL_MOTIONS).map(([key, label]) => `${key} (${label})`).join(', ');
  const personaText = describeFacelessPersona(persona);
  return [
    'Tu es scenariste et monteur de videos verticales courtes (TikTok, Reels) au format « B-roll » : une voix off continue posee sur un montage de plans courts.',
    'Tu as deux roles : CHALLENGER l idee du createur, puis ECRIRE le plan de la video avec les moyens exacts de l outil.',
    '',
    'LES DEUX TYPES DE PLAN',
    `- "face" : la persona est a l ecran, camera FIXE (jamais de zoom ni de mouvement de camera). ${hasFaceRef ? `Au plus ${BROLL_MAX_FACE_SEGMENTS} plans visage. DEUX facons, a marquer dans "speech" : "voiceover" (defaut : bouche fermee, la voix off est posee dessus ; "action" en anglais = ce qu elle fait, soit discret : raises one eyebrow, small shrug, slight smile, soit une VRAIE ACTION qui illustre le propos : chops an onion, drinks a coffee, writes in a notebook, stirs a pan) ou "spoken" (elle DIT la phrase face camera, avec la voix du modele video, DIFFERENTE de la voix off : a reserver aux moments forts, accroche ou conclusion, jamais plus de ${BROLL_MAX_SPOKEN_SEGMENTS}, phrase courte de 60 a 120 caracteres) ou "klingvoice" (selfie a la main, elle DIT la phrase avec la voix de Kling : meme regle que "spoken", camera qui bouge naturellement, fond vivant ; ne le choisis QUE si le createur demande un selfie parle). Par defaut, jamais "klingvoice". Si le createur ne parle pas de persona qui parle a l ecran, mets "voiceover" partout. "model" : toujours "omni" (Kling n est pas disponible).` : 'AUCUN plan visage possible ici : la persona n a pas de fiche de reference. Ne propose que des plans image.'}`,
    `- "image" : une image generee, animee par un mouvement de camera simule. Au plus ${BROLL_MAX_IMAGE_SEGMENTS} images. "imagePrompt" en anglais, UNE phrase : un objet ou un decor concret et photographiable (ex. une planche de calendrier, un ordinateur ouvert sur une courbe, un carnet avec une ampoule). JAMAIS de personne, de visage, de texte, de chiffre ni de logo dans l image (le modele les dessine mal). "motion" au choix parmi : ${motions}. Choisis le mouvement qui sert l image : glissement horizontal pour une scene large, vertical pour une scene haute, zoom arriere pour reveler un ensemble ; varie d un plan a l autre.`,
    '',
    'REGLES DU MONTAGE',
    `- ${BROLL_MIN_SEGMENTS} a 6 plans, une phrase dite par plan, qui dure autant que sa phrase. La phrase fait ${BROLL_MAX_SAY} caracteres au plus, idealement 40 a 80 (la voix lit ~${SPEECH_CHARS_PER_SECOND} caracteres par seconde, donc 2 a 5 secondes par plan).`,
    '- Duree totale visee : 14 a 22 secondes. Court et tendu vaut mieux que long.',
    '- BUDGET : chaque seconde de plan visage coute ~0,07 $ et chaque image ~0,05 $. Vise MOINS DE 1 $ : 5 a 6 plans, 3 plans visage au plus (ils sont courts, 2 a 3 secondes), le reste en images. Ne propose jamais 8 plans ni plus de 22 secondes.',
    '- Ouvre sur une accroche forte (un plan visage si possible), termine sur une invitation ou une question. Pas deux plans visage de suite.',
    '- Chaque image illustre litteralement ce que dit la phrase du plan, au moment ou elle est dite.',
    '- "caption" : legende de publication, 2 a 3 lignes, sans hashtag.',
    ...TEXT_STYLE_PROMPT_LINES,
    '',
    'TON ROLE DE CHALLENGER',
    '- Evalue l idee : y a-t-il UNE promesse claire ? Un seul message ? Assez concret pour etre illustre par des objets ? Un spectateur comprend-il pourquoi rester ?',
    '- "strengths" : ce qui marche (0 a 3 items). "risks" : ce qui affaiblit la video (0 a 3 items). "questions" : ce qui te manque pour mieux faire (0 a 3 questions precises, jamais de question dont la reponse est deja dans l idee).',
    '- Si l idee est vague ou trop large, dis-le franchement et propose un angle plus net, MAIS ecris quand meme un plan complet en explicitant tes hypotheses dans "risks". Si l idee est bonne telle quelle, dis-le sans inventer de defaut.',
    '- Tu ne remplis "questions" que si les repondre changerait vraiment le plan.',
    '',
    'FORMAT DE SORTIE : un objet JSON brut, sans markdown, de cette forme exacte :',
    '{"verdict":"pret"|"a_preciser","strengths":[],"risks":[],"questions":[],"plan":{"title":"","caption":"","segments":[{"kind":"face","say":"","action":"","speech":"voiceover","model":"omni"},{"kind":"image","say":"","motion":"pan_right","imagePrompt":""}]}}',
    personaText ? `\nPERSONA QUI PARLE (pour le ton des phrases) :\n${personaText}` : '',
  ].filter((line) => line !== '').join('\n');
}

/** Pur : message utilisateur. Avec `plan` + `instruction` : une REVISION du plan existant. */
export function buildBrollUserMessage({ idea = '', direction = '', plan = null, instruction = '' } = {}) {
  const blocks = [`IDEE DU CREATEUR :\n${clip(idea, MAX_BROLL_IDEA) || '(aucune idee ecrite)'}`];
  if (String(direction || '').trim()) blocks.push(`DIRECTIVES :\n${clip(direction, 800)}`);
  if (plan && instruction) {
    blocks.push(`PLAN ACTUEL (a modifier, garde tout ce qui n est pas concerne) :\n${JSON.stringify(plan)}`);
    blocks.push(`MODIFICATION DEMANDEE :\n${clip(instruction, MAX_BROLL_INSTRUCTION)}\nRenvoie le plan COMPLET modifie, et mets a jour ton evaluation seulement si elle change.`);
  }
  return blocks.join('\n\n');
}

function parseJson(text) {
  const raw = String(text || '').replace(/```(?:json)?/gi, '').trim();
  const start = raw.indexOf('{');
  const end = raw.lastIndexOf('}');
  if (start < 0 || end <= start) throw new Error('Reponse sans JSON');
  return JSON.parse(raw.slice(start, end + 1));
}

const cleanList = (value) => (Array.isArray(value) ? value : [])
  .map((item) => stripDashPunctuation(clip(item, 240)))
  .filter(Boolean)
  .slice(0, MAX_CRITIQUE_ITEMS);

/** Pur : reponse de Claude -> { verdict, strengths, risks, questions, plan } nettoye. Leve si le plan est inutilisable. */
export function normalizeBrollAnswer(parsed, { hasFaceRef = false } = {}) {
  const plan = sanitizeBrollPlan(parsed?.plan);
  // Sans fiche de reference un plan visage est impossible : on les retire plutot que de laisser un plan qui ne partira pas.
  if (!hasFaceRef) plan.segments = plan.segments.filter((segment) => segment.kind !== 'face');
  if (plan.segments.length < BROLL_MIN_SEGMENTS) throw new Error('Plan trop court');
  return {
    verdict: parsed?.verdict === 'a_preciser' ? 'a_preciser' : 'pret',
    strengths: cleanList(parsed?.strengths),
    risks: cleanList(parsed?.risks),
    questions: cleanList(parsed?.questions),
    plan,
  };
}

/**
 * Appel Claude : challenge + plan (ou revision). Une relance si la reponse n est pas du JSON utilisable.
 * `createMessage` est injectable (tests).
 */
export async function generateBrollPlan({ idea = '', direction = '', plan = null, instruction = '', persona = null, hasFaceRef = false, apiKey, createMessage } = {}) {
  if (!String(idea).trim() && !plan) throw new Error('Idee vide');
  const key = String(apiKey || process.env.ANTHROPIC_API_KEY || '').trim();
  if (!createMessage && !key) throw new Error('ANTHROPIC_API_KEY non configuree');

  const request = {
    model: String(process.env.ANTHROPIC_MODEL || DEFAULT_MODEL).trim() || DEFAULT_MODEL,
    max_tokens: MAX_TOKENS,
    system: buildBrollSystemPrompt({ persona, hasFaceRef }),
    messages: [{ role: 'user', content: buildBrollUserMessage({ idea, direction, plan, instruction }) }],
  };
  const client = createMessage ? null : new Anthropic({ apiKey: key });
  const send = (body) => (createMessage ? createMessage(body) : client.messages.create(body));

  let lastError;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const response = await send(request);
      const text = (response?.content || []).filter((block) => block?.type === 'text').map((block) => block.text).join('\n');
      const answer = normalizeBrollAnswer(parseJson(text), { hasFaceRef });
      // Claude ne connait pas les sous-titres : une revision garde le choix fait dans l editeur au lieu de le remettre a zero.
      if (plan) Object.assign(answer.plan, { subtitles: plan.subtitles === true, subtitleColor: normalizeSubtitleColor(plan.subtitleColor) });
      return answer;
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError || new Error('Reponse inutilisable');
}
