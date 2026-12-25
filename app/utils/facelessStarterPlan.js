// Plan faceless « à écrire soi-même » : une trame de départ standard et la sauvegarde du plan en cours dans le navigateur.
// Rien ici n'appelle Claude : ouvrir la trame ou restaurer un plan ne coûte rien.

/** Nombre maximal de scenes d un plan (meme valeur que MAX_SCENES cote serveur : un test les compare). Au-dela, le serveur COUPE la fin. */
export const MAX_PLAN_SCENES = 24;

const DEFAULT_AVATAR = () => ({ mode: 'head', pose: 'idle', beats: [{ at: 0, expr: 'neutral', flip: false }] })

/** Une scène vide (mêmes champs que celles écrites par Claude). */
export function blankScene(overrides = {}) {
  return {
    say: '', layout: 'title', text: '', title: '', word: '', emoji: '', bg: 'main', captions: true, items: [], sfx: [], avatar: DEFAULT_AVATAR(), ...overrides,
  }
}

/**
 * Trame de départ standard : une accroche, trois points, un appel à l'action.
 * Les textes sont vides : une scène sans texte dit est ignorée au montage, jamais lue.
 */
export function starterPlan() {
  return {
    title: '',
    caption: '',
    hashtags: [],
    theme: 'papercraft-pastel',
    scenes: [
      blankScene({ layout: 'hook' }),
      blankScene({ layout: 'avatar' }),
      blankScene({ layout: 'avatar' }),
      blankScene({ layout: 'avatar' }),
      blankScene({ layout: 'avatar', bg: 'dark' }),
    ],
  }
}

/**
 * Trame « classement » (tier list) : une accroche, une scène de classement à 4 rangées numérotées (S, A, B, C), une fin.
 * Les textes et les logos sont vides : rien n'est inventé, c'est le créateur qui donne le classement.
 */
export function tierStarterPlan() {
  return {
    title: '',
    caption: '',
    hashtags: [],
    theme: 'papercraft-pastel',
    scenes: [
      blankScene({ layout: 'hook' }),
      blankScene({ layout: 'tier', tiers: ['S', 'A', 'B', 'C'].map((label) => ({ label, items: [] })) }),
      blankScene({ layout: 'avatar', bg: 'dark' }),
    ],
  }
}

export const PLAN_STORAGE_KEY = 'plotline-faceless-plan:v1'
export const PLAN_MAX_AGE_MS = 7 * 24 * 3600 * 1000

/** Pur : lit un plan sauvegardé (JSON) ; renvoie null s'il est absent, périmé, d'une autre persona ou mal formé. */
export function parseSavedPlan(raw, { profileId = '', now = Date.now() } = {}) {
  let saved
  try {
    saved = JSON.parse(String(raw || ''))
  } catch {
    return null
  }
  if (!saved || typeof saved !== 'object') return null
  if (String(saved.profileId || '') !== String(profileId || '')) return null
  if (!Number.isFinite(saved.savedAt) || now - saved.savedAt > PLAN_MAX_AGE_MS) return null
  const plan = saved.plan
  if (!plan || typeof plan !== 'object' || !Array.isArray(plan.scenes) || !plan.scenes.length) return null
  // DA choisie pour la video (0 = principale, 1 et 2 = options) : sans elle, le plan reviendrait sur la principale.
  const slot = Number(saved.styleSlot)
  // Le brief saisi (idee, texte source, article) accompagne le plan ; absent des anciennes sauvegardes.
  const text = (value) => (typeof value === 'string' ? value : '')
  const brief = { idea: text(saved.brief?.idea), sourceText: text(saved.brief?.sourceText), sourceArticle: text(saved.brief?.sourceArticle) }
  return { plan, brief, savedAt: saved.savedAt, styleSlot: Number.isInteger(slot) && slot >= 0 && slot <= 2 ? slot : 0 }
}

/** Pur : sérialise le plan en cours pour le navigateur. */
export function serializePlan(plan, { profileId = '', styleSlot = 0, now = Date.now(), brief } = {}) {
  return JSON.stringify({ profileId: String(profileId || ''), styleSlot: Number(styleSlot) || 0, savedAt: now, plan, brief })
}
