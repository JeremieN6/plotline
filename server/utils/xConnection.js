// Compte X relie a un profil : enregistrement, jeton d acces toujours valide, deconnexion.
import { refreshXTokens, resolveXCredentials, revokeXToken, xError } from './xApi.js';
import { decryptToken, encryptToken } from './xTokens.js';

// Un jeton qui expire dans moins que cela est renouvele avant usage (une video peut prendre plusieurs minutes).
export const REFRESH_MARGIN_MS = 15 * 60_000;
// Au-dela, un renouvellement « en cours » est considere comme abandonne.
const REFRESH_LOCK_STALE_MS = 60_000;
const SAVE_RETRY_DELAYS_MS = [1000, 5000, 15000];

const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export const RECONNECT_MESSAGE = 'L’autorisation X n’est plus valable : reconnecte le compte X dans les paramètres du profil.';

function tokenColumns(tokens, secret, now) {
  return {
    accessTokenEnc: encryptToken(tokens.accessToken, secret),
    refreshTokenEnc: encryptToken(tokens.refreshToken, secret),
    expiresAt: new Date(now.getTime() + tokens.expiresIn * 1000),
    scopes: tokens.scopes,
  };
}

/** Relie le compte X au profil. Refuse (`X_ACCOUNT_TAKEN`) un compte deja relie a un autre profil. */
export async function saveXConnection(prisma, { profileId, account, tokens, secret, now = new Date() }) {
  const taken = await prisma.xConnection.findUnique({ where: { xUserId: account.id }, select: { profileId: true } });
  if (taken && taken.profileId !== profileId) throw xError('Ce compte X est deja relie a un autre profil', 'X_ACCOUNT_TAKEN');

  const data = { xUserId: account.id, username: account.username, refreshLockedAt: null, ...tokenColumns(tokens, secret, now) };
  await prisma.xConnection.upsert({
    where: { profileId },
    create: { profileId, ...data },
    update: { ...data, updatedAt: now },
    select: { id: true },
  });
  await prisma.profile.update({
    where: { id: profileId },
    data: { twitterConnected: true, twitterUsername: account.username },
    select: { id: true },
  });
}

export async function removeXConnection(prisma, profileId, { env = process.env, fetchImpl } = {}) {
  const row = await prisma.xConnection.findUnique({ where: { profileId }, select: { refreshTokenEnc: true } });
  let revoked = false;
  if (row) {
    const { clientId, clientSecret } = resolveXCredentials(env);
    try {
      revoked = await revokeXToken({ token: decryptToken(row.refreshTokenEnc, clientSecret), clientId, clientSecret, fetchImpl });
    } catch {
      revoked = false;
    }
    await prisma.xConnection.deleteMany({ where: { profileId } });
  }
  await prisma.profile.update({
    where: { id: profileId },
    data: { twitterConnected: false, twitterUsername: null },
    select: { id: true },
  });
  return { revoked };
}

const readRow = (prisma, profileId) => prisma.xConnection.findUnique({
  where: { profileId },
  select: { accessTokenEnc: true, refreshTokenEnc: true, expiresAt: true, username: true, refreshLockedAt: true },
});

function openToken(sealed, secret) {
  try {
    return decryptToken(sealed, secret);
  } catch {
    throw xError(RECONNECT_MESSAGE, 'X_RECONNECT');
  }
}

/**
 * Jeton d acces valable du profil. Le renouvellement est protege par un verrou en base : le jeton de
 * renouvellement de X ne sert qu une fois, deux renouvellements simultanes casseraient la connexion.
 */
export async function getXAccess(prisma, profileId, { env = process.env, fetchImpl, sleep = pause, now = () => new Date() } = {}) {
  const { clientId, clientSecret } = resolveXCredentials(env);
  if (!clientId || !clientSecret) throw xError('Publication X non configurée sur le serveur', 'X_NOT_CONFIGURED');
  const fresh = (row) => row.expiresAt.getTime() - now().getTime() > REFRESH_MARGIN_MS;

  for (let attempt = 0; attempt < 20; attempt += 1) {
    const row = await readRow(prisma, profileId);
    if (!row) throw xError('Aucun compte X relié à ce profil : relie-le dans les paramètres du profil.', 'X_NOT_CONNECTED');
    if (fresh(row)) return { accessToken: openToken(row.accessTokenEnc, clientSecret), username: row.username };

    const lockedAt = now();
    const lock = await prisma.xConnection.updateMany({
      where: {
        profileId,
        OR: [{ refreshLockedAt: null }, { refreshLockedAt: { lt: new Date(lockedAt.getTime() - REFRESH_LOCK_STALE_MS) } }],
      },
      data: { refreshLockedAt: lockedAt },
    });
    if (lock.count !== 1) {
      await sleep(1500);
      continue;
    }

    // Relu apres la prise du verrou : un autre appel vient peut-etre de renouveler.
    const current = await readRow(prisma, profileId);
    if (current && fresh(current)) {
      await prisma.xConnection.updateMany({ where: { profileId }, data: { refreshLockedAt: null } });
      return { accessToken: openToken(current.accessTokenEnc, clientSecret), username: current.username };
    }

    let tokens;
    try {
      tokens = await refreshXTokens({ refreshToken: openToken(current.refreshTokenEnc, clientSecret), clientId, clientSecret, fetchImpl });
    } catch (error) {
      await prisma.xConnection.updateMany({ where: { profileId }, data: { refreshLockedAt: null } }).catch(() => {});
      if (error?.code === 'X_RECONNECT') throw error;
      if (error?.code === 'X_HTTP' && (error.status === 400 || error.status === 401)) throw xError(RECONNECT_MESSAGE, 'X_RECONNECT');
      throw xError(`Renouvellement de l’accès X impossible : ${error?.message}`, 'X_UNAVAILABLE');
    }

    // L ancien jeton ne marche plus : l ecriture du nouveau est retentee.
    const data = { ...tokenColumns(tokens, clientSecret, now()), refreshLockedAt: null, updatedAt: now() };
    for (let write = 0; ; write += 1) {
      try {
        await prisma.xConnection.updateMany({ where: { profileId }, data });
        break;
      } catch (error) {
        if (write >= SAVE_RETRY_DELAYS_MS.length) {
          console.error(`[x] profil ${profileId} : nouveaux jetons non enregistres (${error?.message || error})`);
          throw xError(RECONNECT_MESSAGE, 'X_RECONNECT');
        }
        await sleep(SAVE_RETRY_DELAYS_MS[write]);
      }
    }
    return { accessToken: tokens.accessToken, username: current.username };
  }
  throw xError('L’accès X est en cours de renouvellement : réessaie dans une minute.', 'X_UNAVAILABLE');
}
