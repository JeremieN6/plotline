// Scenes "libres" : Claude compose lui-meme un ecran (HTML + CSS + SVG) dans les couleurs de la DA.
// Module PUR : nettoyage du HTML recu (il est rendu par un navigateur sur le serveur), lecture de la
// reponse de Claude, habillage DA et place sur la video, mesure de mise en page.

export const FREE_LAYOUT = 'free';
export const MAX_FREE_HTML = 9000;
export const MAX_FREE_CSS = 6000;

/** Zone de composition d un ecran (unites 1080 x 1920). */
export const FREE_SAFE = { left: 60, top: 320, right: 1020, bottom: 1480 };

const TAGS = new Set(['div', 'span', 'p', 'b', 'i', 'em', 'strong', 'small', 'br', 'hr', 'h1', 'h2', 'h3', 'h4', 'ul', 'ol', 'li', 's', 'u', 'sub', 'sup',
  'svg', 'g', 'path', 'circle', 'ellipse', 'rect', 'line', 'polyline', 'polygon', 'text', 'tspan', 'defs', 'lineargradient', 'radialgradient', 'stop', 'clippath', 'mask', 'use', 'symbol', 'pre', 'code']);
const DROP_WITH_CONTENT = /<(script|style|iframe|object|embed|foreignobject|template|noscript|textarea|title)\b[\s\S]*?(?:<\/\1\s*>|$)/gi;
const ATTRS = new Set(['class', 'id', 'style', 'data-deco', 'data-at', 'data-son', 'viewbox', 'xmlns', 'width', 'height', 'x', 'y', 'x1', 'y1', 'x2', 'y2', 'cx', 'cy', 'r', 'rx', 'ry', 'd', 'points',
  'fill', 'fill-opacity', 'fill-rule', 'stroke', 'stroke-width', 'stroke-linecap', 'stroke-linejoin', 'stroke-dasharray', 'stroke-dashoffset', 'stroke-opacity', 'opacity',
  'transform', 'text-anchor', 'dominant-baseline', 'font-size', 'font-weight', 'font-family', 'letter-spacing', 'offset', 'stop-color', 'stop-opacity', 'gradientunits', 'clip-path', 'mask', 'preserveaspectratio', 'dx', 'dy', 'pathlength']);
// Classes du moteur de rendu : reprises par Claude, elles seraient animees ou habillees par le moteur.
const RESERVED_CLASS = /^(fx|wd|scene|bg|avatar|avatar-img|free-stage|flip)$/;
const TAG_TOKEN = /<(\/?)([a-zA-Z][\w-]*)((?:\s+[^\s=/>"']+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>"']+))?)*)\s*(\/?)>/y;
const ATTR_TOKEN = /([^\s=/>"']+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>"']+)))?/g;

/** Pur : une valeur CSS ou d attribut qui pourrait charger ou executer quelque chose. */
function unsafeValue(value) {
  return /javascript:|expression\s*\(|@import|url\s*\(\s*(?!["']?#)|\\|</i.test(value);
}

/** Pur : balises et attributs en liste blanche ; tout le reste devient du texte ou disparait. */
export function sanitizeFreeHtml(input) {
  const source = String(input || '').slice(0, MAX_FREE_HTML).replace(/<!--[\s\S]*?(-->|$)/g, '').replace(DROP_WITH_CONTENT, '');
  let out = '';
  let cursor = 0;
  while (cursor < source.length) {
    const next = source.indexOf('<', cursor);
    if (next < 0) return out + source.slice(cursor);
    out += source.slice(cursor, next);
    TAG_TOKEN.lastIndex = next;
    const match = TAG_TOKEN.exec(source);
    if (!match) {
      out += '&lt;';
      cursor = next + 1;
      continue;
    }
    cursor = TAG_TOKEN.lastIndex;
    const [, closing, name, rawAttrs, selfClosing] = match;
    if (!TAGS.has(name.toLowerCase())) continue;
    if (closing) {
      out += `</${name}>`;
      continue;
    }
    let attrs = '';
    for (const [, key, double, single, bare] of rawAttrs.matchAll(ATTR_TOKEN)) {
      let value = double ?? single ?? bare ?? '';
      // <use> reprend un dessin du MEME ecran : seule une ancre interne (#id) est acceptee, jamais une adresse.
      if (name.toLowerCase() === 'use' && /^(xlink:)?href$/i.test(key)) {
        if (/^#[\w-]+$/.test(value)) attrs += ` href="${value}"`;
        continue;
      }
      if (!ATTRS.has(key.toLowerCase()) || unsafeValue(value) || /&#/.test(value)) continue;
      if (key.toLowerCase() === 'class') value = value.split(/\s+/).filter((token) => token && !RESERVED_CLASS.test(token)).join(' ');
      attrs += ` ${key}="${value.replace(/"/g, '&quot;')}"`;
    }
    out += `<${name}${attrs}${selfClosing}>`;
  }
  return out;
}

export function sanitizeFreeCss(input) {
  return String(input || '').slice(0, MAX_FREE_CSS)
    .replace(/\/\*[\s\S]*?(\*\/|$)/g, '')
    .replace(/[<\\]/g, '')
    .replace(/@import[^;]*(;|$)/gi, '')
    .replace(/url\s*\(\s*(?!["']?#)[^)]*\)?/gi, 'none')
    .replace(/expression\s*\(|javascript:/gi, '');
}

/** Pur : mots declencheurs poses par Claude sur ses elements (`data-at="mot dit"`), sans doublon. */
export function freeCueWords(html) {
  return [...new Set([...String(html || '').matchAll(/\sdata-at="([^"]*)"/g)].map((match) => match[1]))];
}

/** Natures de son que Claude peut poser sur un element (`data-son`), et le role correspondant dans les palettes. */
export const FREE_SOUNDS = {
  erreur: 'error', 'bonne-nouvelle': 'good', argent: 'money', idee: 'idea', urgence: 'urgency', ecriture: 'write', revelation: 'reveal',
};

/** Pur : { mot declencheur: role de son } pour les elements marques `data-at` ET `data-son`. */
export function freeCueSounds(html) {
  const out = {};
  for (const [tag] of String(html || '').matchAll(/<[a-z][^>]*>/gi)) {
    const word = /\sdata-at="([^"]*)"/.exec(tag)?.[1];
    const role = FREE_SOUNDS[/\sdata-son="([^"]*)"/.exec(tag)?.[1]];
    if (word && role && !out[word]) out[word] = role;
  }
  return out;
}

/** Pur : champs propres a une scene libre, ou null si elle n a rien a montrer. */
export function sanitizeFreeFields(raw) {
  const html = sanitizeFreeHtml(raw?.html).trim();
  if (!html) return null;
  return {
    html,
    css: sanitizeFreeCss(raw?.css),
    idea: String(raw?.idea || '').replace(/\s+/g, ' ').trim().slice(0, 200),
    screen: raw?.screen === 'computer' ? 'computer' : 'none',
  };
}

/** Pur : separe les @keyframes (interdits a l interieur d une regle) du reste de la feuille. */
export function splitKeyframes(css) {
  let rest = '';
  let keyframes = '';
  let cursor = 0;
  const source = String(css || '');
  for (const match of source.matchAll(/@(?:-webkit-)?keyframes[^{]*\{/g)) {
    if (match.index < cursor) continue;
    let depth = 1;
    let end = match.index + match[0].length;
    while (end < source.length && depth) {
      if (source[end] === '{') depth += 1;
      if (source[end] === '}') depth -= 1;
      end += 1;
    }
    rest += source.slice(cursor, match.index);
    keyframes += source.slice(match.index, end) + '}'.repeat(depth);
    cursor = end;
  }
  rest += source.slice(cursor);
  // Accolades equilibrees : une regle mal fermee ne doit pas avaler le style de la video.
  let depth = 0;
  rest = rest.replace(/[{}]/g, (brace) => {
    if (brace === '{') { depth += 1; return brace; }
    if (!depth) return '';
    depth -= 1;
    return brace;
  }) + '}'.repeat(depth);
  return { keyframes, rest };
}

function luminance(hex) {
  const match = /^#([0-9a-f]{6})$/i.exec(String(hex || ''));
  if (!match) return 1;
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(match[1].slice(i, i + 2), 16));
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
}

/** Pur : variables CSS d un ecran, tirees de la DA et du fond de la scene. */
export function freeVars(style, bg = 'main', { font = 'sans-serif', mono = 'monospace' } = {}) {
  const p = style.palette;
  const back = bg === 'dark' ? p.dark : (bg === 'alt' ? p.backgroundAlt : p.background);
  const dark = luminance(back) < 0.6;
  const ink = dark === (luminance(p.text) > 0.6) ? p.text : (dark ? '#ffffff' : '#141414');
  const flat = style.card === 'sticker' || style.card === 'torn';
  return {
    '--bg': back,
    '--ink': ink,
    '--ink2': p.accent2,
    '--accent': p.accent,
    '--card': p.card,
    '--cardink': p.cardText,
    '--line': `color-mix(in srgb, ${p.cardText} 14%, transparent)`,
    '--danger': '#d92d20',
    '--ok': '#067647',
    '--r': flat ? '22px' : '36px',
    '--shadow': style.card === 'sticker' ? `8px 8px 0 ${p.cardText}` : '0 24px 60px rgba(15,23,42,.14)',
    '--font': `"${font}"`,
    '--mono': `"${mono}", monospace`,
  };
}

export const declarations = (vars) => Object.entries(vars).map(([key, value]) => `${key}:${value}`).join(';');

/**
 * Pur : place de l ecran sur la video selon l avatar ('body' buste, 'head' tete, 'none') et le cadre.
 * Renvoie l echelle et le decalage appliques a la composition 1080 x 1920, et la fenetre eventuelle.
 */
export function freeGeometry(avatarMode, screen) {
  const top = 300;
  const bottom = avatarMode === 'body' ? 1300 : (avatarMode === 'head' ? 1490 : 1660);
  const width = FREE_SAFE.right - FREE_SAFE.left;
  const height = FREE_SAFE.bottom - FREE_SAFE.top;
  if (screen !== 'computer') {
    const scale = Math.min(1, (bottom - top) / height);
    return { scale, x: (1080 - width * scale) / 2 - FREE_SAFE.left * scale, y: top + (bottom - top - height * scale) / 2 - FREE_SAFE.top * scale, window: null };
  }
  const bar = 84;
  const screenHeight = bottom - top - bar;
  const scale = Math.min(1, screenHeight / height);
  return {
    scale,
    x: (width - width * scale) / 2 - FREE_SAFE.left * scale,
    y: (screenHeight - height * scale) / 2 - FREE_SAFE.top * scale,
    window: { left: FREE_SAFE.left, top, width, bar, screenHeight },
  };
}

/** Pur : l ecran compose, habille et pose a sa place. `key` unique par scene (portee du CSS). */
export function freeSceneHtml(scene, { key, vars, avatarMode = 'none' }) {
  const { keyframes, rest } = splitKeyframes(scene.css);
  const geometry = freeGeometry(avatarMode, scene.screen);
  const id = `free-${key}`;
  const style = `<style>${keyframes}#${id}{${declarations(vars)};position:absolute;left:0;top:0;width:1080px;height:1920px;transform-origin:0 0;color:var(--ink);font-family:var(--font);text-align:left;transform:translate(${geometry.x.toFixed(1)}px,${geometry.y.toFixed(1)}px) scale(${geometry.scale.toFixed(4)})}#${id}{${rest}}</style>`;
  const stage = `<div class="free-stage" id="${id}">${scene.html}</div>`;
  if (!geometry.window) return style + stage;
  const w = geometry.window;
  const dot = (color) => `<i style="width:22px;height:22px;border-radius:50%;background:${color}"></i>`;
  return `${style}<div style="position:absolute;left:${w.left}px;top:${w.top}px;width:${w.width}px;border-radius:34px;overflow:hidden;background:#fff;box-shadow:0 30px 70px rgba(15,23,42,.26)">`
    + `<div style="height:${w.bar}px;display:flex;align-items:center;gap:16px;padding:0 38px;background:#f4f5f8;border-bottom:2px solid #e2e5ec">${dot('#ff5f57')}${dot('#febc2e')}${dot('#28c840')}</div>`
    + `<div style="position:relative;height:${w.screenHeight}px;overflow:hidden;background:${vars['--bg']}">${stage}</div></div>`;
}

/**
 * Lit la reponse de Claude : TITRE, LEGENDE puis un bloc par ecran (`=== ECRAN n`). Pas de JSON : du HTML
 * et du CSS dans des chaines JSON cassent a la moindre guillemet. Un bloc coupe ou incomplet est ignore.
 */
export function parseFreeResponse(text) {
  const [head, ...blocks] = String(text || '').split(/^=== ECRAN */m);
  const field = (source, name) => new RegExp(`^${name} *: *(.*)$`, 'm').exec(source)?.[1].trim() || '';
  const scenes = [];
  for (const block of blocks) {
    const styleBlock = /<style>([\s\S]*?)<\/style>/i.exec(block);
    if (!styleBlock) continue;
    const meta = block.slice(0, styleBlock.index);
    const html = block.slice(styleBlock.index + styleBlock[0].length).replace(/^```.*$/gm, '').trim();
    if (!html) continue;
    const pose = field(meta, 'POSE');
    scenes.push({
      index: Number.parseInt(block, 10) - 1,
      layout: FREE_LAYOUT,
      say: field(meta, 'SAY'),
      idea: field(meta, 'IDEE'),
      pose: /^(aucune?|non)?$/i.test(pose) ? '' : pose.split(/\s+/)[0],
      screen: /^(ordinateur|oui)/i.test(field(meta, 'CADRE')) ? 'computer' : 'none',
      bg: ['alt', 'dark'].includes(field(meta, 'FOND')) ? field(meta, 'FOND') : 'main',
      css: styleBlock[1],
      html,
    });
  }
  const caption = /^LEGENDE *: *([\s\S]*?)(?=^[A-Z]+ *:|(?![\s\S]))/m.exec(head)?.[1].trim() || '';
  return { title: field(head, 'TITRE'), caption, scenes };
}

/**
 * Mesures faites DANS la page (injectee telle quelle) : ce que l oeil verrait, sans jugement de gout.
 * Ne doit dependre de rien d exterieur.
 */
export function measureFreeScreen(safe) {
  const root = document.querySelector('.free-stage') || document.body;
  const box = (el) => el.getBoundingClientRect();
  const visible = (el) => {
    const s = getComputedStyle(el);
    const r = box(el);
    return s.display !== 'none' && s.visibility !== 'hidden' && Number(s.opacity) > 0.05 && r.width > 4 && r.height > 4;
  };
  const name = (el) => `${el.tagName.toLowerCase()} « ${(el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 40)} »`;
  const all = [...root.querySelectorAll('*')].filter((el) => visible(el) && !el.closest('[data-deco]') && !(el instanceof SVGElement && el.tagName !== 'svg'));
  const texts = all.filter((el) => [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()));
  const painted = (el) => {
    const s = getComputedStyle(el);
    return s.backgroundColor !== 'rgba(0, 0, 0, 0)' || parseFloat(s.borderTopWidth) > 0;
  };
  const issues = [];

  for (const el of all) {
    const r = box(el);
    if (r.width >= 1070) continue;
    const out = Math.max(safe.left - r.left, r.right - safe.right, safe.top - r.top, r.bottom - safe.bottom);
    if (out > 12 && (painted(el) || texts.includes(el))) issues.push(`hors zone de ${Math.round(out)} px : ${name(el)}`);
  }
  for (const card of all.filter(painted)) {
    const c = box(card);
    for (const child of card.children) {
      if (!visible(child)) continue;
      const r = box(child);
      if (r.width < 200) continue;
      const out = Math.max(r.bottom - c.bottom, r.right - c.right, c.left - r.left);
      if (out > 8) issues.push(`deborde de sa carte de ${Math.round(out)} px : ${name(child)}`);
    }
  }
  for (const el of texts) {
    if (parseFloat(getComputedStyle(el).fontSize) < 28) issues.push(`texte trop petit : ${name(el)}`);
    if (el.scrollWidth > el.clientWidth + 8 && el.clientWidth > 0) issues.push(`texte coupe en largeur : ${name(el)}`);
  }
  for (let i = 0; i < texts.length; i += 1) {
    for (let j = i + 1; j < texts.length; j += 1) {
      if (texts[i].contains(texts[j]) || texts[j].contains(texts[i])) continue;
      const a = box(texts[i]);
      const b = box(texts[j]);
      const w = Math.min(a.right, b.right) - Math.max(a.left, b.left);
      const h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
      if (w > 10 && h > 10) issues.push(`textes superposes : ${name(texts[i])} et ${name(texts[j])}`);
    }
  }

  const items = all.filter((el) => (painted(el) || texts.includes(el) || el.tagName === 'svg') && box(el).width < 1070);
  if (!items.length) return ['ecran vide'];
  const top = Math.min(...items.map((el) => box(el).top));
  const bottom = Math.max(...items.map((el) => box(el).bottom));
  const used = (bottom - top) / (safe.bottom - safe.top);
  if (used < 0.7) issues.push(`trop de vide : le contenu n occupe que ${Math.round(used * 100)} % de la hauteur utile`);
  const gap = (top - safe.top) - (safe.bottom - bottom);
  if (Math.abs(gap) > 220) issues.push(`contenu mal centre : colle ${gap < 0 ? 'en haut' : 'en bas'}`);
  for (const card of items.filter((el) => painted(el) && box(el).height > 420)) {
    const c = box(card);
    const inner = items.filter((el) => el !== card && card.contains(el));
    if (!inner.length) continue;
    const low = c.bottom - Math.max(...inner.map((el) => box(el).bottom));
    if (low > c.height * 0.3) issues.push(`carte a moitie vide : ${Math.round((low / c.height) * 100)} % vides en bas de ${name(card)}`);
  }
  return [...new Set(issues)].slice(0, 8);
}

/**
 * Rend lisible le texte des ecrans composes, quelle que soit la DA : un texte peu contraste avec ce qui est
 * peint derriere lui (ex. accent identique au fond) prend une couleur de la DA qui se lit. Injectee telle
 * quelle dans la page de rendu : ne depend de rien d exterieur. Les formes dessinees ne sont pas touchees.
 */
export function fixFreeContrast(stage) {
  const parse = (value) => {
    const text = String(value || '').trim();
    const hex = /^#([0-9a-f]{6})$/i.exec(text);
    if (hex) return { rgb: [0, 2, 4].map((i) => parseInt(hex[1].slice(i, i + 2), 16)), a: 1 };
    const parts = (text.match(/[\d.]+/g) || []).map(Number);
    if (/^rgba?\(/.test(text)) return { rgb: parts.slice(0, 3), a: parts.length > 3 ? parts[3] : 1 };
    if (/^color\(srgb/.test(text)) return { rgb: parts.slice(0, 3).map((n) => n * 255), a: parts.length > 3 ? parts[3] : 1 };
    return null;
  };
  const light = (rgb) => rgb.map((c) => { const v = c / 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; })
    .reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
  const contrast = (a, b) => (Math.max(light(a), light(b)) + 0.05) / (Math.min(light(a), light(b)) + 0.05);

  // Les animations sont placees a leur fin le temps de mesurer, puis remises au debut.
  const animations = stage.getAnimations({ subtree: true });
  animations.forEach((a) => {
    const end = a.effect ? a.effect.getComputedTiming().endTime : 0;
    a.pause();
    a.currentTime = Number.isFinite(end) ? Math.max(0, end - 1) : 0;
  });

  const vars = getComputedStyle(stage);
  const back = (parse(vars.getPropertyValue('--bg')) || { rgb: [255, 255, 255] }).rgb;
  const choices = ['--ink', '--cardink'].map((name) => vars.getPropertyValue(name).trim()).concat(['#111111', '#ffffff']);
  const all = [...stage.querySelectorAll('*')];
  const painted = [];
  all.forEach((el, order) => {
    const svgShape = el instanceof SVGElement && /^(rect|circle|ellipse|path|polygon)$/i.test(el.tagName);
    const style = getComputedStyle(el);
    const color = parse(svgShape ? style.fill : style.backgroundColor);
    if (!color || color.a < 0.5) return;
    painted.push({ el, order, rgb: color.rgb, box: el.getBoundingClientRect() });
  });

  all.forEach((el, order) => {
    if (![...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) return;
    const style = getComputedStyle(el);
    const inSvg = el instanceof SVGElement;
    const color = parse(inSvg ? style.fill : style.color);
    const box = el.getBoundingClientRect();
    if (!color || !box.width) return;
    const x = box.left + box.width / 2;
    const y = box.top + box.height / 2;
    // Ce qui est peint sous le centre du texte : lui-meme, un parent ou un element place avant lui.
    const under = painted.filter((p) => (p.order <= order || p.el.contains(el))
      && x >= p.box.left && x <= p.box.right && y >= p.box.top && y <= p.box.bottom).pop();
    const behind = under ? under.rgb : back;
    if (contrast(color.rgb, behind) >= 3) return;
    const best = choices.find((c) => parse(c) && contrast(parse(c).rgb, behind) >= 4.5)
      || (contrast([255, 255, 255], behind) > contrast([17, 17, 17], behind) ? '#ffffff' : '#111111');
    el.style.setProperty(inSvg ? 'fill' : 'color', best, 'important');
  });

  animations.forEach((a) => { a.currentTime = 0; });
}
