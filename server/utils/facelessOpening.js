/**
 * Ouverture de la video : la premiere image decide si l on reste. La phrase d accroche y est ENTIERE, tres grande
 * (aucun mot qui attend la voix, aucune carte vide), avec l avatar en grand deja en place, et la voix demarre sans
 * blanc. Chaque modele visuel dessine son ouverture dans son propre style ; la regle commune est ici. Pur.
 */

/** Modeles visuels qui dessinent une ouverture (les autres gardent leur premiere scene et leur reglage de voix). */
export const OPENING_TEMPLATES = ['dashboard', 'fenetre', 'editeur'];

const OPENING_LAYOUTS = ['hook', 'title', 'avatar'];

/** Pur : l ouverture est active sauf si le createur l a coupee sur ce plan (`opening: false`). */
export const hasOpening = (plan) => plan?.opening !== false;

/** Pur : reporte le choix d un plan sur celui qui le remplace (revision ou retouche ecrite par Claude). */
export function withOpeningChoice(plan, previous) {
  return hasOpening(previous) ? plan : { ...plan, opening: false };
}

/** Pur : la phrase affichee par l ouverture. */
export const openingText = (scene) => String(scene?.text || scene?.title || '').trim();

/**
 * Pur : assemble les mots de l ouverture ([{ text, br }], `wrap` rend le HTML d un mot). En francais, « : ! ? ; » et les
 * guillemets restent colles a leur mot (espace insecable) : jamais un deux-points seul en debut de ligne.
 */
export function joinOpeningWords(units, wrap) {
  return units.reduce((html, unit, i) => {
    const part = unit.br ? '<br>' : wrap(unit);
    if (!i) return part;
    // Une virgule ou un point isoles (apres un mot en surbrillance : « **clients**, pas ») restent colles au mot, sans espace.
    if (/^[,.…]+$/.test(unit.text || '')) return html + part;
    const glued = /^[:;!?»]+$/.test(unit.text || '') || units[i - 1].text === '«';
    return html + (glued ? '&nbsp;' : ' ') + part;
  }, '');
}

/**
 * Pur : cette scene, placee en premier, peut-elle prendre le dessin d ouverture ? Il faut une mise en page de texte avec
 * quelque chose a ecrire. `drawsCompare` : le modele dessine les comparaisons d une accroche (Dashboard) ; elle garde
 * alors son dessin, elles ne doivent pas disparaitre.
 */
export function canOpen(scene, { drawsCompare = true } = {}) {
  if (!OPENING_LAYOUTS.includes(scene?.layout) || !openingText(scene)) return false;
  return !(drawsCompare && scene.layout === 'hook' && scene.compare?.length);
}
