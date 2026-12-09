// Portillon du planificateur : decide, SANS toucher a la base, si un passage
// doit interroger Neon.
//
// Contexte : sur le forfait gratuit, Neon ne s endort qu apres 5 min sans
// requete. Un tick toutes les 10 min gardait donc la base eveillee ~50 % du
// temps (mesure : 56 % en decembre 2026) pour rien, puisque la publication
// automatique est opt-in par contenu. Ici le processus garde en memoire la
// prochaine echeance connue et ne lit la base que :
//   - quand cette echeance est atteinte,
//   - quand une route signale un changement de planification (markDirty),
//   - au demarrage, puis au plus toutes les REFRESH_MS (balayage des orphelins,
//     verrous interrompus, et planifications ecrites hors de ce processus).

export const REFRESH_MS = 2 * 60 * 60_000;
// Apres un echec ou une publication en cours, on ne reessaie pas a chaque tick.
export const RETRY_MS = 30 * 60_000;

export function createSchedulerGate({ refreshMs = REFRESH_MS } = {}) {
  let nextDueAt = null; // ms, ou null = rien de planifie connu
  let lastFullAt = null;
  let dirty = false;

  return {
    shouldQuery(nowMs = Date.now()) {
      if (dirty || lastFullAt === null) return true;
      if (nowMs - lastFullAt >= refreshMs) return true;
      return nextDueAt !== null && nowMs >= nextDueAt;
    },

    /** Une route vient de creer ou modifier une planification : relire a la prochaine occasion. */
    markDirty() {
      dirty = true;
    },

    /** Apres un passage complet. nextDue = date (Date|null) de la prochaine publication connue. */
    recordPass(nowMs, nextDue, retryMs = RETRY_MS) {
      lastFullAt = nowMs;
      dirty = false;
      if (!nextDue) {
        nextDueAt = null;
        return;
      }
      const due = new Date(nextDue).getTime();
      // Echeance deja passee mais toujours en attente (echec, verrou) : repousser.
      nextDueAt = Number.isFinite(due) ? (due <= nowMs ? nowMs + retryMs : due) : null;
    },

    snapshot() {
      return { nextDueAt, lastFullAt, dirty };
    },
  };
}

// Instance unique du processus, partagee par le plugin et les routes
// (un seul processus Nitro : pm2 en mode fork).
export const schedulerGate = createSchedulerGate();

/** A appeler apres toute ecriture qui peut creer une publication automatique. Ne leve jamais. */
export function noteScheduleChange() {
  try {
    schedulerGate.markDirty();
  } catch {
    // sans importance : le rafraichissement periodique rattrape
  }
}
