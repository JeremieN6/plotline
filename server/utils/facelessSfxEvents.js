/**
 * Bruitages deduits de ce qui se passe A L ECRAN : le moteur connait l instant exact ou une rangee de liste,
 * un tampon, une notification ou un clic de curseur apparaissent, donc le son tombe toujours dessus (Claude ne
 * garde que les sons qui soulignent le SENS d un mot). Pur : une scene placee -> des evenements { role, at,
 * weight } (at = secondes depuis le debut de la scene, comme les `data-at` de la page).
 *
 * Les instants copient ceux des modeles visuels (facelessTemplateHanko.js, ...Journal.js, ...Herbier.js,
 * ...Editeur.js) : a garder alignes quand une animation change. Les modeles anterieurs partagent des instants
 * moyens (un mot geant se pose vers 0,25 s) : l ecart reste sous 0,1 s.
 */

import { pace } from './facelessTemplateEditeur.js';
import { canOpen } from './facelessOpening.js';
import { FACELESS_SFX_PALETTES } from '../data/facelessSfxPalettes.js';
import { flattenTiers, tierLandingAt } from './facelessTierList.js';
import { FREE_LAYOUT } from './facelessFree.js';

// Roles joues tour a tour par un element d ecran compose qui n a pas de sens particulier.
const NEUTRAL_ROLES = ['item', 'appear', 'click', 'surprise', 'place', 'write'];

/** Pur : les sons neutres d une palette (trois au plus, tous differents). */
export function neutralSounds(paletteKey = 'full') {
  const byRole = FACELESS_SFX_PALETTES[paletteKey]?.byRole || FULL_BY_ROLE;
  return [...new Set(NEUTRAL_ROLES.map((role) => byRole[role]).filter(Boolean))].slice(0, 3);
}

// Son de chaque role pour la palette "full" (DA personnalisee ou papercraft : les sons d origine).
const FULL_BY_ROLE = {
  appear: 'paper/paper-cutout-place', place: 'paper/paper-cutout-place', item: 'paper/sticker-peel', chapter: 'paper/paper-flip', strong: 'paper/stamp-thump',
  click: 'girly/mouse-click-soft', good: 'girly/sparkle-twinkle', error: 'fail-error/nope', write: 'paper/pencil-scribble',
};

/** Pur : evenements sonores d une scene placee { layout, items, start, end, jp, tab }. */
export function sceneSoundEvents(scene, { template = 'classic' } = {}) {
  const dur = Math.max(0, Number(scene?.end ?? 0) - Number(scene?.start ?? 0));
  const k = pace(scene);
  const events = [];
  const add = (role, at, weight = 1, name = '', extra = {}) => {
    if (at >= 0 && at < dur - 0.2) events.push({ role, at: Number(at.toFixed(3)), weight, ...(name ? { name } : {}), ...extra });
  };
  const clampAt = (at) => Math.min(Math.max(0, Number(at) || 0), Math.max(0.2, dur - 0.5));
  const hanko = template === 'hanko';
  const journal = template === 'journal';

  switch (scene?.layout) {
    case FREE_LAYOUT:
      // Ecran compose : un souffle discret au changement d ecran, puis un son quand un element cale sur un mot
      // apparait (`cues`, voir facelessTimeline.js) : celui du sens du mot (`sound`), sinon un son neutre qui alterne.
      add('chapter', 0.05, 0.7, '', { gain: 0.35, repeat: true });
      for (const cue of scene.cues || []) if (cue.at > 0) add(cue.sound || 'item', cue.at, cue.sound ? 1.2 : 1, '', { free: true });
      break;
    case 'list':
      for (const item of scene.items || []) {
        // Ligne "a venir" du Journal : rien n est livre, donc pas de son.
        if (journal && item.tone === 'watch') continue;
        const role = item.tone === 'avoid' ? 'error' : (template === 'herbier' && item.tone === 'good' ? 'good' : 'item');
        add(role, clampAt(item.at), role === 'error' ? 1.4 : (role === 'good' ? 1.2 : 1));
      }
      break;
    case 'label': {
      // Herbier : le trait balaie l etiquette, chaque ingredient JUGE sonne a son passage.
      const rows = (scene.items || []).slice(0, 8);
      const start = 0.55 * k;
      const speed = 120 / Math.max(0.5, k);
      rows.forEach((row, i) => {
        const at = start + ((i + 0.5) * 84) / speed;
        if (row.tone === 'avoid') add('error', at, 1.4);
        else if (row.tone === 'good') add('good', at, 1.2);
      });
      break;
    }
    case 'word':
      if (hanko && scene.jp) add('strong', 0.55 * k, 1.5);
      else add('strong', 0.25, 1);
      break;
    case 'logo':
      add('strong', 0.25, 1);
      break;
    case 'tier':
      // Classement : un son de placement quand chaque logo touche sa rangee (arrivee + fin du glissement).
      for (const { item } of flattenTiers(scene.tiers)) add('place', tierLandingAt(item.at), 1.1);
      break;
    case 'stat':
      add('click', 0.3, 0.9);
      break;
    case 'slideshow': {
      // Defile : un son a chaque changement d image (celui choisi pour la scene, ou le son de rangee de la palette).
      if (scene.imageSound === 'none') break;
      add('appear', 0.25, 0.8);
      (scene.images || []).slice(1).forEach((image) => add('item', clampAt(image.at), 1, scene.imageSound || ''));
      break;
    }
    case 'photo':
      add('appear', 0.25, 0.8);
      if (hanko && scene.tab) add('strong', 0.8, 1.5);
      // Journal : le curseur arrive sur la capture a 0,5 + 0,6 s et clique.
      if (journal) add('click', 1.1, 1.2);
      break;
    case 'title':
      add('chapter', 0.05, 0.7);
      if (hanko) add('strong', 0.6, 1.5);
      if (journal && scene.tab) add('good', 0.7, 1.2);
      if (template === 'editeur') add('write', 0.4, 1);
      break;
    case 'avatar':
      if (hanko) add('strong', 0.6, 1.5);
      else add('appear', 0.4, 0.6);
      break;
    case 'hook':
      if (template === 'editeur') add('write', 0.4, 1);
      break;
    default:
      break;
  }
  return events;
}

/**
 * Pur : bruitages du moteur pour toutes les scenes, au format de la timeline
 * ([{ name, start, gain, scene, cued, engine, role, weight }]), avec le son de la palette de la DA pour chaque role.
 */
export function engineSfx(scenes, style, paletteKey = 'full', { opening = true } = {}) {
  const palette = FACELESS_SFX_PALETTES[paletteKey];
  const out = [];
  const neutrals = neutralSounds(paletteKey);
  (scenes || []).forEach((scene, index) => {
    // Ouverture de l Editeur : la phrase est deja affichee, aucun code ne se tape, donc pas de bruit de frappe.
    const noTyping = opening && index === 0 && style?.template === 'editeur' && canOpen(scene, { drawsCompare: false });
    for (const event of sceneSoundEvents(scene, { template: style?.template })) {
      if (noTyping && event.role === 'write') continue;
      // Premiere scene composee : tout est en place des la premiere image, aucun son d apparition.
      if (opening && index === 0 && scene.layout === FREE_LAYOUT) continue;
      // Le souffle de changement d ecran compose : un ecran sur deux seulement.
      if (scene.layout === FREE_LAYOUT && event.role === 'chapter' && index % 2 === 0) continue;
      // Un son CHOISI par le createur (defile d images) passe tel quel, meme hors de la palette de la DA.
      const own = event.name || (palette ? palette.byRole[event.role] : FULL_BY_ROLE[event.role]);
      // Element compose : le son du sens d abord, puis les neutres si la palette n en a pas ou s il vient de jouer.
      const variants = event.free ? [...new Set([...(event.role === 'item' ? [] : [own]), ...neutrals])].filter(Boolean) : null;
      const name = variants ? variants[0] : own;
      if (!name) continue;
      out.push({ name, start: Number((scene.start + event.at).toFixed(3)), gain: event.gain ?? 0.5, scene: index, cued: true, engine: true, role: event.role, weight: event.weight, custom: Boolean(event.name), ...(event.repeat ? { repeat: true } : {}), ...(variants ? { variants, neutral: event.role === 'item' } : {}) });
    }
  });
  return out;
}
