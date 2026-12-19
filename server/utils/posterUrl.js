// Image d apercu enregistree avec un contenu video : la miniature `<fichier>.thumb.webp` que le stockage sur disque
// cree a l ecriture (image prise par ffmpeg a 25 % de la duree, voir mediaThumbnail.js). Pur : ne lit aucun fichier.
// Sans stockage disque (anciennes adresses Vercel Blob, repli local), il n y a pas d apercu : null.
const VIDEO_PATH = /^\/media\/(generated|imports)\/.+\.(mp4|mov|webm)$/i;

export function posterUrlForMedia(url) {
  const clean = String(url || '').trim().split(/[?#]/)[0];
  if (!clean) return null;
  let path = '';
  try {
    path = new URL(clean, 'http://local.invalid').pathname;
  } catch {
    return null;
  }
  return VIDEO_PATH.test(path) ? `${clean}.thumb.webp` : null;
}

/** Ajoute `posterUrl` aux donnees d ecriture d un contenu quand elles portent une nouvelle adresse de media. */
export function withPosterUrl(data) {
  if (!data || !('imageUrl' in data)) return data;
  return { ...data, posterUrl: posterUrlForMedia(data.imageUrl) };
}
