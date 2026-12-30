// Images « dessinees par Claude » du B-roll : Claude ecrit du HTML + CSS (une conversation, une notification, un ecran
// d application, un chiffre, un tableau), le navigateur du serveur le rend en PNG. Le texte est exact (c est du texte,
// pas une image generee) et le rendu coute quelques centimes. Meme nettoyage que les ecrans composes du faceless.
import fs from 'node:fs/promises';
import { resolve as resolvePath } from 'node:path';

import Anthropic from '@anthropic-ai/sdk';

import { BROLL_DRAWING_FORMATS, drawingSourceKey, sanitizeDrawing } from './brollPlan.js';
import { sanitizeFreeCss, sanitizeFreeHtml } from './facelessFree.js';
import { enqueueRender } from './facelessRenderer.js';
import { SERVER_BROWSER_OPTIONS } from './serverBrowser.js';
import { facelessPlanModel } from './facelessPlanGenerator.js';
import { summarizePersonalityUsage } from './personalityUsage.js';

const MAX_TOKENS = 8000;
const FONT_URL = 'https://broll.assets/InterTight.ttf';
const FONT_FILE = 'resources/faceless/fonts/InterTight.ttf';
const THUMB_WIDTH = 216;

/** Modele du dessin : BROLL_DRAWING_MODEL, sinon celui des plans faceless. */
export const brollDrawingModel = () => String(process.env.BROLL_DRAWING_MODEL || '').trim() || facelessPlanModel();

/** Pur : consignes de Claude. `format` : story (1080 x 1920) ou square (1080 x 1080, petite incrustation). */
export function buildDrawingSystemPrompt(format = 'story') {
  const { width, height } = BROLL_DRAWING_FORMATS[format] || BROLL_DRAWING_FORMATS.story;
  const small = format === 'square';
  return [
    `Tu dessines UNE image fixe de ${width} x ${height} pixels en HTML + CSS (et SVG si besoin) pour une video verticale. L image est une capture realiste d un ecran ou d un objet : conversation de messagerie, notification, ecran d application, chiffre cle, tableau.`,
    '',
    'CE QUI COMPTE',
    '- Le texte demande est affiche EXACTEMENT comme ecrit : meme orthographe, memes accents, memes emojis, memes chiffres. Rien d ajoute qui change le sens, rien de retire.',
    '- Une seule scene, realiste, sobre : de vraies interfaces (bulles, listes, cartes), pas une illustration decorative.',
    small
      ? '- Cette image sera affichee TRES PETITE (environ 20 % de la largeur de la video) : tres peu de contenu (2 ou 3 elements courts au plus), caracteres ENORMES (96 px au moins), fort contraste.'
      : '- Cette image est lue sur un telephone : caracteres GRANDS (48 px au moins pour le texte principal, 36 px pour un detail), fort contraste, peu d elements mais grands.',
    ...(small ? [] : ['- Rien d important tout en bas (260 px du bas) ni tout a droite (140 px du bord droit) : les boutons de l application de publication les recouvrent. Garde l essentiel entre x 60 et 940, y 160 et 1600.']),
    '- Remplis l image : compose le contenu au centre de la zone utile (pas de grand vide), les elements ont une taille explicite (avatars : ronds de 72 px avec leur initiale, display:flex, jamais de boite minuscule).',
    '- Noms de classes INTERDITS (reserves, ils sont retires) : avatar, avatar-img, bg, scene, fx, wd, flip, free-stage. Prefixe tes classes par d- (ex. d-avatar).',
    '- Contraste : tout texte, y compris heures et noms, doit etre bien lisible sur son fond (clair sur fond sombre, sombre sur fond clair), jamais du noir sur un fond sombre.',
    '- Conversation : style generique, AUCUN logo, AUCUN nom de marque ni d application existante, prenoms inventes, jamais une personne reelle. Avatars = ronds de couleur avec une initiale. Bulles alignees comme dans une vraie messagerie.',
    '- Notification ou ecran d application : application generique (aucun logo ni nom de banque, de reseau social ou de marque).',
    '',
    'REGLES TECHNIQUES',
    `- Une seule racine de ${width} x ${height} px qui remplit toute l image (fond compris : peins le fond toi-meme). Aucun <script>, aucune ressource externe, aucune <img>, aucun url() hors #ancre.`,
    '- Polices : font-family: "Inter Tight", sans-serif. Les emojis sont de vrais caracteres emoji.',
    '- CSS compact : 2 500 caracteres au plus. HTML : 5 000 caracteres au plus. Pas d animation.',
    '',
    'FORMAT DE REPONSE, sans rien d autre (ni JSON, ni balises markdown) :',
    '<style>...</style>',
    '<div>...</div>',
  ].join('\n');
}

/** Pur : lit la reponse de Claude -> { html, css } nettoyes, ou null s il n y a rien d exploitable. */
export function parseDrawingResponse(text) {
  const source = String(text || '').replace(/^```.*$/gm, '');
  const styles = [...source.matchAll(/<style>([\s\S]*?)<\/style>/gi)];
  const css = sanitizeFreeCss(styles.map((match) => match[1]).join('\n'));
  const html = sanitizeFreeHtml(source.replace(/<style>[\s\S]*?<\/style>/gi, '')).trim();
  // Du texte sans aucune balise (un refus, une excuse) n est pas un dessin.
  return /<[a-z]/i.test(html) ? { html, css } : null;
}

/** Pur : page autonome d un dessin, a la taille exacte de l image. */
export function drawingPageHtml({ html, css }, format = 'story') {
  const { width, height } = BROLL_DRAWING_FORMATS[format] || BROLL_DRAWING_FORMATS.story;
  const cleanCss = sanitizeFreeCss(css);
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><style>@font-face{font-family:"Inter Tight";src:url("${FONT_URL}") format("truetype");font-weight:100 900}*{box-sizing:border-box;margin:0;padding:0}html,body{width:${width}px;height:${height}px;overflow:hidden;background:#fff}body{font-family:"Inter Tight","Noto Color Emoji","Apple Color Emoji","Segoe UI Emoji",sans-serif;-webkit-font-smoothing:antialiased}${cleanCss}</style></head><body>${sanitizeFreeHtml(html)}</body></html>`;
}

/** Rend un dessin en PNG (pleine taille). JavaScript de la page desactive, aucun acces reseau, police servie depuis le depot. */
export async function renderDrawingPng(drawing, format = 'story') {
  const { width, height } = BROLL_DRAWING_FORMATS[format] || BROLL_DRAWING_FORMATS.story;
  const font = await fs.readFile(resolvePath(process.cwd(), FONT_FILE));
  return enqueueRender(async () => {
    const { chromium } = await import('playwright');
    const browser = await chromium.launch(SERVER_BROWSER_OPTIONS);
    try {
      const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1, javaScriptEnabled: false });
      const page = await context.newPage();
      await page.route(/^(https?|wss?|ftp|file):/i, (route) => (route.request().url() === FONT_URL
        ? route.fulfill({ status: 200, body: font, contentType: 'font/ttf' })
        : route.abort()));
      await page.setContent(drawingPageHtml(drawing, format), { waitUntil: 'load' });
      await page.evaluate(() => document.fonts.ready);
      return await page.screenshot({ type: 'png', clip: { x: 0, y: 0, width, height } });
    } finally {
      await browser.close();
    }
  });
}

/** Vignette JPEG (data URL) gardee dans le plan : de quoi reconnaitre l image sans la redessiner. */
export async function drawingThumb(png) {
  const { default: sharp } = await import('sharp');
  const buffer = await sharp(png).resize({ width: THUMB_WIDTH }).jpeg({ quality: 72 }).toBuffer();
  return `data:image/jpeg;base64,${buffer.toString('base64')}`;
}

/**
 * Appel Claude : description francaise -> { html, css, usage }. Une relance si la reponse est inexploitable.
 * `createMessage` injectable (tests). Les jetons rendus sont ceux de l API, relance comprise.
 */
export async function generateDrawing({ description, format = 'story', apiKey, createMessage } = {}) {
  const text = String(description || '').trim();
  if (!text) throw new Error('Description vide');
  const key = String(apiKey || process.env.ANTHROPIC_API_KEY || '').trim();
  if (!createMessage && !key) throw new Error('ANTHROPIC_API_KEY non configuree');
  const model = brollDrawingModel();
  const system = buildDrawingSystemPrompt(format);
  const client = createMessage ? null : new Anthropic({ apiKey: key });
  const usage = { calls: 0, inputTokens: 0, outputTokens: 0 };
  const messages = [{ role: 'user', content: `Image a dessiner :\n${text}` }];
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const request = { model, max_tokens: MAX_TOKENS, system, messages };
    const response = await (createMessage ? createMessage(request) : client.messages.create(request));
    usage.calls += 1;
    usage.inputTokens += Number(response?.usage?.input_tokens) || 0;
    usage.outputTokens += Number(response?.usage?.output_tokens) || 0;
    const answer = (response?.content || []).filter((block) => block?.type === 'text').map((block) => block.text).join('');
    const parsed = parseDrawingResponse(answer);
    if (parsed) {
      console.log(`[broll-drawing] modele=${model} format=${format} jetons=${usage.inputTokens}/${usage.outputTokens}`);
      return { ...parsed, usage: summarizePersonalityUsage(usage, model) };
    }
    messages.push({ role: 'assistant', content: answer || '(vide)' }, { role: 'user', content: 'Reponse inexploitable. Renvoie UNIQUEMENT un bloc <style>...</style> puis le HTML.' });
  }
  throw new Error('Claude n’a pas produit de dessin exploitable');
}

/** Dessin complet : Claude puis rendu. Renvoie { drawing (pour le plan), png, usage }. */
export async function drawAndRender({ description, format = 'story', withThumb = true, ...options } = {}) {
  const generated = await generateDrawing({ description, format, ...options });
  const png = await renderDrawingPng(generated, format);
  const drawing = sanitizeDrawing({
    html: generated.html,
    css: generated.css,
    source: drawingSourceKey(format, description),
    thumb: withThumb ? await drawingThumb(png) : '',
  });
  return { drawing, png, usage: generated.usage };
}
