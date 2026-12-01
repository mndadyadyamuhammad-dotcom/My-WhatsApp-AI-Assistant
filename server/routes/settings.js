import express from 'express';
import { asyncHandler, badRequest, vBoolean, vEnum, vFloat, vInt, vString, vStringArray, vTime } from '../http.js';
import { requireAuth, requireRole } from '../middleware.js';
import { encryptSecret, maskSecret } from '../security.js';
import { config, GEMINI_MODELS } from '../config.js';

export function createSettingsRouter({ store }) {
  const router = express.Router();

  router.get('/settings', requireAuth, asyncHandler(async (req, res) => {
    const [ai, automation, gemini, whatsapp, integrations] = await Promise.all([
      store.getAiSettings(),
      store.getAutomation(),
      store.geminiConfig(),
      store.whatsappConfig(),
      store.getIntegrations(),
    ]);
    const baseUrl = `${req.protocol}://${req.get('host')}`;
    res.json({
      ai: { ...ai, model: ai.model || gemini.model },
      automation,
      integrations: {
        gemini: {
          configured: gemini.configured,
          source: gemini.source,
          model: gemini.model,
          apiKeyMasked: maskSecret(gemini.apiKey),
          models: GEMINI_MODELS,
        },
        whatsapp: {
          configured: whatsapp.configured,
          source: whatsapp.source,
          phoneNumberId: whatsapp.phoneNumberId,
          businessAccountId: whatsapp.businessAccountId,
          apiVersion: whatsapp.apiVersion,
          accessTokenMasked: maskSecret(whatsapp.accessToken),
          verifyTokenMasked: maskSecret(whatsapp.verifyToken),
          appSecretMasked: maskSecret(whatsapp.appSecret),
          webhookReady: whatsapp.webhookReady,
          signatureReady: whatsapp.signatureReady,
        },
        tests: integrations.tests || {},
      },
      webhook: {
        path: '/webhook',
        url: `${baseUrl}/webhook`,
        verifyTokenSet: whatsapp.webhookReady,
        signatureReady: whatsapp.signatureReady,
      },
      storage: {
        kind: store.kind,
        remote: store.kind === 'supabase',
        label: store.kind === 'supabase' ? 'Supabase PostgreSQL' : 'Local JSON store (data/store.json)',
        supabaseUrlConfigured: Boolean(config.env.supabase.url),
        databaseUrlConfigured: Boolean(config.env.supabase.databaseUrl),
      },
      app: {
        name: 'ABUMUSA AI',
        version: config.version,
        environment: config.nodeEnv,
        node: process.version,
      },
      security: {
        sessionTtlDays: Math.round(config.session.ttlMs / 86400000),
        passwordMinLength: 10,
        csrfProtection: 'enabled',
        rateLimiting: 'enabled',
        secretStorage: 'AES-256-GCM',
      },
    });
  }));

  router.put('/settings/ai', requireAuth, requireRole('owner', 'admin'), asyncHandler(async (req, res) => {
    const patch = {};
    if (req.body?.systemPrompt !== undefined) patch.systemPrompt = vString(req.body.systemPrompt, 'System prompt', { min: 10, max: 4000 });
    if (req.body?.model !== undefined) patch.model = vString(req.body.model, 'Model', { min: 1, max: 80 });
    if (req.body?.temperature !== undefined) patch.temperature = vFloat(req.body.temperature, 'Temperature', { min: 0, max: 2 });
    if (req.body?.maxOutputTokens !== undefined) patch.maxOutputTokens = vInt(req.body.maxOutputTokens, 'Max output tokens', { min: 64, max: 8192 });
    if (req.body?.historyLimit !== undefined) patch.historyLimit = vInt(req.body.historyLimit, 'History limit', { min: 0, max: 40 });
    if (!Object.keys(patch).length) throw badRequest('No AI settings were provided');
    const ai = await store.saveAiSettings(patch);
    await store.logActivity({
      actor: req.admin.email,
      actorId: req.admin.id,
      action: 'settings.ai_updated',
      entity: 'settings:ai',
      detail: Object.keys(patch).join(', '),
      ip: req.ip,
    });
    res.json({ ai });
  }));

  router.put('/settings/automation', requireAuth, requireRole('owner', 'admin'), asyncHandler(async (req, res) => {
    const patch = {};
    if (req.body?.aiEnabled !== undefined) patch.aiEnabled = vBoolean(req.body.aiEnabled, 'AI automation');
    if (req.body?.autoReplyEnabled !== undefined) patch.autoReplyEnabled = vBoolean(req.body.autoReplyEnabled, 'Automatic replies');
    if (req.body?.emergencyStop !== undefined) patch.emergencyStop = vBoolean(req.body.emergencyStop, 'Emergency stop');
    if (req.body?.maxRepliesPerDay !== undefined) patch.maxRepliesPerDay = vInt(req.body.maxRepliesPerDay, 'Max replies per day', { min: 0, max: 5000 });
    if (req.body?.replyDelayMs !== undefined) patch.replyDelayMs = vInt(req.body.replyDelayMs, 'Reply delay', { min: 0, max: 60000 });
    if (req.body?.fallbackMessage !== undefined) patch.fallbackMessage = vString(req.body.fallbackMessage, 'Fallback message', { max: 1000, required: false });
    if (req.body?.restrictedContacts !== undefined) patch.restrictedContacts = vStringArray(req.body.restrictedContacts, 'Restricted contacts', { max: 100 });
    if (req.body?.operatingHours !== undefined) {
      const hours = req.body.operatingHours || {};
      patch.operatingHours = {
        enabled: vBoolean(hours.enabled, 'Operating hours'),
        start: vTime(hours.start ?? '09:00', 'Start time'),
        end: vTime(hours.end ?? '18:00', 'End time'),
        timezone: vString(hours.timezone ?? 'UTC', 'Timezone', { min: 1, max: 64 }),
        days: Array.isArray(hours.days)
          ? hours.days.map((day) => vInt(day, 'Day', { min: 0, max: 6 }))
          : [1, 2, 3, 4, 5],
      };
    }
    if (!Object.keys(patch).length) throw badRequest('No automation settings were provided');
    const automation = await store.saveAutomation(patch);
    await store.logActivity({
      actor: req.admin.email,
      actorId: req.admin.id,
      action: patch.emergencyStop === true ? 'automation.emergency_stop' : 'settings.automation_updated',
      entity: 'settings:automation',
      detail: Object.keys(patch).join(', '),
      ip: req.ip,
      level: patch.emergencyStop === true ? 'warn' : 'info',
    });
    res.json({ automation });
  }));

  router.post('/automation/emergency-stop', requireAuth, requireRole('owner', 'admin'), asyncHandler(async (req, res) => {
    if (req.body?.active === undefined) throw badRequest('Provide active: true or false');
    const active = vBoolean(req.body.active, 'Emergency stop');
    const automation = await store.saveAutomation({ emergencyStop: active });
    await store.logActivity({
      actor: req.admin.email,
      actorId: req.admin.id,
      action: active ? 'automation.emergency_stop' : 'automation.resumed',
      entity: 'settings:automation',
      detail: active ? 'All automated replies halted' : 'Automated replies re-enabled',
      ip: req.ip,
      level: active ? 'warn' : 'info',
    });
    res.json({ automation });
  }));

  router.put('/settings/integrations/gemini', requireAuth, requireRole('owner'), asyncHandler(async (req, res) => {
    const patch = { gemini: {}, tests: { gemini: null } };
    if (req.body?.model !== undefined) patch.gemini.model = vString(req.body.model, 'Model', { min: 1, max: 80 });
    if (req.body?.clearApiKey) patch.gemini.apiKeyEnc = '';
    else if (typeof req.body?.apiKey === 'string' && req.body.apiKey.trim()) {
      patch.gemini.apiKeyEnc = await encryptSecret(vString(req.body.apiKey, 'Gemini API key', { min: 20, max: 200 }));
    }
    const integrations = await store.saveIntegrations(patch);
    const gemini = await store.geminiConfig();
    await store.logActivity({
      actor: req.admin.email,
      actorId: req.admin.id,
      action: 'settings.gemini_updated',
      entity: 'settings:integrations',
      detail: 'Gemini configuration saved; connection test reset',
      ip: req.ip,
    });
    res.json({
      gemini: {
        configured: gemini.configured,
        source: gemini.source,
        model: gemini.model,
        apiKeyMasked: maskSecret(gemini.apiKey),
      },
      tests: integrations.tests,
    });
  }));

  router.put('/settings/integrations/whatsapp', requireAuth, requireRole('owner'), asyncHandler(async (req, res) => {
    const patch = { whatsapp: {}, tests: { whatsapp: null } };
    const plain = (field) => vString(req.body[field], field, { min: 1, max: 400 });
    if (req.body?.phoneNumberId !== undefined) patch.whatsapp.phoneNumberId = vString(req.body.phoneNumberId, 'Phone Number ID', { max: 60, required: false });
    if (req.body?.businessAccountId !== undefined) patch.whatsapp.businessAccountId = vString(req.body.businessAccountId, 'Business Account ID', { max: 60, required: false });
    if (req.body?.apiVersion !== undefined) patch.whatsapp.apiVersion = vEnum(req.body.apiVersion, 'API version', ['v19.0', 'v20.0', 'v21.0', 'v22.0', 'v23.0'], 'v21.0');
    if (req.body?.clearAccessToken) patch.whatsapp.accessTokenEnc = '';
    else if (typeof req.body?.accessToken === 'string' && req.body.accessToken.trim()) patch.whatsapp.accessTokenEnc = await encryptSecret(plain('accessToken'));
    if (req.body?.clearVerifyToken) patch.whatsapp.verifyTokenEnc = '';
    else if (typeof req.body?.verifyToken === 'string' && req.body.verifyToken.trim()) patch.whatsapp.verifyTokenEnc = await encryptSecret(plain('verifyToken'));
    if (req.body?.clearAppSecret) patch.whatsapp.appSecretEnc = '';
    else if (typeof req.body?.appSecret === 'string' && req.body.appSecret.trim()) patch.whatsapp.appSecretEnc = await encryptSecret(plain('appSecret'));

    const integrations = await store.saveIntegrations(patch);
    const whatsapp = await store.whatsappConfig();
    await store.logActivity({
      actor: req.admin.email,
      actorId: req.admin.id,
      action: 'settings.whatsapp_updated',
      entity: 'settings:integrations',
      detail: 'WhatsApp Cloud API configuration saved; connection test reset',
      ip: req.ip,
    });
    res.json({
      whatsapp: {
        configured: whatsapp.configured,
        source: whatsapp.source,
        phoneNumberId: whatsapp.phoneNumberId,
        businessAccountId: whatsapp.businessAccountId,
        apiVersion: whatsapp.apiVersion,
        accessTokenMasked: maskSecret(whatsapp.accessToken),
        verifyTokenMasked: maskSecret(whatsapp.verifyToken),
        appSecretMasked: maskSecret(whatsapp.appSecret),
        webhookReady: whatsapp.webhookReady,
        signatureReady: whatsapp.signatureReady,
      },
      tests: integrations.tests,
    });
  }));

  router.get('/activity', requireAuth, asyncHandler(async (req, res) => {
    const limit = Math.min(Number(req.query.limit) || 50, 200);
    const activity = await store.listActivity(limit);
    res.json({ activity });
  }));

  return router;
}
