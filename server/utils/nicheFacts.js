import { normalizePersonality } from './personality.js';

// Faits de la fiche qu une niche ne doit pas contredire. Jamais le physique (bloc apparence) : tout sujet va avec toute apparence.
const FACTS = [
  ['Métier', 'identity', 'occupation'],
  ['Lieu de vie', 'identity', 'location'],
  ['Histoire', 'backstory', 'foundingEvent'],
  ['Aime', 'tastes', 'likes'],
  ['Opinions', 'beliefs', 'strongOpinions'],
  ['Refuse de publier', 'editorial', 'redLines'],
];

/** Pur : lignes de contexte tirees de la personnalite enregistree ([] si elle est vide). */
export function buildNicheFacts(personality) {
  if (!personality) return [];
  const { blocks } = normalizePersonality(personality);
  return FACTS.flatMap(([label, block, key]) => {
    const value = blocks[block]?.[key]?.value;
    const text = Array.isArray(value) ? value.join(' ; ') : String(value ?? '');
    return text.trim() ? [`${label} : ${text.replace(/\s+/g, ' ').trim().slice(0, 300)}`] : [];
  });
}
