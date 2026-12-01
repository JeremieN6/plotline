import { pickOAuthBaseUrl } from '../../utils/googleOAuth.js';
import { X_CALLBACK_PATH, X_OAUTH_COOKIE, exchangeXCode, fetchXMe, resolveXCredentials } from '../../utils/xApi.js';
import { saveXConnection } from '../../utils/xConnection.js';

let prismaClient;

async function getPrisma() {
  if (prismaClient) return prismaClient;

  const module = await import('../../utils/prisma.js');
  prismaClient = module?.prisma || module?.default?.prisma;

  if (!prismaClient) {
    throw new Error('Unable to resolve prisma client from server/utils/prisma.js');
  }

  return prismaClient;
}

function readOAuthCookie(event) {
  try {
    return JSON.parse(getCookie(event, X_OAUTH_COOKIE) || '');
  } catch {
    return null;
  }
}

/**
 * Retour de X. L utilisateur arrive par une navigation : il est renvoye sur le profil avec un code court
 * (`?x=...`), jamais avec un texte venu de l adresse.
 */
export default defineEventHandler(async (event) => {
  const query = getQuery(event);
  const saved = readOAuthCookie(event);
  deleteCookie(event, X_OAUTH_COOKIE, { path: '/api/twitter' });

  if (!saved?.profileId || !saved?.state || String(query?.state || '') !== saved.state) {
    return sendRedirect(event, saved?.profileId ? `/profiles/${encodeURIComponent(saved.profileId)}/edit?x=state` : '/content');
  }

  const back = (code) => sendRedirect(event, `/profiles/${encodeURIComponent(saved.profileId)}/edit?x=${code}`);
  if (query?.error) return back('denied');
  const code = String(query?.code || '').trim();
  if (!code) return back('denied');

  try {
    const prisma = await getPrisma();
    const { requireAuthUser } = await import('../../utils/auth.js');
    const user = await requireAuthUser(event);
    const profile = user.id === saved.userId
      ? await prisma.profile.findFirst({ where: { id: saved.profileId, userId: user.id }, select: { id: true } })
      : null;
    if (!profile) return back('state');

    const runtimeConfig = useRuntimeConfig(event);
    const baseUrl = pickOAuthBaseUrl({
      requestOrigin: getRequestURL(event, { xForwardedHost: true, xForwardedProto: true }).origin,
      configuredBaseUrl: runtimeConfig.baseUrl || process.env.BASE_URL,
    });
    const { clientId, clientSecret } = resolveXCredentials();
    // Le code de X n est valable que 30 secondes : echange immediat.
    const tokens = await exchangeXCode({
      code,
      verifier: saved.verifier,
      redirectUri: `${baseUrl}${X_CALLBACK_PATH}`,
      clientId,
      clientSecret,
    });
    const account = await fetchXMe(tokens.accessToken);
    await saveXConnection(prisma, { profileId: profile.id, account, tokens, secret: clientSecret });
    return back('connected');
  } catch (error) {
    console.error(`[x] connexion du profil ${saved.profileId} impossible (${error?.status || ''} ${error?.message || error})`);
    return back(error?.code === 'X_ACCOUNT_TAKEN' ? 'taken' : 'failed');
  }
});
