import { mergePersonality, normalizeKind, stripColumnFields } from './personality.js';
import { nicheToEditorialFields } from './nicheGenerator.js';

/**
 * Range le public et les themes de la niche choisie dans la personnalite du profil (bloc Editorial), sans toucher au
 * reste. Renvoie false si la proposition ne contient rien d utile.
 */
export async function saveNicheDetails(prisma, { profileId, userId, details }) {
  const fields = nicheToEditorialFields(details);
  if (!Object.keys(fields).length) return false;

  const profile = await prisma.profile.findFirst({
    where: { id: profileId, userId },
    select: { id: true, profileType: true, personality: true },
  });
  if (!profile) return false;
  const kind = normalizeKind(profile.profileType) || 'PERSONA';
  if (kind !== 'PERSONA') return false;

  const provided = { editorial: Object.fromEntries(Object.entries(fields).map(([key, entry]) => [key, entry.value])) };
  const personality = stripColumnFields(mergePersonality(profile.personality || null, null, provided, kind), kind);
  personality.updatedAt = new Date().toISOString();
  await prisma.profile.update({ where: { id: profile.id }, data: { personality } });
  return true;
}
