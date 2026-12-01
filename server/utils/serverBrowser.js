// Options de tout Chromium sans tete lance par le serveur. Par defaut, Playwright reagit au signal d arret en
// fermant le navigateur PUIS en quittant tout le process : l attente des videos en cours (plugin faceless-shutdown)
// n avait alors jamais lieu. C est le serveur qui decide quand s arreter ; Playwright ne doit pas s en meler.
// Cote VPS, pm2 doit aussi avoir `treekill: false` (voir docs/faceless-serveur.md), sinon il tue Chromium lui-meme.
export const SERVER_BROWSER_OPTIONS = Object.freeze({
  headless: true,
  handleSIGINT: false,
  handleSIGTERM: false,
  handleSIGHUP: false,
});
