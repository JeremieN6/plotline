#!/usr/bin/env bash
# Sauvegarde de Plotline vers un stockage hors du VPS, CHIFFREE avant l envoi (remote rclone de type « crypt »).
# Voir docs/sauvegarde.md. Aucun secret dans ce fichier.
#
#   plotline-backup.sh          sauvegarde de nuit (medias, base, reglages)
#   plotline-backup.sh verify   controle mensuel : relit des fichiers et la derniere copie de la base
#
# En cas d echec (ou si la place devient faible), un e-mail est envoye. Silence quand tout va bien.
set -uo pipefail
export PATH="/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin"
umask 077

CONFIG=/etc/plotline-backup/backup.env
[ -f "$CONFIG" ] && set -a && . "$CONFIG" && set +a

APP_DIR="${APP_DIR:-/srv/saas/plotline}"
MEDIA_DIR="${MEDIA_DIR:-/srv/plotline-media}"
REMOTE="${REMOTE:-plotline-crypt:}"
SPACE_REMOTE="${SPACE_REMOTE:-mega:}"
MIN_FREE_GIB="${MIN_FREE_GIB:-2}"
STATE_DIR="${STATE_DIR:-/var/lib/plotline-backup}"
NGINX_SITE="${NGINX_SITE:-/etc/nginx/sites-available/plotline}"
ALERT_SCRIPT="${ALERT_SCRIPT:-/usr/local/lib/plotline-backup/alert.cjs}"
KEEP_DAILY=30
KEEP_MONTHLY=12
KEEP_CONFIG=12
# Nos suppressions (rotation) sont definitives : sinon elles s entassent dans la corbeille et remplissent le compte.
HARD_DELETE=(--mega-hard-delete)

MODE="${1:-backup}"
ERRORS=()
WARNINGS=()
mkdir -p "$STATE_DIR"
WORK="$(mktemp -d "$STATE_DIR/work.XXXXXX")" || exit 1
REPORT="$WORK/report.txt"
: > "$REPORT"

mask() { sed -E 's#postgres(ql)?://[^ "]+#postgres://***#g'; }
log() { echo "[$(date '+%F %T')] $*" | tee -a "$REPORT"; }
fail() { ERRORS+=("$*"); log "ERREUR : $*"; }
warn() { WARNINGS+=("$*"); log "ATTENTION : $*"; }

FINISHED=0
on_exit() {
  local code=$?
  if [ "$FINISHED" -ne 1 ]; then ERRORS+=("arret inattendu (code $code)"); fi
  if [ "${#ERRORS[@]}" -gt 0 ] || [ "${#WARNINGS[@]}" -gt 0 ]; then
    local subject="Plotline : sauvegarde en echec"
    [ "${#ERRORS[@]}" -eq 0 ] && subject="Plotline : sauvegarde a surveiller"
    mask < "$REPORT" | tail -n 60 | node "$ALERT_SCRIPT" "$subject" || echo "ALERTE NON ENVOYEE"
  fi
  rm -rf "$WORK"
}
trap on_exit EXIT

# Un seul passage a la fois.
exec 9> "$STATE_DIR/lock"
if ! flock -n 9; then fail "une sauvegarde est deja en cours"; FINISHED=1; exit 1; fi

# Garde les N derniers fichiers d un dossier distant (les noms portent la date : l ordre alphabetique est l ordre du temps).
prune() {
  local dir="$1" keep="$2" name
  rclone lsf "$REMOTE$dir" --files-only 2>>"$REPORT" | sort | head -n "-$keep" | while IFS= read -r name; do
    [ -n "$name" ] && rclone deletefile "$REMOTE$dir/$name" "${HARD_DELETE[@]}" 2>>"$REPORT"
  done
}

database_url() {
  local url
  url="$(grep -E '^DATABASE_URL=' "$APP_DIR/.env.local" | tail -1 | cut -d= -f2- | tr -d '"\r'"'")"
  # pg_dump a besoin de l adresse directe, pas de l adresse « -pooler ».
  echo "${url/-pooler/}"
}

backup_media() {
  [ -d "$MEDIA_DIR" ] || { fail "dossier des medias introuvable : $MEDIA_DIR"; return; }
  # Copie SANS suppression ni ecrasement : un fichier efface ou abime sur le VPS reste intact dans la sauvegarde.
  if rclone copy "$MEDIA_DIR" "${REMOTE}media" --ignore-existing --exclude '*.tmp' --transfers 2 --stats-one-line --stats 0 --log-level NOTICE >>"$REPORT" 2>&1; then
    log "medias : $(find "$MEDIA_DIR" -type f ! -name '*.tmp' | wc -l) fichiers sur le VPS, nouveaux envoyes"
  else
    fail "envoi des medias"
  fi
}

backup_database() {
  local pg_dump url file stamp month
  pg_dump="$(ls -1 /usr/lib/postgresql/*/bin/pg_dump 2>/dev/null | sort -V | tail -1)"
  url="$(database_url)"
  if [ -z "$pg_dump" ] || [ -z "$url" ]; then fail "pg_dump ou adresse de la base introuvable"; return; fi
  stamp="$(date +%Y%m%d-%H%M)"
  month="$(date +%Y%m)"
  file="$WORK/db-$stamp.sql.gz"
  if ! "$pg_dump" --no-owner --no-privileges "$url" 2>"$WORK/pgdump.err" | gzip -9 > "$file"; then
    fail "copie de la base : $(mask < "$WORK/pgdump.err" | head -c 300 | tr '\n' ' ')"; return
  fi
  if ! valid_dump "$file"; then fail "copie de la base incomplete"; return; fi
  if ! rclone copyto "$file" "${REMOTE}db/daily/db-$stamp.sql.gz" >>"$REPORT" 2>&1; then fail "envoi de la base"; return; fi
  log "base : $(du -h "$file" | cut -f1) envoyee"
  # La premiere copie reussie de chaque mois est aussi gardee a part.
  if ! rclone lsf "${REMOTE}db/monthly" --files-only 2>/dev/null | grep -q "^db-$month"; then
    rclone copyto "$file" "${REMOTE}db/monthly/db-$stamp.sql.gz" >>"$REPORT" 2>&1 || fail "envoi de la copie mensuelle"
  fi
  prune db/daily "$KEEP_DAILY"
  prune db/monthly "$KEEP_MONTHLY"
}

valid_dump() {
  [ -s "$1" ] && gzip -t "$1" 2>/dev/null && gzip -dc "$1" | tail -n 20 | grep -q 'PostgreSQL database dump complete'
}

# Reglages necessaires pour reconstruire le site (dont .env.local : ils ne partent que chiffres). Envoyes seulement s ils changent.
backup_settings() {
  local list=() item sum stamp
  for item in "$APP_DIR/.env.local" "$APP_DIR/ecosystem.config.cjs" "$NGINX_SITE"; do
    [ -f "$item" ] && list+=("$item")
  done
  [ "${#list[@]}" -gt 0 ] || { fail "aucun fichier de reglages trouve"; return; }
  sum="$(cat "${list[@]}" | sha256sum | cut -d' ' -f1)"
  if [ "$sum" = "$(cat "$STATE_DIR/settings.sha256" 2>/dev/null)" ]; then log "reglages : inchanges"; return; fi
  stamp="$(date +%Y%m%d-%H%M)"
  if tar -czf "$WORK/settings-$stamp.tar.gz" "${list[@]}" 2>/dev/null && rclone copyto "$WORK/settings-$stamp.tar.gz" "${REMOTE}settings/settings-$stamp.tar.gz" >>"$REPORT" 2>&1; then
    echo "$sum" > "$STATE_DIR/settings.sha256"
    log "reglages : nouvelle version envoyee"
    prune settings "$KEEP_CONFIG"
  else
    fail "envoi des reglages"
  fi
}

check_space() {
  local free
  free="$(rclone about "$SPACE_REMOTE" --json 2>/dev/null | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{try{const f=JSON.parse(s).free;if(Number.isFinite(f))console.log(Math.floor(f/1073741824*10)/10)}catch{}})')"
  if [ -z "$free" ]; then warn "place restante illisible sur $SPACE_REMOTE"; return; fi
  log "place restante : $free Go"
  if awk "BEGIN{exit !($free < $MIN_FREE_GIB)}"; then warn "il reste seulement $free Go sur $SPACE_REMOTE"; fi
}

verify() {
  local latest file count=0 rel
  # 1. Chaque fichier du VPS est-il present, a la bonne taille ?
  if rclone check "$MEDIA_DIR" "${REMOTE}media" --one-way --size-only --exclude '*.tmp' --log-level NOTICE >>"$REPORT" 2>&1; then
    log "controle : tous les fichiers du VPS sont dans la sauvegarde (tailles identiques)"
  else
    fail "des fichiers manquent ou different dans la sauvegarde"
  fi
  # 2. Un echantillon relu et compare octet pour octet.
  while IFS= read -r rel; do
    [ -n "$rel" ] || continue
    if [ "$(rclone cat "${REMOTE}media/$rel" 2>>"$REPORT" | sha256sum)" = "$(sha256sum < "$MEDIA_DIR/$rel")" ]; then
      count=$((count + 1))
    else
      fail "fichier illisible ou different : $rel"
    fi
  done < <(cd "$MEDIA_DIR" 2>/dev/null && find . -type f ! -name '*.tmp' -printf '%P\n' | shuf -n 3)
  log "controle : $count fichier(s) relus a l identique"
  # 3. La derniere copie de la base est-elle recente et complete ?
  latest="$(rclone lsf "${REMOTE}db/daily" --files-only 2>>"$REPORT" | sort | tail -1)"
  if [ -z "$latest" ]; then fail "aucune copie de la base"; return; fi
  if [[ "$latest" < "db-$(date -d '3 days ago' +%Y%m%d)" ]]; then fail "la derniere copie de la base est ancienne : $latest"; fi
  file="$WORK/$latest"
  if rclone copyto "${REMOTE}db/daily/$latest" "$file" >>"$REPORT" 2>&1 && valid_dump "$file"; then
    log "controle : $latest relue et complete"
  else
    fail "copie de la base illisible : $latest"
  fi
}

case "$MODE" in
  backup) backup_media; backup_database; backup_settings; check_space ;;
  verify) verify; check_space ;;
  *) fail "mode inconnu : $MODE" ;;
esac

FINISHED=1
[ "${#ERRORS[@]}" -eq 0 ]
