# Lessons Learned

> Ce fichier est mis a jour apres CHAQUE correction faite par l utilisateur.
> But : ne plus refaire les memes erreurs. Relu au debut de chaque session.

---

## Format

### [DATE] Titre du probleme
**Probleme** : Description de ce qui a mal tourne.
**Cause racine** : Pourquoi c est arrive.
**Solution** : Ce qui a ete fait pour corriger.
**Regle** : La regle a suivre desormais pour eviter ce cas.

---

## Lecons

<!-- Les entrees seront ajoutees ici au fil du temps -->

### 2026-10-08 Les exemples d une consigne a Claude deviennent le gabarit de TOUTES les sorties
**Probleme** : 7 personnalites generees sans consigne se ressemblaient : 6 tons commencaient par "Parle comme quelqu un qui...", les surnoms finissaient par "(donne par ...)", les bios suivaient "Metier. Lieu. Chiffre. Emoji", et 6 profils sur 7 avaient une obsession de "classement chiffre" (312 notices, 340 vinyles...).
**Cause racine** : c etait MA consigne : l exemple du champ ton ("Parle comme quelqu un qui explique une panne..."), celui des obsessions ("en a 140"), l ordre "origine entre parentheses" pour le surnom, et une liste de graines d obsessions presque entierement faite de collections.
**Solution** : exemples retires ou remplaces par des interdictions de forme, graines d obsessions elargies (rituel, peur, conflit, talent inutile), regles anti-formules dans le prompt, tranche d age tiree au hasard.
**Regle** : un exemple dans une consigne n est jamais neutre, le modele le recopie. Decrire la qualite attendue plutot que donner un exemple complet, et relire les graines/listes aleatoires pour verifier qu elles ne partagent pas une meme FORME. Mesurer sur 6 a 8 sorties sans consigne avant de dire que ca varie.

### 2026-10-08 Une generation longue se coupe en etapes enchainees, pas en appels paralleles
**Probleme** : une personnalite complete en un appel Claude prenait ~80 s, au-dela du delai d un reverse proxy (~60 s).
**Cause racine** : un seul appel de 47 champs. Le paralleliser aurait ramene a ~40 s mais la voix et l apparence ne pouvaient plus etre deduites de l histoire (la seconde moitie ne la voit pas).
**Solution** : deux requetes HTTP successives pilotees par l ecran (histoire/identite d abord, puis voix/editorial/apparence avec la premiere moitie en contexte) : ~40 s chacune, coherence gardee.
**Regle** : quand la suite depend du debut, enchainer plusieurs requetes courtes cote client plutot que paralleliser ou allonger une requete unique.

### 2026-10-08 `:disabled="chaine"` desactive tout quand la chaine est vide
**Probleme** : tous les champs de l ecran admin etaient grises au chargement.
**Cause racine** : `busy` valait `''` ; Vue rend l attribut booleen `disabled=""` (present) pour une chaine vide.
**Regle** : lier `disabled` (et tout attribut booleen) a un vrai booleen (`Boolean(x)`, computed), jamais a une chaine ou un id.

### 2026-10-08 `Get-Content`/`Set-Content` PowerShell 5.1 corrompt les accents d un fichier UTF-8 sans BOM
**Probleme** : un remplacement par regex a transforme "Générateur" en "GÃ©nÃ©rateur" dans un fichier .vue (et ajoute un BOM).
**Cause racine** : `Get-Content` lit en ANSI sans BOM, `Set-Content -Encoding utf8` re-encode ces caracteres deja mal decodes.
**Solution** : double conversion inversee (UTF-8 -> octets cp1252 -> UTF-8).
**Regle** : pour modifier un fichier texte, utiliser l outil Edit ; en PowerShell, `[IO.File]::ReadAllText/WriteAllText` avec `UTF8Encoding($false)`, et verifier les accents ensuite.

### 2026-10-08 Un export de classe dans `server/utils` s auto-importe lui-meme
**Probleme** : build Nitro en erreur "symbol PersonalityGenerationError has already been declared".
**Cause racine** : Nitro auto-importe tout export de `server/utils` ; un fichier qui exporte une classe ET l utilise la voit declaree deux fois.
**Solution** : fonctions fabriques (`createPersonalityError` / `isPersonalityError`) a la place de la classe.
**Regle** : pas d export de classe dans `server/utils` ; utiliser des fonctions fabriques et des gardes de type.

### 2026-09-21 Proteger un endpoint casse les pages qui l appellent en `$fetch` pendant le rendu serveur
**Probleme** : apres avoir exige une session sur `GET /api/profiles/:id/content`, la page Calendrier affichait "401 - Authentification requise" a la place de la page entiere. Constate seulement en rechargeant la page en navigateur, pas par les tests ni le build.
**Cause racine** : `calendar.vue` appelait l endpoint via un `$fetch` brut dans un `watch(..., { immediate: true })`, qui s execute aussi au rendu serveur. Cote serveur, un `$fetch` brut n envoie pas le cookie de la requete entrante: l endpoint, jusque-la ouvert (donc faille), repondait sans session; devenu protege, il repond 401 et l erreur non rattrapee fait tomber la page. `content.vue` avait le meme appel mais dans un `try/catch`, ce qui masquait le probleme (liste vide au rendu serveur).
**Solution** : `useRequestFetch()` (deja utilise par `useAuthSession`) pour ces appels, plus un `try/catch` autour du chargement dans le calendrier pour qu un echec n emporte pas la page.
**Regle** : avant de proteger un endpoint, chercher tous ses appelants (`grep`) et verifier lesquels s executent au rendu serveur; apres l avoir protege, recharger EN ENTIER (pas en navigation interne) chaque page qui l utilise. Et une erreur avalee par un `try/catch` n est pas la preuve que l appel marche.

### 2026-09-19 `new GoogleGenAI({ apiKey, timeout })` ignore silencieusement le timeout
**Probleme** : en testant le chainage de segments Omni Flash, la 2e interaction echouait en "Request timed out. This is a client-side timeout" apres ~60-180s, alors que `requestOmniFlashVideo` declarait deja `timeout: 120000` (puis 300000 apres une premiere tentative de correction, sans effet).
**Cause racine** : le constructeur de `GoogleGenAI` (`@google/genai` 2.7.0) ne lit JAMAIS `options.timeout` -- seulement `options.httpOptions`, dont `httpOptions.timeout` est transmis au client des Interactions (`timeout: httpOpts?.timeout`, defaut `DEFAULT_TIMEOUT = 60000`). Le timeout de premier niveau etait donc un no-op depuis le premier jour: tous les appels Omni Flash tournaient sur 60s, jamais sur les 120s vises.
**Solution** : `new GoogleGenAI({ apiKey, httpOptions: { timeout: 300000 } })`.
**Regle** : une option passee a un constructeur de SDK qui ne provoque aucune erreur n est pas la preuve qu elle est lue. Avant d augmenter une valeur "pour corriger", verifier dans le code du SDK (`node_modules/@google/genai/dist/index.mjs`) que l option est reellement consommee, plutot que de relancer des tests payants en tatonnant (deux essais reels ont ete brules ici sur une valeur sans effet).

### 2026-09-19 Une interaction Omni Flash chainee renvoie la video CUMULATIVE, pas seulement son segment
**Probleme** : la premiere version du chainage concatenait (ffmpeg) les videos des 4 interactions et produisait 100s au lieu de 40s, avec le debut de la scene rejoue plusieurs fois.
**Cause racine** : chaque interaction utilisant `previous_interaction_id` renvoie la video depuis le debut (10s, 20s, 30s, 40s), pas uniquement son propre clip de 10s. 10+20+30+40 = 100s. Le plan reposait sur une lecture erronee du commentaire de `requestOmniFlashTwoTurn` ("le tour 2 ne rallonge pas la duree du tour 1"), jamais verifiee sur un chainage reel a plus de 2 tours.
**Solution** : garder uniquement la video du DERNIER segment (aucune concatenation, `videoConcat.js` supprime). Verifie sur un vrai rendu: plans larges de debut de scene a t=0/10/30/60s, personnage et decor coherents d un bout a l autre.
**Regle** : avant de construire un assemblage (concat, montage), verifier sur UNE sortie reelle ce que chaque appel renvoie exactement (duree, contenu) -- un ffprobe + quelques captures suffisent, et l hypothese "chaque appel = son propre morceau" a failli etre livree.

### 2026-09-07 Un computed() appele sans .value bloquait toute creation de persona
**Probleme** : en production, impossible de creer une persona (mobile constate en premier, mais le bug touchait tous les appareils) -- a la derniere etape du formulaire (`profiles/new.vue`), la page devenait blanche sous le header, sans message d'erreur. Le bouton "Creer" n'etait jamais atteint, donc aucune persona ne se creait, meme apres plusieurs tentatives.
**Cause racine** : l ajout du genre a transforme `silhouetteOptions` d un tableau statique en `computed(() => getSilhouetteOptions(form.gender))`. Un seul endroit, `selectedSilhouetteLabel` (affiche uniquement au recapitulatif final), avait garde `silhouetteOptions.find(...)` au lieu de `silhouetteOptions.value.find(...)`. Un computed n est pas un tableau: l appel plantait des que le recapitulatif tentait de s afficher, avant meme que l utilisateur voie le bouton de creation.
**Solution** : `silhouetteOptions.value.find(...)`, avec repli sur l option marquee `isDefault` du genre courant plutot qu un libelle feminin fige.
**Regle** : apres avoir transforme une donnee locale en `computed()`, chercher TOUS ses points d usage dans le fichier (pas seulement le template, qui deballe les refs automatiquement) -- un `.find`/`.filter`/`.map` appele directement dessus dans le script ne leve aucune erreur a la compilation, seulement au premier rendu qui l atteint reellement, et rien n apparait dans les logs cote client en production.

### 2026-09-03 Le deploiement detruisait la version en service avant de construire
**Probleme** : deux deploiements consecutifs ont echoue et la production est restee cassee, servant des 500 sur les chunks JS (`Failed to fetch dynamically imported module`), page blanche sur /dashboard.
**Cause racine** : le workflow enchainait `rm -rf .output` PUIS `npm run build`, sous `set -euo pipefail`. Des que le build echouait, la sortie precedente etait deja supprimee et le processus pm2 continuait de servir un `index.html` referencant des fichiers disparus. L echec du build ne cassait donc pas seulement le deploiement, il cassait le site en ligne.
**Solution** : deplacer `.output` vers `.output.prev` avant de construire, ne le supprimer qu apres un build reussi, et le restaurer si le build echoue. Ajout d une reprise sur `git fetch`, dont l echec (limitation ponctuelle de GitHub) avait fait rater un premier deploiement.
**Regle** : un deploiement ne supprime jamais la version en service avant que la nouvelle soit prete. Construire d abord, basculer ensuite. Un `rm -rf` suivi d une etape faillible transforme n importe quelle erreur de build en panne de production.

### 2026-09-03 Scripts d installation npm bloques en production
**Probleme** : `npm run build` echouait sur le VPS avec `File node_modules/ffmpeg-static/ffmpeg does not exist`, alors que le build local passait.
**Cause racine** : npm bloque desormais par defaut les scripts d installation non couverts par une liste d autorisation. Le `postinstall` de `ffmpeg-static`, qui telecharge le binaire, ne s executait plus. Nitro trace ce binaire au build (`plugin-node-externals`) et echoue s il est absent. Rien dans le code du projet n avait change a ce sujet: c est l environnement du serveur qui a evolue.
**Solution** : supprimer la dependance au binaire AU BUILD. `ffmpeg-static` et `ffprobe-static` ne sont plus importes statiquement: `server/utils/ffmpegBinaries.js` les resout a l execution, via un specificateur non litteral que l analyse statique ne peut pas suivre, avec trois sources dans l ordre — `FFMPEG_PATH`/`FFPROBE_PATH`, le paquet npm si son script a tourne, puis le binaire systeme via le PATH. Effet mesure: la sortie de build passe de 183 Mo a 37 Mo, le binaire n y etant plus embarque.
**Regle** : une dependance dont le binaire est telecharge par un script d installation est un point de rupture silencieux entre local et production. Ne jamais l importer statiquement dans du code trace au build: la resoudre a l execution, avec un repli sur le binaire systeme. Et quand un build echoue uniquement sur le serveur, lire les avertissements de `npm ci` avant de suspecter le code.
**Complement (meme jour)** : `prisma`, `@prisma/engines` et `sharp` n ont jamais casse -- ils embarquent leurs binaires en dependance optionnelle plutot que de les telecharger par script -- mais restaient bloques par la meme fonctionnalite npm. Approuves via `npm install-scripts approve <paquet>...`, ce qui ecrit un champ `allowScripts` dans `package.json`, PINNE PAR VERSION EXACTE (`"prisma@7.8.0": true`). Committer ce fichier immediatement: un deploiement qui fait `git reset --hard` avant `npm ci` ecrase toute approbation non committee. Et surtout: l approbation ne suit pas les montees de version. Mettre a jour prisma/sharp change la cle attendue, l ancienne approbation ne matche plus, et le script redevient bloque silencieusement -- a rejouer `npm install-scripts approve` a chaque montee de version de ces paquets.

### 2026-09-16 Ajouter un `import` ESM a un fichier qui garde `module.exports` casse le serveur de dev (mais pas le build de prod)
**Probleme** : apres avoir ajoute `import { ... } from '../../utils/contentPlanner.js'` en haut de `server/api/profiles/[id].get.js` et `[id].patch.js` (qui se terminaient chacun par `module.exports = defineEventHandler(...)`), `npm run build` passait sans aucune erreur (exit 0, bundle Rollup genere), mais le serveur de dev (`nuxt dev`) renvoyait une 500 sur absolument toutes les routes: `Cannot access 'renderer' before initialization`, precedee dans les logs par `[uncaughtException] module is not defined in ES module scope`.
**Cause racine** : Rollup (utilise par `npm run build`) transpile et tolere le melange `import`/`module.exports` dans un fichier, donc le build de prod ne detecte rien. Le SSR dev de Nitro/Vite, lui, charge ces fichiers comme de vrais modules ESM Node: la simple presence d un `import` en haut de fichier fait que Node traite tout le fichier en mode ESM strict, ou `module` (global CommonJS) n existe pas -- `module.exports` plus bas leve une exception non interceptee qui casse l enregistrement de TOUTES les routes du serveur, pas seulement celle du fichier fautif.
**Solution** : remplacer `module.exports = defineEventHandler(...)` par `export default defineEventHandler(...)` dans les deux fichiers, pour rester coherent avec l `import` ESM ajoute.
**Regle** : avant d ajouter un `import ... from` statique en haut d un fichier serveur existant, verifier d abord comment ce fichier exporte son handler (`grep module.exports`). S il utilise encore `module.exports`, soit le convertir en `export default` au meme moment, soit garder l import en dynamique (`await import(...)`) comme le fait deja tout le reste du fichier -- ne jamais supposer qu un `npm run build` reussi valide la compatibilite avec le serveur de dev: les deux utilisent des bundlers differents avec une tolerance differente au melange CJS/ESM.

### 2026-09-03 Repli silencieux sur localhost en production
**Probleme** : depuis plotline.sassify.fr, le bouton Google renvoyait vers `http://localhost:3000/api/auth/google/callback`, donc vers la machine de l utilisateur, avec un `ERR_CONNECTION_REFUSED`. Le message accusait a tort la configuration de la console Google.
**Cause racine** : l URI de redirection etait construite depuis `BASE_URL`, avec un repli `|| 'http://localhost:3000'`. La variable etant absente du VPS, la production a demande a Google une redirection vers localhost. Comme localhost est declare dans la console, Google a obei sans erreur.
**Solution** : faire primer l origine reelle de la requete sur `BASE_URL`. Se fier a l en-tete Host est sans danger ici, la console Google refusant toute URI non declaree: c est elle la frontiere de securite.
**Regle** : un repli sur `localhost` ne doit jamais etre silencieux dans du code qui tourne aussi en production. Soit on derive la valeur de la requete reelle, soit on echoue bruyamment. Un repli qui produit une URL valide mais fausse est pire qu une absence de valeur: il deplace l enquete au mauvais endroit.

### 2026-09-03 Deux deploiements en parallele corrompent .output
**Probleme** : le site est retombe en 500 en boucle (`ERR_MODULE_NOT_FOUND` sur `.output/server/chunks/routes/renderer.mjs` et `error-500.mjs`), sans qu aucun build local n ait echoue et sans lien avec le contenu du dernier commit (uniquement de la documentation).
**Cause racine** : deux commits pousses a quelques minutes d intervalle (un committe depuis le VPS lui-meme, un depuis le poste local) ont declenche deux runs GitHub Actions qui se sont executes EN MEME TEMPS sur la meme VPS, dans le meme dossier. Le script de deploiement fait `mv .output .output.prev` puis `npm run build` puis `rm -rf .output.prev`: sans verrou, un second run peut executer ces etapes pendant que le premier ecrit encore dans `.output`, ou supprimer la sauvegarde dont l autre aurait eu besoin en cas d echec. Le garde-fou "build avant bascule" ajoute plus tot protege contre un build qui echoue proprement, pas contre deux deploiements qui se marchent dessus.
**Solution** : ajouter `concurrency: { group: deploy-plotline, cancel-in-progress: false }` au workflow, pour que GitHub Actions mette en file les deploiements au lieu de les paralleliser. Recuperation immediate: rebuild propre (`rm -rf .output && npm ci && npx prisma generate && npm run build`) suivi d un `pm2 restart`.
**Regle** : tout workflow de deploiement qui modifie des fichiers partages sur un serveur cible doit avoir un groupe de concurrence des sa creation, meme quand les deploiements semblent rares. Deux commits pousses a la suite (l un d eux depuis le serveur cible lui-meme) suffisent a declencher la collision.

### 2026-09-03 Origine de requete derriere un proxy inverse (recidive du bug precedent)
**Probleme** : la correction du bug precedent (faire primer l origine de la requete sur `BASE_URL`) a cree une nouvelle panne en production: le bouton Google renvoyait `redirect_uri_mismatch` cote Google.
**Cause racine** : `getRequestURL(event)` appele sans options lit l adresse interne du socket derriere le reverse proxy nginx, pas le domaine public. En faisant primer l origine de la requete sur `BASE_URL`, le code a commence a envoyer a Google une URI de redirection non declaree dans la console. La premiere correction a remplace un mauvais repli par un autre, tout aussi faux en production.
**Solution** : inverser de nouveau la priorite -- `BASE_URL`, quand elle est une URL absolue, fait foi; l origine de la requete redevient un simple repli, desormais calculee avec `{ xForwardedHost: true, xForwardedProto: true }` pour lire correctement les en-tetes de proxy le jour ou elle sert vraiment. Ajout d un log de l URI de redirection envoyee, pour rendre tout futur `redirect_uri_mismatch` immediatement diagnosticable au lieu de redeviner a chaque fois. Au passage, un helper `isHttpUrl()` reference mais supprime lors d une edition precedente a ete retrouve et restaure.
**Regle** : derriere un reverse proxy, ne jamais lire l origine d une requete (`getRequestURL`, `request.headers.host`, etc.) sans transmettre `xForwardedHost`/`xForwardedProto`: par defaut, c est l adresse interne du serveur qui remonte, pas le domaine public. Et quand on corrige un repli en faisant primer une autre source, verifier que cette autre source est effectivement fiable dans l environnement de production reel -- ici, sans les en-tetes forwarded, elle ne l etait pas non plus.

### 2026-09-03 Une liste vide n est pas une liste chargee
**Probleme** : apres connexion, l assistant de creation de profil s ouvrait sur un compte possedant deja trois profils. Le probleme ne se reproduisait pas a la deuxieme connexion.
**Cause racine** : `const influencers = computed(() => influencersData.value || [])`. Tant que la requete n avait pas repondu, ou si elle echouait, la liste valait `[]`, et la condition d affichage de la modale (`length === 0`) concluait "compte vide". A la deuxieme connexion, la donnee etait deja en cache: pas de fenetre vide, donc pas de modale.
**Solution** : recuperer `pending` et `error` de `useFetch`, et n afficher la modale que lorsque la liste est reellement chargee, sans erreur, et sous forme de tableau.
**Regle** : toute decision d interface fondee sur l ABSENCE de donnees doit verifier que le chargement est termine et sans erreur, jamais seulement la longueur du tableau. Un bug de ce type se cache derriere un cache: il n apparait qu au premier chargement, ce qui le rend facile a prendre pour un hasard.

### 2026-08-10 Generation video attendue dans la requete HTTP
**Probleme** : Kling sondait son API jusqu'a 90 fois toutes les 10s (soit 15 minutes) a l'interieur de la requete HTTP. En local ca passe; derriere un proxy la requete est coupee bien avant, l'utilisateur voit une erreur et le contenu reste bloque en `PROCESSING` alors que la video aboutit correctement cote fournisseur.
**Cause racine** : Veo avait ete passe en tache de fond parce qu'il etait "lent" (~60s), mais Kling, encore plus lent, etait reste sur le chemin synchrone. Le critere retenu etait la lenteur constatee au lieu de la nature de l'operation.
**Solution** : Faire passer les trois fournisseurs (Veo, Kling, Seedance) par le meme chemin: reponse immediate `processing`, generation en tache de fond, suivi par le frontend via `/api/content/:id/status`. Ajout d'un echec explicite quand le fournisseur repond sans URL, sinon le contenu restait en `PROCESSING` indefiniment.
**Regle** : Un appel a une API de generation media ne s'attend JAMAIS dans une requete HTTP, quelle que soit sa duree observee en local. Le declencheur repond tout de suite, le resultat arrive par polling ou webhook.

### 2026-08-09 Champ ajoute au schema Prisma avant la migration
**Probleme** : Tous les profils ont perdu l'affichage de leurs contenus en production.
**Cause racine** : Un champ scalaire (`generationModel`) a ete ajoute a `schema.prisma` puis `prisma generate` lance, alors que la colonne n'existait pas encore en base. Le client genere selectionne toutes les colonnes du modele: chaque `findFirst`/`update` sans `select` explicite echouait donc en P2022, pas seulement les requetes touchant le nouveau champ.
**Solution** : Retirer le champ du schema, puis reconstruire la fonctionnalite via une relation (`ContentVersion`) — un champ de relation n'ajoute aucune colonne SQL et reste donc sans effet tant que la table n'existe pas.
**Regle** : Ne jamais ajouter un champ SCALAIRE au schema Prisma avant que la migration soit appliquee sur toutes les bases cibles. Verifier la presence des colonnes en base (lecture seule) AVANT de toucher au schema. Un champ de relation est sans risque, un champ scalaire casse tout le modele.

### 2026-08-08 Collision d'auto-import Nitro sur un symbole exporte
**Probleme** : Le serveur de dev tombait sur `The symbol ImageSafetyError has already been declared`, alors que le fichier ne declarait la classe qu'une seule fois.
**Cause racine** : Nitro auto-importe tout ce qui est exporte depuis `server/utils/`, y compris DANS le fichier qui declare le symbole: l'import injecte entre en collision avec la declaration locale.
**Solution** : Ne pas exporter les classes utilisees uniquement a l'interieur de leur propre module.
**Regle** : Dans `server/utils/`, n'exporter que ce qui est reellement consomme ailleurs. Un test isole en esbuild ne prouve rien ici: il court-circuite justement l'auto-import qui provoque la panne, donc la verification doit se faire sur le vrai serveur de dev.

### 2026-08-10 Face ref ecrite sur le disque local malgre le Blob (recidive)
**Probleme** : Une regeneration echouait avec `Face reference file not found: storage/uploads/face-refs/....jpg`, alors que le fichier existait bien sur le poste de dev.
**Cause racine** : `server/api/upload/face-ref.post.js` a DEUX branches. Celle de l upload manuel consultait `isBlobStorageEnabled()`; celle du pipeline de generation (photo normale -> fiche 3 panneaux), ajoutee plus tard, ecrivait toujours en local. La face ref restait donc sur la machine qui l avait generee, avec une base pourtant partagee. C est exactement la lecon du 2026-08-07 sur les videos, reproduite ailleurs deux jours plus tard.
**Solution** : Faire passer la branche du pipeline par le Blob quand il est actif, et rapatrier l existant avec `scripts/migrate-face-refs-to-blob.cjs` (dry-run par defaut).
**Regle** : Quand un fichier peut etre ecrit par plusieurs chemins, corriger UN chemin ne corrige pas la regle. Apres avoir repare un cas, faire un grep de tous les points d ecriture du meme type de media et verifier chacun. Une regle de stockage se verifie exhaustivement, pas au cas par cas.

### 2026-08-07 Video ecrite sur le disque local malgre le Blob configure
**Probleme** : Les videos generees etaient invisibles en production alors que le token Blob etait bien present.
**Cause racine** : Les chemins de sortie Veo et Kling ecrivaient directement dans `storage/uploads/generated/` sans consulter `isBlobStorageEnabled()`. La lecon de 2026-06-06 avait ete appliquee aux images mais pas aux videos ajoutees ensuite.
**Solution** : Faire passer toutes les sorties video par le Blob quand il est actif, avec repli local sinon. Attention a ne pas confondre avec `copyIntoGeneratedDir`, qui doit rester local car il sert a exposer un fichier source A Kling via `BASE_URL`.
**Regle** : Chaque nouveau type de media doit passer par le meme point de persistance partage. Quand une regle de stockage existe, verifier qu'elle couvre les formats ajoutes apres coup.

### 2026-08-09 Validation "exactement une personne" trop stricte
**Probleme** : Des generations echouaient sur des scenes parfaitement legitimes (une estheticienne et sa cliente, par exemple).
**Cause racine** : La validation exigeait `personCount === 1`. La regle avait deja ete corrigee sur le flux image, puis reintroduite telle quelle en recopiant le code dans le flux video.
**Solution** : Verifier `personCount >= 1 && upperBodyVisible`: on controle qu'un sujet est bien rendu, pas qu'il soit seul.
**Regle** : Une validation de contenu genere doit verifier ce qui est necessaire, pas ce qui est typique. Quand du code de validation est recopie d'un flux vers un autre, verifier qu'on ne reimporte pas une contrainte deja corrigee ailleurs.

### 2026-07-30 Campagnes et contenus relies
**Probleme** : La suppression d'une campagne pouvait casser la lecture des contenus lies, et la vue contenu/dashboard ne montrait pas clairement la provenance campagne.
**Cause racine** : La campagne n'etait pas persistee comme relation explicite sur les contenus generes, et les routes de lecture n'exposaient pas les donnees campagne.
**Solution** : Ajouter `campaignId` sur `GeneratedContent`, exposer la campagne dans les listes et details, filtrer les vues par campagne, et bloquer la suppression si des contenus sont encore en cours.
**Regle** : Quand une entite parent est supprimable, il faut d'abord definir le comportement des enfants lies: blocage pour l'actif, detachement ou fallback pour le reste.

### 2026-07-20 Face ref Gemini renvoie parfois zero part
**Probleme** : La creation d'une influenceuse pouvait echouer avec `Erreur generation face ref: Gemini returned no parts. finishReason=unknown`.
**Cause racine** : Le endpoint `server/api/generate/face-ref.post.js` transformait un candidate vide en erreur fatale sans retry ni fallback de prompt, alors que Gemini peut parfois renvoyer une reponse sans `parts` sur ce flux preview.
**Solution** : Retry une fois avec un prompt nettoye, remonter un statut metier explicite quand Gemini ne renvoie toujours pas d'image exploitable, et garder un message d'erreur plus precis pour l'UI.
**Regle** : Sur les endpoints image Gemini, tout retour `parts=[]` doit avoir un fallback cible avant de devenir un 500 generic.

### 2026-07-08 Routes auth publiques bloquees par middleware
**Probleme** : Le lien mot de passe oublie semblait ne rien faire en prod; l URL devenait `/auth/login?redirect=/auth/forgot-password`.
**Cause racine** : Le middleware auth ne listait comme publiques que `/`, `/auth/login` et `/auth/signup`, donc les pages `forgot-password`, `reset-password` et `confirm-email-change` etaient traitees comme privees.
**Solution** : Ajouter ces routes d action auth aux chemins publics et ne rediriger les utilisateurs connectes que depuis login/signup.
**Regle** : Toute page auth necessaire avant connexion ou depuis un lien email doit etre explicitement publique dans le middleware.

### 2026-07-01 Persistance personnage incoherente sur route influenceuse
**Probleme** : Sur `/influencers/:id/edit`, changer de personnage via le switcher puis rafraichir pouvait revenir a l'ancien personnage.
**Cause racine** : Le switcher modifiait l'etat actif sans toujours aligner l'URL parametree (`:id`), et la page edit utilisait un `id` capture au premier rendu (non reactif aux changements de route).
**Solution** : Quand on change de personnage sur une route scopee influenceuse (`/influencers/:id/edit|generate`), remplacer l'URL avec le nouvel `id`; rendre l'`id` de la page edit reactif (`computed`) et brancher `useFetch`/PATCH dessus.
**Regle** : Pour toute page parametree par `:id`, l'etat actif et l'URL doivent rester synchronises; si l'utilisateur change d'entite, on doit aussi mettre a jour la route et utiliser des params reactifs cote page.

### 2026-07-01 Débordement horizontal mobile causé par un grid sans colonne de base
**Probleme** : Le dashboard débordait horizontalement en mobile (bord gauche coupé, contenu décalé), malgré plusieurs corrections sur les cartes et images.
**Cause racine** : Le grid bento `grid gap-5 xl:grid-cols-[minmax(0,1.5fr)_minmax(320px,0.9fr)]` ne définissait AUCUNE colonne en mobile. Sans `grid-cols`, le grid crée une colonne implicite `auto` dimensionnée à `max-content` (1732px mesurés) au lieu d'être contrainte au conteneur (343px), poussant tout le contenu hors écran. Diagnostiqué via Playwright: `getComputedStyle(grid).gridTemplateColumns` = `1732px` alors que le grid faisait 343px.
**Solution** : Ajouter `grid-cols-1` comme classe de base (= `minmax(0,1fr)`, contraint au conteneur) tout en gardant `xl:grid-cols-[...]` pour le desktop. Appliqué au grid réel et au skeleton de chargement. Vérifié en navigateur: `scrollWidth === clientWidth`, 0 élément en débordement.
**Regle** : Tout `grid` responsive avec des colonnes définies seulement à un breakpoint (`xl:grid-cols-...`) DOIT avoir une base `grid-cols-1` (ou `minmax(0,1fr)`), sinon la colonne implicite `auto` prend la largeur max-content et déborde. Pour diagnostiquer un overflow horizontal, comparer `scrollWidth`/`clientWidth` et inspecter `gridTemplateColumns` calculé, pas seulement le CSS global.

### 2026-06-10 Healthcheck schema Prisma + nettoyage jobs bloqués
**Probleme** : `/api/health/schema` renvoyait un 500 et certains `GeneratedContent` restaient en `PROCESSING` sans fin.
**Cause racine** : Le raw query Prisma lisait `information_schema.columns.column_name` sans cast compatible, et les jobs orphelins n'etaient pas remis a plat apres un crash worker.
**Solution** : Caster `column_name` en `text` dans le healthcheck, puis marquer les `PROCESSING` anciens comme `FAILED` avec un message explicite de nettoyage manuel.
**Regle** : Pour les healthchecks Prisma sur `information_schema`, caster les colonnes non triviales en types Prisma-friendly; pour les jobs orphelins, appliquer un seuil de date avant de nettoyer l'etat.

### 2026-06-08 Gemini image preview renvoie IMAGE_OTHER sans parts
**Probleme** : La generation d'image pouvait echouer avec `Gemini returned no parts` et `finishReason=IMAGE_OTHER`, meme sans blocage safety explicite.
**Cause racine** : Le pipeline ne gerait qu'un fallback sur `IMAGE_SAFETY`; tout retour zero-part `IMAGE_OTHER` etait traite comme une erreur fatale immediate.
**Solution** : Introduire un type d'erreur dedie pour les reponses sans image, refaire une tentative sur `IMAGE_OTHER`, puis appliquer le prompt sanitize si le no-parts persiste.
**Regle** : Pour Gemini image preview, tout retour zero-part retryable doit avoir un retry cible avant de remonter une erreur fatale.

### 2026-06-08 Scraper Pinterest image sans filtre visage
**Probleme** : Le flux image Pinterest pouvait selectionner une image source sans visage visible, ce qui degradait la generation en aval.
**Cause racine** : `scrapePinterestImage` validait seulement le telechargement et la taille du buffer, sans appeler les verifications Gemini deja presentes dans le projet.
**Solution** : Brancher `detectPersonInImage` puis `detectFaceVisible` directement dans le scraper avant de conserver une image Pinterest.
**Regle** : Toute image source Pinterest doit passer une validation explicite personne + visage visible avant d'entrer dans le pipeline.

### 2026-06-08 Blocage Gemini IMAGE_SAFETY sur generation image
**Probleme** : La generation Pinterest feed echouait avec `finishReason=IMAGE_SAFETY` et remontait un 500 generique, ce qui ralentissait le diagnostic.
**Cause racine** : Le pipeline traitait `Gemini returned no parts` comme erreur technique sans fallback de sanitisation ni statut metier explicite.
**Solution** : Ajouter une detection `IMAGE_SAFETY`, appliquer une sanitisation de prompt puis retenter automatiquement, et renvoyer `422` avec message explicite si le blocage persiste.
**Regle** : Tout refus safety modele doit avoir un fallback controle + un statut metier explicite (pas un 500 generique).

### 2026-06-08 Cohérence cheveux issue de la face ref
**Probleme** : La coupe de cheveux derivait parfois de l'image de reference et sortait plus longue que la reference visuelle.
**Cause racine** : La face ref alimentait Gemini, mais la longueur/coupe des cheveux n'etait pas isolee comme attribut d'identite persistant.
**Solution** : Extraire automatiquement un hair prompt depuis la face ref avec Gemini vision, le stocker avec un verrou editable, puis l'injecter dans le prompt de generation.
**Regle** : Quand un attribut visuel doit rester coherent entre generations, il faut le deriver depuis la reference visuelle puis le persister comme contrainte explicite avec un mode lock/unlock.

### 2026-06-09 Prompt auto corps/cheveux trop faible
**Probleme** : Les generations pouvaient ignorer les cheveux courts verrouilles ou lisser le corps fallback, alors que les prompts auto existaient deja.
**Cause racine** : Les champs auto/fallback etaient stockes dans le JSON, mais seuls les prompts manuels alimentaient le chemin prioritaire `custom_instruction`; en plus le body ref auto dependait de Gemini et pouvait retomber sur vide.
**Solution** : Faire monter la consigne finale auto/fallback au meme niveau prioritaire que le manuel, ajouter des contraintes negatives sur les cheveux courts, et replier le body sur les mensurations Madison quand aucune inference fiable n'est disponible.
**Regle** : Un prompt auto ou fallback critique doit alimenter le meme champ prioritaire que le prompt manuel; ne jamais laisser une contrainte identitaire sur un chemin secondaire ou optionnel.

### 2026-06-09 Suppression UI incomplète d'une fonctionnalité legacy
**Probleme** : Le body ref avait disparu de l'ecran d'edition, mais le backend continuait de le transporter dans les API, le worker et le schema.
**Cause racine** : La suppression a d'abord ete faite au niveau UI seulement, sans purge systematique des dependances serveur et des champs de persistence associes.
**Solution** : Supprimer les routes et utilitaires `bodyRef`, retirer le champ des lectures metier, nettoyer le schema Prisma, et preparer la migration SQL de drop.
**Regle** : Quand une fonctionnalite legacy est retiree de l'UI, faire immediatement un grep bout-en-bout pour purger aussi les routes, workers, caches et schema relies.

### 2026-06-08 Vue contenus en mode validated-only
**Probleme** : La page liste affichait des statuts de brouillon / erreur / traitement, alors que le comportement attendu etait de ne montrer que les contenus valides, comme avant.
**Cause racine** : La vue avait ete elargie trop loin en reactualisant les statuts visibles, au lieu de corriger uniquement le statut de sortie de la generation reussie.
**Solution** : Revenir a une liste `VALIDATED` + `PUBLISHED` et faire sortir les generations reussies en `VALIDATED`.
**Regle** : Quand une vue de liste doit rester propre, ne pas exposer les statuts techniques dans l'UI; aligner le statut de sortie sur le filtre visible au lieu d'ouvrir la liste.

### 2026-06-01 Prisma migrate dev bloque par acces reseau
**Probleme** : `npx prisma migrate dev` a echoue avec P1001 sur la base Neon configuree.
**Cause racine** : Le terminal de VS Code ne pouvait pas joindre l'hote Postgres direct expose dans l'environnement.
**Solution** : Valider le schema localement avec `npx prisma validate` et preparer le SQL de migration hors connexion en attendant un environnement avec acces DB.
**Regle** : Avant de depender de Prisma Migrate, verifier que le terminal peut atteindre le host configure par `DIRECT_URL` ou `DATABASE_URL`.

### 2026-06-01 Routes Influencer et upload
**Probleme** : Les routes CRUD et upload doivent exposer les donnees utiles sans reveiller les secrets en base.
**Cause racine** : Les selects Prisma peuvent laisser fuiter des champs sensibles si on reutilise le modele complet par habitude.
**Solution** : Exclure explicitement `instagramAccessToken` des lectures et traiter l'upload multipart avec validation du fichier et de l'`influencerId`.
**Regle** : Pour les endpoints de lecture, toujours construire un `select` minimal centré sur le contrat API.

### 2026-06-02 Recentrage produit visuel
**Probleme** : Des ecrans utilisaient encore le vocabulaire et les flux `personas` au lieu de l'experience `influencers` orientee image.
**Cause racine** : Le contexte fonctionnel initial etait trop proche d'un outil editorial texte.
**Solution** : Migrer les routes UI vers `influencers`, redefinir le wizard creation autour de l'identite visuelle et aligner la generation sur des controles scene-based.
**Regle** : Toute decision produit/UI doit prioriser la coherence visuelle des influenceuses IA (reference image + generation image) avant les usages editoriaux texte.

### 2026-06-06 Media multi-postes et stockage local
**Probleme** : Les face refs et images generees n'etaient pas visibles depuis un autre PC, avec des 404 sur l'API media et des echecs de generation.
**Cause racine** : Les fichiers media etaient stockes localement (public/storage) alors que la base etait partagee entre postes.
**Solution** : Ajouter un stockage partage Vercel Blob pour les nouveaux uploads/generations, conserver un fallback local, et gerer explicitement les medias absents dans l'UI.
**Regle** : Dans un workflow multi-machines, ne jamais compter sur un stockage disque local comme source principale; utiliser un object storage partage et stocker des URLs absolues en base.

### 2026-06-06 Compatibilite API pendant migration schema
**Probleme** : La liste des influenceuses ne s'affichait plus sans erreur visible en UI.
**Cause racine** : Les endpoints Prisma selectionnaient des colonnes nouvellement ajoutees (`bodyPrompt`/`identityProfile`) alors que la migration n'etait pas encore appliquee dans certains environnements.
**Solution** : Ajouter un fallback de requete compatible schema legacy sur erreur de colonne manquante (P2022), avec normalisation des champs optionnels.
**Regle** : Quand on introduit de nouvelles colonnes, rendre les lectures API backward-compatible jusqu'a ce que toutes les DB cibles soient migrees.

### 2026-06-07 Workflow story fragile sur dependances externes
**Probleme** : La generation story pouvait remonter un 500 generic quand l'extraction video Pinterest ou la caption Claude echouait.
**Cause racine** : Le nouveau flux dependait de plusieurs conditions externes en chaine, et un echec optionnel faisait tomber toute la generation.
**Solution** : Prioriser les vraies pistes video dans le scraper, extraire le MP4 depuis le DOM avant le JSON, et garder une caption de secours si Anthropic n'est pas disponible.
**Regle** : Pour un workflow media, ne pas rendre un sous-service optionnel bloquant si une version de secours permet de terminer la generation.

### 2026-06-07 Liste visuels image-only
**Probleme** : Les cartes contenus n'affichaient que les images, donc les stories/reels video etaient illisibles dans la grille.
**Cause racine** : Le composant UI utilisait uniquement un rendu `<img>` sur `imageUrl` sans branche media video.
**Solution** : Ajouter un rendu video lisible dans la grille et dans le modal, avec detection du format/extension.
**Regle** : Toute liste de medias doit renderer explicitement les formats video et image, et pas seulement supposer une image JPEG/PNG.

### 2026-06-07 Reel Pinterest sans visage exploitable
**Probleme** : Le workflow Reel pouvait produire une video finale sans visage utile dans la source, avec un resultat degradé.
**Cause racine** : La branche Reel ne re-scrapait pas apres une video invalide et la validation ne forçait pas explicitement un visage clairement visible.
**Solution** : Ajouter une validation visage stricte (personne + visage visible + upper body) et un retry de scraping jusqu'a 3 tentatives avant fallback Story.
**Regle** : Pour un Reel Motion Control, ne jamais accepter une source sans visage clairement visible; re-scraper avant tout fallback.

### 2026-06-07 Worker Nitro demarre trop tot
**Probleme** : La page `/influencers` pouvait casser avec `worker exited with code 0` alors que l'API de listing etait valide.
**Cause racine** : Le plugin Nitro demarrait le worker BullMQ meme quand `USE_QUEUE=false`, exposant le process local a un comportement non necessaire au rendu UI.
**Solution** : Gate explicite du lancement du worker sur `USE_QUEUE` actif uniquement.
**Regle** : Ne jamais demarrer un worker de queue par defaut dans le runtime UI; le rendre opt-in pour eviter de casser les routes SSR.

### 2026-06-08 Fichiers intermédiaires non nettoyés et variable undefined
**Probleme** : Les fichiers `reel_character_*.jpg`, `*_h264.mp4`, `*_trimmed.mp4`, `video_kling_*.mp4` s'accumulaient dans `storage/uploads/generated/`. La vidéo Kling était générée mais n'apparaissait pas dans la liste des contenus.
**Cause racine** : (1) `proportionsOk` non déclarée dans le `return` de `runReelWorkflow` → `ReferenceError` lancée après `persistContentRecord` → `markFailed` appelé → contenu en FAILED. (2) `madisonImagePath` et `reelVideoPath` déclarés en `const` dans le try, non accessibles dans le `finally`. (3) `klingGenerator.js` ne nettoyait pas ses propres intermédiaires.
**Solution** : Hoister `madisonImagePath` et `reelVideoPath` avant le try, les ajouter au `finally`, supprimer `proportionsOk` du return. Wrapper `generateVideoMotionControl` avec try/finally pour supprimer les intermédiaires h264/trimmed/resized.
**Regle** : Tout fichier temporaire créé dans un flux async doit être déclaré AVANT le try block et supprimé dans le finally. Ne jamais référencer une variable non déclarée dans un return sans la définir explicitement.

### 2026-06-08 /dev/null hardcodé bloque la détection de cuts sur Windows
**Probleme** : La détection de cuts avec ffmpeg utilisait `.output('/dev/null')`, chemin UNIX inexistant sur Windows. ffmpeg échouait silencieusement, `detectSceneCuts` retournait `[]`, donc toutes les vidéos passaient la validation (aucun cut détecté).
**Cause racine** : Path hardcodé `/dev/null` incompatible avec Windows.
**Solution** : Remplacer par `process.platform === 'win32' ? 'nul' : '/dev/null'`.
**Regle** : Tout chemin null device doit être résolu dynamiquement selon `process.platform`. Ne jamais hardcoder `/dev/null` dans du code Node.js cross-platform.

**Probleme** : La generation Reel remontait un 500 generic avec `read ECONNRESET` pendant les appels Kling ou tmpfiles.
**Cause racine** : Les fetchs externes du pipeline video etaient executes sans reprise sur erreur transitoire ni timeout explicite.
**Solution** : Ajouter un wrapper de fetch avec timeout et retries sur les erreurs reseau transientes pour submit/poll/download Kling et l'upload tmpfiles.
**Regle** : Tout appel media externe critique doit gerer `ECONNRESET`/timeouts comme des pannes transitoires et non comme des erreurs fatales immediates.

### 2026-08-14 Middleware nomme reference alors qu il n existe pas
**Probleme** : La page `onboarding/influencer-creator.vue` declarait `definePageMeta({ middleware: ['auth'] })`. Nuxt levait `Unknown route middleware: 'auth'`.
**Cause racine** : Le seul middleware du projet est `auth.global.ts`, un middleware GLOBAL. Un middleware global s'applique automatiquement a toutes les routes et ne peut pas etre reference par son nom dans `definePageMeta`. Le nom `'auth'` ne correspondait donc a rien.
**Solution** : Retirer la declaration `middleware: ['auth']` de la page. La protection etait deja assuree par le middleware global, qui redirige tout visiteur non authentifie vers la connexion sur toutes les routes sans exception.
**Regle** : Sur ce projet, ne jamais referencer un middleware par son nom dans `definePageMeta`: le seul middleware existant est global et s'applique deja partout. Si un jour un middleware nomme (non global) est ajoute, verifier son nom exact dans `server/middleware` ou `app/middleware` avant de le referencer -- ce genre d'erreur ne se revele que quand la route concernee est reellement visitee (voir aussi : le parcours d'inscription neuve est rarement emprunte pendant le developpement courant, cf. `docs/recette-connexion-google.md` section 7).

### 2026-09-05 robots.txt ouvert a tout: Google indexe des pages qui exigent une connexion
**Probleme** : `robots.txt` valait `Disallow:` (vide, tout autorise). Google a indexe des URLs internes (dashboard, studio, etc.) qui, visitees sans session, ne montrent que l ecran de connexion -- repere via un lien vers `/_nuxt` (dossier d assets techniques, jamais une page) indexe puis redirigeant vers `/auth/login` dans les resultats de recherche.
**Cause racine** : aucune regle n excluait les routes protegees par le middleware d authentification global (`auth.global.ts`) de l exploration. Une route qui n existe pour l utilisateur qu apres connexion reste, du point de vue d un crawler, une simple URL HTTP visitable.
**Solution** : `robots.txt` interdit desormais l exploration de toutes les routes derriere l authentification (dashboard, studio, contenu, profils, plans, onboarding, reglages...) et des chemins techniques (`/_nuxt/`, `/api/`), ne laissant que l accueil, la connexion et l inscription. `robots.txt` bloque l exploration future, pas la desindexation de ce qui est deja indexe: le retrait des URLs deja presentes se fait via l outil de suppression de Google Search Console, ou attend le prochain passage naturel du crawler.
**Regle** : Toute route ajoutee derriere le middleware d authentification global doit etre reflechie du point de vue de `robots.txt` des sa creation, pas seulement de la protection applicative -- l authentification empeche un visiteur d en voir le contenu, jamais un moteur de recherche de l indexer.

### 2026-09-06 Changer la signature d une fonction partagee sans verifier les branches mises de cote
**Probleme** : `getBodyBlock(silhouette, topGarment)` est devenue `getBodyBlock(silhouette, gender, topGarment)` sur la branche du genre du persona. `server/utils/personaDescription.js`, ecrit avant ce changement sur une autre branche (`feature/studio-widgets`, mise de cote par `git stash` pendant ce travail), appelait encore l ancienne forme -- passer le genre en 2e argument y aurait silencieusement pollue le texte de generation avec la valeur du genre a la place du nom du vetement.
**Cause racine** : un grep ou une recherche d appelants sur le seul repertoire de travail courant ne voit pas le code qui existe uniquement dans un stash ou sur une autre branche non fusionnee. Le probleme etait deja identifie et note au moment du changement de signature, mais seulement corrige au moment de reprendre l autre branche.
**Solution** : avant de fusionner main dans la branche mise de cote (et avant de reprendre le stash), verifier explicitement chaque appelant connu de la fonction dont la signature a change, meme ceux qui n existent que dans du travail non commite ailleurs.
**Regle** : changer la signature d une fonction partagee (`server/utils/*`) exige de verifier tous ses appelants sur TOUTES les branches et stashes en cours, pas seulement le repertoire de travail courant. Noter explicitement le point de suivi (ici: dans le plan de la fonctionnalite et les notes de session) et le traiter des la reprise de l autre branche, avant tout autre changement.

### 2026-09-07 Omni Flash ne s appelle pas comme les autres modeles Gemini
**Probleme** : appeler `gemini-omni-1.1-flash` avec les methodes habituelles du SDK (`ai.models.generateContent`, ou `ai.models.generateVideos` comme pour Veo) echoue -- le modele n existe pas sur ces endpoints, meme avec une cle API valide et le modele bien active sur le projet Google Cloud.
**Cause racine** : Omni Flash ne vit pas sur l API `models` classique. Il n est accessible que via l Interactions API, une surface distincte du SDK `@google/genai` (`ai.interactions.create(...)`, `ai.interactions.get(...)`), avec son propre format de requete (`input` accepte du texte et/ou des `ImageContent`/`VideoContent`, `response_format: { type: 'video', aspect_ratio }`, `previous_interaction_id` pour chainer plusieurs tours). Rien dans le nom du modele ne l indique -- l erreur ressemble a un probleme d activation ou de nom de modele mal orthographie, pas a une histoire de mauvais endpoint.
**Solution** : `server/utils/videoGeneration.js` (`requestOmniFlashSingleTurn`/`requestOmniFlashTwoTurn`) appelle exclusivement `ai.interactions.create`/`ai.interactions.get`, jamais `ai.models.*`, pour ce modele.
**Regle** : Avant de retoucher l integration Omni Flash, verifier que l appel passe bien par `ai.interactions.*`. Si quelqu un (humain ou agent) reintroduit un appel via `ai.models.generateContent`/`generateVideos` pour ce modele en pensant unifier le code avec Veo/Gemini image, ca echouera silencieusement en 404/"model not found" -- ce n est pas un signal d indisponibilite du modele, juste le mauvais point d entree du SDK.

### 2026-09-07 Endpoint service-a-service qui pointe vers une route protegee par session
**Probleme** : `POST /api/external/video-jobs` (nouveau point d entree sans session, authentifie par cle partagee, pour que home.sassify.fr pousse des jobs video) documentait `GET /api/content/:id/status` comme moyen de suivre l avancement. Au premier test reel, cet appel renvoyait `401 Authentification requise`.
**Cause racine** : `/api/content/:id/status` appelle `requireAuthUser` et scope sa requete par `userId` -- il est concu pour l interface du produit, ou un utilisateur connecte consulte ses propres contenus. Un appelant service-a-service n a pas de session ni de `userId`: cette route lui est structurellement inaccessible, quel que soit ce qu on lui envoie.
**Solution** : Ajout de `GET /api/external/video-jobs/:id/status`, jumeau de la route existante mais authentifie par la meme cle partagee que la creation du job, sans scoping utilisateur.
**Regle** : Quand un nouveau point d entree externe (sans session) doit s appuyer sur un flux existant pense pour l UI (polling de statut, webhook, etc.), ne jamais supposer que la route existante est reutilisable telle quelle -- verifier explicitement son mecanisme d authentification avant d ecrire la documentation ou le code appelant, et prevoir un jumeau si elle est session-scoped.

### 2026-09-08/09 Image de depart transmise sans jamais brancher le lip-sync
**Probleme** : premiere version d Omni Flash avec identite verrouillee -- image de depart + texte demandant de parler dans le meme appel -- produisait bien le bon visage mais une voix off, la bouche du personnage ne bougeant jamais.
**Cause racine** : Omni Flash ne synchronise les levres que via son mecanisme documente "multi-turn voice extension" (`previous_interaction_id`, qui etend une interaction VIDEO precedente), jamais quand une image est simplement jointe au meme tour qu une demande de parole. Rien dans la doc ne le dit explicitement en ces termes -- il a fallu confirmer par un test reel apres avoir lu la doc officielle en detail.
**Solution** : flux a deux tours (`requestOmniFlashTwoTurn`) -- tour 1 genere une scene silencieuse a partir de l image de depart, tour 2 chaine dessus via `previous_interaction_id` en demandant la parole. Fonctionne pour l identite et le lip-sync, mais introduit ses propres defauts (derive d identite entre tours, artefacts de raccord en debut/fin de clip) non resolus par ajustement de prompt.
**Regle** : Avant de conclure qu un modele "ne sait pas faire" quelque chose, verifier s il existe un mecanisme multi-tours/chaine distinct d un appel unique -- la doc peut decrire une capacite sans jamais preciser qu elle ne s applique qu a une forme d appel precise. Et un mecanisme qui resout un defaut peut en introduire d autres: valider chaque nouvelle approche par un test reel complet, pas seulement sur le defaut qu elle visait a corriger.

### 2026-09-09 Message dynamique corrige sur une branche, oubliee sur l autre
**Probleme** : l encart explicatif sous la case "Verrouiller l identite" du widget Video Scenario annoncait des consequences propres a Omni Flash (cout double, risque de derive) quel que soit le modele video reellement choisi dans le select juste au-dessus. Corrige une premiere fois pour la branche "case cochee" (message different selon `widgetVideoModel === 'omniflash'`) -- puis le meme defaut a ete signale une seconde fois par l utilisateur, cette fois sur la branche "case decochee", qui mentionnait encore "sur Omni Flash" en dur quel que soit le modele choisi.
**Cause racine** : un texte conditionnel avec plusieurs etats (ici : coche/decoche x modele choisi) a ete corrige etat par etat au fil des retours, au lieu d etre repense comme une matrice complete des qu un premier cas a revele le probleme. Corriger UNE branche d un `v-if`/`v-else` sans revenir sur les branches voisines laisse le meme bug ailleurs dans le meme bloc.

### 2026-09-10 Des fichiers tout juste ecrits semblaient avoir disparu -- en fait stashes par une session en parallele
**Probleme** : en plein milieu de l implementation de l assistant Claude autour du prompt, `npm test` a echoue avec `ERR_MODULE_NOT_FOUND` sur un fichier venant d etre cree avec succes (`server/utils/promptAssistGenerator.js`). Verification : le fichier, et 7 autres nouvellement crees, n existaient plus du tout sur le disque -- aucune trace, meme `git fsck` sur les blobs unreachable ne les retrouvait au premier abord.
**Cause racine** : l utilisateur (ou une session Claude Code en parallele) travaille dans CE MEME dossier de travail, pas un clone separe. Pendant l implementation, cet autre acteur a change de branche plusieurs fois dans ce dossier partage (`main` -> une branche vide deja nommee pour cette meme feature -> une branche de bugfix sans rapport), ce qui a emporte les fichiers non commites de la session en cours. Avant de changer de branche, cet acteur a correctement mis ce travail de cote via `git stash --include-untracked`, avec un message explicite nommant la branche cible -- un geste prudent, pas une perte de donnees, mais invisible depuis les seuls outils d edition de fichiers (Write/Edit ne savent pas qu un `git checkout` externe a eu lieu).
**Solution** : ne jamais supposer une perte de donnees sans verifier `git stash list`, `git reflog` et `git fsck --unreachable --dangling` d abord. `git stash show -p --stat` seul n affiche PAS les fichiers untracked meme stashes avec `-u` -- il faut `--include-untracked` sur la commande `show`, ou lire l arbre du 3e parent (`git ls-tree -r stash@{0}^3`), pour confirmer qu ils y sont vraiment avant de conclure a une perte. Une fois confirme, demander a l utilisateur avant de rebasculer de branche/pop le stash (le dossier etant partage, une bascule de branche affecte aussi ce que l autre acteur voit et tout serveur de dev qu il aurait en cours).
**Regle** : dans ce projet, le dossier de travail est potentiellement partage avec l utilisateur ou une autre session en parallele -- un `git status`/`git log`/`git reflog` peut changer sous les pieds d une session sans qu elle ait rien fait elle-meme. Si des fichiers venant d etre ecrits semblent absents, chercher un stash ou un changement de branche avant de re-ecrire quoi que ce soit ou d alarmer l utilisateur d une perte reelle.
**Regle** : Quand un texte affiche conditionnellement depend de PLUSIEURS variables d etat (ici : case a cocher + modele selectionne), lister explicitement toutes les combinaisons avant d ecrire le template, plutot que de corriger la premiere combinaison signalee et supposer que les autres sont deja correctes. Un `v-else` generique qui "marchait avant" peut rester faux pour des sous-cas qu il ne couvrait jamais correctement.

### 2026-09-13/14 Bruit de fond 24h/24 qui epuise un quota gratuit independamment du trafic reel
**Probleme** : le quota mensuel gratuit de Neon (CU-hours) et d Upstash Redis (commandes) s epuisaient bien avant la fin du mois, alors que le volume reel de generations et de publications restait tres faible.
**Cause racine** : deux boucles tournaient en continu, 24h/24, a des intervalles par defaut non repenses pour un usage a faible trafic. Le tick du scheduler de publication (`server/plugins/scheduler.ts`) interrogeait Neon toutes les 60s des que `SCHEDULER_ENABLED=true` -- plus frequent que le delai de mise en veille de la base, qui ne s endormait donc jamais et facturait du compute en continu. Le worker BullMQ (`server/utils/generationWorker.js`) gardait les intervalles par defaut de la lib (`drainDelay`/`stalledInterval` a 30s), interrogeant Upstash en boucle meme sans aucun job en file.
**Solution** : les deux intervalles sont passes a des valeurs bien plus larges (10 minutes pour le scheduler, 5 minutes pour le worker) -- un job reel reste pris en charge immediatement (la lecture bloquante de la file se reveille des qu un job y est ajoute), seules les relances "a vide" sont espacees.
**Regle** : reprendre l intervalle par defaut d une librairie (cron, queue, polling) sans se demander a quelle frequence ca interroge un service externe facture/quota a l usage est un piege classique sur un compte a faible trafic mais free-tier serre : le cout ne vient pas du volume de travail reel mais du bruit de fond de la boucle elle-meme. Verifier explicitement la frequence de tout polling/tick avant de l activer en continu (`SCHEDULER_ENABLED`, worker toujours actif, etc.).

### 2026-09-16 `localhost` renvoie 426 Upgrade Required sur cette machine de dev, `127.0.0.1` fonctionne
**Probleme** : en testant Plotline en navigateur (Browser pane) contre un `npm run dev` local frais, `http://localhost:<port>/` renvoyait systematiquement `426 Upgrade Required` (corps de 16 octets, aucune trace cote logs Nitro) -- confirme hors du panneau navigateur via `curl` direct, donc pas un artefact de proxy de l outil.
**Cause racine** : non elucidee avec certitude, mais `http://127.0.0.1:<port>/` sur le MEME process repond normalement (200, contenu Nuxt correct) -- la difference se joue donc entre `localhost` et `127.0.0.1`, probablement une resolution `localhost` vers IPv6 (`::1`) qui ne tape pas le meme bind que le serveur (ecoute en IPv4 uniquement).
**Solution** : utiliser `http://127.0.0.1:<port>` plutot que `http://localhost:<port>` pour toute verification navigateur en local sur cette machine.
**Regle** : si un serveur de dev local repond correctement au premier `curl`/logs (pas d erreur serveur) mais que le navigateur affiche une erreur bizarre comme "426 Upgrade Required" ou un refus de connexion incoherent avec les logs, tester `127.0.0.1` a la place de `localhost` avant de chercher une cause applicative -- ca peut n etre qu une resolution DNS locale qui ne tape pas le bind du serveur.

### 2026-09-23 Une regle `.gitignore` sur un dossier (`/tmp`) rend toute exception plus bas inoperante
**Probleme** : `!/tmp/exclusive-content/` et `!/tmp/exclusive-content/**` ajoutes juste apres `/tmp` dans `.gitignore` n avaient aucun effet -- `git check-ignore -v` continuait de rapporter le fichier comme ignore par la regle `/tmp` elle-meme, jamais par les exceptions.
**Cause racine** : quand un PATTERN DE REPERTOIRE (`/tmp`, sans wildcard) matche, Git exclut le repertoire entier et ne descend plus jamais dedans pour evaluer d autres regles -- documente dans `git help gitignore` ("It is not possible to re-include a file if a parent directory of that file is excluded"). Les exceptions `!...` plus bas etaient donc syntaxiquement correctes mais jamais evaluees.
**Solution** : remplacer `/tmp` par `/tmp/*` (matche le CONTENU du dossier, pas le dossier lui-meme) -- Git continue de descendre dans `/tmp`, et les exceptions `!/tmp/exclusive-content/` + `!/tmp/exclusive-content/**` s appliquent alors normalement.
**Regle** : pour exempter un sous-chemin d un dossier par ailleurs ignore, ne jamais ignorer le dossier avec un pattern nu (`/dossier`) si une exception y sera ajoutee plus tard -- utiliser `/dossier/*` des le depart. Verifier toute exception gitignore avec `git check-ignore -v <chemin>` (le pattern qui matche en dernier est affiche) avant de supposer qu elle marche.

### 2026-09-24 Un parametre expose et protege cote API n est pas un parametre utilisable si aucun ecran ne l envoie
**Probleme** : la premiere version de la bibliotheque de patterns de prompts (`server/data/promptPatterns.js`) exposait `patterns` dans `GET /api/widgets` et acceptait `patternId` sur `POST /api/widgets/resolve` et `POST /api/widgets/fields-assist`, avec verification serveur correcte (compte, widget). Mais `app/composables/useWidgets.js` ignorait `response.patterns`, et ni `resolveWidget()` ni `assistWidgetFields()` n envoyaient `patternId`. Resultat : les patterns "palier A" (les seuls a avoir un vrai interet manuel) etaient correctement proteges mais totalement inaccessibles depuis le Studio -- personne n aurait jamais pu les choisir, sans qu aucune erreur ne se produise nulle part (le flux par defaut continuait de marcher normalement).
**Cause racine** : le travail serveur (donnees, selection, garde-fous) a ete construit et teste de bout en bout (75 -> 81 tests), mais aucun test ni verification manuelle ne portait sur le CHEMIN COMPLET utilisateur -- "l API le permet" a ete pris pour "la fonctionnalite marche" sans verifier que l UI appelante avait ete mise a jour en consequence.
**Solution** : `useWidgets()` expose desormais `patterns` (charges depuis la reponse de `/api/widgets`), un select "Recette (optionnel)" filtre par widget est ajoute dans `studio/index.vue`, et `patternId` est transmis aux deux endpoints. Changer de widget ou de pattern reinitialise les champs deja remplis (une recette differente peut avoir des consignes differentes pour les memes cles).
**Regle** : quand une fonctionnalite ajoute un parametre optionnel a des endpoints existants (ici `patternId`), verifier explicitement TOUS les appelants front de ces endpoints (`grep` des composables/pages qui les invoquent) et confirmer qu au moins un chemin UI reel envoie ce parametre -- sinon la fonctionnalite est invisible en pratique, peu importe la qualite du code serveur. Les tests unitaires du selecteur serveur ne remplacent pas cette verification: ils prouvent que la logique est correcte SI on l appelle, pas qu elle est appelee.

## 2026-10-05 -- Un repli "pratique" qui copie le script dans la scene, et un reglage pose sans mesure
**Probleme** : les videos de blog (Omni Flash) sautaient ou melangeaient des phrases. Pour les piliers sans decor (ex. "chiffres", absent de `decors.json`), `video-jobs.post.js` utilisait `scenePrompt: decorPrompt || prompt` ; or `prompt` valait alors le script entier, qui se retrouvait dans la description de scene ET dans les repliques : le modele voyait les quatre phrases d emblee et en reprenait hors de leur segment.
**Cause racine** : un repli ecrit pour "ne pas laisser le champ vide" sans se demander ce qu il contient reellement dans ce cas. Aucune erreur, aucun log : seulement une parole etrange, attribuee pendant des jours a la longueur des phrases. Meme session, deuxieme erreur : j ai fixe des phrases de 18-20 mots "pour tenir dans 10 s" sans mesurer le debit de parole -- le test reel a montre que c est trop court (silence ou bégaiement pour combler le creneau).
**Solution** : scene neutre par defaut (`DEFAULT_SCENE_PROMPT`), jamais le script ; controle de la parole apres generation (transcription Gemini de la fenetre du segment, comparaison au texte, regeneration plafonnee) plutot que des consignes de prompt seules.
**Regle** : (1) pour tout repli `a || b`, ecrire ce que vaut `b` dans CHAQUE cas ou `a` est vide, surtout quand `b` est un contenu utilisateur envoye a un modele. (2) Quand un modele "joue" un texte (video, voix), mesurer le resultat reel (transcription, duree, silences) avant de fixer une longueur ou une consigne : une valeur deduite d un calcul de tete n est pas une valeur mesuree.

## 2026-10-06 -- Un correctif branche sur un seul chemin, annonce comme general
**Probleme** : j ai ajoute le raccourcissement des silences d Omni Flash et dit a l utilisateur qu il "s applique a la video finale". Il n etait branche que dans `requestOmniFlashMultiSegment` (videos de blog). Un clip de 10 s du trailer (segment unique) a garde ~5 s de silence sur 10 s, et l utilisateur a du me le signaler apres l avoir genere.
**Cause racine** : `videoGeneration.js` a trois chemins de sortie Omni Flash (segment unique, deux tours, multi-segments) ; je n ai verifie que celui que je testais et j ai decrit le resultat comme global. Le controle de parole avait deja la meme limite et je l avais signalee -- pas celle des silences.
**Solution** : compaction appliquee aux trois chemins, uniquement quand il y a de la parole ; garde-fou `shouldCompact` contre la coupe d une video muette.
**Regle** : quand une fonction a plusieurs chemins d entree/sortie (ici trois), lister explicitement lesquels sont couverts AVANT d annoncer le correctif, et dire "ne couvre pas X" plutot que laisser croire a une couverture totale. Un `grep` des appelants de la fonction commune suffit.

## 2026-10-06 -- Tester une page protegee en local quand la connexion Google est impossible, et accents dans `statusMessage`
**Probleme** : pour verifier la page `/library`, l utilisateur ne pouvait pas se connecter sur le serveur de dev : le retour OAuth Google va vers `http://localhost:3000/...`, qui repond `426 Upgrade Required` sur cette machine (voir `CLAUDE.md`, Blocages) ; sur `127.0.0.1` il n y a pas de session et Google ne redirige pas la-bas. Deux allers-retours perdus avant de le comprendre. Par ailleurs `statusMessage` envoye avec des accents apparait SANS eux dans la ligne de statut HTTP (`existe dj`), mais intact dans le corps JSON.
**Cause racine** : (1) le flux de connexion de dev repose sur Google, donc sur `localhost`. (2) La ligne de statut HTTP n accepte pas les caracteres hors Latin-1 propres ; le corps, lui, est de l UTF-8.
**Solution** : (1) compte de test jetable via `POST /api/auth/signup` appele depuis la page ouverte sur `127.0.0.1` (adresse en `.test`, mot de passe aleatoire jamais affiche), `accountType` pose par script, puis compte supprime en fin de test (suppression en cascade de ses donnees). (2) L interface lit `err.data.statusMessage` (corps) avant `err.statusMessage`.
**Regle** : (1) ne jamais demander a l utilisateur de se connecter en local : creer un compte de test jetable (jamais avec un email reel, sinon `signup` pose un mot de passe sur un compte Google existant) et le supprimer ensuite. (2) Pour afficher un message d erreur serveur avec accents, lire le corps JSON (`err.data`), pas la ligne de statut.

## 2026-10-09 -- Nommer un element a "garder" dans un prompt d image l ajoute ; et un client Prisma partage entre worktrees
**Probleme** : (1) premier essai reel du pack d avatars (3 images) : la fiche de reference de Usagi n a pas de lunettes, l avatar genere en porte. Mon prompt de base disait "keep the recognizable features (hair, face shape, skin tone, glasses, piercings, ...)". (2) en dev, la generation faceless ne gardait plus aucune version (renderSpec inconnu) : le client Prisma de `node_modules` avait ete regenere depuis la branche personality.
**Cause racine** : (1) un modele d image traite un mot d une liste "a conserver" comme un element a dessiner, meme absent de la reference. (2) les worktrees partagent `node_modules` par jonction, donc le client Prisma genere : le dernier `prisma generate` gagne, quelle que soit la branche.
**Solution** : (1) le prompt ne cite plus que ce qui est VISIBLE sur la reference et interdit explicitement tout ajout (lunettes, chapeau, accessoires) ; l etincelle de l entree "content" retiree (elle donnait un contour pointille). (2) client regenere depuis une copie TEMPORAIRE du schema (placee dans prisma/, supprimee ensuite) qui contient les champs des deux branches ; `personality` jamais commite ici.
**Regle** : (1) dans un prompt d image, ne jamais enumerer des accessoires "a garder" : decrire ce qu il faut conserver de facon generale et interdire les ajouts, puis regarder le resultat contre la reference avant de generaliser. (2) avant de tester sur une branche qui ajoute des champs Prisma, verifier avec `Prisma.dmmf` que le client contient tous les champs utilises ; ne jamais regenerer sans prevenir si un autre worktree depend du meme client.

## 2026-10-10 : modifier un fichier serveur pendant un job de fond en `nuxt dev`
Recharger un fichier de `server/` pendant qu un job de fond (video faceless, etc.) tourne relance Nitro et TUE le job : le contenu reste bloque en PROCESSING. Ne rien editer cote serveur pendant un essai de generation en dev ; si ca arrive, supprimer le contenu bloque et relancer.

## 2026-10-10 : limite d envoi nginx
Le corps de requete vu par nginx inclut les en-tetes du formulaire multipart : une limite applicative egale a `client_max_body_size` laisse passer des fichiers refuses en 413 sans message. Garder la limite cote page legerement sous celle de nginx et gerer le 413.

## 2026-10-13 : un catch general peut aplatir une erreur d authentification en 500
`POST /api/generate/image` enveloppait tout, y compris `requireAuthUser`, dans un catch qui renvoyait 500 "Image generation failed" : une requete sans session n obtenait jamais 401 (trouve en verifiant les garde-fous du lot 2 des assets). **Regle** : dans une route dont le catch final fabrique un 500, laisser passer les erreurs deja typees (au minimum le 401) avant de les logguer comme des echecs de generation, et verifier le code reel renvoye sans session.

## 2026-10-13 : fins de ligne CRLF et edition par motifs multi-lignes
Apres un commit ou un rebase sur cette machine, certains fichiers du depot sont en CRLF dans le dossier de travail (`core.autocrlf`) : un remplacement de texte multi-lignes ecrit en LF ne trouve plus rien et le script s arrete sans rien ecrire. **Regle** : un script d edition par motifs normalise en LF a la lecture et restaure les fins de ligne a l ecriture, ou s appuie sur des ancres d une seule ligne.

## 2026-10-14 : "phone photo" dans un prompt d image peut dessiner l interface de l appareil photo
Sur un essai reel (Madison + voiture + maison), le mot "candid phone photo" a fait produire une capture d ecran d iPhone (eclair, barre SLO-MO/VIDEO/PHOTO, declencheur) au lieu d une photo ; les deux autres essais, avec la meme formulation, etaient normaux (effet aleatoire). **Regle** : pour un rendu "style telephone", decrire le rendu (grain, lumiere, cadrage de snapshot) et ajouter "no camera interface, no UI overlay, no on-screen controls" plutot que citer "phone photo" seul.

## 2026-10-15 : une limite de longueur qui coupe en silence perd la conclusion
Le champ "idee" du formulaire faceless etait borne a 2 000 caracteres par `maxlength` (page) ET `slice` (serveur) sans aucun message : un article colle y perdait sa fin, c est-a-dire sa conclusion et son appel a l action, sans que personne le voie. **Regle** : pour un texte que l utilisateur colle (article, notes), afficher un compteur, refuser (400 clair) plutot que couper, et prevoir une limite adaptee a un vrai article ; ne tronquer en silence que ce qu on ne montre jamais (ex. un extrait pour un titre).

## 2026-10-15 : une regex ecrite sans son antislash casse en silence ; ne pas chainer un commit apres un grep de resultat
(1) `.replace(/s+/g, ' ')` (au lieu de `/\s+/g`) remplacait chaque lettre "s" du style de l avatar par un espace : aucune erreur, seulement un texte abime. **Regle** : apres avoir ecrit une regex via un script ou un heredoc, la tester sur une chaine contenant la lettre litterale ; chercher `/s+/` quand on suspecte un antislash perdu.
(2) J ai enchaine `npm test | grep ... && git commit` : `grep` reussit meme quand des tests echouent, donc un commit et un merge ont ete faits avec 1 test en echec (corrige avant le push). **Regle** : conditionner le commit a l etat de sortie de la suite (`npm test` seul, ou `set -o pipefail`), jamais a un `grep` du resume.

## 2026-10-15 : une consigne "ecran deja plein, pas de sous-titres" doit se verifier sur la voix, pas sur l ecran
Le moteur faceless coupait les sous-titres des scenes qui "affichent deja du texte" : or ce texte est un RESUME, pas ce que dit la voix, et 20 s de video sont restees sans sous-titres. Autre defaut : une position fixe par mise en page, sans reserver de zone, les faisait passer devant le contenu. **Regle** : un element transverse (sous-titres, logo, filigrane) a une ZONE RESERVEE que le contenu des mises en page n utilise pas, et se verifie en re-rendant des images d une vraie video avec les donnees reelles (gratuit), pas sur des exemples.

## 2026-10-15 : un assistant qui n a pas la matiere invente, et un champ masque dans un mode fait croire qu il est lu
La trame "Que dire ?" du mode "ma voix" ne recevait que le champ "idee" ; l article (champ "Texte source") etait masque dans ce mode et jamais envoye. Claude a rempli le vide avec une histoire plausible mais fausse. Je ne l avais pas vu : mon essai n avait utilise qu une idee courte, jamais le cas reel (consigne d angle + article). **Regle** : pour chaque assistant qui ecrit a partir d un contenu, (1) verifier de bout en bout QUELLES donnees partent vraiment dans l appel (pas seulement celles que l ecran laisse saisir), (2) lui interdire explicitement d inventer anecdotes, chiffres et experiences, (3) tester avec le cas reel de l utilisateur, pas une idee de test.

## 2026-10-16 : un filtre confie a Claude doit avoir un filet en code, et "figer pour la coherence" peut rendre une retouche aveugle
(1) Le nettoyage des ratés de la voix repose sur Claude, qui a laisse passer deux prises completes d une meme phrase. **Regle** : pour une erreur facile a definir mecaniquement (meme suite de mots dite deux fois), ajouter un controle deterministe en plus de Claude, calcule sur ce que Claude a CONSERVE (pour ne jamais retirer les deux prises). (2) Le `renderSpec` fige les poses d avatar pour qu une retouche garde le meme style, mais une pose generee ensuite n y entrait pas : la retouche ne la voyait pas. **Regle** : quand on fige des donnees, decider explicitement ce qui doit pouvoir s y AJOUTER (fusion : le fige prime, le nouveau complete). (3) Une etape payante deterministe (transcription du meme fichier) se met en cache par empreinte du contenu, par compte, sans migration, et ne doit jamais bloquer la production si le cache tombe.

## 2026-10-16 : un nettoyage de texte doit etre un NO-OP quand il n y a rien a nettoyer
Mon nettoyeur de tirets supprimait aussi une virgule finale, meme sans tiret dans le texte : les "say" d une video en "ma voix" (transcription avec virgules en fin de scene) etaient alors vus comme "modifies" et toute retouche etait refusee. **Regle** : une fonction de nettoyage ne doit changer un texte que si elle a trouve ce qu elle cherche (sinon renvoyer l entree telle quelle) ; la tester sur des textes deja propres, avec virgules et ponctuation en bord. Et quand une donnee est FIGEE (voix enregistree), ajouter un filet qui remet sa forme exacte plutot que de laisser un detail de forme declencher un refus.

## 2026-10-22 : une regle de normalisation ne doit pas s appliquer a une lecture qui n a pas toutes les donnees
En ajoutant l avatar « aucun », j ai fait ramener « pack » a « aucun » quand le pack etait vide. Or l apercu et les plans figes lisent la DA SANS le pack (il est volontairement absent) : ils voyaient donc toujours un pack vide et l avatar disparaissait de l apercu, alors qu avant la lecture retombait sur le dessin et les images du pack s affichaient quand meme. **Regle** : avant de normaliser ou de « reparer » une valeur, verifier quelles lectures la traversent et ce qu elles savent (ici : seule la lecture en base connait le pack) ; une regle qui depend d une donnee absente d une lecture ne doit s appliquer que la ou la donnee existe. Et un changement de valeur par defaut (ici « avatar dessine » -> « aucun ») se verifie sur TOUS les chemins qui rendent (apercu, generation, retouche d un plan fige), pas seulement sur celui qu on teste. Meme jour : des teintes « douces » codees en indigo dans un modele a accent variable faisaient paraitre deux variantes identiques ; une couleur derivee doit se calculer depuis l accent, jamais s ecrire en dur.

## 2026-10-26 : donnees d'un `useFetch` modifiees en place

- **Erreur** : en Nuxt 4, `useFetch` renvoie des donnees NON profondes (`deep: false`). Modifier une idee en place (texte, date, interrupteur) mettait a jour le champ mais pas les compteurs, la barre d'action ni la bande des jours calcules a partir de la liste ; la page etait fausse sans aucune erreur. Meme piege : `pending` repasse a vrai pendant `refresh()`, donc un `v-if="pending"` demonte toute la page (et le suivi en cours) a chaque rafraichissement.
- **Regle** : une page qui edite ses donnees en place declare `deep: true` ; le squelette de chargement ne s'affiche que sans donnees (`pending && !data`). A verifier en modifiant un champ puis en regardant ce qui en depend.
- Meme jour : `Intl.DateTimeFormat` en mois abrege (`short`) renvoie deja le point (« nov. ») ; ne pas en ajouter un second dans la phrase.

## 2026-11-03 : un etat restaure sans ce dont il depend

- **Erreur** : la sauvegarde du plan faceless dans le navigateur gardait le plan mais pas la DA choisie pour la video. Au retour sur la page, le chargement du profil remettait la DA principale : l editeur proposait les champs d un autre modele visuel (plus de pastille, de libelle ni de comparaisons) et la video serait partie avec la mauvaise DA. Teste seulement sur le plan seul, jamais sur un profil a plusieurs DA.
- **Regle** : quand on sauvegarde et restaure un etat, lister ce dont son AFFICHAGE et son USAGE dependent (ici la DA de la video) et le sauvegarder avec lui ; le restaurer APRES ce qui le reinitialise (ici le chargement du profil). Verifier la restauration sur un cas avec options, pas seulement sur le cas par defaut.

## 2026-11-18 : coder une solution de conception avant de la faire valider

- **Erreur** : sur la DA de podcast, j'ai code plusieurs fois de suite (correction du plan fixe, puis cinq menus a remplir et des reglages enregistres) avant que l'utilisateur valide la conception. Il a juge qu'il y avait trop de champs a saisir, alors que le but d'une DA est de tout fournir par defaut. J'avais aussi ecarte l'image de reference sans l'ouvrir : elle montrait un plan fixe, ce qui contredisait mon premier cadrage.
- **Regle** : pour une demande de conception (ecran, parametres, mecanisme), donner un avis court et attendre l'accord avant d'ecrire du code ; une question (« est-ce que... ? », « je veux ton avis ») appelle une reponse, pas une modification. Preferer les defauts intelligents (la DA fournit tout, Claude choisit les options sur une phrase) aux champs a saisir. Ouvrir les images et fichiers fournis avant de decider qu'ils sont inutiles.
- **Piege technique rencontre au passage** : un script Bash en heredoc contenant accents et apostrophes echappees a echoue sans rien ecrire (« unexpected EOF ») ; ecrire le script avec l'outil Write puis l'executer.

## 2026-11-19 : un parametre reutilise sous le meme nom avec un autre type

- **Erreur** : pour marquer un logo dans le cadre d'ecran du Dashboard, j'ai ecrit `shotIsLogo(shot)` dans `screenWindow`, mais `shot` y est un BOOLEEN (`Boolean(shot)` passe par l'appelant), alors que dans l'appelant c'est l'entree d'illustration. Le type « Logo de marque » etait donc ignore sans erreur ; seule la detection par forme marchait. Trouve parce que deux rendus de controle (image large marquee logo et capture normale) avaient exactement la meme taille de fichier.
- **Regle** : pour tester un nouveau cas, comparer les resultats avec le cas de reference (ici, taille et aspect identiques = rien n'a change) ; et ne jamais reutiliser le nom d'une variable pour une valeur d'un autre type dans une fonction voisine : passer un parametre dedie (`logo`).

## 2026-11-19 : un fichier .vue modifie par script, pousse sans build (deploiement casse)

- **Erreur** : j'ai ajoute une aide dans `FacelessPlanEditor.vue` avec un script Python en heredoc ; le `\n` d'une chaine JavaScript est devenu un VRAI retour a la ligne (le shell avale les antislashs), ce qui a coupe la chaine. Les tests (qui ne chargent pas les .vue) passaient, j'ai pousse sans `npm run build` : le deploiement a echoue sur le VPS (« Unterminated string constant »), l'ancienne version est restee en ligne grace a la restauration automatique.
- **Regle** : apres toute modification d'un fichier `.vue` (surtout faite par script), lancer `npm run build` AVANT de pousser ; ne jamais ecrire un antislash dans un script en heredoc (utiliser l'outil Edit, ou `String.fromCharCode(10)` dans le code genere). Un test unitaire ne prouve pas qu'un composant compile.

## 2026-12-02 : un texte reel rendu avant validation a revele un defaut de ponctuation

- **Erreur** : l'ouverture (`joinOpeningWords`) collait « : ; ! ? » a leur mot, mais pas la virgule ni le point. Un mot en surbrillance suivi d'une virgule (« **clients**, pas ») devenait « clients , » : le texte est decoupe en mots et le signe tombe seul au milieu. Les tests passaient, je n'avais utilise que des phrases d'essai.
- **Regle** : avant de valider des textes que l'utilisateur va publier, les RENDRE tels quels (script gratuit, vraie DA) et regarder l'image ; un test avec des phrases inventees ne couvre pas la ponctuation reelle. Le meme defaut reste dans les scenes hors ouverture (jointure par espace de chaque modele) : en attendant, ecrire les textes d'ecran sans ponctuation juste apres un mot surligne.

## 2026-12-25 : un etat par element de liste ne se range pas par numero

- Erreur : les apercus de scene etaient ranges par index ; apres une revision du plan par Claude (nouvel objet, memes index), l ancien apercu restait affiche sous la nouvelle scene. Les remises a zero manuelles (monter, supprimer) avaient oublie ce cas.
- Regle : rattacher un etat d interface a l objet de l element (cle stable), pas a sa position ; et tester le remplacement complet de la liste, pas seulement les deplacements.

## Serveur d essai Nuxt : verrou laisse par un serveur arrete (2026-12-27)

- Arreter une tache de fond `nuxt dev` peut laisser son verrou : le demarrage suivant echoue avec « Another Nuxt dev server is already running » alors qu aucun processus ne tourne.
- Apres un echec de demarrage, lire le journal AVANT de relancer (ne jamais jeter la sortie vers /dev/null). Verifier qu aucun processus ne tourne, puis relancer avec `NUXT_IGNORE_LOCK=1`.
