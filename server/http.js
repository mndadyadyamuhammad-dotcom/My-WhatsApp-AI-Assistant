/** HTTP helpers: typed errors, async wrapper and input validation. */

export class HttpError extends Error {
  constructor(status, message, details) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

export const badRequest = (message, details) => new HttpError(400, message, details);
export const unauthorized = (message = 'Authentication required') => new HttpError(401, message);
export const forbidden = (message = 'You do not have permission to perform this action') => new HttpError(403, message);
export const notFound = (message = 'Resource not found') => new HttpError(404, message);
export const conflict = (message, details) => new HttpError(409, message, details);
export const tooMany = (message = 'Too many requests. Please slow down.') => new HttpError(429, message);

export function asyncHandler(fn) {
  return (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
}

export function vString(value, name, { min = 0, max = 4000, required = true } = {}) {
  if (value === undefined || value === null || value === '') {
    if (required) throw badRequest(`${name} is required`);
    return undefined;
  }
  if (typeof value !== 'string') throw badRequest(`${name} must be text`);
  const out = value.trim();
  if (out.length < min) throw badRequest(`${name} must be at least ${min} characters`);
  if (out.length > max) throw badRequest(`${name} must be at most ${max} characters`);
  return out;
}

export function vEmail(value, name = 'email', { required = true } = {}) {
  const raw = vString(value, name, { required, max: 254 });
  if (raw === undefined) return undefined;
  const out = raw.toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(out)) throw badRequest(`${name} must be a valid email address`);
  return out;
}

export function vPassword(value, name = 'password', { min = 10, max = 200 } = {}) {
  const raw = vString(value, name, { min, max });
  if (!/[A-Za-z]/.test(raw) || !/[0-9]/.test(raw)) {
    throw badRequest(`${name} must contain at least one letter and one number`);
  }
  return raw;
}

/** Normalises a phone number to E.164-ish form (+digits, 8..16 total digits). */
export function vPhone(value, name = 'phone') {
  const raw = vString(value, name, { min: 5, max: 30 });
  const cleaned = raw.replace(/[\s()\-.]/g, '');
  if (!/^\+?[1-9]\d{6,15}$/.test(cleaned)) {
    throw badRequest(`${name} must be a valid international number, e.g. +15551234567`);
  }
  return cleaned.startsWith('+') ? cleaned : `+${cleaned}`;
}

export function vBoolean(value, name, fallback = false) {
  if (value === undefined || value === null || value === '') return fallback;
  if (typeof value === 'boolean') return value;
  if (value === 'true' || value === 1 || value === '1') return true;
  if (value === 'false' || value === 0 || value === '0') return false;
  throw badRequest(`${name} must be true or false`);
}

export function vInt(value, name, { min = -1e9, max = 1e9, fallback } = {}) {
  if (value === undefined || value === null || value === '') {
    if (fallback !== undefined) return fallback;
    throw badRequest(`${name} is required`);
  }
  const n = Number(value);
  if (!Number.isFinite(n) || !Number.isInteger(n)) throw badRequest(`${name} must be a whole number`);
  if (n < min || n > max) throw badRequest(`${name} must be between ${min} and ${max}`);
  return n;
}

export function vFloat(value, name, { min = -1e9, max = 1e9, fallback } = {}) {
  if (value === undefined || value === null || value === '') {
    if (fallback !== undefined) return fallback;
    throw badRequest(`${name} is required`);
  }
  const n = Number(value);
  if (!Number.isFinite(n)) throw badRequest(`${name} must be a number`);
  if (n < min || n > max) throw badRequest(`${name} must be between ${min} and ${max}`);
  return n;
}

export function vEnum(value, name, allowed, fallback) {
  if (value === undefined || value === null || value === '') {
    if (fallback !== undefined) return fallback;
    throw badRequest(`${name} is required`);
  }
  if (!allowed.includes(value)) throw badRequest(`${name} must be one of: ${allowed.join(', ')}`);
  return value;
}

export function vTime(value, name) {
  const raw = vString(value, name, { max: 5 });
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(raw)) throw badRequest(`${name} must be a 24-hour time like 09:00`);
  return raw;
}

export function vStringArray(value, name, { max = 20, itemMax = 64 } = {}) {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) throw badRequest(`${name} must be a list`);
  if (value.length > max) throw badRequest(`${name} must contain at most ${max} items`);
  return value.map((item, index) => vString(item, `${name}[${index}]`, { max: itemMax }));
}
