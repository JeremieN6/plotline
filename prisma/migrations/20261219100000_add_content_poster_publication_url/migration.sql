-- Image d'apercu d'une video (extraite par ffmpeg a 25 % de la duree, a la generation ou a l'import)
-- et adresse de la publication (facultative, saisie a « Marquer comme publie »).
-- Aucune valeur par defaut : NULL = pas d'apercu enregistre / pas de lien.
ALTER TABLE "GeneratedContent" ADD COLUMN "posterUrl" TEXT;
ALTER TABLE "GeneratedContent" ADD COLUMN "publicationUrl" TEXT;
