// Plans longs a ecrire (ecrans composes) : tache de fond gardee EN MEMOIRE, suivie par le navigateur.
// Un redemarrage du serveur la perd : le createur relance. Un seul processus Nitro (pm2 en mode fork).
import { randomUUID } from 'node:crypto';

const KEEP_MS = 60 * 60_000;
const jobs = new Map();

function purge(now) {
  for (const [id, job] of jobs) if (now - job.createdAt > KEEP_MS) jobs.delete(id);
}

/** Lance `task` en tache de fond. Une seule a la fois par compte : la suivante attend le meme resultat. */
export function startPlanJob(userId, task, { now = Date.now() } = {}) {
  purge(now);
  for (const [id, job] of jobs) if (job.userId === userId && job.status === 'processing') return id;
  const id = randomUUID();
  const job = { userId, createdAt: now, status: 'processing', plan: null, error: '' };
  jobs.set(id, job);
  Promise.resolve()
    .then(task)
    .then((plan) => Object.assign(job, { status: 'done', plan }))
    .catch((error) => {
      console.warn('[faceless-free] plan impossible', error?.message);
      Object.assign(job, { status: 'failed', error: 'Claude n a pas pu composer les écrans, réessaie.' });
    });
  return id;
}

/** La tache d un compte, ou null (inconnue, expiree ou d un autre compte). */
export function readPlanJob(userId, id) {
  const job = jobs.get(String(id || ''));
  if (!job || job.userId !== userId) return null;
  return { status: job.status, plan: job.plan, error: job.error };
}
