import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const KEYS_DIR = path.resolve(__dirname, '../../.keys');
const PRIVATE_KEY_PATH = path.join(KEYS_DIR, 'rsa-private.pem');
const PUBLIC_KEY_PATH = path.join(KEYS_DIR, 'rsa-public.pem');

let cachedKeys = null;

export function getRsaKeys() {
  if (cachedKeys) return cachedKeys;

  fs.mkdirSync(KEYS_DIR, { recursive: true });

  if (!fs.existsSync(PRIVATE_KEY_PATH) || !fs.existsSync(PUBLIC_KEY_PATH)) {
    const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', {
      modulusLength: 2048,
      publicKeyEncoding: { type: 'spki', format: 'pem' },
      privateKeyEncoding: { type: 'pkcs8', format: 'pem' }
    });
    fs.writeFileSync(PRIVATE_KEY_PATH, privateKey, { mode: 0o600 });
    fs.writeFileSync(PUBLIC_KEY_PATH, publicKey);
    console.log('[Crypto] Generated persistent RSA-2048 keypair for customs document signing');
  }

  const privateKey = fs.readFileSync(PRIVATE_KEY_PATH, 'utf8');
  const publicKey = fs.readFileSync(PUBLIC_KEY_PATH, 'utf8');
  const fingerprint = crypto
    .createHash('sha256')
    .update(publicKey)
    .digest('hex')
    .slice(0, 32)
    .toUpperCase()
    .match(/.{1,4}/g)
    .join(':');

  cachedKeys = { privateKey, publicKey, fingerprint };
  return cachedKeys;
}
