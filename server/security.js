import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { config } from './config.js';

const SCRYPT_KEYLEN = 64;
const SCRYPT_PARAMS = { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };

function scrypt(password, salt, keylen) {
  return new Promise((resolve, reject) => {
    crypto.scrypt(String(password), String(salt), keylen, SCRYPT_PARAMS, (err, key) => {
      if (err) reject(err);
      else resolve(key);
    });
  });
}

/** Password hashing with scrypt + per-password random salt. */
export async function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const key = await scrypt(password, salt, SCRYPT_KEYLEN);
  return `scrypt$${SCRYPT_PARAMS.N}$${salt}$${key.toString('hex')}`;
}

/** Constant-time password verification against a stored scrypt hash. */
export async function verifyPassword(password, stored) {
  const parts = String(stored || '').split('$');
  if (parts.length !== 4 || parts[0] !== 'scrypt') return false;
  const key = await scrypt(password, parts[2], SCRYPT_KEYLEN);
  const expected = Buffer.from(parts[3], 'hex');
  if (expected.length !== key.length) return false;
  return crypto.timingSafeEqual(expected, key);
}

export function randomToken(bytes = 32) {
  return crypto.randomBytes(bytes).toString('hex');
}

export function newId() {
  return crypto.randomUUID();
}

export function sha256(value) {
  return crypto.createHash('sha256').update(String(value)).digest('hex');
}

export function safeEqual(a, b) {
  const left = Buffer.from(String(a));
  const right = Buffer.from(String(b));
  if (left.length !== right.length) return false;
  return crypto.timingSafeEqual(left, right);
}

let cachedKey = null;

/**
 * Encryption key for stored provider credentials.
 * Uses APP_SECRET when provided; otherwise a local key file is created once.
 */
export async function encryptionKey() {
  if (cachedKey) return cachedKey;
  if (config.appSecret) {
    cachedKey = await scrypt(config.appSecret, 'abumusa-ai-secret-encryption-v1', 32);
    return cachedKey;
  }
  const keyPath = path.join(config.dataDir, '.local-encryption-key');
  try {
    const hex = (await fs.readFile(keyPath, 'utf8')).trim();
    if (hex.length === 64) {
      cachedKey = Buffer.from(hex, 'hex');
      return cachedKey;
    }
  } catch {
    /* key file does not exist yet */
  }
  const key = crypto.randomBytes(32);
  await fs.mkdir(config.dataDir, { recursive: true });
  await fs.writeFile(keyPath, key.toString('hex'), { mode: 0o600 });
  cachedKey = key;
  return cachedKey;
}

/** AES-256-GCM encryption for secrets at rest. */
export async function encryptSecret(plain) {
  if (!plain) return '';
  const key = await encryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const data = Buffer.concat([cipher.update(String(plain), 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `gcm1:${iv.toString('hex')}:${tag.toString('hex')}:${data.toString('hex')}`;
}

export async function decryptSecret(payload) {
  if (!payload) return '';
  const parts = String(payload).split(':');
  if (parts.length !== 4 || parts[0] !== 'gcm1') return '';
  try {
    const key = await encryptionKey();
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(parts[1], 'hex'));
    decipher.setAuthTag(Buffer.from(parts[2], 'hex'));
    return Buffer.concat([decipher.update(Buffer.from(parts[3], 'hex')), decipher.final()]).toString('utf8');
  } catch {
    return '';
  }
}

export function maskSecret(value) {
  const raw = String(value || '');
  if (!raw) return '';
  if (raw.length <= 4) return '••••';
  return `••••••••${raw.slice(-4)}`;
}

export function maskPhone(value) {
  const raw = String(value || '');
  if (raw.length <= 6) return raw;
  return `${raw.slice(0, 4)}•••${raw.slice(-3)}`;
}

/** Meta webhook signature: sha256=HMAC_SHA256(appSecret, rawBody). */
export function computeWebhookSignature(rawBody, appSecret) {
  return `sha256=${crypto.createHmac('sha256', String(appSecret)).update(rawBody).digest('hex')}`;
}

export function verifyWebhookSignature(rawBody, headerValue, appSecret) {
  if (!appSecret || !headerValue) return false;
  const expected = computeWebhookSignature(rawBody, appSecret);
  return safeEqual(expected, headerValue);
}
