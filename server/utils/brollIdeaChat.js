import Anthropic from '@anthropic-ai/sdk';

import { describeFacelessPersona } from './facelessPlanGenerator.js';
import {
  BROLL_MAX_FACE_SEGMENTS, BROLL_MAX_IMAGE_SEGMENTS, BROLL_MAX_SPOKEN_SEGMENTS, BROLL_MIN_SEGMENTS,
} from './brollPlan.js';
import { MAX_BROLL_IDEA } from './brollPlanGenerator.js';
import { TEXT_STYLE_PROMPT_LINES } from './textStyleRules.js';

const DEFAULT_MODEL = 'claude-sonnet-4-6';
const MAX_TOKENS = 1100;
export const MAX_IDEA_CHAT_MESSAGE = 1500;
export const MAX_IDEA_CHAT_HISTORY = 8;
const MAX_HISTORY_CHARS = 3000;
const IDEA_TAG = /<idee>([\s\S]*?)<\/idee>/gi;

const clip = (value, max) => String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, max);

/** Pur : historique de discussion garde en memoire cote page, reborne et nettoye. */
export function normalizeIdeaChatHistory(history) {
  if (!Array.isArray(history)) return [];
  return history
    .filter((item) => item && (item.role === 'user' || item.role === 'assistant') && typeof item.content === 'string' && item.content.trim())
    .slice(-MAX_IDEA_CHAT_HISTORY)
    .map((item) => ({ role: item.role, content: item.content.trim().slice(0, MAX_HISTORY_CHARS) }));
}

/**
 * Pur : separe la reponse de Claude en texte lisible et en idees PRETES a copier (balises <idee>).
 * Le texte affiche NE REPREND PAS les idees (elles sont montrees a part, avec leur bouton) ; `ideas` ne contient que des idees
 * d au plus MAX_BROLL_IDEA caracteres (la limite du champ « Ton idee »).
 */
export function parseIdeaChatAnswer(raw) {
  const source = String(raw ?? '');
  const ideas = [];
  for (const match of source.matchAll(IDEA_TAG)) {
    const text = match[1].replace(/\r/g, '').replace(/\*\*?([^*\n]+)\*\*?/g, '$1').replace(/[ \t]+\n/g, '\n').trim();
    if (text && text.length <= MAX_BROLL_IDEA && !ideas.includes(text)) ideas.push(text);
  }
  const text = source.replace(IDEA_TAG, '').replace(/<\/?idee>/gi, '').replace(/\*\*?([^*\n]+)\*\*?/g, '$1').replace(/\n{3,}/g, '\n\n').trim();
  return { text, ideas };
}

export function buildIdeaChatSystemPrompt({ persona = null, hasFaceRef = false } = {}) {
  const personaText = describeFacelessPersona(persona);
  return [
    'Tu aides un createur de contenu a TROUVER L IDEE d une video courte verticale (TikTok, Reels) au format « B-roll » : une voix off continue posee sur un montage de plans courts.',
    'Il est devant un champ « Ton idee » et ne sait pas quoi y mettre. Tu discutes avec lui pour en faire sortir une idee nette. Tu n ecris PAS le plan : un autre outil le fera ensuite a partir de l idee.',
    '',
    'CE QUE L OUTIL SAIT FAIRE (pour que tes idees soient realisables)',
    `- ${BROLL_MIN_SEGMENTS} a 6 plans, 14 a 22 secondes, une voix off.`,
    hasFaceRef
      ? `- Plans visage : la persona a l ecran, camera fixe, 2 ou 3 de preference (${BROLL_MAX_FACE_SEGMENTS} au plus : ils coutent plus cher que les images). Elle peut faire une action lente (cuisiner, boire un cafe, ecrire) pendant la voix off, ou dire elle-meme une phrase courte (${BROLL_MAX_SPOKEN_SEGMENTS} plans parles au plus, avec une voix differente de la voix off).`
      : '- Cette persona n a pas de fiche de reference : la video ne comportera que des plans image.',
    `- Plans image : un objet ou un decor concret et photographiable, anime par un glissement ou un zoom lent (${BROLL_MAX_IMAGE_SEGMENTS} au plus). Jamais de personne, de texte, de chiffre ni de logo dans ces images.`,
    '- Pas de geste rapide ni de mouvement de camera sur les plans visage. Cout indicatif : moins de 1 $ la video.',
    '',
    'COMMENT DISCUTER',
    '- En francais, tutoiement, chaleureux et concret. Court : 120 mots environ.',
    '- S il n a rien : pose UNE question de relance courte (a qui il parle, ce qu il veut que le spectateur retienne, ce qui lui est arrive recemment), pas trois a la fois.',
    '- Ne pose JAMAIS deux tours de questions d affilee : des qu il t a donne un sujet ou un public, ou qu il te demande des idees, propose-en (en precisant tes hypotheses si besoin) plutot que de redemander.',
    '- Quand tu as assez de matiere : propose 2 ou 3 idees DIFFERENTES (sujet + angle en une phrase chacune). Appuie-toi sur ce qu il t a dit, jamais sur des anecdotes, chiffres ou resultats que tu inventes a sa place.',
    '- Dans ton texte, presente chaque idee par UNE courte phrase (son titre et son interet). Son developpement complet va UNIQUEMENT dans les balises <idee> et </idee>, apres cette phrase (ne le repete pas dans le texte) : c est la forme finale, prete a coller dans le champ « Ton idee » : 2 a 4 phrases (sujet, angle, ce que le spectateur doit retenir, deroule en 4 a 6 plans), moins de 1000 caracteres. Rien d autre dans les balises. N invente JAMAIS d anecdote vecue, de chiffre ni de resultat (« j avais 40 taches », « +30 % ») : si une anecdote servirait l idee, ecris « (ici ton anecdote) » pour qu il la complete.',
    '- Texte brut : pas de markdown (ni asterisques, ni titres, ni listes a puces) : ecris les propositions en phrases, une par paragraphe.',
    '- Si une idee de sa part est deja bonne, dis-le et reformule-la en <idee>.',
    '- Tu ne generes rien et ne decides pas a sa place : il choisit, tu affines.',
    ...TEXT_STYLE_PROMPT_LINES,
    personaText ? `\nPERSONA QUI PARLE :\n${personaText}` : '',
  ].filter((line) => line !== '').join('\n');
}

/** Pur : message utilisateur = ce qui est deja ecrit dans le champ (s il y a quelque chose) + le message. */
export function buildIdeaChatUserMessage({ message, currentIdea = '' } = {}) {
  const draft = clip(currentIdea, MAX_BROLL_IDEA);
  return [
    draft ? `CE QUI EST DEJA ECRIT DANS LE CHAMP « TON IDEE » :\n${draft}` : 'Le champ « Ton idee » est vide pour l instant.',
    `MESSAGE DU CREATEUR :\n${String(message ?? '').trim().slice(0, MAX_IDEA_CHAT_MESSAGE)}`,
  ].join('\n\n');
}

/** Appel Claude, texte seulement. `createMessage` est injectable (tests). Renvoie { answer, ideas }. */
export async function askBrollIdeaChat({ message, history = [], currentIdea = '', persona = null, hasFaceRef = false, apiKey, createMessage } = {}) {
  if (!String(message || '').trim()) throw new Error('Message vide');
  const key = String(apiKey || process.env.ANTHROPIC_API_KEY || '').trim();
  if (!createMessage && !key) throw new Error('ANTHROPIC_API_KEY non configuree');

  const request = {
    model: String(process.env.ANTHROPIC_MODEL || DEFAULT_MODEL).trim() || DEFAULT_MODEL,
    max_tokens: MAX_TOKENS,
    system: buildIdeaChatSystemPrompt({ persona, hasFaceRef }),
    messages: [...normalizeIdeaChatHistory(history), { role: 'user', content: buildIdeaChatUserMessage({ message, currentIdea }) }],
  };
  const response = await (createMessage ? createMessage(request) : new Anthropic({ apiKey: key }).messages.create(request));
  const raw = (response?.content || []).filter((block) => block?.type === 'text').map((block) => block.text).join('\n').trim();
  if (!raw) throw new Error('Reponse vide');
  const { text, ideas } = parseIdeaChatAnswer(raw);
  return { answer: text, ideas };
}
