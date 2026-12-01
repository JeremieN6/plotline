import { removeXConnection } from '../../../utils/xConnection.js';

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

/** Deconnecte le compte X du profil : jetons effaces, autorisation retiree cote X si possible. */
export default defineEventHandler(async (event) => {
  const id = event.context?.params?.id;
  const prisma = await getPrisma();
  const { requireAuthUser } = await import('../../../utils/auth.js');
  const user = await requireAuthUser(event);

  const profile = await prisma.profile.findFirst({
    where: { id: String(id || ''), userId: user.id },
    select: { id: true },
  });
  if (!profile) {
    return sendError(event, createError({ statusCode: 404, statusMessage: 'Profil introuvable' }));
  }

  const { revoked } = await removeXConnection(prisma, profile.id);
  return { success: true, revoked };
});
