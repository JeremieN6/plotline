/**
 * Verrou de publication Instagram, sans colonne en plus : pendant une publication,
 * `errorMessage` porte un marqueur « PUBLICATION_EN_COURS|<date> ». La prise du verrou
 * est atomique, donc deux appels (bouton et planificateur, double clic) ne peuvent pas
 * publier deux fois. Un verrou qui reste trop longtemps veut dire que le serveur s est
 * arrete en route, ou que la base n a pas pu etre ecrite : on ne sait pas si le post est
 * en ligne, on ne republie JAMAIS tout seul, on le signale. La date planifiee n est
 * jamais effacee.
 */

export const PUBLISH_LOCK_PREFIX = 'PUBLICATION_EN_COURS|';
export const UNCERTAIN_PREFIX = 'A verifier sur Instagram';

export const UNCERTAIN_MESSAGE = `${UNCERTAIN_PREFIX} : Instagram n a pas confirme la publication, le post est peut-etre en ligne. Regarde le compte avant de relancer.`;
export const INTERRUPTED_MESSAGE = `${UNCERTAIN_PREFIX} : la publication a ete interrompue (redemarrage du serveur ou base injoignable). Le post est peut-etre en ligne, regarde le compte avant de relancer.`;

// Bien au-dela de l attente maximale d un container (5 min) et des reprises d ecriture.
export const STALE_LOCK_MS = 20 * 60_000;

export const buildPublishLock = (now = new Date()) => `${PUBLISH_LOCK_PREFIX}${now.toISOString()}`;

export const isPublishLock = (value) => String(value || '').startsWith(PUBLISH_LOCK_PREFIX);

export function lockDate(value) {
  if (!isPublishLock(value)) return null;
  const date = new Date(String(value).slice(PUBLISH_LOCK_PREFIX.length));
  return Number.isNaN(date.getTime()) ? null : date;
}

/** Le marqueur est interne : il n est jamais montre comme une erreur. */
export const publicErrorMessage = (value) => (isPublishLock(value) ? null : (value || null));

/** Condition Prisma « aucune publication en cours » (un NULL ne passe pas un `not startsWith`). */
export const notLockedWhere = () => ({
  OR: [{ errorMessage: null }, { errorMessage: { not: { startsWith: PUBLISH_LOCK_PREFIX } } }],
});

/** Prend le verrou ; renvoie sa valeur, ou null si le contenu n est plus publiable. */
export async function acquirePublishLock(prisma, id, { guard = {}, now = new Date() } = {}) {
  const lock = buildPublishLock(now);
  const result = await prisma.generatedContent.updateMany({
    where: { id, publishedAt: null, status: { in: ['VALIDATED', 'PUBLISHED'] }, ...guard, ...notLockedWhere() },
    data: { errorMessage: lock },
  });
  return result.count === 1 ? lock : null;
}

/** Rend le verrou apres un echec certain (rien n est en ligne). Ne leve jamais. */
export async function releasePublishLock(prisma, id, lock) {
  await prisma.generatedContent.updateMany({ where: { id, errorMessage: lock }, data: { errorMessage: null } }).catch(() => {});
}

/**
 * Passe un contenu verrouille en « publication ratee » visible (bandeau de Mes creations :
 * statut FAILED + date). `scheduledAt` n est rempli que s il n y en avait pas. Un contenu
 * deja PUBLISHED (publie sur X) garde son statut. Sans effet si le verrou a change.
 */
export async function flagLockedPublication(prisma, content, lock, message) {
  if (content.status === 'VALIDATED') {
    const result = await prisma.generatedContent.updateMany({
      where: { id: content.id, status: 'VALIDATED', errorMessage: lock },
      data: { status: 'FAILED', errorMessage: message, scheduledAt: content.scheduledAt || lockDate(lock) || new Date() },
    });
    if (result.count) return result.count;
  }
  const result = await prisma.generatedContent.updateMany({
    where: { id: content.id, errorMessage: lock },
    data: { errorMessage: message },
  });
  return result.count;
}

/** Verrous abandonnes : signales, jamais republies. Renvoie le nombre de contenus signales. */
export async function sweepStalePublications(prisma, { now = new Date(), maxAgeMs = STALE_LOCK_MS } = {}) {
  const rows = await prisma.generatedContent.findMany({
    where: { errorMessage: { startsWith: PUBLISH_LOCK_PREFIX } },
    select: { id: true, status: true, scheduledAt: true, publishedAt: true, errorMessage: true },
    take: 20,
  });

  let flagged = 0;
  for (const row of rows) {
    const since = lockDate(row.errorMessage);
    if (since && now.getTime() - since.getTime() < maxAgeMs) continue;
    if (row.publishedAt) {
      await releasePublishLock(prisma, row.id, row.errorMessage);
      continue;
    }
    flagged += await flagLockedPublication(prisma, row, row.errorMessage, INTERRUPTED_MESSAGE);
  }
  return flagged;
}
