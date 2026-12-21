import { injectBody } from './injectBody.js';
import { normalizeStartScene, optionText } from './brollStartScene.js';
import { PROMPT_JSON_TO_PRO_IMAGE } from './promptTemplates.js';

// Consigne de la première image selon le décor choisi (côté serveur seulement : elle embarque les gabarits de prompt).
const HEAD = [
  'The reference image is a face reference sheet of ONE person.',
  'Generate ONE single photorealistic vertical 9:16 image of this exact same person (same face, same facial structure, same eye color, same skin with its natural details, same hair color and length).',
];
const TAIL = [
  'Hair worn loose and natural. Natural skin texture, no beauty filter.',
  'No text, no captions, no panels, no collage, no camera interface or UI overlay.',
];

/** Consigne de la première image selon le décor choisi (hors préset « default », qui garde le texte historique de brollFace). Pur. */
export function buildStartScenePrompt(scene, persona = {}) {
  const chosen = normalizeStartScene(scene);
  if (chosen.preset === 'selfie') {
    return [
      ...HEAD,
      `She is ${optionText('selfie', 'lieu', chosen.params.lieu)}, filming herself at arm's length with a phone (the phone itself is NOT visible), framed from the top of the head to the upper chest, looking straight into the lens as if she is talking, mouth slightly open mid-sentence.`,
      optionText('selfie', 'accessoire', chosen.params.accessoire),
      `She wears ${optionText('selfie', 'tenue', chosen.params.tenue)}. Natural daylight or ambient light, natural phone-camera look with a slightly wide lens.`,
      ...TAIL,
    ].join(' ');
  }
  if (chosen.preset === 'podcast') {
    return [
      ...HEAD,
      `She is seated in a professionally set up video podcast studio: ${optionText('podcast', 'decor', chosen.params.decor)}.`,
      `Lighting: ${optionText('podcast', 'lumiere', chosen.params.lumiere)}.`,
      `Framing: ${optionText('podcast', 'cadrage', chosen.params.cadrage)}.`,
      `${optionText('podcast', 'regard', chosen.params.regard).replace(/^./, (c) => c.toUpperCase())}.`,
      'A boom-arm microphone on a stand is placed BESIDE her face, close to her mouth but NEVER covering her lips: her mouth is fully visible. A simple fitted white top.',
      ...TAIL,
    ].join(' ');
  }
  if (chosen.preset === 'pinterest' && chosen.sceneJson) {
    const injected = injectBody(chosen.sceneJson, {
      silhouette: persona?.silhouette, gender: persona?.gender, influencerName: persona?.name,
    });
    return [
      PROMPT_JSON_TO_PRO_IMAGE.replace('{scene_json}', JSON.stringify(injected, null, 2)),
      'Vertical 9:16 framing, the person centered and clearly visible. Any microphone or accessory must never cover her lips: her mouth stays fully visible.',
      'No text, no captions, no camera interface or UI overlay.',
    ].join('\n\n');
  }
  return '';
}
