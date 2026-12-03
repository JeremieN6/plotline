/**
 * Modele visuel "Dashboard" (DA G de Claude Design, docs/faceless-design-brief) : une interface produit claire.
 * Fond gris froid, cartes blanches, pastilles de statut, un graphique qui se construit sous les yeux, des chiffres
 * qui comptent. Pour les SaaS, le business, la finance, les chiffres.
 *
 * Les donnees du graphique viennent UNIQUEMENT du plan (champ "series" ou "compare", donc du script) : rien n est
 * invente. Sans au moins deux valeurs chiffrees, il n y a pas de graphique, seulement le chiffre.
 * Rouge et vert ne servent qu au sens (baisse / hausse) et sont toujours doubles d un mot ou d une fleche.
 */

import { logoRows, logoTileCss } from './facelessLogoGrid.js';
import { tierCss, tierRowColors } from './facelessTierList.js';
import { canOpen, joinOpeningWords, openingText } from './facelessOpening.js';
import { esc, parseCountable, revealTimes, revealUnits, spokenAt } from './facelessTemplateFenetre.js';
import { pace } from './facelessTemplateEditeur.js';

const X = 96;
const W = 888;
const PAD = 48;
const TOP = 420;
const GAP = 28;
const INNER_W = W - PAD * 2; // 792

const C = {
  line: '#e2e5ec', ink: '#0f172a', gray: '#64748b', indigoSoft: '#eef2ff', red: '#d92d20', green: '#067647',
  redSoft: '#fee4e2', redInk: '#b42318', greenSoft: '#d1fadf', blueSoft: '#dbeafe', blue: '#1d4ed8',
};

/** Teinte douce de l accent (mele a du blanc) : pastilles et fonds d icone suivent la couleur de la DA. */
const softTint = (hex, ratio = 0.9) => {
  const n = Number.parseInt(String(hex).replace('#', ''), 16);
  const mix = (c) => Math.round(c + (255 - c) * ratio);
  return `#${[(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => mix(c).toString(16).padStart(2, '0')).join('')}`;
};
const accentRgba = (hex, alpha) => {
  const n = Number.parseInt(String(hex).replace('#', ''), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${alpha})`;
};

const noMarks = (text) => String(text ?? '').replace(/\*\*/g, '');

const ICONS = {
  trend: '<polyline points="3,7 9,13 13,9 21,17"/><polyline points="15,17 21,17 21,11"/>',
  chat: '<path d="M4 5h16v11H9l-5 4z"/>',
  doc: '<path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><line x1="9" y1="9" x2="15" y2="9"/><line x1="9" y1="13" x2="15" y2="13"/>',
  cross: '<line x1="6" y1="6" x2="18" y2="18"/><line x1="18" y1="6" x2="6" y2="18"/>',
  check: '<polyline points="5,13 10,18 19,7"/>',
  info: '<circle cx="12" cy="12" r="9"/><line x1="12" y1="11" x2="12" y2="17"/><line x1="12" y1="7.5" x2="12" y2="7.6"/>',
};

/** Pur : type d une notification (champ `tabTone`) : 'good' (check vert), 'info' (pastille bleue) ou 'alert' (croix rouge, defaut). */
export function toastKind(scene) {
  return scene?.tabTone === 'good' || scene?.tabTone === 'info' ? scene.tabTone : 'alert';
}
const TOAST_LOOK = { alert: { cls: 'danger', icon: 'cross' }, good: { cls: 'ok', icon: 'check' }, info: { cls: 'info', icon: 'info' } };
const ICON_CYCLE = ['trend', 'chat', 'doc'];

function icon(name, size = 52) {
  return `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">${ICONS[name] || ICONS.doc}</svg>`;
}

/** Pur : sens d une valeur ("en baisse", "+12 %", "stables") : 'down', 'up' ou 'flat'. */
export function trendOf(text) {
  const t = String(text || '').toLowerCase();
  if (/(baisse|chute|perd|perte|recul|diminu|↓|↘|−\s?\d|(^|\s)-\s?\d)/.test(t)) return 'down';
  if (/(hausse|gagn|croiss|augment|gain|↑|↗|\+\s?\d)/.test(t)) return 'up';
  return 'flat';
}

/** Pur : couleur de la pastille d un texte : 'alert' (rouge), 'good' (vert) ou 'neutral'. */
export function pillTone(text) {
  const t = String(text || '').toLowerCase();
  if (/(alerte|danger|urgent|erreur|baisse|chute|perd|perte|recul|critique)/.test(t)) return 'alert';
  if (/(hausse|gagn|croiss|gain|économ|économie|réduit|↓|↑|\+\s?\d|−\s?\d)/.test(t)) return 'good';
  return 'neutral';
}

/**
 * Pur : les valeurs a tracer { label, value } : "series" du plan (jusqu a 8), sinon "compare" ;
 * null s il y a moins de deux valeurs chiffrees.
 */
export function seriesFor(scene) {
  const read = (list) => (Array.isArray(list) ? list : [])
    .map((row) => ({ label: String(row?.label ?? ''), value: parseCountable(row?.value)?.number }))
    .filter((row) => Number.isFinite(row.value));
  const series = read(scene?.series);
  if (series.length >= 2) return series.slice(0, 8);
  const compare = read(scene?.compare);
  return compare.length >= 2 ? compare.slice(0, 8) : null;
}

/**
 * Pur : geometrie d une courbe dans un cadre w x h : points, ligne et aire. La plus grande valeur est en haut ;
 * des valeurs egales donnent une droite au milieu.
 */
export function chartGeometry(values, { w = INNER_W, h = 360, padX = 16, padTop = 36, padBottom = 36 } = {}) {
  const n = values.length;
  if (n < 2) return null;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min;
  const points = values.map((value, i) => ({
    x: Number((padX + (i * (w - padX * 2)) / (n - 1)).toFixed(1)),
    y: Number((span === 0 ? h / 2 : padTop + ((max - value) / span) * (h - padTop - padBottom)).toFixed(1)),
  }));
  const line = points.map((p, i) => `${i ? 'L' : 'M'}${p.x},${p.y}`).join(' ');
  return { points, line, area: `${line} L${points[n - 1].x},${h} L${points[0].x},${h} Z`, w, h };
}

/** Courbe de remplissage decorative d une carte (mini graphique), sans donnees : plate, qui baisse ou qui monte. */
function sparkPath(trend) {
  if (trend === 'down') return 'M2,10 L120,22 L240,34 L358,52';
  if (trend === 'up') return 'M2,52 L120,38 L240,26 L358,8';
  return 'M2,32 L90,30 L180,34 L270,31 L358,33';
}

function spark(trend, at) {
  const color = trend === 'down' ? C.red : (trend === 'up' ? C.green : C.gray);
  return `<svg class="spark" viewBox="0 0 360 60" width="100%" height="60"><path d="${sparkPath(trend)}" fill="none" stroke="${color}" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" pathLength="1" stroke-dasharray="1" stroke-dashoffset="1" data-dash-at="${at}" data-dash-dur="0.8"/></svg>`;
}

function pill(text, at, tone = pillTone(text)) {
  return `<span class="pill ${tone} wd" data-enter="pill" data-at="${at}" data-rot="0" data-boil="0">${esc(text)}</span>`;
}

/** Titre de carte : mots qui apparaissent sur la voix, le mot cle passe du gris a l accent quand il est dit. */
function heading(ctx, scene, text, { size = 122, start = 0.2, maxH = 520 } = {}) {
  if (!String(text || '').trim()) return '';
  const units = revealUnits(text);
  const times = revealTimes(units, scene, { start, waitKeyword: false });
  const gray = C.gray;
  const accent = ctx.style.palette.accent;
  const html = units.map((unit, i) => {
    if (unit.br) return '<br>';
    if (!unit.kw) return `<span class="wd" data-enter="word-rise" data-at="${times[i]}" data-rot="0" data-boil="0">${esc(unit.text)}</span>`;
    const said = spokenAt(unit.text, scene);
    const inkAt = said != null && said - 0.1 > times[i] ? said - 0.1 : times[i] + 0.3;
    return `<span class="wd kw" data-enter="word-rise" data-at="${times[i]}" data-rot="0" data-boil="0" data-ink-a="${gray}" data-ink-b="${accent}" data-ink-at="${inkAt.toFixed(3)}">${esc(unit.text)}</span>`;
  }).join(' ');
  return `<div class="gh" data-fit-w="${INNER_W}" data-fit-h="${maxH}" style="font-size:${size}px">${html}</div>`;
}

const label = (text) => (text ? `<div class="lab">${esc(noMarks(text))}</div>` : '');

/** Une carte blanche animee ; `follow` la pose sous une autre carte. */
function cardFx(ctx, { inner, at = 0, id, follow, y = TOP, gap = GAP, cls = '', attrs = '', enter = 'card', w = W, x = X }) {
  const html = `<div class="gcard ${cls}"${attrs}>${inner}</div>`;
  // Cadre d ecran : la carte presente au debut de la scene est visible des la premiere image (elle ne fond pas depuis le vide).
  const entry = ctx.style?.screenFrame && enter === 'card' && !at ? 'screen-swap' : enter;
  return ctx.fx(html, { x, y, w, enter: entry, fixedEnter: true, at, rot: 0, boil: 0, z: 3, id, follow, gap });
}

/** Avatar de la scene en cours quand le cadre d ecran est actif : il se pose DEVANT la fenetre, pas dedans. */
let frontHtml = '';

/** Avatar illustre, en bas a droite, DEVANT les cartes : un buste monte du bas de l ecran, une tete a le bas fondu. */
function avatar(ctx, scene, { opening = false } = {}) {
  if (ctx.noAvatar) return '';
  const settings = scene.avatar || {};
  if (settings.hidden) return '';
  const beats = scene.beats?.length ? scene.beats : [{ at: 0, expr: settings.expr || 'neutral' }];
  const html = beats.map((beat, i) => {
    const until = i + 1 < beats.length ? beats[i + 1].at : undefined;
    const visual = ctx.avatarVisual(beat, settings);
    const flip = beat.flip ?? settings.flip ?? false;
    const body = visual.mode === 'body';
    // Ouverture : avatar en grand, centre, present des la premiere image.
    const w = opening ? (body ? 660 : 740) : (body ? 440 : 480);
    const h = Math.round(w * (body ? 580 / 420 : 320 / 340));
    return ctx.fx(`<div class="avatar m-${visual.mode}${flip ? ' flip' : ''}">${visual.html}</div>`, {
      x: opening ? Math.round((1080 - w) / 2) : 1080 - 50 - w, y: (body ? 1920 : 1860) - h, w, h,
      enter: i === 0 && !opening ? 'rise-soft' : 'instant', fixedEnter: true, at: i === 0 ? (opening ? 0 : 0.15) : beat.at, until, rot: 0, boil: 0, z: 6,
    });
  }).join('');
  if (!ctx.style.screenFrame) return html;
  frontHtml += html;
  return '';
}

/** Courbe animee : aire (clip de gauche a droite), trait (se dessine), points (apparaissent), halo sur le dernier. */
function chart(values, accent, { at = 0.5, dur = 1.2, h = 360 } = {}) {
  const g = chartGeometry(values, { h });
  if (!g) return '';
  const grid = [0.2, 0.4, 0.6, 0.8].map((f) => `<line x1="0" y1="${(g.h * f).toFixed(0)}" x2="${g.w}" y2="${(g.h * f).toFixed(0)}" stroke="${C.line}" stroke-width="2"/>`).join('');
  const dots = g.points.map((p, i) => {
    const t = at + dur * (i / (g.points.length - 1));
    return `<circle class="dot" cx="${p.x}" cy="${p.y}" r="9" fill="#fff" stroke="${accent}" stroke-width="5" data-pop-at="${t.toFixed(2)}"/>`;
  }).join('');
  const last = g.points[g.points.length - 1];
  return `<svg class="chart" viewBox="0 0 ${g.w} ${g.h}" width="100%">${grid}`
    + `<path d="${g.area}" fill="${accent}" fill-opacity=".10" data-clip-at="${at}" data-clip-dur="${dur}"/>`
    + `<path d="${g.line}" fill="none" stroke="${accent}" stroke-width="8" stroke-linecap="round" stroke-linejoin="round" pathLength="1" stroke-dasharray="1" stroke-dashoffset="1" data-dash-at="${at}" data-dash-dur="${dur}" data-dash-ease="inout"/>`
    + `${dots}<circle cx="${last.x}" cy="${last.y}" r="0" fill="${accent}" fill-opacity=".22" data-halo-at="${(at + dur).toFixed(2)}"/></svg>`;
}

const LAYOUTS = {
  // Accroche : une carte-titre avec sa pastille, puis (si l on a deux comparaisons) deux petites cartes de metriques.
  hook(scene, ctx) {
    const k = pace(scene);
    const id = `c${ctx.seed()}`;
    const minis = (scene.compare || []).slice(0, 2).map((row, i) => {
      const trend = trendOf(row.value);
      const arrow = trend === 'down' && !/[↓↘]/.test(row.value) ? '↓ ' : (trend === 'up' && !/[↑↗]/.test(row.value) ? '↑ ' : '');
      return `<div class="gcard mini wd" data-enter="card" data-at="${((0.35 + i * 0.12) * k).toFixed(2)}" data-rot="0" data-boil="0">`
        + `${label(row.label)}<div class="mval ${trend}">${arrow}${esc(row.value)}</div>${spark(trend, ((0.6 + i * 0.12) * k).toFixed(2))}</div>`;
    }).join('');
    const inner = `${scene.tab ? `<div class="prow">${pill(scene.tab, (0.15 * k).toFixed(2))}</div>` : ''}${heading(ctx, scene, scene.text, { size: 122, maxH: 560 })}`;
    return cardFx(ctx, { inner, id })
      + (minis ? ctx.fx(`<div class="minis">${minis}</div>`, { x: X, y: TOP, w: W, enter: 'instant', fixedEnter: true, rot: 0, boil: 0, z: 3, follow: id, gap: GAP }) : '');
  },
  // Chapitre : une carte (libelle + phrase), une notification, l avatar devant.
  title(scene, ctx) {
    const id = `c${ctx.seed()}`;
    const inner = `${label(scene.title)}${heading(ctx, scene, scene.text || scene.title, { size: 110, maxH: 440 })}`;
    const toast = scene.tab
      ? cardFx(ctx, { inner: `<div class="toast"><span class="ic ${TOAST_LOOK[toastKind(scene)].cls}">${icon(TOAST_LOOK[toastKind(scene)].icon, 40)}</span><span class="toast-t">${esc(scene.tab)}</span></div>`, follow: id, gap: 56, w: 640, at: 0.7 * pace(scene), cls: 'small' })
      : '';
    return cardFx(ctx, { inner, id }) + toast + avatar(ctx, scene);
  },
  // Liste : un libelle, puis une carte par element (icone, titre, sous-ligne) ; la carte dite prend le trait de l accent.
  list(scene, ctx) {
    const items = (scene.items || []).slice(0, 4);
    const accent = ctx.style.palette.accent;
    const head = ctx.fx(label(scene.title || ''), { x: X, y: TOP, w: W, enter: 'fade-in', fixedEnter: true, rot: 0, boil: 0, z: 3, id: `l${ctx.seed()}` });
    const headId = /id="(l\d+)"/.exec(head)?.[1];
    let previous = headId;
    const cards = items.map((item, i) => {
      const next = items[i + 1];
      const id = `c${ctx.seed()}`;
      const at = Math.min(item.at, Math.max(0.2, Number(scene.end ?? 3) - Number(scene.start ?? 0) - 0.45));
      const from = at.toFixed(2);
      const until = next ? ` data-hl-until="${Math.min(next.at, at + 4).toFixed(2)}"` : '';
      const hl = (prop, a, b) => ` data-hl-prop="${prop}" data-hl-a="${a}" data-hl-b="${b}" data-hl-from="${from}"${until}`;
      const inner = `<span class="ic" ${hl('backgroundColor', softTint(accent), accent)}><span class="ico" ${hl('color', accent, '#ffffff')}>${icon(ICON_CYCLE[i % ICON_CYCLE.length])}</span></span>`
        + `<span class="itxt"><span class="it">${esc(noMarks(item.text))}</span>${item.sub ? `<span class="is">${esc(noMarks(item.sub))}</span>` : ''}</span>`;
      const html = cardFx(ctx, { inner, at, id, follow: previous, gap: i === 0 ? 30 : 24, cls: 'row', enter: 'alert-in', attrs: hl('borderColor', C.line, accent) });
      previous = id;
      return html;
    }).join('');
    return head + cards;
  },
  // Mot cle : une carte avec son libelle, le mot en tres grand et une courbe decorative.
  word(scene, ctx) {
    const k = pace(scene);
    const line = '<svg class="deco" viewBox="0 0 792 60" width="100%" height="60"><path d="M4,18 C120,18 200,40 330,36 C460,32 560,46 788,42" fill="none" stroke="' + ctx.style.palette.accent + '" stroke-width="6" stroke-linecap="round" pathLength="1" stroke-dasharray="1" stroke-dashoffset="1" data-dash-at="'
      + `${(0.5 * k).toFixed(2)}" data-dash-dur="0.9" data-dash-ease="inout"/></svg>`;
    const inner = `${label(scene.title || 'À retenir')}<div class="giant wd" data-enter="giant-soft" data-at="${(0.15 * k).toFixed(2)}" data-rot="0" data-boil="0" data-fit-w="${INNER_W}">${esc(scene.word)}</div>${line}`;
    return cardFx(ctx, { inner, y: 600 });
  },
  // Chiffre cle : une carte-graphique (libelle, chiffre qui compte, pastille, courbe), puis avant / apres.
  stat(scene, ctx) {
    const k = pace(scene);
    const accent = ctx.style.palette.accent;
    const id = `c${ctx.seed()}`;
    const compare = (scene.compare || []).slice(0, 3);
    const target = parseCountable(scene.word);
    const first = parseCountable(compare[0]?.value);
    const from = target && first && first.prefix === target.prefix && first.suffix === target.suffix ? first.number : 0;
    const count = target
      ? ` data-count-at="${(0.4 * k).toFixed(2)}" data-count-dur="${(1.2 * Math.max(0.5, k)).toFixed(2)}" data-count-from="${from}" data-count-to="${target.number}" data-count-dec="${target.decimals}" data-count-pre="${esc(target.prefix)}" data-count-suf="${esc(target.suffix)}"`
      : '';
    const series = seriesFor(scene);
    // Le chiffre cede la place a la pastille : largeur estimee de la pastille (texte + point + marges).
    const keyWidth = INNER_W - (scene.text ? Math.min(400, String(scene.text).length * 18 + 110) + 24 : 0);
    const labels = series ? `<div class="xl">${series.map((p) => `<span>${esc(p.label)}</span>`).join('')}</div>` : '';
    const inner = `${label(scene.title)}<div class="krow"><span class="key wd" data-enter="word-rise" data-at="${(0.2 * k).toFixed(2)}" data-rot="0" data-boil="0" data-fit-w="${keyWidth}"${count}>${esc(scene.word)}</span>`
      + `${scene.text ? pill(noMarks(scene.text), (1.0 * k).toFixed(2)) : ''}</div>${series ? chart(series.map((p) => p.value), accent, { at: 0.5 * k, dur: 1.2 * Math.max(0.5, k) }) + labels : ''}`;
    const cards = compare.length >= 2 ? [compare[0], compare[compare.length - 1]] : [];
    const minis = cards.map((row, i) => {
      const last = i === cards.length - 1;
      return `<div class="gcard mini ba wd${last ? ' now' : ''}" data-enter="card" data-at="${((1.2 + i * 0.12) * k).toFixed(2)}" data-rot="0" data-boil="0">${label(row.label)}<div class="bval${last ? ' now' : ''}" data-fit-w="356">${esc(row.value)}</div></div>`;
    }).join('');
    return cardFx(ctx, { inner, id, cls: 'chartcard' })
      + (minis ? ctx.fx(`<div class="minis">${minis}</div>`, { x: X, y: TOP, w: W, enter: 'instant', fixedEnter: true, rot: 0, boil: 0, z: 3, follow: id, gap: 36 }) : '');
  },
  // Appel a l action : une carte-titre, l avatar devant.
  avatar(scene, ctx) {
    return cardFx(ctx, { inner: heading(ctx, scene, scene.text || '', { size: 110, maxH: 460 }), y: 520 }) + avatar(ctx, scene);
  },
  // Une illustration du dossier dans une carte.
  photo(scene, ctx) {
    const entry = ctx.illustrations[scene.image];
    if (!entry) return LAYOUTS.avatar({ ...scene, text: scene.text || scene.title || '' }, ctx);
    const inner = `${label(scene.title)}<img class="pimg" alt="" src="${ctx.illustrationUrl(scene.image)}">${scene.text ? `<div class="pcap">${esc(noMarks(scene.text))}</div>` : ''}`;
    return cardFx(ctx, { inner, y: 480, w: W });
  },
  // Classement : une carte, des rangees numerotees, des logos qui glissent du bac vers leur rangee au mot qui les nomme.
  tier(scene, ctx) {
    const rows = scene.tiers || [];
    const head = label(scene.title);
    const box = { w: INNER_W, h: head ? 840 : 900 };
    const board = ctx.tierList(rows, box, { colors: tierRowColors(rows.length, ctx.style.palette.accent), z: 4 });
    return cardFx(ctx, { inner: head + board });
  },
  // Nom d un outil ou d une marque : une carte avec son icone et son nom.
  logo(scene, ctx) {
    const inner = `<div class="logo-row"><span class="logo-emoji">${esc(scene.emoji || '✨')}</span><span class="giant wd" data-enter="giant-soft" data-at="0.2" data-rot="0" data-boil="0" data-fit-w="${INNER_W - 160}" style="font-size:150px">${esc(scene.word)}</span></div>`;
    return cardFx(ctx, { inner, y: 700 });
  },
};

// ---------- Ouverture de la video (regle commune : facelessOpening.js) ----------
function openingScene(scene, ctx, box) {
  const text = openingText(scene);
  const withAvatar = !ctx.noAvatar && !scene.avatar?.hidden;
  const words = joinOpeningWords(revealUnits(text), (unit) => `<span${unit.kw ? ' class="okw"' : ''}>${esc(unit.text)}</span>`);
  const tone = scene.layout === 'title' ? ({ alert: 'alert', good: 'good', info: 'neutral' })[toastKind(scene)] : pillTone(scene.tab);
  const chip = scene.tab && scene.layout !== 'avatar' ? `<div class="prow"><span class="pill ${tone}">${esc(scene.tab)}</span></div>` : '';
  const kicker = scene.layout === 'title' && scene.text ? label(scene.title) : '';
  const inner = `<div class="opbox" style="height:${box.h}px"><div class="gcard">${chip}${kicker}`
    + `<div class="gh op" data-fit-w="${INNER_W}" data-fit-h="${withAvatar ? 440 : 760}" style="font-size:176px">${words}</div></div></div>`;
  return ctx.fx(inner, { x: X, y: box.y, w: W, h: box.h, enter: 'instant', fixedEnter: true, at: 0, rot: 0, boil: 0, z: 3 })
    + (withAvatar ? avatar(ctx, scene, { opening: true }) : '');
}

/** Fond de la scene : papier gris froid, bleu nuit pour l appel a l action si le plan le demande. */
export function dashboardBg(scene) {
  return scene.bg === 'dark' ? 'dark' : 'main';
}

/**
 * Cadre d ecran d ordinateur (option « screenFrame » de la DA) : le contenu de la scene est dessine tel quel, puis mis a
 * l echelle dans une fenetre (barre a trois pastilles, adresse). La zone du contenu cadree par la fenetre depend de la mise
 * en page : [haut, bas] en unites de la scene, marge comprise. Un avatar se pose devant la fenetre.
 */
export const SCREEN_FRAME = { x: 70, w: 940, bar: 92, minScreen: 520 };
export const SCREEN_SCALE = SCREEN_FRAME.w / 1080;
export const FRAME_BOX = {
  hook: [380, 1440], title: [380, 1220], list: [380, 1340], word: [560, 1180], stat: [380, 1450],
  avatar: [480, 1120], photo: [380, 1500], logo: [640, 1020], tier: [380, 1460],
  // Logos qui s ajoutent un a un (defile en mode « stack ») : fenetre assez haute pour 3 + 3 logos.
  stack: [440, 1340],
  // ... et sur une seule rangee (2 ou 3 logos).
  stackRow: [600, 1200],
  // Ouverture : avec un avatar la fenetre est fixee en haut (l avatar se pose dessous, devant elle) ; sans, elle est centree.
  opening: [320, 1060],
  openingSolo: [500, 1500],
};

/** Pur : geometrie de la fenetre d une mise en page : hauteur d ecran, hauteur totale, haut de la fenetre. */
export function screenFrameGeometry(kind) {
  const [top, bottom] = FRAME_BOX[kind] || FRAME_BOX.avatar;
  const boxH = Math.max(bottom - top, Math.round(SCREEN_FRAME.minScreen / SCREEN_SCALE));
  const screenH = Math.round(boxH * SCREEN_SCALE);
  const height = SCREEN_FRAME.bar + screenH;
  return { boxTop: top, boxH, screenH, height, y: kind === 'opening' ? 320 : Math.max(330, Math.round(1000 - height / 2)) };
}

/** Pur : adresse affichee dans la barre de la fenetre (champ `tab` de la scene, sinon l adresse par defaut). */
export function windowAddress(scene) {
  return String(scene?.tab || '').trim() || 'tableau-de-bord';
}

function screenWindow(ctx, inner, kind, dark, address = 'tableau-de-bord', shot = false, logo = false) {
  const g = screenFrameGeometry(kind);
  const html = `<div class="win${dark ? ' dk' : ''}" style="height:${g.height}px">`
    + `<div class="wbar"><span class="wdot r"></span><span class="wdot y"></span><span class="wdot g"></span><span class="waddr">${esc(address)}</span></div>`
    + `<div class="wscreen" style="height:${g.screenH}px"><div class="wscale" style="top:${-Math.round(g.boxTop * SCREEN_SCALE)}px">${inner}</div></div></div>`;
  return `<div class="wback${dark ? ' dk' : ''}"></div>`
    + ctx.fx(html, { x: SCREEN_FRAME.x, y: g.y, w: SCREEN_FRAME.w, h: g.height, enter: 'screen-swap', fixedEnter: true, z: 2, boil: 0, data: shot ? { 'fit-shot': g.screenH, 'shot-m': SHOT_MARGIN, ...(logo ? { 'shot-logo': 1 } : {}) } : null });
}

// Marge autour de l image dans l ecran (unites de la scene) : une capture n est jamais rognee ni collee aux bords.
const SHOT_MARGIN = 28;

/** Pur : l illustration est marquee « Logo de marque » (affichee petite et centree dans une fenetre de taille normale). */
export function shotIsLogo(entry) {
  return entry?.kind === 'logo';
}

/** Une seule image dans l ecran : l illustration du dossier remplit tout l ecran, la legende en pastille au bas. */
function screenShot(scene, ctx) {
  const g = screenFrameGeometry('photo');
  const img = ctx.fx(`<img class="shot" alt="" src="${ctx.illustrationUrl(scene.image)}">`, { x: SHOT_MARGIN, y: g.boxTop + SHOT_MARGIN, w: 1080 - 2 * SHOT_MARGIN, h: g.boxH - 2 * SHOT_MARGIN, enter: 'fade-in', fixedEnter: true, rot: 0, boil: 0, z: 1 });
  const cap = scene.text
    ? ctx.fx(`<div class="shot-cap">${esc(noMarks(scene.text))}</div>`, { x: 60, y: g.boxTop + g.boxH - 190, w: 960, enter: 'card', fixedEnter: true, at: 0.4, rot: 0, boil: 0, z: 3 })
    : '';
  return img + cap;
}

/**
 * Logos qui s'ajoutent un a un au fil de la voix (defile en mode « stack »). `box` = zone des logos en unites de la scene ;
 * une legende facultative (`scene.text`) se pose en pastille sous la grille.
 */
function logoStack(scene, ctx, box) {
  const caption = scene.text ? 130 : 0;
  const grid = ctx.logoGrid(scene.images, { x: box.x, y: box.y, w: box.w, h: box.h - caption }, { enter: 'card' });
  const cap = scene.text
    ? ctx.fx(`<div class="shot-cap">${esc(noMarks(scene.text))}</div>`, { x: 60, y: box.y + box.h - 100, w: 960, enter: 'card', fixedEnter: true, at: 0.4, rot: 0, boil: 0, z: 3 })
    : '';
  return grid + cap;
}

/** HTML d une scene pour le modele Dashboard. */
export function dashboardScene(scene, ctx) {
  if (scene.stack && Array.isArray(scene.images)) {
    if (!ctx.style.screenFrame) return logoStack(scene, ctx, { x: 40, y: 560, w: 1000, h: 800 });
    frontHtml = '';
    // Une seule rangee (2 ou 3 logos) : fenetre plus basse, sinon elle resterait presque vide.
    const frame = logoRows(scene.images.length).length === 1 ? 'stackRow' : 'stack';
    const g = screenFrameGeometry(frame);
    const html = screenWindow(ctx, logoStack(scene, ctx, { x: 40, y: g.boxTop + 40, w: 1000, h: g.boxH - 80 }), frame, scene.bg === 'dark', windowAddress(scene));
    frontHtml = '';
    return html;
  }
  if (ctx.isOpening?.(scene) && canOpen(scene)) {
    if (!ctx.style.screenFrame) return openingScene(scene, ctx, { y: 320, h: 720 });
    frontHtml = '';
    const frame = !ctx.noAvatar && !scene.avatar?.hidden ? 'opening' : 'openingSolo';
    const g = screenFrameGeometry(frame);
    const framed = screenWindow(ctx, openingScene(scene, ctx, { y: g.boxTop, h: g.boxH }), frame, scene.bg === 'dark', windowAddress(scene));
    const ahead = frontHtml;
    frontHtml = '';
    return framed + ahead;
  }
  const kind = LAYOUTS[scene.layout] ? scene.layout : 'avatar';
  const layout = LAYOUTS[kind];
  if (!ctx.style.screenFrame) return layout(scene, ctx);
  frontHtml = '';
  const shot = kind === 'photo' && ctx.illustrations[scene.image];
  const html = screenWindow(ctx, shot ? screenShot(scene, ctx) : layout(scene, ctx), shot ? 'photo' : kind, scene.bg === 'dark', windowAddress(scene), Boolean(shot), shotIsLogo(shot));
  const front = frontHtml;
  frontHtml = '';
  return html + front;
}

/** Feuille de style du modele Dashboard. */
export function dashboardCss(style, { fontFamily, monoFamily, emojiFonts }) {
  const p = style.palette;
  const a = p.accent;
  return `
:root{--accent:${a};--ink:${C.ink};--gray:${C.gray};--line:${C.line}}
*{margin:0;padding:0;box-sizing:border-box}
html,body{width:1080px;height:1920px;overflow:hidden}
body{background:${p.background};font-family:"${fontFamily}",${emojiFonts},sans-serif;color:var(--ink)}
.scene{position:absolute;inset:0;display:none}
.scene.bg-main{--bgc:${p.background}}
.scene.bg-alt{--bgc:${p.backgroundAlt}}
.scene.bg-dark{--bgc:${p.dark}}
.bg{position:absolute;inset:0;background-color:var(--bgc)}
.fx{position:absolute;transform-origin:50% 50%;visibility:hidden}
.wd{display:inline-block;visibility:hidden;transform-origin:50% 60%}
.gcard{background:#fff;border:3px solid var(--line);border-radius:36px;padding:44px ${PAD}px 48px;box-shadow:0 24px 50px rgba(15,23,42,.08)}
.gcard.wd{display:block}
.gcard.small{padding:26px 36px;border-radius:28px}
.gcard.row{display:flex;align-items:center;gap:30px;padding:30px 36px}
.gcard.mini{flex:1;padding:36px 36px 30px;border-radius:30px}
.minis{display:flex;gap:32px;width:100%}
.minis .gcard{width:428px;flex:0 0 428px}
.lab{font-family:"${monoFamily}",monospace;font-size:26px;font-weight:500;letter-spacing:.06em;text-transform:uppercase;color:var(--gray);margin-bottom:22px}
.gh{font-weight:700;letter-spacing:-.035em;line-height:1.04;color:var(--ink)}
.gh .kw{color:var(--gray)}
.opbox{display:flex;flex-direction:column;justify-content:center;width:100%}
.gh.op{text-align:center;line-height:1.02}
.gh.op .okw{color:var(--accent)}
.opbox .lab,.opbox .prow{text-align:center}
.prow{margin-bottom:26px}
.pill{white-space:nowrap;flex:0 0 auto;display:inline-flex;align-items:center;gap:12px;border-radius:999px;padding:10px 26px;font-size:30px;font-weight:600;line-height:1.1}
.pill::before{content:"";width:12px;height:12px;border-radius:50%;background:currentColor}
.pill.alert{background:${C.redSoft};color:${C.redInk}}
.pill.good{background:${C.greenSoft};color:${C.green}}
.pill.neutral{background:${softTint(a)};color:var(--accent)}
.mval{font-size:52px;font-weight:700;letter-spacing:-.03em;line-height:1.05;margin-bottom:14px}
.mval.down{color:${C.red}}.mval.up{color:${C.green}}
.spark{display:block}
.ic{display:inline-flex;align-items:center;justify-content:center;width:104px;height:104px;border-radius:26px;background:${softTint(a)};flex:0 0 auto}
.ico{display:inline-flex;color:var(--accent)}
.ic.danger{width:76px;height:76px;border-radius:20px;background:${C.redSoft};color:${C.red}}
.ic.ok{width:76px;height:76px;border-radius:20px;background:${C.greenSoft};color:${C.green}}
.ic.info{width:76px;height:76px;border-radius:20px;background:${C.blueSoft};color:${C.blue}}
.toast{display:flex;align-items:center;gap:26px}
.toast-t{font-size:44px;font-weight:600;letter-spacing:-.02em}
.itxt{display:flex;flex-direction:column;gap:6px;min-width:0}
.it{font-size:62px;font-weight:700;letter-spacing:-.035em;line-height:1.05}
.is{font-size:34px;font-weight:500;color:var(--gray);line-height:1.1}
.giant{font-size:290px;font-weight:700;letter-spacing:-12px;line-height:1;color:var(--accent);white-space:nowrap}
.deco{display:block;margin-top:10px}
.krow{display:flex;align-items:center;justify-content:space-between;gap:24px;margin-bottom:18px}
.key{font-size:150px;font-weight:700;letter-spacing:-.04em;line-height:1;white-space:nowrap}
.chart{display:block;margin-top:6px;overflow:visible}
.dot{transform-box:fill-box;transform-origin:center}
.xl{display:flex;justify-content:space-between;font-family:"${monoFamily}",monospace;font-size:24px;color:var(--gray);margin-top:10px}
.gcard.ba .lab{margin-bottom:12px}
.bval{display:inline-block;white-space:nowrap;font-size:92px;font-weight:700;letter-spacing:-.04em;line-height:1;color:var(--gray)}
.bval.now{color:var(--accent)}
.gcard.ba.now{border-color:var(--accent);box-shadow:0 24px 60px ${accentRgba(a, 0.25)}}
.pimg{display:block;width:100%;height:760px;object-fit:cover;border-radius:22px;background:#ddd}
.pcap{font-size:44px;font-weight:600;letter-spacing:-.02em;margin-top:22px}
.logo-row{display:flex;align-items:center;gap:36px}
.logo-emoji{font-family:${emojiFonts},sans-serif;font-size:130px;line-height:1}
.avatar{width:100%;height:100%}
.avatar.flip{transform:scaleX(-1)}
.avatar-img{width:100%;height:100%;object-fit:contain;object-position:center bottom;display:block}
.m-head .avatar-img{-webkit-mask-image:linear-gradient(to bottom,#000 72%,transparent 98%);mask-image:linear-gradient(to bottom,#000 72%,transparent 98%)}
.wback{position:absolute;inset:0;background:linear-gradient(135deg,${accentRgba(a, 0.18)},${accentRgba(a, 0.05)}),#e8eaf2}
.wback.dk{background:radial-gradient(circle at 50% 38%,${accentRgba(a, 0.34)},transparent 62%),${p.dark}}
.win{border-radius:34px;overflow:hidden;background:#fff;box-shadow:0 30px 70px rgba(15,23,42,.30)}
.wbar{height:${SCREEN_FRAME.bar}px;display:flex;align-items:center;gap:16px;padding:0 40px;background:#f4f5f8;border-bottom:2px solid var(--line)}
.wdot{width:24px;height:24px;border-radius:50%;flex:0 0 auto}.wdot.r{background:#ff5f57}.wdot.y{background:#febc2e}.wdot.g{background:#28c840}
.waddr{margin-left:30px;flex:1;height:52px;border-radius:26px;background:#fff;border:2px solid var(--line);display:flex;align-items:center;padding:0 34px;font-size:30px;color:var(--gray)}
.wscreen{position:relative;overflow:hidden;background:${p.background}}
.wscale{position:absolute;left:0;width:1080px;height:1920px;transform:scale(${SCREEN_SCALE});transform-origin:0 0}
.win.dk{background:#16213b;box-shadow:0 0 0 2px #2c3b5e,0 30px 70px rgba(0,0,0,.55)}.win.dk .wbar{background:#162036;border-color:#243049}.win.dk .waddr{background:#0f172a;border-color:#243049;color:#94a3b8}.win.dk .wscreen{background:#141f38}
.shot{display:block;width:100%;height:100%;object-fit:contain;filter:drop-shadow(0 8px 22px rgba(15,23,42,.28))}
.win.ph{border-radius:104px;background:#0a0a0f;padding:22px;box-shadow:0 0 0 3px #2a2a35,0 30px 70px rgba(15,23,42,.38)}
.win.ph.dk{background:#0a0a0f;box-shadow:0 0 0 3px #3a4a70,0 30px 70px rgba(0,0,0,.6)}
.win.ph .wbar{display:none}
.win.ph .wscreen{border-radius:82px;background:#000}
.win.ph .wscreen::after{content:"";position:absolute;top:24px;left:50%;transform:translateX(-50%);width:190px;height:54px;border-radius:27px;background:#000;z-index:5}
.win.ph .shot{filter:none;object-fit:contain}
.shot-cap{display:inline-block;background:#fff;border-radius:999px;padding:20px 44px;font-size:46px;font-weight:600;letter-spacing:-.02em;box-shadow:0 12px 34px rgba(15,23,42,.22)}
${logoTileCss({ background: '#fff', radius: 44, shadow: '0 12px 34px rgba(15,23,42,.18)' })}
${tierCss({ band: '#f4f5f8', line: '#cbd5e1', radius: 26 })}
.tier-row{border:2px solid var(--line)}.tier-board .logo-tile{border:2px solid var(--line);border-radius:26px;box-shadow:0 8px 20px rgba(15,23,42,.14)}
#captions{position:absolute;left:70px;width:860px;top:190px;z-index:20;display:none;justify-content:center;white-space:nowrap}
#captions .cap-in{display:inline-flex;align-items:center;gap:16px;background:#fff;border-radius:999px;padding:18px 44px;box-shadow:0 10px 30px rgba(15,23,42,.14)}
#captions .cap-in::before{content:"";width:18px;height:18px;border-radius:50%;background:var(--accent);flex:0 0 auto}
#captions span{display:inline-block;margin:0;font-size:54px;font-weight:600;letter-spacing:-.02em;color:var(--ink)}
`;
}

/** Haut des sous-titres du modele Dashboard (pastille blanche a point d accent). */
export const DASHBOARD_CAPTION_TOP = 190;
