// Types d'images de la bibliothèque d'un dossier faceless (miroir de server/data/facelessIllustrations.js).
export const ASSET_KINDS = [
  { value: 'mockup', label: 'Maquette d’écran' },
  { value: 'photo', label: 'Photo réaliste' },
  { value: 'illustration', label: 'Illustration dans la DA' },
  { value: 'logo', label: 'Logo de marque' },
]

export const assetKindLabel = (kind) => ASSET_KINDS.find((entry) => entry.value === kind)?.label || 'Image'
