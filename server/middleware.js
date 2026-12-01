import { sha256 } from './security.js';
import { config } from './config.js';
import { HttpError, unauthorized, forbidden, tooMany } from './http.js';

/* ------------------------------ rate limiting ------------------------------ */

const buckets = new Map();

export function rateLimit({ windowMs = 60_000, max = 120, scope = 'default', keyFn } = {}) {
  return (req, res, next) => {
    const key = `${scope}:${keyFn ? keyFn(req) : req.ip}`;
    const now = Date.now();
    const entry = buckets.get(key);
    if (!entry || entry.resetAt <= now) {
      buckets.set(key, { count: 1, resetAt: now + windowMs });
      return next();
    }
    entry.count += 1;
    if (entry.count > max) {
      res.setHeader('Retry-After', Math.ceil((entry.resetAt - now) / 1000));
      return next(tooMany());
    }
    return next();
  };
}

export function resetRateLimits() {
  buckets.clear();
}

/* --------------------------------- cookies -------------------------------- */

export function parseCookies(req) {
  const header = req.headers.cookie || '';
  const out = {};
  for (const part of header.split(';')) {
    const index = part.indexOf('=');
    if (index === -1) continue;
    const name = part.slice(0, index).trim();
    const value = part.slice(index + 1).trim();
    if (name) out[name] = decodeURIComponent(value);
  }
  return out;
}

export function isSecureRequest(req) {
  return req.secure || String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim() === 'https';
}

export function setSessionCookie(req, res, token) {
  const parts = [
    `${config.session.cookieName}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${Math.floor(config.session.ttlMs / 1000)}`,
  ];
  if (isSecureRequest(req)) parts.push('Secure');
  res.append('Set-Cookie', parts.join('; '));
}

export function clearSessionCookie(req, res) {
  const parts = [`${config.session.cookieName}=`, 'Path=/', 'HttpOnly', 'SameSite=Lax', 'Max-Age=0'];
  if (isSecureRequest(req)) parts.push('Secure');
  res.append('Set-Cookie', parts.join('; '));
}

/* -------------------------------- sessions -------------------------------- */

export function attachAdmin(store) {
  return async (req, _res, next) => {
    try {
      const token = parseCookies(req)[config.session.cookieName];
      req.admin = null;
      if (token) {
        const session = await store.findSession(sha256(token));
        if (session && new Date(session.expiresAt).getTime() > Date.now()) {
          const admin = await store.findAdminById(session.adminId);
          if (admin) {
            req.admin = { id: admin.id, email: admin.email, name: admin.name, role: admin.role };
            req.sessionToken = token;
          }
        }
      }
      next();
    } catch (error) {
      next(error);
    }
  };
}

export function requireAuth(req, _res, next) {
  if (!req.admin) return next(unauthorized());
  return next();
}

export function requireRole(...roles) {
  return (req, _res, next) => {
    if (!req.admin) return next(unauthorized());
    if (!roles.includes(req.admin.role)) return next(forbidden('Your role does not allow this action'));
    return next();
  };
}

/**
 * CSRF defence: mutating requests must send the custom header and, when the
 * browser supplies an Origin, it must match the request host.
 */
export function csrfProtection(req, _res, next) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  // The Meta Cloud API webhook is a server-to-server callback that cannot send
  // browser CSRF headers; it is authenticated by X-Hub-Signature-256 instead.
  const pathname = String(req.originalUrl || req.url || '').split('?')[0];
  if (pathname === '/webhook') return next();
  const origin = req.headers.origin;
  if (origin) {
    try {
      const originHost = new URL(origin).host;
      if (originHost !== req.headers.host) return next(new HttpError(403, 'Cross-origin request blocked'));
    } catch {
      return next(new HttpError(403, 'Invalid Origin header'));
    }
  }
  if (req.headers['x-appjet-csrf'] !== '1') {
    return next(new HttpError(403, 'Missing CSRF header'));
  }
  return next();
}

/* --------------------------------- errors --------------------------------- */

export function notFoundHandler(req, res) {
  if (req.path.startsWith('/api') || req.path.startsWith('/webhook')) {
    res.status(404).json({ error: { message: 'Endpoint not found', status: 404 } });
    return;
  }
  res.status(404).send('Not found');
}

export function errorHandler(logger) {
  // eslint-disable-next-line no-unused-vars
  return (error, req, res, _next) => {
    const status = error instanceof HttpError ? error.status : error.status || 500;
    if (status >= 500) logger?.error(`${req.method} ${req.originalUrl} → ${error.message}`);
    if (res.headersSent) return;
    res.status(status).json({
      error: {
        message: status >= 500 && !(error instanceof HttpError) ? 'Internal server error' : error.message,
        status,
        ...(error.details ? { details: error.details } : {}),
      },
    });
  };
}
