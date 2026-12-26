import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { getJwtSecret } from '../auth/jwt-auth.middleware.js';

const ENC_PREFIX = 'enc:v1:';

function deriveKey(): Buffer {
  const configured = process.env.DATA_ENCRYPTION_KEY?.trim();
  if (configured && configured.length >= 16) {
    return createHash('sha256').update(configured, 'utf8').digest();
  }
  if (process.env.NODE_ENV === 'production') {
    throw new Error('DATA_ENCRYPTION_KEY (>= 16 chars) is required in production to encrypt credentials at rest.');
  }
  return createHash('sha256').update(`dev-only:${getJwtSecret()}`, 'utf8').digest();
}

/**
 * Encrypts sensitive strings (e.g. APN passwords, carrier secrets) using AES-256-GCM.
 */
export function encryptSecret(plaintext: string): string {
  if (!plaintext) return '';
  if (plaintext.startsWith(ENC_PREFIX)) return plaintext;
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', deriveKey(), iv);
  const enc = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${ENC_PREFIX}${iv.toString('base64')}:${tag.toString('base64')}:${enc.toString('base64')}`;
}

export function decryptSecret(stored: string | null | undefined): string | null {
  if (!stored) return null;
  if (!stored.startsWith(ENC_PREFIX)) {
    return stored; // Legacy unencrypted row compatibility — re-encrypt on next write
  }
  const parts = stored.slice(ENC_PREFIX.length).split(':');
  if (parts.length !== 3) return null;
  const [ivB64, tagB64, dataB64] = parts;
  const decipher = createDecipheriv('aes-256-gcm', deriveKey(), Buffer.from(ivB64, 'base64'));
  decipher.setAuthTag(Buffer.from(tagB64, 'base64'));
  const plain = Buffer.concat([decipher.update(Buffer.from(dataB64, 'base64')), decipher.final()]);
  return plain.toString('utf8');
}

export function maskIccid(iccid: string | null | undefined): string | null {
  if (!iccid) return null;
  if (iccid.length <= 8) return '****';
  return `${iccid.slice(0, 6)}••••${iccid.slice(-4)}`;
}

export function maskImsi(imsi: string | null | undefined): string | null {
  if (!imsi) return null;
  if (imsi.length <= 6) return '****';
  return `${imsi.slice(0, 5)}••••${imsi.slice(-3)}`;
}

export function maskPhone(phone: string | null | undefined): string | null {
  if (!phone) return null;
  if (phone.length <= 6) return '****';
  return `${phone.slice(0, 4)}•••${phone.slice(-3)}`;
}

/**
 * Neutralizes spreadsheet formula injection (CWE-1236) on CSV export cells.
 */
export function sanitizeCsvCell(value: unknown): string {
  let text = '';
  if (typeof value === 'string') text = value;
  else if (typeof value === 'number' || typeof value === 'boolean') text = String(value);
  if (/^[=+\-@\t\r]/.test(text)) {
    text = `'${text}`;
  }
  if (/[",\r\n]/.test(text)) {
    return `"${text.replaceAll('"', '""')}"`;
  }
  return text;
}

export function hasCsvFormulaPrefix(value: string | undefined): boolean {
  if (!value) return false;
  return /^[=+\-@\t\r]/.test(value);
}
