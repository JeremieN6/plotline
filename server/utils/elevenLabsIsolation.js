// Isolation de la voix (ElevenLabs « audio isolation ») : garde la voix, retire la musique et les bruits.
// Utilisee apres un clip Kling a son natif : Kling ajoute une musique d ambiance qu aucune consigne ne retire.
// Coute des credits ElevenLabs (de l ordre de 1 000 par minute d audio, a verifier sur le compte), jamais de dollars Kling.

import { resolveElevenLabsApiKey } from './elevenLabsTts.js';

const ENDPOINT = 'https://api.elevenlabs.io/v1/audio-isolation';

/** Renvoie la voix seule (Buffer mp3). Leve une erreur lisible si ElevenLabs refuse. */
export async function isolateVoice({ audioBuffer, apiKey, fetchImpl = fetch } = {}) {
  const key = String(apiKey || resolveElevenLabsApiKey()).trim();
  if (!key) throw new Error('ELEVEN_LABS_API_KEY non configuree');
  const form = new FormData();
  form.append('audio', new Blob([audioBuffer], { type: 'audio/mpeg' }), 'audio.mp3');
  const response = await fetchImpl(ENDPOINT, { method: 'POST', headers: { 'xi-api-key': key }, body: form });
  if (!response.ok) {
    let detail = '';
    try { detail = (await response.text()).slice(0, 200); } catch { detail = response.statusText; }
    throw new Error(`ElevenLabs a refuse l isolation de la voix (${response.status}) : ${detail}`);
  }
  const out = Buffer.from(await response.arrayBuffer());
  if (!out.length) throw new Error('ElevenLabs a repondu sans audio');
  return out;
}
