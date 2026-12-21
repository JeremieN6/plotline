// Clip « selfie parle » par Kling 4.0 Flash (API Omni) : une image de depart + une phrase, la video revient AVEC la voix
// et la synchro des levres (son natif). Couvert par un pack de ressources Kling 4.0 (voir CLAUDE.md, 2026-12-21).
// Nouvelle API Kling (autre forme que /v1/videos/...) : adresse api-singapore, cle d API propre (pas la paire acces / secret).

export const KLING_OMNI_BASE = 'https://api-singapore.klingai.com';
export const KLING_OMNI_MODEL = 'kling-4.0-flash';
export const KLING_OMNI_MIN_SECONDS = 3;
export const KLING_OMNI_MAX_SECONDS = 20;
const POLL_INTERVAL_MS = 8000;
const POLL_MAX_ATTEMPTS = 90;

export function resolveKlingOmniKey() {
  return String(process.env.KLINGAI_API_KEY_PLOTLINE || '').trim();
}

/** Duree demandee : entier entre 3 et 20 s. Pur. */
export function clampKlingSeconds(seconds) {
  return Math.min(KLING_OMNI_MAX_SECONDS, Math.max(KLING_OMNI_MIN_SECONDS, Math.ceil(Number(seconds) || KLING_OMNI_MIN_SECONDS)));
}

/** Corps de la demande. Pur. */
export function buildKlingOmniBody({ prompt, imageBase64, seconds }) {
  return {
    contents: [
      { type: 'prompt', text: String(prompt || '') },
      { type: 'first_frame', url: String(imageBase64 || ''), id: 'image_1' },
    ],
    settings: { resolution: '720p', aspect_ratio: '9:16', duration: clampKlingSeconds(seconds), audio: 'native' },
  };
}

const sleepDefault = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Genere le clip et renvoie { video (Buffer mp4), seconds, unitsNote }. Dependances injectables : aucun test n appelle Kling.
 * @throws {Error} message lisible (solde, cle, refus du contenu...).
 */
export async function generateKlingSelfieClip({
  startImage, seconds, prompt, apiKey = resolveKlingOmniKey(), request = fetch, sleep = sleepDefault, log = () => {},
}) {
  if (!apiKey) throw new Error('KLINGAI_API_KEY_PLOTLINE non configuree');
  const headers = { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' };
  const body = buildKlingOmniBody({ prompt, imageBase64: startImage.buffer.toString('base64'), seconds });

  const created = await request(`${KLING_OMNI_BASE}/omni-video/${KLING_OMNI_MODEL}`, { method: 'POST', headers, body: JSON.stringify(body) }).then((r) => r.json());
  if (created?.code !== 0 || !created?.data?.id) throw new Error(`Kling a refuse la demande : ${created?.message || 'raison inconnue'}`);
  log(`tâche ${created.data.id}`);

  for (let attempt = 1; attempt <= POLL_MAX_ATTEMPTS; attempt += 1) {
    await sleep(POLL_INTERVAL_MS);
    const res = await request(`${KLING_OMNI_BASE}/tasks?task_ids=${encodeURIComponent(created.data.id)}`, { headers }).then((r) => r.json());
    const task = res?.data?.[0];
    if (task?.status === 'failed') throw new Error(`Kling a echoue : ${task.message || 'raison inconnue'}`);
    if (task?.status === 'succeeded') {
      const url = task.outputs?.find((output) => output.type === 'video')?.url;
      if (!url) throw new Error('Kling a termine sans video.');
      const download = await request(url);
      if (!download.ok) throw new Error(`Kling : telechargement du clip impossible (${download.status}).`);
      return { video: Buffer.from(await download.arrayBuffer()), seconds: body.settings.duration, outputSeconds: task.usage?.output_duration ?? null };
    }
  }
  throw new Error('Kling : delai depasse.');
}
