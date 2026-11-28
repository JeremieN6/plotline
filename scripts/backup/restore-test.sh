#!/usr/bin/env bash
# Test de restauration COMPLET dans un dossier temporaire : tous les medias (compares octet pour octet) et la base,
# chargee dans un serveur PostgreSQL jetable, sans reseau. Ne touche ni au site, ni a la base reelle, ni aux serveurs
# PostgreSQL deja installes sur la machine.
set -uo pipefail
export PATH="/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin"
umask 077
[ -f /etc/plotline-backup/backup.env ] && set -a && . /etc/plotline-backup/backup.env && set +a
APP_DIR="${APP_DIR:-/srv/saas/plotline}"
MEDIA_DIR="${MEDIA_DIR:-/srv/plotline-media}"
REMOTE="${REMOTE:-plotline-crypt:}"

ROOT="$(mktemp -d /tmp/plotline-restore.XXXXXX)" || exit 1
SERVER_BIN="$(for d in /usr/lib/postgresql/*/bin; do [ -x "$d/initdb" ] && echo "$d"; done | sort -V | tail -1)"
CLIENT_BIN="$(ls -d /usr/lib/postgresql/*/bin | sort -V | tail -1)"
cleanup() {
  [ -d "$ROOT/pg/data" ] && runuser -u postgres -- "$SERVER_BIN/pg_ctl" -D "$ROOT/pg/data" -m immediate stop >/dev/null 2>&1
  rm -rf "$ROOT"
}
trap cleanup EXIT
STATUS=0

echo "=== medias"
rclone copy "${REMOTE}media" "$ROOT/media" || STATUS=1
list() { (cd "$1" && find . -type f ! -name '*.tmp' -print0 | sort -z | xargs -0 -r sha256sum); }
list "$MEDIA_DIR" > "$ROOT/source.sum"
list "$ROOT/media" > "$ROOT/restored.sum"
# La sauvegarde peut contenir PLUS de fichiers (ceux effaces depuis) : chaque fichier du VPS doit y etre a l identique.
missing="$(comm -23 <(sort "$ROOT/source.sum") <(sort "$ROOT/restored.sum") | wc -l)"
echo "fichiers sur le VPS : $(wc -l < "$ROOT/source.sum") | restaures : $(wc -l < "$ROOT/restored.sum") | manquants ou differents : $missing"
[ "$missing" -eq 0 ] || STATUS=1

echo "=== reglages"
latest="$(rclone lsf "${REMOTE}settings" --files-only | sort | tail -1)"
if [ -n "$latest" ] && rclone copyto "${REMOTE}settings/$latest" "$ROOT/settings.tar.gz" && tar -xzf "$ROOT/settings.tar.gz" -C "$ROOT" \
  && cmp -s "$ROOT/${APP_DIR#/}/.env.local" "$APP_DIR/.env.local"; then
  echo "reglages restaures, .env.local identique ($(tar -tzf "$ROOT/settings.tar.gz" | wc -l) fichiers)"
else
  echo "ECHEC des reglages"; STATUS=1
fi

echo "=== base"
latest="$(rclone lsf "${REMOTE}db/daily" --files-only | sort | tail -1)"
rclone copyto "${REMOTE}db/daily/$latest" "$ROOT/db.sql.gz" || STATUS=1
mkdir -p "$ROOT/pg"
gzip -dc "$ROOT/db.sql.gz" > "$ROOT/pg/db.sql"
chmod 711 "$ROOT"
chown -R postgres:postgres "$ROOT/pg"
as_pg() { (cd "$ROOT/pg" && runuser -u postgres -- "$@"); }
as_pg "$SERVER_BIN/initdb" -D "$ROOT/pg/data" --auth=trust --encoding=UTF8 >/dev/null || { echo "ECHEC initdb"; exit 1; }
as_pg "$SERVER_BIN/pg_ctl" -D "$ROOT/pg/data" -l "$ROOT/pg/server.log" -o "-k $ROOT/pg -p 54399 -c listen_addresses=''" -w start >/dev/null || { echo "ECHEC demarrage"; tail -5 "$ROOT/pg/server.log"; exit 1; }
local_psql() { as_pg "$CLIENT_BIN/psql" -h "$ROOT/pg" -p 54399 -U postgres "$@"; }
local_psql -d postgres -q -c 'create database restore_test' || STATUS=1
local_psql -d restore_test -q -f "$ROOT/pg/db.sql" >/dev/null 2>"$ROOT/load.err"
echo "$latest chargee | messages d erreur au chargement : $(grep -c 'ERROR' "$ROOT/load.err")"
grep 'ERROR' "$ROOT/load.err" | sed -E 's#.*ERROR:#ERROR:#' | sort | uniq -c | head -8

# Nombre de lignes de chaque table : copie restauree contre base reelle (lecture seule).
COUNT_SQL="select format('select %L || ''|'' || count(*) from %I.%I;', tablename, schemaname, tablename) from pg_tables where schemaname='public' order by tablename"
URL="$(grep -E '^DATABASE_URL=' "$APP_DIR/.env.local" | tail -1 | cut -d= -f2- | tr -d '"\r'"'")"
URL="${URL/-pooler/}"
local_psql -d restore_test -Atc "$COUNT_SQL" > "$ROOT/pg/count.sql"
# Lu sur l entree standard : le serveur jetable (utilisateur postgres) n a pas a lire le fichier lui-meme.
local_psql -d restore_test -At < "$ROOT/pg/count.sql" > "$ROOT/restored.count" || STATUS=1
"$CLIENT_BIN/psql" "$URL" -Atc "$COUNT_SQL" > "$ROOT/count.sql" && "$CLIENT_BIN/psql" "$URL" -Atf "$ROOT/count.sql" > "$ROOT/live.count"
echo "table | restaure | base reelle maintenant"
join -t'|' -a1 -a2 -e '-' -o 0,1.2,2.2 <(sort "$ROOT/restored.count") <(sort "$ROOT/live.count") | sed 's/|/ | /g'
[ -s "$ROOT/restored.count" ] && [ "$(cut -d'|' -f1 "$ROOT/restored.count" | sort)" = "$(cut -d'|' -f1 "$ROOT/live.count" | sort)" ] || STATUS=1

echo "=== resultat : $([ "$STATUS" -eq 0 ] && echo REUSSI || echo A VERIFIER)"
exit "$STATUS"
