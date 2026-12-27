# Brief : le logo de Plotline

À donner à Claude Design et à ChatGPT. Joins aussi `docs/ui-kit/ui-kit-v1.png` : c'est l'identité visuelle actuelle de l'outil.

---

## Le produit

**Plotline** est un outil web pour créer, planifier et publier les contenus de personas (influenceurs virtuels) et de marques sur Instagram, TikTok et X : images, vidéos, calendrier, publication.

Sa promesse : **la cohérence dans le temps**. Le même visage, la même voix, la même histoire, d'une publication à l'autre.

Utilisateurs : créateurs et petites marques, souvent seuls, qui veulent produire régulièrement sans équipe.

## Le nom

*Plotline* = le fil d'une histoire, la trame. C'est l'idée à traduire : **un fil qui relie des épisodes**.

## Personnalité

- Un atelier d'édition plus qu'une « machine à IA ».
- Sobre, chaleureux, net, sûr de lui.
- Adulte : ni ludique, ni futuriste.

## Identité existante (à respecter)

| Rôle | Couleur |
|---|---|
| Accent (orange brûlé) | `#B9531A` |
| Encre (presque noir) | `#1A1917` |
| Fond (blanc cassé chaud) | `#F7F6F3` |

Police de l'interface : **Geist**. Marque actuelle, provisoire : un carré orange arrondi avec un « P » blanc.

## Trois pistes à explorer

1. **Le fil** : une ligne continue qui passe par quelques points (les publications) et qui peut dessiner un « P ».
2. **La séquence** : des cases ou des cadres enchaînés, comme un storyboard réduit à l'essentiel.
3. **Le monogramme** : un « P » construit d'un seul trait, dont la boucle évoque une histoire qui continue.

Une quatrième piste libre est bienvenue si elle reste dans l'idée du fil narratif.

## Contraintes

- Un **symbole** qui fonctionne seul, sans le nom : il deviendra l'icône de l'application.
- Lisible à **16 px** (onglet du navigateur) comme à 512 px.
- Formes pleines et simples, 2 couleurs au maximum ; fonctionne aussi en une seule couleur (noir ou blanc).
- Aucun détail fin, aucun trait qui disparaît en petit.
- Sur l'icône carrée, le symbole tient dans les **60 % centraux** (Android recadre les bords).
- Aspect plat et vectoriel : pas de 3D, pas d'ombre, pas de texture.

## À éviter

Étincelles « IA », robot, cerveau, circuit, baguette magique, bulle de dialogue, visage ou silhouette, bouton lecture, clap de cinéma, appareil photo, dégradé violet et bleu, logo qui ressemble à Instagram, à Pinterest ou à Plotly.

## Livrables attendus

1. Le symbole seul, sur fond transparent, en format carré.
2. L'icône d'application : symbole sur fond plein.
3. La version horizontale : symbole + « Plotline » (Geist, graisse 700).
4. Une version une couleur.
5. Une planche de test aux tailles 16, 32, 48, 180 et 512 px.

De préférence en **SVG** ; sinon en PNG d'au moins 1024 px.

---

## Prompt pour ChatGPT (image)

> Conçois le logo de « Plotline », un outil qui aide les créateurs à publier des contenus cohérents dans le temps. Le nom désigne le fil d'une histoire. Je veux un symbole plat et vectoriel, très simple, lisible à 16 px : un fil continu qui relie des épisodes, pouvant former un « P ». Couleurs : orange brûlé #B9531A, encre #1A1917, fond blanc cassé #F7F6F3. Style sobre, chaleureux, éditorial. Aucun texte dans le symbole, pas d'étincelles, pas de robot, pas de visage, pas de dégradé, pas de 3D, pas d'ombre. Propose 4 pistes différentes sur une même planche, grandes et bien séparées.

Ensuite, sur la piste choisie :

> Reprends la piste n° X sans la redessiner. Donne-la seule, centrée dans un carré 1024 × 1024, fond transparent, avec une marge de 20 % autour.

## Consigne pour Claude Design

> Voici le brief du logo de Plotline et la planche du kit visuel. Propose 4 directions en SVG, chacune montrée en symbole seul, en icône d'application, en version horizontale avec le nom, en une couleur, et aux tailles 16, 32 et 48 px. Explique en une phrase l'idée de chaque direction et dis laquelle tient le mieux en petit.

---

## Logo retenu : « P plume »

Sources SVG dans ce dossier (`logo.svg`, versions horizontale, noire, blanche, plein cadre). Les icônes servies par l'application sont dans `public/icons/`.
