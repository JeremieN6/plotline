// Calques posés SUR la vidéo B-roll terminée : sous-titres et petites images incrustées au moment d un mot.
// Tout est PUR (testé) sauf `applyLayers`, qui lance ffmpeg une seule fois (sous-titres ASS + incrustations, audio copié sans reencodage).
// Modèle : les vidéos « selfie parlé » (sous-titres 2 lignes, 1 à 3 petites images qui restent 2 à 3 s sur un mot).

// Couleurs au format ASS (&HAABBGGRR). Blanc par défaut, jaune vif au choix.
export const SUBTITLE_COLORS = { white: '&H00FFFFFF', yellow: '&H0000F0FF' };
export const SUBTITLE_STYLE = {
  // Contour noir, sans fond.
  primary: SUBTITLE_COLORS.white,
  outline: '&H00000000',
  fontName: 'Inter Tight',
  fontFile: 'InterTight.ttf',
  fontSize: 54,
  outlineSize: 4,
  marginV: 250,
  marginSide: 60,
};
export const OVERLAY_DEFAULTS = {
  widthRatio: 0.3,
  leftRatio: 0.06,
  topRatio: 0.5,
  minSeconds: 1.5,
  maxSeconds: 4,
  defaultSeconds: 2.4,
};

const normalize = (value) => String(value || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\p{L}\p{N}]+/gu, '');

/** Mots d une phrase regroupes en blocs de sous-titre (au plus `maxWords` mots et `maxChars` caractères, coupure sur les pauses). Pur. */
export function chunkWords(words, { maxWords = 5, maxChars = 28, pauseSeconds = 0.55 } = {}) {
  const chunks = [];
  let current = null;
  const list = (Array.isArray(words) ? words : []).filter((word) => String(word?.text || '').trim());
  list.forEach((word, index) => {
    const text = String(word.text).trim();
    const gap = current ? word.start - current.lastEnd : 0;
    const wouldBe = current ? `${current.text} ${text}`.length : text.length;
    if (current && (current.count >= maxWords || wouldBe > maxChars || gap > pauseSeconds)) {
      chunks.push(current);
      current = null;
    }
    if (!current) current = { start: word.start, text: '', count: 0, lastEnd: word.end };
    current.text = current.text ? `${current.text} ${text}` : text;
    current.count += 1;
    current.lastEnd = word.end;
    current.next = list[index + 1]?.start ?? null;
    // Fin de phrase : le bloc se termine ici (jamais la fin d une phrase collee au début de la suivante).
    if (/[.!?…]["»)]?$/.test(text)) {
      chunks.push(current);
      current = null;
    }
  });
  if (current) chunks.push(current);
  return chunks.map((chunk, index) => {
    const nextStart = chunks[index + 1]?.start;
    const end = Math.max(chunk.start + 0.4, Math.min(chunk.lastEnd + 0.2, nextStart ?? Infinity));
    return { start: chunk.start, end, text: chunk.text };
  });
}

/** Coupe un bloc en deux lignes de longueur proche (une seule ligne si court). Pur. */
export function splitTwoLines(text) {
  const words = String(text || '').trim().split(/\s+/);
  if (words.length < 3 || String(text).length < 16) return words.join(' ');
  let best = 1;
  let bestGap = Infinity;
  for (let i = 1; i < words.length; i += 1) {
    const gap = Math.abs(words.slice(0, i).join(' ').length - words.slice(i).join(' ').length);
    if (gap < bestGap) { best = i; bestGap = gap; }
  }
  return `${words.slice(0, best).join(' ')}\\N${words.slice(best).join(' ')}`;
}

const assTime = (seconds) => {
  const total = Math.max(0, seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total - h * 3600 - m * 60;
  return `${h}:${String(m).padStart(2, '0')}:${s.toFixed(2).padStart(5, '0')}`;
};

const cleanAss = (text) => String(text).replace(/[{}\\]/g, '').replace(/\s+/g, ' ').trim();

/** Fichier ASS des sous-titres. `chunks` : [{ start, end, text }] en secondes. Pur. */
export function buildAssFile({ chunks, width = 720, height = 1280, style = SUBTITLE_STYLE }) {
  const header = [
    '[Script Info]', 'ScriptType: v4.00+', `PlayResX: ${width}`, `PlayResY: ${height}`, 'WrapStyle: 2', 'ScaledBorderAndShadow: yes', '',
    '[V4+ Styles]',
    'Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding',
    `Style: Sub,${style.fontName},${style.fontSize},${style.primary},${style.primary},${style.outline},&H00000000,-1,0,0,0,100,100,0,0,1,${style.outlineSize},0,2,${style.marginSide},${style.marginSide},${style.marginV},1`,
    '', '[Events]', 'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text',
  ];
  const lines = (Array.isArray(chunks) ? chunks : []).map((chunk) => {
    const [first, second] = String(splitTwoLines(chunk.text)).split('\\N');
    const text = second === undefined ? cleanAss(first) : `${cleanAss(first)}\\N${cleanAss(second)}`;
    return `Dialogue: 0,${assTime(chunk.start)},${assTime(chunk.end)},Sub,,0,0,0,,${text}`;
  });
  return `${[...header, ...lines].join('\n')}\n`;
}

/**
 * Instants d une incrustation : elle apparait sur le mot `cue` de la phrase (cherché sans accent ni ponctuation ;
 * mot introuvable = début de la phrase) et reste `seconds` secondes. Pur.
 * `words` : mots de la phrase en secondes ABSOLUES de la vidéo.
 */
export function overlayWindow({ cue, seconds, words, videoSeconds }) {
  const target = normalize(cue);
  const hit = target ? (words || []).find((word) => normalize(word.text) === target) || (words || []).find((word) => normalize(word.text).startsWith(target) && target.length >= 4) : null;
  const start = hit ? hit.start : (words?.[0]?.start ?? 0);
  const length = Math.min(OVERLAY_DEFAULTS.maxSeconds, Math.max(OVERLAY_DEFAULTS.minSeconds, Number(seconds) || OVERLAY_DEFAULTS.defaultSeconds));
  const end = Math.min(videoSeconds ?? Infinity, start + length);
  return { start: Math.max(0, start), end, found: Boolean(hit) };
}

/**
 * Pur : les sous-titres se taisent pendant une image plein ecran (elle porte deja le texte). Un bloc qui commence
 * avant la fenetre est raccourci, un bloc qui tombe dedans disparait, un bloc qui la chevauche entierement est coupe en deux.
 */
export function silenceDuringFullOverlays(chunks, windows) {
  const full = (Array.isArray(windows) ? windows : []).filter((window) => window?.full);
  if (!full.length) return chunks;
  let pieces = (Array.isArray(chunks) ? chunks : []).map((chunk) => ({ ...chunk }));
  for (const window of full) {
    pieces = pieces.flatMap((chunk) => {
      if (chunk.end <= window.start || chunk.start >= window.end) return [chunk];
      const kept = [];
      if (chunk.start < window.start - 0.05) kept.push({ ...chunk, end: window.start });
      if (chunk.end > window.end + 0.05) kept.push({ ...chunk, start: window.end });
      return kept;
    });
  }
  return pieces;
}

/** Graphe de filtres : incrustations (images 2, 3... en entrée) puis sous-titres. Pur. `windows` : [{ start, end, full? }] dans l ordre des images. */
export function buildLayerFilter({ windows, width = 720, height = 1280, subtitleFile = '', fontsDir = '' }) {
  const w = Math.round(width * OVERLAY_DEFAULTS.widthRatio);
  const x = Math.round(width * OVERLAY_DEFAULTS.leftRatio);
  const y = Math.round(height * OVERLAY_DEFAULTS.topRatio);
  const parts = [];
  let last = '0:v';
  windows.forEach((window, index) => {
    // Plein ecran : l image (1080 x 1920) couvre toute la video.
    parts.push(window.full
      ? `[${index + 1}:v]scale=${width}:${height}:force_original_aspect_ratio=increase,crop=${width}:${height},format=yuva420p[ov${index}]`
      : `[${index + 1}:v]scale=${w}:-1,format=yuva420p[ov${index}]`);
    parts.push(`[${last}][ov${index}]overlay=${window.full ? '0:0' : `${x}:${y}`}:enable='between(t,${window.start.toFixed(3)},${window.end.toFixed(3)})'[v${index}]`);
    last = `v${index}`;
  });
  if (subtitleFile) parts.push(`[${last}]ass=${subtitleFile}${fontsDir ? `:fontsdir=${fontsDir}` : ''}[vout]`);
  else parts.push(`[${last}]null[vout]`);
  return parts.join(';');
}

/** Arguments ffmpeg : images en boucle, vidéo recodée une fois, audio copié. Pur. */
export function buildLayerArgs({ video, images, windows, subtitleFile, fontsDir, output, width, height }) {
  const inputs = images.flatMap((image) => ['-loop', '1', '-i', image]);
  return [
    '-v', 'error', '-y', '-i', video, ...inputs,
    '-filter_complex', buildLayerFilter({ windows, width, height, subtitleFile, fontsDir }),
    '-map', '[vout]', '-map', '0:a?', '-c:v', 'libx264', '-crf', '18', '-preset', 'medium', '-pix_fmt', 'yuv420p', '-c:a', 'copy', '-shortest', '-movflags', '+faststart', output,
  ];
}
