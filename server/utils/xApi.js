// Appels a l API officielle de X (docs.x.com) : OAuth 2.0 avec PKCE, client confidentiel.
import { createHash, randomBytes } from 'node:crypto';

export const X_AUTHORIZE_URL = 'https://x.com/i/oauth2/authorize';
export const X_API_BASE = 'https://api.x.com/2';
export const X_SCOPES = ['tweet.read', 'tweet.write', 'users.read', 'media.write', 'offline.access'];
export const X_OAUTH_COOKIE = 'plotline_x_oauth';
export const X_CALLBACK_PATH = '/api/twitter/callback';

export function resolveXCredentials(env = process.env) {
  return {
    clientId: String(env.X_CLIENT_ID || '').trim(),
    clientSecret: String(env.X_CLIENT_SECRET || '').trim(),
  };
}

export const isXConfigured = (env = process.env) => {
  const { clientId, clientSecret } = resolveXCredentials(env);
  return Boolean(clientId && clientSecret);
};

/** Erreur porteuse d un code metier ; `status` = reponse de X quand il y en a eu une. */
export function xError(message, code, status = 0) {
  const error = new Error(message);
  error.code = code;
  if (status) error.status = status;
  return error;
}

export function createPkce() {
  const verifier = randomBytes(48).toString('base64url');
  return {
    state: randomBytes(24).toString('base64url'),
    verifier,
    challenge: createHash('sha256').update(verifier).digest('base64url'),
  };
}

export function buildAuthorizeUrl({ clientId, redirectUri, state, challenge }) {
  const query = {
    response_type: 'code',
    client_id: clientId,
    redirect_uri: redirectUri,
    scope: X_SCOPES.join(' '),
    state,
    code_challenge: challenge,
    code_challenge_method: 'S256',
  };
  // Espaces en %20 (forme de la documentation), pas en « + ».
  return `${X_AUTHORIZE_URL}?${Object.entries(query).map(([key, value]) => `${key}=${encodeURIComponent(value)}`).join('&')}`;
}

/** Raison lisible d un refus de X, quelle que soit la forme de la reponse. */
export function xErrorDetail(body, status) {
  const detail = body?.detail || body?.errors?.[0]?.message || body?.errors?.[0]?.detail
    || body?.error_description || body?.error || body?.title || '';
  return String(detail || `HTTP ${status}`).slice(0, 300);
}

/**
 * Une requete a X. Leve `X_NETWORK` (aucune reponse : on ne sait pas ce que X a fait) ou `X_HTTP`
 * (X a repondu par une erreur, avec `status`). Les jetons n apparaissent jamais dans les messages.
 */
export async function xRequest(url, { fetchImpl = fetch, timeoutMs = 60_000, ...options } = {}) {
  let response;
  try {
    response = await fetchImpl(url, { ...options, signal: AbortSignal.timeout(timeoutMs) });
  } catch (error) {
    throw xError(`X injoignable (${error?.name === 'TimeoutError' ? 'delai depasse' : 'reseau'})`, 'X_NETWORK');
  }
  const body = await response.json().catch(() => null);
  if (!response.ok) throw xError(xErrorDetail(body, response.status), 'X_HTTP', response.status);
  return body;
}

async function tokenRequest(params, { clientId, clientSecret, fetchImpl }) {
  const body = await xRequest(`${X_API_BASE}/oauth2/token`, {
    fetchImpl,
    timeoutMs: 20_000,
    method: 'POST',
    headers: {
      'content-type': 'application/x-www-form-urlencoded',
      authorization: `Basic ${Buffer.from(`${clientId}:${clientSecret}`).toString('base64')}`,
    },
    body: new URLSearchParams(params).toString(),
  });
  if (!body?.access_token || !body?.refresh_token) {
    throw xError('X n a pas renvoye les jetons attendus (autorisation « rester connecte » manquante ?)', 'X_HTTP', 400);
  }
  return {
    accessToken: String(body.access_token),
    refreshToken: String(body.refresh_token),
    expiresIn: Number(body.expires_in) || 7200,
    scopes: String(body.scope || ''),
  };
}

export const exchangeXCode = ({ code, verifier, redirectUri, ...auth }) => tokenRequest(
  { grant_type: 'authorization_code', code, redirect_uri: redirectUri, code_verifier: verifier },
  auth,
);

/** Le jeton de renouvellement ne sert qu une fois : le nouveau doit etre enregistre aussitot. */
export const refreshXTokens = ({ refreshToken, ...auth }) => tokenRequest(
  { grant_type: 'refresh_token', refresh_token: refreshToken },
  auth,
);

/** Retrait de l autorisation cote X. Au mieux : ne leve jamais (adresse non confirmee par la documentation). */
export async function revokeXToken({ token, clientId, clientSecret, fetchImpl }) {
  try {
    await xRequest(`${X_API_BASE}/oauth2/revoke`, {
      fetchImpl,
      timeoutMs: 10_000,
      method: 'POST',
      headers: {
        'content-type': 'application/x-www-form-urlencoded',
        authorization: `Basic ${Buffer.from(`${clientId}:${clientSecret}`).toString('base64')}`,
      },
      body: new URLSearchParams({ token, token_type_hint: 'refresh_token' }).toString(),
    });
    return true;
  } catch {
    return false;
  }
}

export async function fetchXMe(accessToken, { fetchImpl } = {}) {
  const body = await xRequest(`${X_API_BASE}/users/me`, {
    fetchImpl,
    timeoutMs: 20_000,
    headers: { authorization: `Bearer ${accessToken}` },
  });
  const id = String(body?.data?.id || '');
  const username = String(body?.data?.username || '');
  if (!id || !username) throw xError('X n a pas renvoye le compte connecte', 'X_HTTP', 502);
  return { id, username };
}
