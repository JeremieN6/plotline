# Sauvegarde de Plotline

Copie chaque nuit vers MEGA (compte déjà relié au VPS par `rclone`, remote `mega:`), **chiffrée avant l'envoi**, noms
des fichiers compris (remote `plotline-crypt:`, dossier `mega:plotline-backups`).

| Quoi | Dossier dans `plotline-crypt:` | Conservation |
|---|---|---|
| Médias (`/srv/plotline-media`) | `media/` | Tout : seuls les nouveaux fichiers sont envoyés, **rien n'est supprimé ni écrasé** |
| Base (pg_dump compressé) | `db/daily/`, `db/monthly/` | 30 dernières nuits, 12 mensuelles |
| `.env.local`, `ecosystem.config.cjs`, site nginx | `settings/` | 12 dernières versions, seulement quand ils changent |

- Sauvegarde : chaque nuit à 4 h 15. Contrôle (présence de tous les fichiers, 3 relus octet pour octet, copie de la
  base) : le 2 de chaque mois à 4 h 45.
- E-mail seulement en cas d'échec, ou s'il reste moins de 2 Go sur MEGA. **Si la tâche ne se lance pas du tout (VPS
  éteint, cron arrêté), aucun e-mail ne part.**
- Journal : `/var/log/plotline-backup.log`. Réglage du destinataire : `/etc/plotline-backup/backup.env`.
- Sources : `scripts/backup/`. Après modification, les recopier sur le VPS et relancer `bash install.sh <adresse>`.

## À garder hors du VPS

1. **Les clés de récupération** (`password` et `salt`). **Sans elles, la sauvegarde est illisible, pour toujours.**
   Les lire une fois depuis son PC, les ranger dans un gestionnaire de mots de passe :

   ```
   ssh srv1257265 "cat /etc/plotline-backup/recovery.txt"
   ```

2. **Les identifiants du compte MEGA.**

## Commandes utiles (sur le VPS)

```bash
plotline-backup.sh              # lancer une sauvegarde maintenant
plotline-backup.sh verify       # lancer le contrôle
plotline-restore-test.sh        # test complet : tout restaurer à part et comparer (ne touche à rien de réel)
rclone lsl plotline-crypt:      # voir le contenu, en clair
```

## Récupérer

Un seul fichier, par exemple effacé par erreur :

```bash
rclone lsf plotline-crypt:media -R | grep nom-du-fichier
rclone copy "plotline-crypt:media/chemin/du/fichier" /srv/plotline-media/chemin/du/
chmod 644 /srv/plotline-media/chemin/du/fichier
```

### Sur un serveur neuf

1. Installer `rclone`, `postgresql-client` (version au moins égale à celle de Neon) et nginx.
2. Recréer les deux connexions : `rclone config`, remote `mega` (type `mega`, identifiants MEGA), puis remote
   `plotline-crypt` (type `crypt`, `remote = mega:plotline-backups`, chiffrement des noms `standard`, dossiers `true`,
   puis les deux clés : `password` = mot de passe, `salt` = second mot de passe).
3. Médias :

   ```bash
   rclone copy plotline-crypt:media /srv/plotline-media --progress
   chmod -R u=rwX,go=rX /srv/plotline-media
   ```

4. Réglages : prendre le dernier fichier de `plotline-crypt:settings`, puis `tar -xzf` dans un dossier temporaire.
5. Base : **la charger dans une base NEUVE et VIDE, jamais par-dessus la base en service.**

   ```bash
   rclone lsf plotline-crypt:db/daily | sort | tail -1
   rclone copyto plotline-crypt:db/daily/NOM.sql.gz /root/db.sql.gz
   gzip -dc /root/db.sql.gz | psql "ADRESSE_DE_LA_BASE_NEUVE" -v ON_ERROR_STOP=1
   ```

   Pointer ensuite `DATABASE_URL` vers cette base. Supprimer `/root/db.sql.gz` et les réglages extraits.
