// E-mail d alerte des sauvegardes : sujet en argument, texte sur l entree standard. Reprend le SMTP de Plotline
// (.env.local) et nodemailer deja installe avec l application. Destinataire : BACKUP_ALERT_TO.
const fs = require('node:fs');
const path = require('node:path');
const { createRequire } = require('node:module');

const appDir = process.env.APP_DIR || '/srv/saas/plotline';
const settings = {};
for (const raw of fs.readFileSync(path.join(appDir, '.env.local'), 'utf8').split(/\r?\n/)) {
  const match = /^(SMTP_[A-Z_]+)=(.*)$/.exec(raw.trim());
  if (match) settings[match[1]] = match[2].trim().replace(/^["']|["']$/g, '');
}

async function main() {
  const to = String(process.env.BACKUP_ALERT_TO || '').trim();
  // L adresse du compte, pas SMTP_FROM : le serveur refuse un expediteur qui n appartient pas au compte connecte.
  const from = settings.SMTP_USER;
  if (!to || !settings.SMTP_HOST || !settings.SMTP_USER || !settings.SMTP_PASS) {
    throw new Error('destinataire ou reglages SMTP manquants');
  }
  const nodemailer = createRequire(path.join(appDir, 'package.json'))('nodemailer');
  const port = Number(settings.SMTP_PORT || 587);
  const transport = nodemailer.createTransport({
    host: settings.SMTP_HOST,
    port,
    secure: port === 465,
    auth: { user: settings.SMTP_USER, pass: settings.SMTP_PASS },
  });
  let text = '';
  process.stdin.setEncoding('utf8');
  for await (const chunk of process.stdin) text += chunk;
  await transport.sendMail({
    from,
    to,
    subject: process.argv[2] || 'Plotline : alerte de sauvegarde',
    text: `${text}\n\nJournal complet sur le VPS : /var/log/plotline-backup.log`,
  });
}

main().catch((error) => {
  console.error(`envoi de l alerte impossible : ${error.message}`);
  process.exit(1);
});
