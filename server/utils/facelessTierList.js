/**
 * Classement (tier list) : des logos entrent un par un au MOT DIT qui les declenche et glissent d un bac vers leur
 * rangee, qui porte un niveau (« S », « A », « B », « C » par defaut). Tout est pur et independant du modele visuel, sur le modele de
 * facelessLogoGrid.js : un modele visuel appelle `tierListHtml` avec sa zone et son habillage (voir `tierCss`).
 *
 * Donnees de la scene (mise en page `tier`) : `tiers` = [{ label, items: [{ image, at }] }]. `image` = id d une
 * illustration du dossier de la persona ou d un logo de la bibliotheque (`lib-<slug>`) ; `at` = mot dit qui declenche le
 * logo. Rien n est jamais invente : les rangees et leur contenu viennent du plan, donc du brief du createur.
 *
 * Pour integrer un modele : poser `tierList: true` dans le registre ENGINES (facelessTemplate.js), dessiner la
 * mise en page `tier` avec `ctx.tierList(scene.tiers, box, opts)` et inclure `tierCss(...)`. Les modeles qui ne le declarent
 * pas retombent sur le defile de logos (`tiersAsStack`).
 */

export const TIER_MIN_LOGOS = 2;
export const TIER_MAX_ROWS = 5;
export const TIER_MAX_LOGOS = 8;
export const TIER_MAX_PER_ROW = 3;
export const TIER_LABEL_MAX = 12;
/** Duree du glissement d un logo vers sa rangee (secondes) : voir l entree `tier-glide` du runtime. */
export const TIER_GLIDE_SECONDS = 0.5;
/** Instant ou le logo touche sa place (le rebond dure ensuite un peu) : c est la que tombe le bruitage. */
export const TIER_LAND_SECONDS = 0.24;
/** Un logo n arrive jamais avant ce delai : les premieres images montrent le tableau vide, jamais un logo coupe. */
export const TIER_FIRST_AT = 0.3;

/** Pur : libelle par defaut d une rangee (numerique : « 1 » pour la rangee de tete). */
export const TIER_LETTERS = ['S', 'A', 'B', 'C', 'D'];
export const tierDefaultLabel = (index) => TIER_LETTERS[index] || String(index + 1);

const collapse = (value) => String(value ?? '').replace(/\s+/g, ' ').trim();

/**
 * Pur : nettoie les rangees d un classement.
 *  - au plus 5 rangees, 3 logos par rangee, 8 logos au total, un logo une seule fois ;
 *  - un logo dont l image n est pas valide (`validImage`) est ecarte ;
 *  - une rangee sans logo valide est supprimee (les libelles par defaut gardent leur numero d origine) ;
 *  - moins de 2 logos valides : [] (la scene retombe alors sur « avatar »).
 * @param {unknown} raw
 * @param {{ validImage: (id: string) => boolean, cue?: (at: unknown) => unknown, text?: (value: unknown, max: number) => string }} options
 */
export function sanitizeTiers(raw, { validImage, cue = (at) => at || 0, text = (value, max) => collapse(value).slice(0, max) } = {}) {
  const seen = new Set();
  let total = 0;
  const rows = [];
  (Array.isArray(raw) ? raw : []).slice(0, TIER_MAX_ROWS).forEach((row, index) => {
    const items = [];
    for (const entry of Array.isArray(row?.items) ? row.items : []) {
      if (items.length >= TIER_MAX_PER_ROW || total >= TIER_MAX_LOGOS) break;
      const image = String(entry?.image ?? entry?.id ?? '');
      if (!image || seen.has(image) || !validImage?.(image)) continue;
      seen.add(image);
      total += 1;
      items.push({ image, at: cue(entry?.at) });
    }
    if (!items.length) return;
    rows.push({ label: text(row?.label, TIER_LABEL_MAX) || tierDefaultLabel(index), items });
  });
  return total >= TIER_MIN_LOGOS ? rows : [];
}

/** Pur : les logos d un classement a plat, dans l ordre d apparition : [{ row, index, item }]. */
export function flattenTiers(tiers) {
  const out = [];
  (tiers || []).forEach((row, r) => (row.items || []).forEach((item, index) => out.push({ row: r, index, item })));
  return out;
}

/** Pur : reconstruit les rangees depuis la liste a plat (apres un calcul d instants), sans toucher aux libelles. */
export function rebuildTiers(tiers, flat) {
  const rows = (tiers || []).map((row) => ({ ...row, items: [] }));
  flat.forEach(({ row, item }) => rows[row].items.push(item));
  return rows;
}

/** Pur : instant d arrivee d un logo (secondes depuis le debut de la scene), jamais avant TIER_FIRST_AT. */
export const tierArrival = (at) => Math.max(TIER_FIRST_AT, Number(at) || 0);

/** Pur : instant du bruitage de placement d un logo. */
export const tierLandingAt = (at) => Number((tierArrival(at) + TIER_LAND_SECONDS).toFixed(3));

// ---------- Couleurs ----------

const channels = (hex) => {
  const n = Number.parseInt(String(hex).replace('#', '').slice(0, 6), 16);
  return Number.isFinite(n) ? [(n >> 16) & 255, (n >> 8) & 255, n & 255] : [0, 0, 0];
};
const toHex = (rgb) => `#${rgb.map((c) => Math.max(0, Math.min(255, Math.round(c))).toString(16).padStart(2, '0')).join('')}`;

/** Pur : melange `hex` avec du blanc (ratio 0 = inchange, 1 = blanc). */
export function lighten(hex, ratio) {
  return toHex(channels(hex).map((c) => c + (255 - c) * ratio));
}

/** Pur : couleur de texte lisible (#fff ou encre sombre) sur un fond donne. */
export function inkOn(hex, dark = '#0f172a') {
  const [r, g, b] = channels(hex).map((c) => { const s = c / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.4 ? dark : '#ffffff';
}

/** Pur : une couleur par rangee, de l accent de la DA (rangee de tete) vers une teinte plus claire (derniere rangee). */
export function tierRowColors(count, accent) {
  const n = Math.max(0, Math.floor(count) || 0);
  return Array.from({ length: n }, (_, i) => lighten(accent, n <= 1 ? 0 : (i / (n - 1)) * 0.55));
}

// ---------- Geometrie ----------

/**
 * Pur : geometrie du classement dans une zone `box` { w, h } (coordonnees locales a la zone). Les rangees sont
 * empilees (4 rangees de ~170 a 220 px), le bac est dessous. Tout tient dans la zone, quelles que soient les rangees.
 * @returns {{ rows: { y: number, h: number, slots: { x: number, y: number, size: number }[] }[], labelW: number, rowH: number, size: number, bin: { x: number, y: number, w: number, h: number }, waiting: { x: number, y: number, size: number }[] }}
 */
export function tierLayout(tiers, box, { gap = 14, maxRowH = 220, binH = 130, binGap = 24, pad = 16, slotGap = 18 } = {}) {
  const list = Array.isArray(tiers) ? tiers : [];
  const n = list.length;
  if (!n) return { rows: [], labelW: 0, rowH: 0, size: 0, bin: { x: 0, y: 0, w: 0, h: 0 }, waiting: [] };
  const availH = box.h - binH - binGap;
  const rowH = Math.max(56, Math.min(maxRowH, Math.floor((availH - gap * (n - 1)) / n)));
  const labelW = Math.round(Math.min(170, Math.max(96, rowH * 0.72)));
  const per = Math.max(1, ...list.map((row) => (row.items || []).length));
  const size = Math.max(36, Math.min(rowH - 2 * pad, Math.floor((box.w - labelW - 2 * pad - slotGap * (per - 1)) / per)));
  const rowsH = n * rowH + (n - 1) * gap;
  const top = Math.max(0, Math.round((box.h - (rowsH + binGap + binH)) / 2));
  const rows = list.map((row, r) => {
    const y = top + r * (rowH + gap);
    return {
      y,
      h: rowH,
      slots: (row.items || []).map((_, j) => ({ x: labelW + pad + j * (size + slotGap), y: y + Math.round((rowH - size) / 2), size })),
    };
  });
  // Le bac prend toute la largeur : les logos y ATTENDENT, alignes dans l ordre ou la voix les cite (waiting[k] = logo k a plat).
  const bin = { x: 0, y: top + rowsH + binGap, w: box.w, h: binH };
  const flat = flattenTiers(list);
  const order = flat.map((entry, k) => ({ k, at: tierArrival(entry.item?.at) })).sort((a, b) => (a.at - b.at) || (a.k - b.k));
  const count = Math.max(1, flat.length);
  const wsize = Math.max(28, Math.min(binH - 2 * 14, 104, Math.floor((box.w - 2 * pad - 12 * (count - 1)) / count)));
  const totalW = count * wsize + (count - 1) * 12;
  const startX = Math.round((box.w - totalW) / 2);
  const waiting = [];
  order.forEach(({ k }, pos) => { waiting[k] = { x: startX + pos * (wsize + 12), y: bin.y + Math.round((binH - wsize) / 2), size: wsize }; });
  return { rows, labelW, rowH, size, bin, waiting };
}

/**
 * Pur : trajectoire d un logo, du centre de sa place d attente (ou du bac) vers le centre de sa case : decalage de
 * depart (dx, dy) a appliquer a la position finale. Le runtime l amortit jusqu a 0 avec un petit rebond (`tier-glide`).
 */
export function tierGlideFrom(slot, from) {
  const w = from.w ?? from.size;
  const h = from.h ?? from.size;
  return {
    dx: Math.round(from.x + w / 2 - (slot.x + slot.size / 2)),
    dy: Math.round(from.y + h / 2 - (slot.y + slot.size / 2)),
  };
}

// ---------- HTML / CSS ----------

const escText = (value) => String(value ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/**
 * HTML du classement dans une zone { w, h } : un tableau de position relative qui contient les rangees (fond et
 * libelle colore), le bac et un element anime (`fx`) par logo. A poser dans un conteneur de la taille de la zone.
 * `colors` : une couleur par rangee (tierRowColors) ; `url` : id d image -> adresse.
 */
export function tierListHtml(tiers, box, { fx, url, colors = [], z = 3 }) {
  const list = Array.isArray(tiers) ? tiers : [];
  if (!list.length) return '';
  const g = tierLayout(list, box);
  const labelSize = Math.round(Math.min(96, g.rowH * 0.5));

  const rowsHtml = list.map((row, r) => {
    const color = colors[r] || colors[colors.length - 1] || '#4f46e5';
    const geo = g.rows[r];
    return `<div class="tier-row" style="top:${geo.y}px;height:${geo.h}px">`
      + `<div class="tier-label" style="width:${g.labelW}px;background:${color};color:${inkOn(color)}">`
      + `<span data-fit-w="${g.labelW - 20}" data-fit-h="${geo.h - 12}" style="font-size:${labelSize}px">${escText(row.label)}</span></div></div>`;
  }).join('');

  const logos = [];
  let k = 0;
  list.forEach((row, r) => (row.items || []).forEach((item, j) => {
    const slot = g.rows[r].slots[j];
    const wait = g.waiting[k] || g.bin;
    k += 1;
    const arrive = Number(tierArrival(item.at).toFixed(3));
    const { dx, dy } = tierGlideFrom(slot, wait);
    // Le logo attend dans le bac jusqu a son mot, puis le meme logo glisse vers sa rangee.
    logos.push(fx(`<div class="logo-tile"><img alt="" src="${url(item.image)}"></div>`, {
      x: wait.x, y: wait.y, w: wait.size ?? slot.size, h: wait.size ?? slot.size, enter: 'instant', fixedEnter: true, at: 0, until: arrive,
      rot: 0, boil: 0, z, cls: 'tier-wait',
    }));
    logos.push(fx(`<div class="logo-tile"><img alt="" src="${url(item.image)}"></div>`, {
      x: slot.x, y: slot.y, w: slot.size, h: slot.size, enter: 'tier-glide', fixedEnter: true, at: arrive,
      rot: 0, boil: 0, z, data: { 'from-x': dx, 'from-y': dy },
    }));
  }));

  return `<div class="tier-board" style="width:${box.w}px;height:${box.h}px">${rowsHtml}`
    + `<div class="tier-bin" style="left:${g.bin.x}px;top:${g.bin.y}px;width:${g.bin.w}px;height:${g.bin.h}px"></div>${logos.join('')}</div>`;
}

/**
 * Habillage commun du classement (un modele peut le completer ou le remplacer) : `band` = fond d une rangee,
 * `line` = couleur du trait du bac, `font` = police des libelles. Les tuiles de logo (`.logo-tile`) viennent de `logoTileCss`.
 */
export function tierCss({ band = '#1a1a1e', line = 'rgba(255,255,255,.28)', font = 'inherit', radius = 22 } = {}) {
  return `.tier-board{position:relative;flex:0 0 auto}`
    + `.tier-row{position:absolute;left:0;right:0;background:${band};border-radius:${radius}px;overflow:hidden}`
    + `.tier-label{position:absolute;left:0;top:0;bottom:0;display:flex;align-items:center;justify-content:center;text-align:center;font-family:${font};font-weight:800;line-height:1;letter-spacing:-.02em;overflow:hidden}`
    + `.tier-label span{display:inline-block;max-width:100%;overflow-wrap:anywhere}`
    + `.tier-bin{position:absolute;border:4px dashed ${line};border-radius:${radius + 6}px}`;
}
