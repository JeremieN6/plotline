/**
 * Video faceless : du plan de montage (scenes + texte dit) a une timeline
 * absolue, calee sur la voix. Tout est pur et teste.
 *
 * Une scene = une phrase dite. Le visuel change au debut de la phrase
 * (regle du tuto : "toujours commencer quand la phrase commence"), et les
 * reperes internes (apparition d un element de liste, changement d expression,
 * bruitage) peuvent etre donnes en secondes ou par un MOT de la phrase.
 */

import { FREE_LAYOUT, freeCueSounds, freeCueWords } from './facelessFree.js';
import { stripAudioTags } from './audioTags.js';
import { flattenTiers, rebuildTiers } from './facelessTierList.js';

export const FACELESS_DEFAULTS = {
  width: 1080,
  height: 1920,
  fps: 30,
  // Silence avant la premiere phrase, entre deux phrases, apres la derniere.
  leadIn: 0.3,
  gap: 0.12,
  tail: 0.9,
  // Le visuel arrive un poil avant la voix.
  visualLead: 0.06,
  // Les mots apparaissent un par un (voir le runtime) : au plus 5 a l ecran en meme temps. Le texte entier
  // d un sous-titre est reduit au besoin pour tenir sur UNE ligne.
  maxCaptionWords: 5,
  maxCaptionChars: 26,
};

/** Pur : mot normalise pour la comparaison (minuscules, sans accents ni ponctuation). */
export function normalizeWord(word) {
  return String(word || '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    // Elision : "l'affiliation" se repere par "affiliation".
    .replace(/^(?:qu|[cdjlmnst])['’]/, '')
    .replace(/[^a-z0-9]+/g, '');
}

/**
 * Pur : temps (relatif au debut de la phrase) d un repere. Nombre = secondes ;
 * texte = premier mot correspondant (plusieurs mots : la sequence) ; inconnu = 0.
 */
export function resolveCue(cue, words = []) {
  if (typeof cue === 'number' && Number.isFinite(cue)) return Math.max(0, cue);
  const wanted = String(cue ?? '').split(/\s+/).map(normalizeWord).filter(Boolean);
  if (!wanted.length) return 0;

  const spoken = words.map((w) => normalizeWord(w.text));
  for (let i = 0; i + wanted.length <= spoken.length; i += 1) {
    if (wanted.every((w, k) => spoken[i + k] === w)) return words[i].start;
  }
  return 0;
}

/** Pur : ajoute une fin a chaque mot (debut du mot suivant, ou fin du clip). */
export function withWordEnds(words = [], clipDuration) {
  return words.map((w, i) => ({
    text: String(w.text),
    start: Number(w.start),
    end: i + 1 < words.length ? Number(words[i + 1].start) : Number(clipDuration),
  }));
}

/** Pur : le texte sans les asterisques de mise en avant (**mot**) : ils ne se disent pas et ne s affichent jamais en sous-titre. */
export function stripEmphasis(text) {
  const value = String(text ?? '');
  return value.includes('*') ? value.replace(/\*+/g, '').replace(/\s{2,}/g, ' ').trim() : value;
}

/**
 * Pur : decoupe les mots en sous-titres courts (au plus `maxWords` ET `maxChars` caracteres : un
 * sous-titre tient sur UNE ligne, il ne descend jamais sur le contenu de la scene), avec une
 * coupure forcee apres une ponctuation forte du texte d origine.
 */
export function buildCaptionChunks(words, { maxWords = FACELESS_DEFAULTS.maxCaptionWords, maxChars = FACELESS_DEFAULTS.maxCaptionChars, end } = {}) {
  const chunks = [];
  let current = [];

  const flush = () => {
    if (!current.length) return;
    chunks.push({ start: current[0].start, words: current });
    current = [];
  };

  const length = (list) => list.reduce((sum, w) => sum + String(w.text).length, 0) + Math.max(0, list.length - 1);
  // Une voix deja enregistree peut porter des asterisques dans ses mots : jamais affiches.
  const shown = words.map((w) => (String(w.text).includes('*') ? { ...w, text: stripEmphasis(w.text) } : w)).filter((w) => String(w.text));
  for (const word of shown) {
    // Ajouter ce mot ferait deborder la ligne : on ferme le sous-titre en cours avant.
    if (current.length && length([...current, word]) > maxChars) flush();
    current.push(word);
    if (current.length >= maxWords || /[.!?,:;…]$/.test(word.text)) flush();
  }
  flush();

  return chunks.map((chunk, i) => ({
    ...chunk,
    end: i + 1 < chunks.length ? chunks[i + 1].start : (end ?? chunk.words[chunk.words.length - 1].end),
  }));
}

function resolveList(list, words) {
  return (Array.isArray(list) ? list : []).map((item) => ({ ...item, at: resolveCue(item?.at, words) }));
}

/**
 * Pur : instants d apparition des elements d une liste, relatifs au debut de la voix de la scene.
 * Chaque repere est cherche APRES celui de l element precedent (deux elements dont le repere est le meme mot,
 * « Email 1 » puis « Email 2 », tombent sur deux occurrences differentes, pas sur la meme). Un repere introuvable
 * dans ce qui est dit n affiche PLUS l element des le debut de la scene : il est place entre l element precedent et le
 * suivant (ou la fin de la phrase). Un element apres le premier dont le repere vaut 0 est traite de la meme facon.
 */
export function resolveItemCues(list, words = []) {
  const items = Array.isArray(list) ? list : [];
  const spoken = words.map((w) => normalizeWord(w.text));
  const last = words[words.length - 1];
  const end = last ? Number(last.end ?? last.start) : 0;

  let cursor = 0;
  const times = items.map((item, index) => {
    const cue = item?.at;
    if (typeof cue === 'number' && Number.isFinite(cue)) return cue > 0 || index === 0 ? Math.max(0, cue) : null;
    const wanted = String(cue ?? '').split(/\s+/).map(normalizeWord).filter(Boolean);
    if (!wanted.length) return index === 0 ? 0 : null;
    const find = (from) => {
      for (let i = from; i + wanted.length <= spoken.length; i += 1) {
        if (wanted.every((w, k) => spoken[i + k] === w)) return i;
      }
      return -1;
    };
    let at = find(cursor);
    if (at < 0) at = find(0);
    if (at < 0) return null;
    cursor = at + wanted.length;
    return Number(words[at].start);
  });

  return items.map((item, index) => {
    if (times[index] != null) return { ...item, at: times[index] };
    let before = 0;
    for (let i = index - 1; i >= 0; i -= 1) if (times[i] != null) { before = times[i]; break; }
    let after = null;
    for (let i = index + 1; i < times.length; i += 1) if (times[i] != null) { after = times[i]; break; }
    const upper = after ?? Math.max(before, end);
    const at = index === 0 ? 0 : Math.max(before, before + (upper - before) / 2);
    times[index] = at;
    return { ...item, at };
  });
}

/** Pur : nombre de mots (separes par des espaces) d un texte dit. */
export function countSpokenTokens(text) {
  return stripAudioTags(text).split(/\s+/).filter(Boolean).length;
}

/**
 * Pur : repartit les mots d une piste unique entre les scenes. La piste a ete
 * produite a partir des `say` joints par un espace, donc chaque scene possede
 * exactement autant de mots que son texte.
 */
export function assignWordsToScenes(scenes, words) {
  const expected = scenes.reduce((sum, scene) => sum + countSpokenTokens(scene.say), 0);
  if (expected !== words.length) throw new Error(`${words.length} mots dans la voix pour ${expected} attendus`);

  let cursor = 0;
  return scenes.map((scene) => {
    const count = countSpokenTokens(scene.say);
    const slice = words.slice(cursor, cursor + count);
    cursor += count;
    return slice;
  });
}

/**
 * Pur : instants d apparition des images d un defile, relatifs au debut de la voix de la scene. La premiere image est
 * visible des le debut ; les autres suivent le mot dit qui les declenche. Si AUCUN mot n est donne, les images se
 * partagent la voix a parts egales. Les instants ne reculent jamais.
 */
export function resolveSlideshowCues(list, words = []) {
  const images = Array.isArray(list) ? list : [];
  if (!images.length) return images;
  const last = words[words.length - 1];
  const end = last ? Number(last.end ?? last.start) : 0;
  const hasCue = (image, index) => index > 0 && (typeof image?.at === 'number' ? image.at > 0 : String(image?.at ?? '').trim() !== '');
  if (!images.some(hasCue)) return images.map((image, index) => ({ ...image, at: Number(((index * end) / images.length).toFixed(3)) }));
  let previous = 0;
  return resolveItemCues(images.map((image, index) => (index === 0 ? { ...image, at: 0 } : image)), words)
    .map((image, index) => {
      previous = index === 0 ? 0 : Math.max(previous, image.at);
      return { ...image, at: previous };
    });
}

/**
 * Pur : instants d arrivee des logos d un classement (`tiers`), relatifs au debut de la voix de la scene, dans l ordre
 * des rangees. Comme les elements d une liste : chaque mot declencheur est cherche APRES celui du logo precedent ; un
 * repere introuvable place le logo entre ses voisins. SANS aucun mot, les logos se partagent la voix a parts egales.
 */
export function resolveTierCues(tiers, words = []) {
  const flat = flattenTiers(tiers);
  if (!flat.length) return tiers || [];
  const last = words[words.length - 1];
  const end = last ? Number(last.end ?? last.start) : 0;
  const spoken = words.map((w) => normalizeWord(w.text));
  const used = new Map(); // mot declencheur -> nombre de logos deja poses dessus (meme mot = occurrences successives)
  const resolved = flat.map(({ item }, k) => {
    const cue = item?.at;
    if (typeof cue === 'number' && Number.isFinite(cue) && cue > 0) return cue;
    const wanted = String(cue ?? '').split(/\s+/).map(normalizeWord).filter(Boolean);
    if (wanted.length) {
      const key = wanted.join(' ');
      let skip = used.get(key) || 0;
      for (let i = 0; i + wanted.length <= spoken.length; i += 1) {
        if (wanted.every((w, j) => spoken[i + j] === w)) {
          if (skip === 0) { used.set(key, (used.get(key) || 0) + 1); return Number(words[i].start); }
          skip -= 1;
        }
      }
    }
    // Sans mot (ou mot introuvable) : parts egales de la voix.
    return Number((((k + 0.3) * end) / flat.length).toFixed(3));
  });
  // L ordre d arrivee est celui de la VOIX, pas celui des rangees : aucun classement croissant impose.
  return rebuildTiers(tiers, flat.map((entry, k) => ({ ...entry, item: { ...entry.item, at: resolved[k] } })));
}

// Elements cales d un ecran compose : instant du mot, et nature du son quand Claude en a pose une.
function freeCues(html, words) {
  const sounds = freeCueSounds(html);
  return freeCueWords(html).map((word) => ({ word, at: resolveCue(word, words), ...(sounds[word] ? { sound: sounds[word] } : {}) }));
}

// Coeur commun : `segments[i]` = { voiceStart, voiceEnd, words (temps absolus) }.
function placeScenes(spec, segments, voice, opts) {
  const scenes = spec.scenes;

  const placed = scenes.map((scene, i) => {
    const { voiceStart, voiceEnd, words: absolute } = segments[i];
    // Reperes relatifs a la voix de la scene ; recales sur le debut visuel dans finishTimeline.
    const words = absolute.map((w) => ({ ...w, start: w.start - voiceStart, end: w.end - voiceStart }));
    return {
      ...scene,
      voiceStart,
      voiceEnd,
      words: absolute,
      items: resolveItemCues(scene.items, words),
      ...(scene.layout === 'slideshow' ? { images: resolveSlideshowCues(scene.images, words) } : {}),
      ...(scene.layout === 'tier' && Array.isArray(scene.tiers) ? { tiers: resolveTierCues(scene.tiers, words) } : {}),
      beats: resolveList(scene.avatar?.beats, words),
      sfx: resolveList(scene.sfx, words),
      // Ecran compose : chaque element marque `data-at` apparait quand son mot est dit.
      ...(scene.layout === FREE_LAYOUT ? { cues: freeCues(scene.html, words) } : {}),
    };
  });

  return finishTimeline(spec, placed, voice, opts);
}

function assertScenes(spec) {
  const scenes = Array.isArray(spec?.scenes) ? spec.scenes : [];
  if (!scenes.length) throw new Error('Aucune scene dans le plan de montage');
  return scenes;
}

/**
 * Pur : une piste de voix UNIQUE pour tout le script (ElevenLabs : intonation
 * continue). `track` = { path, duration, words: [{ text, start, end }] }.
 */
export function layoutFacelessTimelineFromTrack(spec, track, options = {}) {
  const opts = { ...FACELESS_DEFAULTS, ...spec, ...options };
  const scenes = assertScenes(spec);
  const perScene = assignWordsToScenes(scenes, track.words);

  const shifted = perScene.map((list) => list.map((w) => ({ text: w.text, start: w.start + opts.leadIn, end: w.end + opts.leadIn })));
  const segments = shifted.map((list, i) => {
    if (!list.length) throw new Error(`La scene ${i + 1} n a aucun mot dit`);
    return { voiceStart: list[0].start, voiceEnd: list[list.length - 1].end, words: list };
  });

  return placeScenes(spec, segments, [{ path: track.path, start: opts.leadIn }], opts);
}

/**
 * Pur : place chaque scene sur la ligne de temps a partir des clips de voix.
 * `clips[i]` = { path, duration, words: [{ text, start }] } pour `spec.scenes[i]`.
 */
export function layoutFacelessTimeline(spec, clips, options = {}) {
  const opts = { ...FACELESS_DEFAULTS, ...spec, ...options };
  const scenes = assertScenes(spec);
  if (clips.length !== scenes.length) throw new Error(`${scenes.length} scenes pour ${clips.length} clips de voix`);

  const voice = [];
  const segments = [];
  let cursor = opts.leadIn;

  clips.forEach((clip) => {
    const words = withWordEnds(clip.words, clip.duration).map((w) => ({ ...w, start: w.start + cursor, end: w.end + cursor }));
    voice.push({ path: clip.path, start: cursor });
    segments.push({ voiceStart: cursor, voiceEnd: cursor + clip.duration, words });
    cursor += clip.duration + opts.gap;
  });

  return placeScenes(spec, segments, voice, opts);
}

function finishTimeline(spec, placed, voice, opts) {
  const duration = placed[placed.length - 1].voiceEnd + opts.tail;

  placed.forEach((scene, i) => {
    scene.start = i === 0 ? 0 : Math.max(0, scene.voiceStart - opts.visualLead);
    scene.end = i + 1 < placed.length ? Math.max(0, placed[i + 1].voiceStart - opts.visualLead) : duration;
    // Repere voix -> repere scene. Un repere a 0 reste au debut visuel de la scene.
    const offset = scene.voiceStart - scene.start;
    scene.items = scene.items.map((it) => ({ ...it, at: it.at + offset }));
    // Defile : la premiere image reste visible des le debut visuel de la scene.
    if (scene.images) scene.images = scene.images.map((im, k) => ({ ...im, at: k === 0 ? 0 : im.at + offset }));
    // Classement : chaque logo arrive a son mot dit (un repere a 0 reste au debut visuel de la scene).
    if (scene.tiers) scene.tiers = scene.tiers.map((row) => ({ ...row, items: row.items.map((it) => ({ ...it, at: it.at > 0 ? it.at + offset : 0 })) }));
    if (scene.cues) scene.cues = scene.cues.map((c) => ({ ...c, at: c.at > 0 ? c.at + offset : 0 }));
    scene.beats = scene.beats.map((b) => ({ ...b, at: b.at > 0 ? b.at + offset : 0 }));
    scene.sfx = scene.sfx.map((s) => ({ ...s, at: s.at > 0 ? s.at + offset : 0 }));
    scene.captionChunks = scene.captions
      ? buildCaptionChunks(scene.words, { maxWords: opts.maxCaptionWords, end: scene.end })
      : [];
  });

  // `scene` et `cued` servent aux regles d espacement (facelessSfxPlan.js) : cued = cale sur un mot, sinon debut de scene.
  const sfx = placed.flatMap((scene, i) => scene.sfx.map((s) => ({
    name: s.name,
    start: Number((scene.start + s.at).toFixed(3)),
    gain: s.gain ?? 0.5,
    scene: i,
    cued: s.at > 0,
  })));

  return {
    width: opts.width,
    height: opts.height,
    fps: opts.fps,
    theme: spec.theme || 'papercraft-pastel',
    duration: Number(duration.toFixed(3)),
    voice,
    sfx,
    scenes: placed,
  };
}
