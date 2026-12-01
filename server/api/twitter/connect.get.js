import { pickOAuthBaseUrl } from '../../utils/googleOAuth.js';
import { X_CALLBACK_PATH, X_OAUTH_COOKIE, buildAuthorizeUrl, createPkce, isXConfigured, resolveXCredentials } from '../../utils/xApi.js';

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

/** Depart vers X pour relier un compte a un profil : pose le state et le verifier PKCE, puis redirige. */
export default defineEventHandler(async (event) => {
  const profileId = String(getQuery(event)?.profileId || '').trim();
  const prisma = await getPrisma();
  const { requireAuthUser } = await import('../../utils/auth.js');
  const user = await requireAuthUser(event);

  const profile = profileId
    ? await prisma.profile.findFirst({ where: { id: profileId, userId: user.id }, select: { id: true } })
    : null;
  if (!profile) {
    return sendError(event, createError({ statusCode: 404, statusMessage: 'Profil introuvable' }));
  }
  if (!isXConfigured()) {
    return sendRedirect(event, `/profiles/${profile.id}/edit?x=config`);
  }

  const { state, verifier, challenge } = createPkce();
  setCookie(event, X_OAUTH_COOKIE, JSON.stringify({ state, verifier, profileId: profile.id, userId: user.id }), {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/api/twitter',
    maxAge: 600,
  });

  const runtimeConfig = useRuntimeConfig(event);
  const baseUrl = pickOAuthBaseUrl({
    requestOrigin: getRequestURL(event, { xForwardedHost: true, xForwardedProto: true }).origin,
    configuredBaseUrl: runtimeConfig.baseUrl || process.env.BASE_URL,
  });

  return sendRedirect(event, buildAuthorizeUrl({
    clientId: resolveXCredentials().clientId,
    redirectUri: `${baseUrl}${X_CALLBACK_PATH}`,
    state,
    challenge,
  }));
});
