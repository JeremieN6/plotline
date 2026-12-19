// Les 4 formats du Studio : source unique pour la barre, la ligne d'aide et la comparaison.
// Coûts indicatifs, à vérifier sur les consoles des fournisseurs.
export const STUDIO_FORMATS = [
  {
    to: '/studio/image',
    key: 'image',
    icon: 'lucide:image',
    label: 'Image',
    title: 'Image',
    text: 'Un post, un carrousel ou un portrait de ta persona, avec les assets de ta bibliothèque.',
    cost: 'Environ 0,05 à 0,14 $ par image',
  },
  {
    to: '/studio/video',
    key: 'video',
    icon: 'lucide:clapperboard',
    label: 'Vidéo IA',
    title: 'Vidéo IA',
    text: 'Une scène générée par un modèle vidéo : persona qui parle, vlog, scénario, podcast.',
    cost: 'À partir d’environ 0,07 $ la seconde',
  },
  {
    to: '/studio/faceless',
    key: 'faceless',
    icon: 'lucide:captions',
    label: 'Faceless',
    title: 'Vidéo faceless',
    text: 'Voix off, cartes animées et avatar dans la DA de ta persona. Articles, astuces, classements.',
    cost: 'Quelques centimes de texte et de voix',
  },
  {
    to: '/studio/broll',
    key: 'broll',
    icon: 'lucide:film',
    label: 'B-roll',
    title: 'Vidéo B-roll',
    text: 'Voix off sur ta persona face caméra et images animées qui illustrent le propos.',
    cost: 'Environ 0,80 $ pour 15 à 20 secondes',
  },
]

export const STUDIO_LAST_FORMAT_KEY = 'plotline-studio-last-format'
