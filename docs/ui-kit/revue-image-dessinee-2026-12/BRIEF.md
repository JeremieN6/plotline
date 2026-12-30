# Revue graphique : choisir « Dessinée par Claude » pour une image (éditeur de plan B-roll)

À envoyer à Claude Design avec : `docs/ui-kit/ui-kit-v1.png`, `docs/ui-kit/UI.md` et la capture de la maquette (3 états, voir plus bas). Rien n'est codé : on veut un arbitrage AVANT le développement.

## 1. Contexte produit (court)
Plotline génère des vidéos « B-roll » : une voix off, des plans visage de la persona et des plans « image » (une image fixe animée, générée par une IA d'images, environ 0,05 $). Sur un plan visage on peut aussi poser de petites images par-dessus (« incrustations », environ 30 % de la largeur, 2 à 4 s).

Problème : l'IA d'images dessine mal le texte, et la consigne actuelle lui interdit d'en mettre. Or certaines idées ont besoin d'un écran lisible : une fausse conversation de groupe, une notification, un écran d'appli, un chiffre, un tableau.

Solution retenue : permettre de faire dessiner l'image par Claude (HTML + CSS rendu en PNG par le navigateur du serveur). Texte français exact, rendu réaliste, quelques centimes au plus.

## 2. Règles du choix (décidées, non négociables)
- **Manuel, jamais automatique.** Aucune suggestion de Claude sur la source à utiliser.
- **Très discret.** L'outil est déjà chargé. Tant qu'on n'ouvre pas le choix, l'écran est identique à aujourd'hui et les anciens plans valent « IA d'images ».
- Pas de nouvelle carte, pas de bandeau, pas de réglage de plus.

## 3. Écran actuel (à modifier)
Composant : `app/components/studio/BrollPlanEditor.vue`. Un plan « Image » montre, dans cet ordre : phrase dite, champ « Image à générer (en anglais) » (`UiTextarea`, 2 lignes, aide : « Un objet ou un décor concret. Jamais de personne, de texte ni de logo »), menu « Mouvement » (`UiSelect`).
Un plan visage montre : phrase dite, « Ce que fait la persona », puis des lignes d'incrustation (grille 3 colonnes sur bureau : mot déclencheur / image en anglais / Retirer) et un bouton « Ajouter une petite image par-dessus ».

Contraintes du kit à respecter : composants `Ui*` existants, un seul bouton primary par écran (il n'y en a pas ici : tout est secondaire ou ghost), cibles >= 44 px, labels en casse normale, aide courte, erreurs qui disent quoi, pourquoi et quoi faire, vérification à 1280 et 390 px.

## 4. Proposition (maquette jointe)
**État 1, par défaut.** À droite du libellé du champ, un seul lien texte discret : « IA d'images ▾ » (corps 12 px, `ink-muted`, flèche en accent). Le champ, son aide et sa largeur ne changent pas.

**État 2, menu ouvert** (`UiMenu`, panneau rendu dans `<body>`, entrées >= 44 px, deux lignes avec une aide en sous-ligne) :
- **IA d'images** : photo, objet, décor (valeur par défaut, ligne sélectionnée sur fond accent doux)
- **Dessinée par Claude** : conversation, notification, écran d'appli, chiffre, tableau

**État 3, « Dessinée par Claude » choisie.**
- Le libellé devient « Image à dessiner (en français) ».
- L'aide devient : « Décris-la en français, avec le texte exact à afficher. »
- Un bouton « Aperçu » (secondaire, discret) dessine l'image et l'affiche en petit juste dessous, avec le lien « Refaire » et la phrase « Cette image sera celle de la vidéo ».
- L'image de l'aperçu est exactement celle qui sera dans la vidéo : elle n'est pas redessinée au lancement. S'il n'y a pas eu d'aperçu, l'image est dessinée au lancement.
- Pour un plan image : option « sans mouvement » (un texte qui glisse ou zoome se lit mal). À placer près du menu « Mouvement » : à vous de dire où.

## 5. Questions d'arbitrage (avec notre avis)
1. **Libellé du lien.** « IA d'images ▾ » seul (notre choix) ou « Source : IA d'images ▾ » ? Le mot « Source » est plus clair mais plus bruyant.
2. **Lien ou petit menu déroulant visible (`UiSelect`) ?** Un lien est plus discret mais moins découvrable. Notre avis : lien, car la fonction est occasionnelle.
3. **Où mettre le lien sur une incrustation ?** Une incrustation tient déjà trois champs sur une ligne. Notre proposition : au-dessus du champ « Image », à droite du libellé. Sur mobile, passer sous le libellé.
4. **Aperçu : taille et place.** Vignette d'environ 96 x 170 px sous le champ (maquette) ou panneau plus grand ? L'image finale est en 1080 x 1920 pour un plan image, en carré pour une incrustation (l'aperçu d'une incrustation sera carré).
5. **Pendant le dessin** (quelques secondes à une dizaine) : squelette dans la vignette (`UiSkeleton`) + bouton en chargement. Faut-il autre chose ? En cas d'échec : `UiAlert` d'erreur avec « Réessayer ».
6. **Plein écran (lot 2).** Sur une incrustation, un choix « Petite / Plein écran » (`UiSegmented`, petite par défaut) : en plein écran l'image couvre la vidéo du mot déclencheur jusqu'à la fin de sa durée, la voix de la persona continue. Où le placer par rapport au lien de source, pour ne pas surcharger la ligne ?
7. **Menu sans icônes.** Voulez-vous une icône légère par entrée (photo / dessin) ou rien ?

## 6. Hors périmètre
Pas de choix automatique, pas de messages qui arrivent un par un, pas de changement dans les vidéos faceless ni dans le Studio image, pas de migration de base de données.

## 7. Éléments ajoutés SANS brief graphique (à valider)
Le lien de source, son menu, le bouton « Aperçu » avec sa vignette et « Refaire », l'option « sans mouvement », le choix « Petite / Plein écran ». Aucun n'a de brief : ce document est le brief.

## 8. Ce qu'on attend de la revue
Un avis sur les 7 questions, des retouches de la maquette si besoin (surtout 3, 4 et 6), et la confirmation que rien ici ne contredit `UI.md`. Réponse sous forme de décisions courtes : on codera ensuite le lot 1 (le choix, le dessin, l'aperçu), puis le lot 2.
