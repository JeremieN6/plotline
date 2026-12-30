# Récupérer les médias de Vercel Blob (fait le 2026-12-27)

**TERMINÉ le 2026-12-27.** Les 375 fichiers sont sur le VPS (`/srv/plotline-media`, mêmes chemins) et la base ne
contient plus aucune adresse Vercel (431 lignes réécrites en une transaction, toutes les adresses `/media/` répondent
200). Les fichiers chez Vercel n'ont PAS été supprimés : ne le faire que sur demande de l'utilisateur. La suite de ce
document est gardée pour mémoire.

État au 2026-12-02 : le stockage Vercel est suspendu (« limites dépassées »), les fichiers sont intacts mais leur
contenu est refusé (403) par toutes les voies jusqu'au 27/12/2026, ou jusqu'à un changement de forfait. Les **nouveaux**
fichiers vont déjà sur le disque du VPS (`docs/stockage-disque.md`).

## Inventaire (lecture seule, refaisable à tout moment)

```bash
node scripts/inventory-blob-urls.mjs --json inventaire.json
```

Le script parcourt **toutes** les colonnes texte et JSON de la base (une colonne ajoutée plus tard est vue sans le
modifier), compare avec la liste du stockage et ne télécharge rien. Résultat du 2026-12-02 :

| Colonne | Type | Lignes | Fichiers distincts |
|---|---|---|---|
| `GeneratedContent.imageUrl` | texte | 155 | 155 |
| `ContentVersion.imageUrl` | texte | 175 | 175 |
| `ContentVersion.renderSpec` | **JSON** (voix, avatars, illustrations figés dans la vidéo) | 60 | 95 |
| `Influencer.facelessStyle` | **JSON** (pack d'avatars, illustrations) | 3 | 62 |
| `Influencer.faceRefPath` | texte | 3 | 3 |
| `FaceRefSheet.imageUrl` | texte | 6 | 6 |
| `ReferenceAsset.sources` | **JSON** | 4 | 25 |
| `ReferenceAsset.sheetUrl` | texte | 3 | 3 |

- 337 adresses distinctes en base, toutes présentes dans le stockage (aucune cassée).
- Stockage : 375 fichiers, 625 Mo. 337 sont référencés (580 Mo), **38 ne le sont pas** (45 Mo) : anciennes fiches de visage
  remplacées, anciennes poses, images d'étapes, et **2 transcriptions** (`faceless-transcripts/`, retrouvées par une
  empreinte calculée, jamais par une adresse enregistrée : à copier aussi, sinon une réimportation d'un enregistrement
  coûte de nouveau des crédits ElevenLabs).
- Tous les chemins (extensions jpg, png, mp4, mp3, json ; 116 caractères au plus) sont acceptés par le stockage sur
  disque (`safeSegments`).
- NON vérifié : les adresses stockées hors de cette base (le projet sassify, s'il garde l'adresse des vidéos envoyées
  par `/api/external/video-jobs` ; les jobs en attente dans Redis).

## Procédure prévue (rien n'est encore écrit pour les étapes 2 à 6)

On garde **le même chemin** (`generated/xxx.mp4`) : la nouvelle adresse se déduit de l'ancienne, sans table de
correspondance.

1. Vérifier que les 375 fichiers sont lisibles (`node scripts/inventory-blob-urls.mjs` puis un test de lecture).
2. Télécharger les 375 fichiers vers un dossier temporaire, compter les octets, comparer à la taille annoncée.
3. Les ranger sous `/srv/plotline-media/<chemin>` (droits 644), puis `node scripts/make-thumbnails.mjs /srv/plotline-media`.
4. Réécriture des adresses en **mode simulation** d'abord : remplacer chaque adresse complète par la nouvelle dans le
   texte de la colonne (JSON compris, puis vérifier que le JSON reste valide), avec le nombre de lignes touchées par
   colonne.
5. Sauvegarde des 7 tables, puis écriture réelle, une table à la fois, dans une transaction. Les migrations SQL
   restent la règle pour le schéma ; ceci est une écriture de données, à faire avec l'accord de l'utilisateur.
6. Vérifier chaque adresse (réponse 200 et bonne taille). **Ne rien supprimer chez Vercel** avant cette vérification.

Le changement de destination (R2 plutôt que le VPS) ne change que l'étape 3 et la fonction qui calcule la nouvelle
adresse ; les étapes 4 à 6 restent les mêmes.
