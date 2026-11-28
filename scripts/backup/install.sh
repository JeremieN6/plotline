#!/usr/bin/env bash
# Installation (relançable sans risque) depuis le dossier qui contient les scripts :
#   bash install.sh adresse@exemple.fr
# Suppose un remote rclone « mega: » deja configure. N affiche aucun secret et n en remplace jamais.
set -euo pipefail
export PATH="/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin"
umask 077
HERE="$(cd "$(dirname "$0")" && pwd)"
ALERT_TO="${1:?adresse e-mail des alertes en argument}"

rclone listremotes | grep -qx 'mega:' || { echo "remote rclone « mega: » introuvable"; exit 1; }

install -m 700 "$HERE/plotline-backup.sh" /usr/local/sbin/plotline-backup.sh
install -m 700 "$HERE/restore-test.sh" /usr/local/sbin/plotline-restore-test.sh
install -d -m 700 /usr/local/lib/plotline-backup /etc/plotline-backup /var/lib/plotline-backup
install -m 600 "$HERE/alert.cjs" /usr/local/lib/plotline-backup/alert.cjs

[ -f /etc/plotline-backup/backup.env ] || printf 'BACKUP_ALERT_TO=%s\n' "$ALERT_TO" > /etc/plotline-backup/backup.env

# Cles de chiffrement : creees UNE fois. Sans elles, la sauvegarde est illisible.
KEYS=/etc/plotline-backup/recovery.txt
if rclone listremotes | grep -qx 'plotline-crypt:'; then
  echo "chiffrement : deja configure (rien change)"
else
  if [ ! -f "$KEYS" ]; then
    {
      echo "PLOTLINE - CLES DE RECUPERATION DES SAUVEGARDES (a garder dans un gestionnaire de mots de passe)"
      echo "password=$(openssl rand -base64 36 | tr -d '/+=\n' | cut -c1-40)"
      echo "salt=$(openssl rand -base64 36 | tr -d '/+=\n' | cut -c1-40)"
      echo "remote=mega:plotline-backups | type=crypt | filename_encryption=standard | directory_name_encryption=true"
    } > "$KEYS"
  fi
  CONF="$(rclone config file | tail -1)"
  cp -p "$CONF" "$CONF.bak-avant-plotline"
  rclone config create plotline-crypt crypt remote=mega:plotline-backups \
    filename_encryption=standard directory_name_encryption=true \
    password="$(sed -n 's/^password=//p' "$KEYS")" password2="$(sed -n 's/^salt=//p' "$KEYS")" \
    --obscure >/dev/null
  echo "chiffrement : configure"
fi

# Planification : on AJOUTE nos deux lignes, les autres taches restent telles quelles.
CURRENT="$(crontab -l 2>/dev/null || true)"
if printf '%s\n' "$CURRENT" | grep -q 'plotline-backup.sh'; then
  echo "planification : deja en place"
else
  printf '%s\n' "$CURRENT" > "/root/crontab.bak-avant-plotline"
  {
    printf '%s\n' "$CURRENT"
    echo "15 4 * * * /usr/local/sbin/plotline-backup.sh >> /var/log/plotline-backup.log 2>&1"
    echo "45 4 2 * * /usr/local/sbin/plotline-backup.sh verify >> /var/log/plotline-backup.log 2>&1"
  } | crontab -
  echo "planification : sauvegarde chaque nuit a 4 h 15, controle le 2 de chaque mois a 4 h 45"
fi
echo "installation terminee"
