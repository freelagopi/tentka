import crypto from 'crypto';
import { env } from '../config/env';

function deriveAes256Key(): Buffer {
  return crypto.createHash('sha256').update(env.KYC_ENCRYPTION_KEY).digest();
}

/**
 * Encrypts sensitive KYC strings (PAN, bank account number) using AES-256-GCM.
 */
export function encryptSensitiveText(plaintext: string): string {
  const key = deriveAes256Key();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return `${iv.toString('hex')}:${authTag.toString('hex')}:${encrypted.toString('hex')}`;
}

export function decryptSensitiveText(ciphertext: string): string {
  const [ivHex, tagHex, dataHex] = ciphertext.split(':');
  if (!ivHex || !tagHex || !dataHex) {
    throw new Error('Malformed encrypted payload');
  }
  const key = deriveAes256Key();
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(ivHex, 'hex'));
  decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
  const decrypted = Buffer.concat([decipher.update(Buffer.from(dataHex, 'hex')), decipher.final()]);
  return decrypted.toString('utf8');
}

export function maskPanNumber(pan: string): string {
  const clean = pan.trim().toUpperCase();
  if (clean.length < 5) return '***';
  return `${clean.slice(0, 2)}*****${clean.slice(-3)}`;
}

export function maskBankAccount(accountNumber: string): string {
  const clean = accountNumber.replace(/\s+/g, '');
  if (clean.length <= 4) return '****';
  return `${'*'.repeat(clean.length - 4)}${clean.slice(-4)}`;
}
