/**
 * Défauts de l'écran « Créer » d'une identité : ce que la DA ne porte pas déjà (type de voix, expressivité,
 * ouverture, écrans composés, DA préférée), rangés dans `facelessStyle.createDefaults` (aucune colonne).
 * Ils ne sont écrits que sur demande explicite (« Enregistrer comme défaut »). Tout est pur.
 */
import { REEL_STABILITIES } from './facelessReelSettings.js';

export const VOICE_MODES = ['synth', 'clone', 'own'];
const VOICE_ID = /^[A-Za-z0-9_-]{1,64}$/;
const voiceId = (value) => (VOICE_ID.test(String(value || '')) ? String(value) : '');

/** Pur : réglage complet et sûr, ou `null` quand rien n'a jamais été enregistré. */
export function normalizeCreateDefaults(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const slot = Number(raw.styleSlot);
  return {
    voiceMode: VOICE_MODES.includes(raw.voiceMode) ? raw.voiceMode : 'synth',
    voiceId: voiceId(raw.voiceId),
    cloneVoiceId: voiceId(raw.cloneVoiceId),
    stability: REEL_STABILITIES.includes(raw.stability) ? raw.stability : 'natural',
    captions: raw.captions !== false,
    openingPhrase: raw.openingPhrase !== false,
    freeScreens: raw.freeScreens === true,
    freeModel: raw.freeModel === 'opus' ? 'opus' : 'sonnet',
    styleSlot: Number.isInteger(slot) && slot >= 0 && slot <= 2 ? slot : 0,
  };
}
