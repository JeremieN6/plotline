import { BROLL_DRAWING_FORMATS, BROLL_MAX_DRAWING_PROMPT, drawingSourceKey, sanitizeDrawing } from '../../utils/brollPlan.js';
import { drawAndRender, drawingThumb, renderDrawingPng } from '../../utils/brollDrawing.js';

// Image « dessinee par Claude » (B-roll) :
//  - mode "draw" (defaut) : Claude dessine la description, le serveur rend l image et renvoie le dessin (HTML + CSS,
//    a garder dans le plan) et une vignette. PAYANT (un appel Claude, quelques centimes) ; les jetons reels sont renvoyes.
//  - mode "render" : rend un dessin DEJA enregistre en grande taille (« Agrandir »). Aucun appel Claude, gratuit.
// Session obligatoire, aucune ecriture en base ni stockage.
export default defineEventHandler(async (event) => {
  const authModule = await import('../../utils/auth.js');
  await authModule.requireAuthUser(event);
  const body = await readBody(event);
  const fail = (statusCode, message) => sendError(event, createError({ statusCode, statusMessage: message }));

  const format = Object.hasOwn(BROLL_DRAWING_FORMATS, body?.format) ? body.format : 'story';

  if (body?.mode === 'render') {
    const drawing = sanitizeDrawing(body?.drawing);
    if (!drawing) return fail(400, 'Dessin introuvable.');
    try {
      const png = await renderDrawingPng(drawing, format);
      return { image: `data:image/png;base64,${png.toString('base64')}` };
    } catch (error) {
      console.warn('[broll-drawing] rendu impossible', error?.message);
      return fail(502, 'Le rendu de l’image a échoué, réessaie dans un instant.');
    }
  }

  const description = String(body?.description || '').replace(/\s+/g, ' ').trim();
  if (!description) return fail(400, 'Décris l’image à dessiner.');
  if (description.length > BROLL_MAX_DRAWING_PROMPT) return fail(400, `Description trop longue (${BROLL_MAX_DRAWING_PROMPT} caractères au maximum).`);

  try {
    const { drawing, png, usage } = await drawAndRender({ description, format, withThumb: false });
    return {
      drawing: { ...drawing, source: drawingSourceKey(format, description), thumb: await drawingThumb(png) },
      format,
      usage,
    };
  } catch (error) {
    console.warn('[broll-drawing] dessin impossible', error?.message);
    return fail(502, 'Claude n’a pas pu dessiner l’image, réessaie dans un instant. Ta description est conservée.');
  }
});
