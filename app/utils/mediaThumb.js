// Adresse de la miniature d un contenu range sur le disque du serveur (voir server/utils/mediaThumbnail.js).
// Les anciens fichiers (Vercel Blob, repli local /api/media) n en ont pas.
export function thumbnailUrlFor(url) {
  const clean = String(url || '').trim().split(/[?#]/)[0]
  let path = ''
  try {
    path = new URL(clean, 'http://local.invalid').pathname
  } catch {
    return ''
  }
  if (!/^\/media\/((generated|imports)\/|faceless-assets\/[^/]+\/illustrations\/).+\.(jpe?g|png|webp|mp4|mov|webm)$/i.test(path)) return ''
  if (path.endsWith('.thumb.webp')) return ''
  return `${clean}.thumb.webp`
}
