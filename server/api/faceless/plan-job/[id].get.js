import { readPlanJob } from '../../../utils/facelessPlanJobs.js';

// Suivi d un plan aux ecrans composes (tache de fond).
export default defineEventHandler(async (event) => {
  const authModule = await import('../../../utils/auth.js');
  const user = await authModule.requireAuthUser(event);
  const job = readPlanJob(user.id, getRouterParam(event, 'id'));
  if (!job) return sendError(event, createError({ statusCode: 404, statusMessage: 'Préparation introuvable : relance « Préparer le plan ».' }));
  return job;
});
