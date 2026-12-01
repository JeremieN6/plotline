// Longueur d un post X, partagee par la fenetre de publication et le serveur. Le texte n est JAMAIS coupe :
// trop long = envoi refuse. Regles de docs.x.com (counting-characters) : latin et ponctuation = 1, emoji et autres
// ecritures = 2, tout lien = 23. Les bornes « = 1 » sont celles de la bibliotheque twitter-text ; X reste juge.

export const X_TEXT_LIMIT = 280;
const LINK_WEIGHT = 23;
const LIGHT_RANGES = [[0, 4351], [8192, 8205], [8208, 8223], [8242, 8247]];

// X transforme aussi en lien un domaine ecrit sans http (et le facture comme un lien).
const LINK_PATTERN = /https?:\/\/[^\s]+|(?<![@\w.-])(?:[a-z0-9-]+\.)+(?:com|fr|net|org|io|ai|app|co|me|dev|be|ch|ca|ly|gg|tv|shop|store|xyz|info|eu|uk|de|es|it)(?![\w-])(?:\/[^\s]*)?/gi;
const TRAILING_PUNCTUATION = /[.,;:!?)\]}»"'’]+$/;
const EMOJI = /\p{Extended_Pictographic}|\p{Regional_Indicator}|⃣/u;

export function findXLinks(text) {
  return [...String(text || '').matchAll(LINK_PATTERN)]
    .map((match) => ({ index: match.index, value: match[0].replace(TRAILING_PUNCTUATION, '') }));
}

function plainWeight(text) {
  let total = 0;
  for (const { segment } of new Intl.Segmenter('fr', { granularity: 'grapheme' }).segment(text)) {
    if (EMOJI.test(segment)) {
      total += 2;
      continue;
    }
    for (const char of segment) {
      const code = char.codePointAt(0);
      total += LIGHT_RANGES.some(([from, to]) => code >= from && code <= to) ? 1 : 2;
    }
  }
  return total;
}

/** Texte tel qu il sera envoye : fins de ligne unifiees, accents composes, espaces de bord retires. */
export const normalizeXText = (text) => String(text || '').replace(/\r\n/g, '\n').normalize('NFC').trim();

export function checkXText(text) {
  const value = normalizeXText(text);
  const links = findXLinks(value);
  let length = 0;
  let cursor = 0;
  for (const link of links) {
    length += plainWeight(value.slice(cursor, link.index)) + LINK_WEIGHT;
    cursor = link.index + link.value.length;
  }
  length += plainWeight(value.slice(cursor));
  return { text: value, length, remaining: X_TEXT_LIMIT - length, tooLong: length > X_TEXT_LIMIT, hasLink: links.length > 0 };
}
