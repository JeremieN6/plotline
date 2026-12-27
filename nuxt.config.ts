import fs from 'node:fs';
import path from 'node:path';

function loadEnvFile(filePath: string) {
  if (!fs.existsSync(filePath)) return;
  const content = fs.readFileSync(filePath, 'utf8');
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const idx = line.indexOf('=');
    if (idx === -1) continue;
    const key = line.slice(0, idx).trim();
    let value = line.slice(idx + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    process.env[key] = value;
  }
}

const cwd = process.cwd();
// Prioritize .env.local for developer overrides
loadEnvFile(path.resolve(cwd, '.env'));
loadEnvFile(path.resolve(cwd, '.env.local'));

export default defineNuxtConfig({
  compatibilityDate: '2025-07-15',
  devtools: { enabled: true },
  // Filet de securite: sans titre propre, une page indexee remonte "Sans
  // titre" dans Google. Les pages publiques (accueil, connexion, inscription)
  // posent leur propre titre complet via useSeoMeta; celui-ci ne sert que de
  // repli pour tout le reste (dashboard, studio...), qui n en a jamais eu.
  app: {
    head: {
      titleTemplate: (titleChunk) => titleChunk || 'Plotline',
      // Application installable (PWA). Volontairement SANS service worker : aucun cache, donc jamais
      // d ancienne version affichee apres un deploiement. Logo et icones : sources dans docs/brand/.
      link: [
        { rel: 'manifest', href: '/manifest.webmanifest' },
        { rel: 'icon', type: 'image/png', sizes: '48x48', href: '/icons/favicon-48.png' },
        { rel: 'icon', type: 'image/svg+xml', href: '/icons/favicon.svg' },
        { rel: 'apple-touch-icon', href: '/icons/apple-touch-icon.png' },
      ],
      meta: [
        { name: 'theme-color', content: '#F7F6F3' },
        { name: 'apple-mobile-web-app-title', content: 'Plotline' },
        { name: 'mobile-web-app-capable', content: 'yes' },
      ],
    },
  },
  modules: ['@nuxtjs/tailwindcss', '@nuxt/icon'],
  css: ['~/assets/css/main.css'],
  pages: true,
  routeRules: {
    // Legacy paths from before the /influencers -> /profiles route rename.
    '/influencers': { redirect: '/profiles' },
    '/influencers/**': { redirect: '/profiles/**' },
  },
  devServer: {
    host: 'localhost',
    port: Number(process.env.PORT || 3000)
  },
  runtimeConfig: {
    authSessionSecret: process.env.AUTH_SESSION_SECRET,
    geminiApiKey: process.env.GEMINI_API_KEY,
    anthropicApiKey: process.env.ANTHROPIC_API_KEY,
    seedanceApiKey: process.env.SEEDANCE_API_KEY,
    veoApiKey: process.env.VEO_API_KEY,
    klingApiKey: process.env.KLINGAI_ACCESS_KEY || process.env.KLING_API_KEY,
    klingApiSecret: process.env.KLINGAI_SECRET_KEY || process.env.KLING_API_SECRET,
    klingModel: process.env.KLINGAI_MODEL || process.env.KLING_MODEL,
    redisUrl: process.env.REDIS_URL,
    baseUrl: process.env.BASE_URL,
    // Cle partagee pour les appels service-a-service (home.sassify.fr -> Plotline),
    // distincte de toute session utilisateur.
    externalVideoJobsApiKey: process.env.EXTERNAL_VIDEO_JOBS_API_KEY,
    // Jamais dans `public`: le secret ne doit pas partir dans le bundle client.
    googleClientId: process.env.GOOGLE_OAUTH_CLIENT_ID,
    googleClientSecret: process.env.GOOGLE_OAUTH_CLIENT_SECRET,
    public: {
      // Seedance est desactive par defaut: credits prepayes epuises et chemin
      // complet jamais abouti. Un seul interrupteur pilote l offre cote studio
      // et l acceptation cote serveur.
      seedanceEnabled: ['true', '1', 'yes'].includes(
        String(process.env.SEEDANCE_ENABLED || '').trim().toLowerCase(),
      ),
    },
  }
})