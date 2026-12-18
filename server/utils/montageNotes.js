/**
 * Notes de montage non affichees : `[montage : fond sombre, liste de 3 elements]`.
 *
 * Le createur les ecrit dans son script (texte source, idee ou directives), JUSTE APRES le passage
 * qu elles concernent. Elles ne sont jamais lues a voix haute ni affichees : le code les retire
 * du texte et les donne a Claude comme consigne prioritaire, avec le passage qui les precede
 * pour qu il sache quelle scene est visee. Tout est pur.
 */

const NOTE = /\[\s*montage\s*:\s*([^\]]{1,400}?)\s*\]/gi;

export const MAX_MONTAGE_NOTES = 40;
const CONTEXT_WORDS = 12;

/** Pur : le texte contient-il au moins une note de montage ? */
export function hasMontageNotes(text) {
  NOTE.lastIndex = 0;
  const found = NOTE.test(String(text ?? ''));
  NOTE.lastIndex = 0;
  return found;
}

/**
 * Pur : retire les notes du texte. `notes[i].after` = les derniers mots dits avant la note
 * (vide si elle ouvre le texte, ce qui vaut pour le debut de la video).
 * @returns {{ text: string, notes: { note: string, after: string }[] }}
 */
export function extractMontageNotes(value) {
  const source = String(value ?? '');
  if (!hasMontageNotes(source)) return { text: source, notes: [] };
  const notes = [];
  let text = '';
  let last = 0;
  NOTE.lastIndex = 0;
  for (const match of source.matchAll(NOTE)) {
    text += source.slice(last, match.index);
    last = match.index + match[0].length;
    // Une ponctuation collee a la note (« mot [montage : x], suite ») reste collee au mot.
    if (/^[,.;]/.test(source.slice(last))) text = text.replace(/[ \t]+$/, '');
    if (notes.length < MAX_MONTAGE_NOTES) {
      const words = text.trim().split(/\s+/).filter(Boolean).slice(-CONTEXT_WORDS);
      notes.push({ note: match[1].replace(/\s+/g, ' ').trim(), after: words.join(' ') });
    }
  }
  text += source.slice(last);
  NOTE.lastIndex = 0;
  return { text: text.replace(/[ \t]{2,}/g, ' ').replace(/\n{3,}/g, '\n\n').trim(), notes };
}

/** Pur : retire les notes d un texte (filet : un texte dit ne doit jamais en contenir). */
export function stripMontageNotes(value) {
  return extractMontageNotes(value).text;
}

/** Pur : bloc de prompt des notes (vide s il n y en a pas). */
export function montageNotesBlock(notes) {
  if (!Array.isArray(notes) || !notes.length) return [];
  return [
    '',
    'NOTES DE MONTAGE DU CREATEUR (prioritaires, a appliquer a la lettre ; elles ne sont JAMAIS dites ni affichees, ne les recopie dans aucun texte) :',
    ...notes.map((n, i) => (n.after
      ? `${i + 1}. Apres le passage « ...${n.after} » : ${n.note}`
      : `${i + 1}. Au debut de la video : ${n.note}`)),
    'Applique chaque note a la scene qui couvre le passage indique (coupe une scene en deux si la note l exige). Si une note est impossible avec les mises en page, les champs ou les bruitages disponibles, fais l approximation la plus proche.',
  ];
}
