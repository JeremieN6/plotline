// Modele des FICHES VISAGE (POST /api/generate/face-ref) : un modele principal, un seul secours.
// Tout est pur et injectable pour etre teste sans appel payant. Ne concerne aucun autre chemin d image
// (Studio, fiches d assets, pack d avatars, worker).

export const FACE_REF_DEFAULT_MODEL = 'gemini-3-pro-image-preview';
export const FACE_REF_DEFAULT_FALLBACK_MODEL = 'gemini-nano-banana-3';
export const FACE_REF_IMAGE_SIZE = '1K';

const MODEL_ID = /^[a-z0-9][a-z0-9._-]{2,80}$/i;

/** Pur : modeles lus dans FACE_REF_MODEL / FACE_REF_FALLBACK_MODEL (valeur invalide ou absente = defaut). */
export function resolveFaceRefModels(env = process.env) {
  const pick = (value, fallback) => {
    const text = String(value || '').trim();
    return MODEL_ID.test(text) ? text : fallback;
  };
  return {
    primary: pick(env.FACE_REF_MODEL, FACE_REF_DEFAULT_MODEL),
    fallback: pick(env.FACE_REF_FALLBACK_MODEL, FACE_REF_DEFAULT_FALLBACK_MODEL),
  };
}

/**
 * Consignes ajoutees A CHAQUE appel (apres le nettoyage du retry : le nettoyage retire les phrases en « must »).
 * Elles ne fixent volontairement PAS la mise en page : 3 panneaux empiles, grille 3x3 et 2x2 sont decrits par le
 * prompt de la methode choisie.
 */
export const FACE_REF_OUTPUT_RULES =
  'OUTPUT RULES: the image contains NO text of any kind: no captions, labels, titles, view names, numbers, '
  + 'watermarks or logos. Show only the clothing and accessories that are visible in the source photo; never add '
  + 'garments, jewelry, glasses or any accessory that is not in it. Follow exactly the panel layout described above.';

export function withFaceRefRules(prompt) {
  const base = String(prompt || '').trim();
  return base ? `${base}\n\n${FACE_REF_OUTPUT_RULES}` : FACE_REF_OUTPUT_RULES;
}

function statusOf(error) {
  const direct = Number(error?.status ?? error?.statusCode ?? error?.code);
  if (Number.isInteger(direct) && direct >= 100 && direct < 600) return direct;
  const match = String(error?.message || '').match(/"code"\s*:\s*(\d{3})/);
  return match ? Number(match[1]) : 0;
}

/** Erreur du serveur (5xx, surcharge) : une seule nouvelle tentative sur le MEME modele avant tout secours. */
export function isTransientServerError(error) {
  if (error?.name === 'GeminiNoPartsError') return false;
  const text = String(error?.message || '');
  return statusOf(error) >= 500 || /UNAVAILABLE|overloaded|high demand/i.test(text);
}

/**
 * Faut-il basculer sur le modele de secours ? Oui : modele introuvable ou retire, serveur en echec (apres sa
 * nouvelle tentative), quota. Non : refus de securite (IMAGE_SAFETY), image sans contenu, credit ou plafond de
 * depense epuise (le secours echouerait aussi), requete invalide, session.
 */
export function shouldFallbackToSecondary(error) {
  if (!error || error.name === 'GeminiNoPartsError') return false;
  const text = String(error.message || '');
  const status = statusOf(error);
  if (/IMAGE_SAFETY|SAFETY|PROHIBITED/i.test(text)) return false;
  if (/spending cap|prepayment|credits? (are|is) depleted|billing/i.test(text)) return false;
  if (status === 404 || /NOT_FOUND|not found|not supported|no longer available|deprecated/i.test(text)) return true;
  if (status === 429 || /RESOURCE_EXHAUSTED|quota/i.test(text)) return true;
  return isTransientServerError(error);
}

/**
 * Pur : appelle `generate(model)` sur le modele principal, une nouvelle tentative si le serveur est en echec,
 * puis UN SEUL secours selon `shouldFallbackToSecondary`. Jamais de boucle. Renvoie { result, model, fellBack }.
 */
export async function runWithFaceRefFallback({ generate, primary, fallback, sleep = (ms) => new Promise((r) => setTimeout(r, ms)), warn = () => {} }) {
  const attemptPrimary = async () => {
    try {
      return await generate(primary);
    } catch (error) {
      if (!isTransientServerError(error)) throw error;
      await sleep(1500);
      return generate(primary);
    }
  };

  try {
    return { result: await attemptPrimary(), model: primary, fellBack: false };
  } catch (error) {
    if (!fallback || fallback === primary || !shouldFallbackToSecondary(error)) throw error;
    warn(`[generate:face-ref] bascule sur le modele de secours ${fallback} (principal ${primary} : ${String(error?.message || error).slice(0, 160)})`);
    return { result: await generate(fallback), model: fallback, fellBack: true };
  }
}
