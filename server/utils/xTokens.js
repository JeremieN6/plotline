// Chiffrement des jetons X avant ecriture en base (AES-256-GCM). La cle est derivee de X_CLIENT_SECRET : aucune
// variable a ajouter ; si ce secret change, les comptes sont simplement a reconnecter.
import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from 'node:crypto';

const VERSION = 'v1';

function deriveKey(secret) {
  const value = String(secret || '');
  if (!value) throw new Error('X_CLIENT_SECRET manquant');
  return Buffer.from(hkdfSync('sha256', value, 'plotline', 'x-tokens', 32));
}

export function encryptToken(plain, secret) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', deriveKey(secret), iv);
  const data = Buffer.concat([cipher.update(String(plain), 'utf8'), cipher.final()]);
  return [VERSION, iv, cipher.getAuthTag(), data]
    .map((part) => (Buffer.isBuffer(part) ? part.toString('base64url') : part))
    .join('.');
}

/** Leve si le jeton a ete modifie ou chiffre avec un autre secret. */
export function decryptToken(sealed, secret) {
  const [version, iv, tag, data] = String(sealed || '').split('.');
  if (version !== VERSION || !iv || !tag || data === undefined) throw new Error('Jeton illisible');
  const decipher = createDecipheriv('aes-256-gcm', deriveKey(secret), Buffer.from(iv, 'base64url'));
  decipher.setAuthTag(Buffer.from(tag, 'base64url'));
  return Buffer.concat([decipher.update(Buffer.from(data, 'base64url')), decipher.final()]).toString('utf8');
}
