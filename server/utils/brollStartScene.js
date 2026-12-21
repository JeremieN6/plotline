import { ART_DIRECTIONS } from '../data/artDirections.js';

// Décor de la PREMIÈRE IMAGE des plans visage du B-roll (l image qui fixe visage, tenue, décor et accessoires de toute la vidéo).
// Quatre façons de la décrire, toutes à partir de la fiche de référence de la persona :
//   default   : fond gris neutre, t-shirt blanc (comportement historique) ;
//   selfie    : selfie parlé à la main (lieu + écouteur filaire) ;
//   podcast   : studio de podcast, réglages repris de la DA « Studio de podcast » (décor, lumière, cadrage, regard) ;
//   pinterest : une image Pinterest choisie par l utilisateur, LUE en description JSON (jamais utilisée telle quelle) ;
//               la persona est injectée dans cette description, comme dans le workflow Reel.
// Pur (aucun réseau) : sert au serveur ET à la page.

const podcastDirection = ART_DIRECTIONS.find((item) => item.id === 'PODCAST_STUDIO');
const podcastParam = (key) => podcastDirection.parameters.find((parameter) => parameter.key === key);

export const START_SCENE_PRESETS = {
  default: { label: 'Fond gris neutre (par défaut)', params: [] },
  selfie: {
    label: 'Selfie parlé',
    params: [
      {
        key: 'lieu', label: 'Lieu', default: 'city_day',
        options: [
          { id: 'city_day', label: 'Rue de ville, de jour', text: 'outdoors on a city street in daylight, blurred glass office buildings and a pale sky behind her' },
          { id: 'rooftop_night', label: 'Toit, de nuit', text: 'on a rooftop terrace at night, blurred lit apartment buildings and a dark sky behind her' },
          { id: 'bedroom', label: 'Chambre, lumière chaude', text: 'at home in a softly lit bedroom, a blurred bed and a warm lamp behind her' },
        ],
      },
      {
        key: 'tenue', label: 'Tenue', default: 'knit_sweater',
        options: [
          { id: 'knit_sweater', label: 'Pull en maille oversize', text: 'a cozy oversized light-grey knit sweater' },
          { id: 'denim_jacket', label: 'Veste en jean', text: 'a light denim jacket over a simple white top' },
          { id: 'puffer', label: 'Doudoune', text: 'a short beige puffer jacket' },
          { id: 'fitted_top', label: 'Haut ajusté sombre', text: 'a simple dark fitted top' },
        ],
      },
      {
        key: 'accessoire', label: 'Accessoire', default: 'cable_chin',
        options: [
          { id: 'cable_chin', label: 'Écouteur filaire, fil tenu sous le menton (bouche visible)', text: 'A white wired earbud is in one ear and its thin white cord hangs down. With her free hand she holds the cord at chin height, the small inline control box just BELOW her lips like a tiny microphone, her mouth fully visible, fingers natural and correctly formed.' },
          { id: 'cable_mouth', label: 'Écouteur filaire, boîtier devant la bouche', text: 'A white wired earbud is in one ear and its thin white cord hangs down. With her free hand she holds the cord up near her mouth, the small inline control box in front of her lips like a tiny microphone, fingers natural and correctly formed.' },
          { id: 'none', label: 'Aucun accessoire', text: 'No accessory, her hands are out of frame.' },
        ],
      },
    ],
  },
  podcast: {
    label: 'Studio de podcast',
    params: [
      podcastParam('decor'),
      podcastParam('lumiere'),
      podcastParam('cadrage'),
      { ...podcastParam('regard'), default: 'camera' },
    ],
  },
  pinterest: { label: 'Inspiration Pinterest', params: [] },
};

export const START_SCENE_MAX_JSON = 16000;

export const optionText = (preset, key, id) => {
  const parameter = START_SCENE_PRESETS[preset].params.find((entry) => entry.key === key);
  return (parameter.options.find((option) => option.id === id) || parameter.options.find((option) => option.id === parameter.default)).text;
};

/** Décor nettoyé : préset connu, réglages connus, description JSON bornée (sans le texte lu dans l image). Ne leve jamais. */
export function normalizeStartScene(raw) {
  const preset = Object.hasOwn(START_SCENE_PRESETS, raw?.preset) ? raw.preset : 'default';
  const params = {};
  for (const parameter of START_SCENE_PRESETS[preset].params) {
    const wanted = String(raw?.params?.[parameter.key] || '').trim();
    params[parameter.key] = parameter.options.some((option) => option.id === wanted) ? wanted : parameter.default;
  }
  let sceneJson = null;
  if (preset === 'pinterest' && raw?.sceneJson && typeof raw.sceneJson === 'object' && !Array.isArray(raw.sceneJson)) {
    const copy = JSON.parse(JSON.stringify(raw.sceneJson));
    delete copy.text_ocr;
    if (JSON.stringify(copy).length <= START_SCENE_MAX_JSON) sceneJson = copy;
  }
  return { preset, params, sceneJson };
}

