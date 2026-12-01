-- Connexion d un profil a un compte X par l API officielle (OAuth 2.0).
-- Les jetons sont dans une table a part pour ne jamais partir avec la lecture
-- d un profil ; ils sont chiffres par le code avant d etre ecrits ici.
--
-- Un profil = un compte X, et un compte X = un seul profil : relier par erreur le
-- meme compte a une deuxieme persona est refuse par la base.
-- "refreshLockedAt" evite que deux publications renouvellent le jeton en meme temps.
-- "twitterPostId" : identifiant du post cree sur X (preuve et lien vers le post).
--
-- A appliquer a la main dans l editeur SQL de Neon (jamais depuis le projet).

CREATE TABLE IF NOT EXISTS "XConnection" (
  "id"              TEXT NOT NULL,
  "profileId"       TEXT NOT NULL,
  "xUserId"         TEXT NOT NULL,
  "username"        TEXT NOT NULL,
  "accessTokenEnc"  TEXT NOT NULL,
  "refreshTokenEnc" TEXT NOT NULL,
  "expiresAt"       TIMESTAMP(3) NOT NULL,
  "scopes"          TEXT NOT NULL DEFAULT '',
  "refreshLockedAt" TIMESTAMP(3),
  "createdAt"       TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt"       TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "XConnection_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "XConnection_profileId_key"
  ON "XConnection"("profileId");

CREATE UNIQUE INDEX IF NOT EXISTS "XConnection_xUserId_key"
  ON "XConnection"("xUserId");

DO $$
BEGIN
  ALTER TABLE "XConnection"
    ADD CONSTRAINT "XConnection_profileId_fkey"
    FOREIGN KEY ("profileId") REFERENCES "Influencer"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

ALTER TABLE "GeneratedContent" ADD COLUMN IF NOT EXISTS "twitterPostId" TEXT;
