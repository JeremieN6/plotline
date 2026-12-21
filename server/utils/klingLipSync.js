import { generateAuthToken, KLING_API_BASE } from './klingGenerator.js';
import { uploadPublicMediaBuffer, isAbsoluteHttpUrl } from './blobStorage.js';

// Synchronisation labiale Kling : un clip visage SILENCIEUX (bouche fermee) + une piste audio (la voix ElevenLabs de la video)
// = la persona dit cette voix, sans deuxieme voix. Trois appels (doc officielle, verifiee le 2026-12-21) :
//   1. POST /videos/identify-face       { video_url }                      -> session_id + face_data[{ face_id, start_time, end_time }]
//   2. POST /videos/advanced-lip-sync   { session_id, face_choose[...] }   -> task_id
//   3. GET  /videos/advanced-lip-sync/{task_id}                            -> task_result.videos[0].url (supprime apres 30 jours)
// Contraintes : video mp4/mov 2 a 60 s, 720p ou 1080p, cotes entre 512 et 2160 px, 100 Mo max ; audio mp3/wav/m4a/aac, 5 Mo max, 2 a 60 s.

export const LIPSYNC_MIN_AUDIO_SECONDS = 2;
const POLL_INTERVAL_MS = 8_000;
const POLL_MAX_ATTEMPTS = 90;

const sleepDefault = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Corps de la demande de synchro. Pur. `insertMs` : instant du clip ou la voix commence (au plus tot l apparition du visage). */
export function buildLipSyncBody({ sessionId, faceId, soundBase64, durationMs, insertMs = 0, soundVolume = 1 }) {
  return {
    session_id: String(sessionId),
    face_choose: [{
      face_id: String(faceId),
      sound_file: soundBase64,
      sound_start_time: 0,
      sound_end_time: Math.max(0, Math.round(durationMs)),
      sound_insert_time: Math.max(0, Math.round(insertMs)),
      sound_volume: soundVolume,
      original_audio_volume: 0,
    }],
  };
}

/** Premier visage utilisable de la reponse de reconnaissance, ou null. Pur. */
export function pickFace(identifyData) {
  const faces = Array.isArray(identifyData?.face_data) ? identifyData.face_data : [];
  const face = faces.find((entry) => entry?.face_id !== undefined && entry?.face_id !== null);
  return face ? { faceId: String(face.face_id), startMs: Number(face.start_time) || 0, endMs: Number(face.end_time) || 0 } : null;
}

async function kling(request, method, path, body) {
  const response = await request(`${KLING_API_BASE}${path}`, {
    method,
    headers: { Authorization: `Bearer ${generateAuthToken()}`, 'Content-Type': 'application/json' },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok || (payload?.code !== undefined && payload.code !== 0)) {
    throw new Error(`Kling synchro labiale : ${payload?.message || response.status} (${path})`);
  }
  return payload?.data || {};
}

/**
 * Fait dire `audioBuffer` au visage du clip `videoBuffer`. Renvoie { video (Buffer mp4), unitDeduction }.
 * Les dependances (reseau, envoi du clip, attente) sont injectables : aucun test n appelle Kling.
 */
export async function lipSyncClip({
  videoBuffer, audioBuffer, audioSeconds,
  request = fetch, upload = uploadPublicMediaBuffer, sleep = sleepDefault, log = () => {},
}) {
  if (audioSeconds < LIPSYNC_MIN_AUDIO_SECONDS) throw new Error(`Kling exige une voix d au moins ${LIPSYNC_MIN_AUDIO_SECONDS} s.`);
  if (audioBuffer.length > 5 * 1024 * 1024) throw new Error('Kling refuse une piste audio de plus de 5 Mo.');

  // Kling lit le clip par adresse : il doit etre joignable depuis Internet (impossible en local).
  const uploaded = await upload('generated', 'mp4', videoBuffer, 'video/mp4');
  const videoUrl = String(uploaded?.url || '');
  if (!isAbsoluteHttpUrl(videoUrl) || /\/\/(localhost|127\.|\[::1\])/i.test(videoUrl)) {
    throw new Error('Kling ne peut pas lire le clip : l adresse n est pas publique (essai impossible en local).');
  }

  const identified = await kling(request, 'POST', '/videos/identify-face', { video_url: videoUrl });
  const face = pickFace(identified);
  if (!identified.session_id || !face) throw new Error('Kling n a reconnu aucun visage dans le clip.');
  log(`visage reconnu (${face.startMs}-${face.endMs} ms)`);

  const created = await kling(request, 'POST', '/videos/advanced-lip-sync', buildLipSyncBody({
    sessionId: identified.session_id,
    faceId: face.faceId,
    soundBase64: audioBuffer.toString('base64'),
    durationMs: audioSeconds * 1000,
    insertMs: face.startMs,
  }));
  if (!created.task_id) throw new Error('Kling n a pas renvoye d identifiant de tache.');

  for (let attempt = 1; attempt <= POLL_MAX_ATTEMPTS; attempt += 1) {
    await sleep(POLL_INTERVAL_MS);
    const data = await kling(request, 'GET', `/videos/advanced-lip-sync/${created.task_id}`);
    if (data.task_status === 'succeed') {
      const url = data?.task_result?.videos?.[0]?.url;
      if (!url) throw new Error('Kling a termine sans video.');
      const download = await request(url);
      if (!download.ok) throw new Error(`Kling : telechargement du clip impossible (${download.status}).`);
      return { video: Buffer.from(await download.arrayBuffer()), unitDeduction: data.final_unit_deduction ?? null };
    }
    if (data.task_status === 'failed') throw new Error(`Kling synchro labiale a echoue : ${data.task_status_msg || 'raison inconnue'}`);
  }
  throw new Error('Kling synchro labiale : delai depasse.');
}
