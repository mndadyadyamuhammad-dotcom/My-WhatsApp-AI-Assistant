import express from 'express';
import path from 'node:path';
import fs from 'node:fs';
import { config } from './config.js';
import { logger } from './logger.js';
import { createStore } from './store/index.js';
import { attachAdmin, csrfProtection, errorHandler, notFoundHandler, rateLimit } from './middleware.js';
import { hashPassword } from './security.js';
import { createAuthRouter } from './routes/auth.js';
import { createDashboardRouter } from './routes/dashboard.js';
import { createContactsRouter } from './routes/contacts.js';
import { createConversationsRouter } from './routes/conversations.js';
import { createSettingsRouter } from './routes/settings.js';
import { createIntegrationsRouter } from './routes/integrations.js';
import { createChatRouter } from './routes/chat.js';
import { createWebhookRouter } from './routes/webhook.js';

const startedAt = Date.now();

async function bootstrapAdmin(store) {
  if (!config.bootstrap.email || !config.bootstrap.password) return;
  if ((await store.countAdmins()) > 0) return;
  try {
    await store.createAdmin({
      name: config.bootstrap.name,
      email: config.bootstrap.email,
      passwordHash: await hashPassword(config.bootstrap.password),
      role: 'owner',
    });
    await store.logActivity({
      actor: 'system',
      action: 'admin.bootstrap_env',
      entity: 'admin',
      detail: `Owner account created from environment for ${config.bootstrap.email}`,
    });
    logger.info('Owner administrator created from ADMIN_EMAIL/ADMIN_PASSWORD');
  } catch (error) {
    logger.warn(`Environment administrator bootstrap skipped: ${error.message}`);
  }
}

export async function createApp() {
  const store = await createStore({ logger });
  await bootstrapAdmin(store);

  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'",
    );
    next();
  });

  app.use(express.json({
    limit: '1mb',
    verify: (req, _res, buf) => {
      req.rawBody = buf;
    },
  }));

  app.use(attachAdmin(store));
  app.use(csrfProtection);
  app.use('/api', rateLimit({ windowMs: 60_000, max: 300, scope: 'api' }));

  /* ------------------------------- public ------------------------------- */

  app.get('/health', (req, res) => {
    res.json({
      status: 'ok',
      service: 'abumusa-ai',
      version: config.version,
      storage: store.kind,
      uptimeSeconds: Math.round((Date.now() - startedAt) / 1000),
      timestamp: new Date().toISOString(),
    });
  });

  app.get('/api', (req, res) => {
    res.json({
      name: 'ABUMUSA AI',
      description: 'Intelligent WhatsApp assistant API',
      version: config.version,
      status: 'online',
      storage: store.kind,
      authentication: 'Session cookie + X-Appjet-CSRF header on mutating requests',
      endpoints: {
        public: ['GET /health', 'GET /api', 'GET /webhook', 'POST /webhook'],
        auth: ['GET /api/auth/me', 'POST /api/auth/setup', 'POST /api/auth/login', 'POST /api/auth/logout', 'POST /api/auth/password', 'GET /api/auth/admins'],
        dashboard: ['GET /api/dashboard'],
        chat: ['POST /api/chat'],
        contacts: ['GET /api/contacts', 'POST /api/contacts', 'GET /api/contacts/:id', 'PUT /api/contacts/:id', 'DELETE /api/contacts/:id'],
        conversations: [
          'GET /api/conversations',
          'GET /api/conversations/:id',
          'PATCH /api/conversations/:id',
          'POST /api/conversations/:id/messages',
          'POST /api/conversations/:id/read',
          'DELETE /api/conversations/:id',
        ],
        settings: [
          'GET /api/settings',
          'PUT /api/settings/ai',
          'PUT /api/settings/automation',
          'POST /api/automation/emergency-stop',
          'PUT /api/settings/integrations/gemini',
          'PUT /api/settings/integrations/whatsapp',
          'GET /api/activity',
        ],
        integrations: ['POST /api/integrations/gemini/test', 'POST /api/integrations/whatsapp/test'],
      },
    });
  });

  app.use(createWebhookRouter({ store }));

  /* -------------------------------- admin -------------------------------- */

  app.use('/api/auth', createAuthRouter({ store }));
  app.use('/api', createDashboardRouter({ store }));
  app.use('/api', createContactsRouter({ store }));
  app.use('/api', createConversationsRouter({ store }));
  app.use('/api', createSettingsRouter({ store }));
  app.use('/api', createIntegrationsRouter({ store }));
  app.use('/api', createChatRouter({ store }));

  /* -------------------------------- client -------------------------------- */

  const indexHtml = path.join(config.distDir, 'index.html');
  if (fs.existsSync(indexHtml)) {
    app.use(express.static(config.distDir, {
      index: false,
      setHeaders: (res, filePath) => {
        if (filePath.includes(`${path.sep}assets${path.sep}`)) {
          res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
        }
      },
    }));
    app.use((req, res, next) => {
      if (req.method !== 'GET' && req.method !== 'HEAD') return next();
      if (req.path.startsWith('/api') || req.path.startsWith('/webhook')) return next();
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(indexHtml);
    });
  } else {
    app.get('/', (req, res) => {
      res.status(503).type('text/plain').send('ABUMUSA AI client bundle not built. Run "npm run build".');
    });
  }

  app.use(notFoundHandler);
  app.use(errorHandler(logger));

  const timer = setInterval(() => {
    store.purgeExpiredSessions().catch((error) => logger.warn(`Session purge failed: ${error.message}`));
  }, 60 * 60 * 1000);
  timer.unref?.();

  return { app, store };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname);
if (isMain) {
  const { app } = await createApp();
  app.listen(config.port, config.host, () => {
    logger.info(`ABUMUSA AI listening on http://${config.host}:${config.port} (${config.nodeEnv})`);
  });
}
