// Reseaux choisis au moment de planifier un contenu (GeneratedContent.plannedPlatforms, JSON).
// Aucune verification de connexion : c est un repere de calendrier. Seuls INSTAGRAM et X sont publies automatiquement.
import { MANUAL_PLATFORM_IDS } from './manualPublication.js';

/** Liste normalisee (majuscules, sans doublon, liste blanche), ou `undefined` si le corps n en contient pas. */
export function normalizePlannedPlatforms(value) {
  if (!Array.isArray(value)) return undefined;
  return [...new Set(value.map((item) => String(item || '').trim().toUpperCase()))].filter((item) => MANUAL_PLATFORM_IDS.includes(item));
}

/** La publication automatique n a de sens que si Instagram ou X fait partie des reseaux choisis. */
export function canAutoPublish(platforms, format) {
  if (!Array.isArray(platforms)) return false;
  // X n a pas de stories : pour une story, seul Instagram compte.
  const isStory = String(format || '').trim().toUpperCase() === 'STORY';
  return platforms.includes('INSTAGRAM') || (platforms.includes('X') && !isStory);
}

/** Instagram attend-il encore ce contenu ? Sans choix enregistre (contenu ancien), oui : c etait le seul reseau automatique. */
export function instagramPlanned(content) {
  const planned = normalizePlannedPlatforms(content?.plannedPlatforms);
  return !planned || planned.length === 0 || planned.includes('INSTAGRAM');
}

/**
 * Reseaux que le planificateur doit encore publier pour ce contenu.
 * - Sans choix enregistre : Instagram seulement (comportement d origine).
 * - X ne publie jamais une story (X n en a pas).
 */
export function pendingAutoNetworks(content) {
  const planned = normalizePlannedPlatforms(content?.plannedPlatforms);
  if (!planned || planned.length === 0) return { x: false, instagram: !content?.publishedAt, legacy: true };
  const isStory = String(content?.format || '').trim().toUpperCase() === 'STORY';
  const x = planned.includes('X') && !isStory && !content.twitterPublishedAt;
  const instagram = planned.includes('INSTAGRAM') && !content.publishedAt;
  return { x, instagram, legacy: false };
}
