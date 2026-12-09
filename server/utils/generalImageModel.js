// Modele d image de tout le produit HORS fiches visage (qui ont leur propre reglage, faceRefModel.js)
// et HORS pack d avatars (FACELESS_AVATAR_MODEL) : Studio, plans, regenerations, retouches,
// fiches d assets, illustrations faceless, B-roll.
//
// INTERRUPTEUR UNIQUE (2026-12-09) : Nano Banana 3 pour les essais de publication en conditions reelles.
// Pour revenir a 3 Pro : changer GENERAL_IMAGE_DEFAULT_MODEL ci-dessous, ou poser
// GENERAL_IMAGE_MODEL=gemini-3-pro-image-preview (variable d environnement, prioritaire).
export const GENERAL_IMAGE_DEFAULT_MODEL = 'gemini-nano-banana-3';

export function resolveGeneralImageModel(env = process.env) {
  const fromEnv = String(env?.GENERAL_IMAGE_MODEL || '').trim();
  return fromEnv || GENERAL_IMAGE_DEFAULT_MODEL;
}
