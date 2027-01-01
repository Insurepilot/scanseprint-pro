import crypto from 'crypto';
import fs from 'fs';
import path from 'path';

const DATA_DIR = process.env.VERCEL
  ? path.join('/tmp', 'scanseprint-data')
  : path.join(process.cwd(), 'data');
const KEY_FILE = path.join(DATA_DIR, 'key.hex');

declare global {
  // eslint-disable-next-line no-var
  var __scanseprintMasterKey: Buffer | undefined;
}

function ensureDataDir() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

export function getMasterKey(): Buffer {
  if (globalThis.__scanseprintMasterKey) {
    return globalThis.__scanseprintMasterKey;
  }

  const envKey = process.env.MASTER_ENCRYPTION_KEY?.trim();
  if (envKey && /^[0-9a-fA-F]{64}$/.test(envKey)) {
    const key = Buffer.from(envKey, 'hex');
    globalThis.__scanseprintMasterKey = key;
    return key;
  }

  try {
    ensureDataDir();
    if (fs.existsSync(KEY_FILE)) {
      const stored = fs.readFileSync(KEY_FILE, 'utf8').trim();
      if (/^[0-9a-fA-F]{64}$/.test(stored)) {
        const key = Buffer.from(stored, 'hex');
        globalThis.__scanseprintMasterKey = key;
        return key;
      }
    }
    const generated = crypto.randomBytes(32);
    fs.writeFileSync(KEY_FILE, generated.toString('hex'), { mode: 0o600 });
    globalThis.__scanseprintMasterKey = generated;
    return generated;
  } catch {
    const fallback = crypto.randomBytes(32);
    globalThis.__scanseprintMasterKey = fallback;
    return fallback;
  }
}

export function encryptBuffer(plain: Buffer): {
  ciphertext: Buffer;
  iv: string;
  authTag: string;
} {
  const key = getMasterKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const ciphertext = Buffer.concat([cipher.update(plain), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return {
    ciphertext,
    iv: iv.toString('hex'),
    authTag: authTag.toString('hex'),
  };
}

export function decryptBuffer(
  ciphertext: Buffer,
  ivHex: string,
  authTagHex: string
): Buffer {
  const key = getMasterKey();
  const iv = Buffer.from(ivHex, 'hex');
  const authTag = Buffer.from(authTagHex, 'hex');
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(authTag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]);
}

export function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function generateSecureToken(bytes = 24): string {
  return crypto.randomBytes(bytes).toString('hex');
}

export function generatePairingCode(): string {
  return String(crypto.randomInt(100000, 999999));
}

export function generatePickupPin(): string {
  return String(crypto.randomInt(1000, 9999));
}
