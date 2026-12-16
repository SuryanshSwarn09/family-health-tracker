import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { getEnv } from '../config/env.js';

export function generateOpaqueToken(bytes = 32): string {
  return crypto.randomBytes(bytes).toString('base64url');
}

export function hashToken(rawToken: string): string {
  const { SESSION_SECRET } = getEnv();
  return crypto.createHmac('sha256', SESSION_SECRET).update(rawToken).digest('hex');
}

export function safeEqualStrings(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export async function hashPassword(plain: string): Promise<string> {
  const { BCRYPT_ROUNDS } = getEnv();
  return bcrypt.hash(plain, BCRYPT_ROUNDS);
}

export async function verifyPassword(plain: string, hash: string): Promise<boolean> {
  return bcrypt.compare(plain, hash);
}

export function generateTemporaryPassword(length = 16): string {
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const lower = 'abcdefghijkmnopqrstuvwxyz';
  const digits = '23456789';
  const all = upper + lower + digits;
  const pick = (alphabet: string) => alphabet[crypto.randomInt(0, alphabet.length)]!;
  const chars = [pick(upper), pick(lower), pick(digits)];
  while (chars.length < length) {
    chars.push(pick(all));
  }
  for (let i = chars.length - 1; i > 0; i--) {
    const j = crypto.randomInt(0, i + 1);
    const tmp = chars[i]!;
    chars[i] = chars[j]!;
    chars[j] = tmp;
  }
  return chars.join('');
}

// === AES-256-GCM Envelope Encryption & SHA-256 Integrity ===

const ENVELOPE_MAGIC = Buffer.from('FHT1', 'ascii'); // 4 bytes
const ENVELOPE_VERSION = 1; // 1 byte
const IV_LENGTH = 12;
const TAG_LENGTH = 16;

export function parseEncryptionKey(raw?: string): Buffer {
  const keyInput = (raw ?? getEnv().REPORT_ENCRYPTION_KEY ?? '').trim();
  if (!keyInput) {
    throw new Error('REPORT_ENCRYPTION_KEY is required for encrypted file storage.');
  }
  if (/^[0-9a-fA-F]{64}$/.test(keyInput)) {
    return Buffer.from(keyInput, 'hex');
  }
  const asBase64 = Buffer.from(keyInput, 'base64');
  if (asBase64.length === 32) {
    return asBase64;
  }
  throw new Error('REPORT_ENCRYPTION_KEY must decode to exactly 32 bytes (64 hex chars or 32-byte base64).');
}

export function sha256Hex(data: Buffer): string {
  return crypto.createHash('sha256').update(data).digest('hex');
}

export function encryptAes256Gcm(plaintext: Buffer, key?: Buffer): Buffer {
  const keyBuf = key ?? parseEncryptionKey();
  const iv = crypto.randomBytes(IV_LENGTH);
  const cipher = crypto.createCipheriv('aes-256-gcm', keyBuf, iv);
  const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const authTag = cipher.getAuthTag();
  const header = Buffer.alloc(5);
  ENVELOPE_MAGIC.copy(header, 0);
  header.writeUInt8(ENVELOPE_VERSION, 4);
  return Buffer.concat([header, iv, authTag, ciphertext]);
}

export function decryptAes256Gcm(envelope: Buffer, key?: Buffer): Buffer {
  const minLength = 5 + IV_LENGTH + TAG_LENGTH;
  if (envelope.length < minLength) {
    throw new Error('Encrypted file envelope is truncated.');
  }
  if (!envelope.subarray(0, 4).equals(ENVELOPE_MAGIC) || envelope.readUInt8(4) !== ENVELOPE_VERSION) {
    throw new Error('Unsupported or corrupted encrypted file header.');
  }
  const keyBuf = key ?? parseEncryptionKey();
  const iv = envelope.subarray(5, 5 + IV_LENGTH);
  const authTag = envelope.subarray(5 + IV_LENGTH, 5 + IV_LENGTH + TAG_LENGTH);
  const ciphertext = envelope.subarray(5 + IV_LENGTH + TAG_LENGTH);
  const decipher = crypto.createDecipheriv('aes-256-gcm', keyBuf, iv);
  decipher.setAuthTag(authTag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]);
}
