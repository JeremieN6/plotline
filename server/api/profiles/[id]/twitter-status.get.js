import { isXConfigured } from '../../../utils/xApi.js';

let prismaClient;

async function getPrisma() {
  if (prismaClient) return prismaClient;

  const module = await import('../../../utils/prisma.js');
  prismaClient = module?.prisma || module?.default?.prisma;

  if (!prismaClient) {
    throw new Error('Unable to resolve prisma client from server/utils/prisma.js');
  }

  return prismaClient;
}

/** Compte X relie au profil : jamais les jetons. */
export default defineEventHandler(async (event) => {
  const id = event.context?.params?.id;
  const prisma = await getPrisma();
  const { requireAuthUser } = await import('../../../utils/auth.js');
  const user = await requireAuthUser(event);

  const profile = await prisma.profile.findFirst({
    where: { id: String(id || ''), userId: user.id },
    select: { id: true, xConnection: { select: { username: true } } },
  });
  if (!profile) {
    return sendError(event, createError({ statusCode: 404, statusMessage: 'Profil introuvable' }));
  }

  return {
    configured: isXConfigured(),
    connected: Boolean(profile.xConnection),
    username: profile.xConnection?.username || null,
  };
});
