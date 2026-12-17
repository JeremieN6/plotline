import { sanitizeBrollPlan } from '../../server/utils/brollPlan.js'

// Brouillon de la video B-roll gardé dans le navigateur (localStorage) : quitter la page ne fait plus perdre
// un plan écrit et corrigé à la main. Une seule clé, propre à ce navigateur (rien n'est envoyé au serveur).
export const BROLL_DRAFT_KEY = 'plotline-broll-draft:v1'
export const BROLL_DRAFT_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000
const MAX_RAW_LENGTH = 120000

const clip = (value, max) => String(value ?? '').slice(0, max)
const asList = (value) => (Array.isArray(value) ? value.map((item) => clip(item, 240)).filter(Boolean).slice(0, 3) : [])

/** Texte à enregistrer, ou null s'il n'y a rien à garder (ni plan ni idée). Pur. */
export function serializeBrollDraft({ idea = '', profileId = '', plan = null, critique = null, faceStrategy = 'single' } = {}, now = Date.now()) {
  const cleanPlan = plan ? sanitizeBrollPlan(plan) : null
  const hasPlan = Boolean(cleanPlan?.segments?.length)
  if (!hasPlan && !String(idea).trim()) return null
  return JSON.stringify({
    savedAt: now,
    idea: clip(idea, 1500),
    profileId: clip(profileId, 80),
    faceStrategy: faceStrategy === 'separate' ? 'separate' : 'single',
    plan: hasPlan ? cleanPlan : null,
    critique: critique
      ? { verdict: critique.verdict === 'a_preciser' ? 'a_preciser' : 'pret', strengths: asList(critique.strengths), risks: asList(critique.risks), questions: asList(critique.questions) }
      : null,
  })
}

/** Brouillon relu : null si absent, illisible, trop gros ou trop ancien. Pur (jamais d'exception). */
export function parseBrollDraft(raw, now = Date.now()) {
  if (typeof raw !== 'string' || !raw || raw.length > MAX_RAW_LENGTH) return null
  let data
  try {
    data = JSON.parse(raw)
  } catch {
    return null
  }
  if (!data || typeof data !== 'object') return null
  const savedAt = Number(data.savedAt)
  if (!Number.isFinite(savedAt) || now - savedAt > BROLL_DRAFT_MAX_AGE_MS || savedAt > now + 60000) return null
  const plan = data.plan ? sanitizeBrollPlan(data.plan) : null
  const hasPlan = Boolean(plan?.segments?.length)
  const idea = clip(data.idea, 1500)
  if (!hasPlan && !idea.trim()) return null
  return {
    savedAt,
    idea,
    profileId: clip(data.profileId, 80),
    faceStrategy: data.faceStrategy === 'separate' ? 'separate' : 'single',
    plan: hasPlan ? plan : null,
    critique: data.critique && typeof data.critique === 'object'
      ? { verdict: data.critique.verdict === 'a_preciser' ? 'a_preciser' : 'pret', strengths: asList(data.critique.strengths), risks: asList(data.critique.risks), questions: asList(data.critique.questions) }
      : null,
  }
}
