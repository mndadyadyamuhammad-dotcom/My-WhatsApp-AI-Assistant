import express from 'express';
import { asyncHandler, badRequest } from '../http.js';
import { requireAuth, requireRole, rateLimit } from '../middleware.js';
import { testGemini } from '../services/gemini.js';
import { testWhatsApp } from '../services/whatsapp.js';

export function createIntegrationsRouter({ store }) {
  const router = express.Router();
  const testLimiter = rateLimit({ windowMs: 60 * 1000, max: 6, scope: 'integration-test' });

  // Real Gemini call. Never reports success without a live API response.
  router.post('/integrations/gemini/test', requireAuth, requireRole('owner', 'admin'), testLimiter, asyncHandler(async (req, res) => {
    const [gemini, ai] = await Promise.all([store.geminiConfig(), store.getAiSettings()]);
    if (!gemini.apiKey) throw badRequest('Add a Gemini API key in Settings before testing the connection.');
    const model = ai.model || gemini.model;
    const result = await testGemini({ apiKey: gemini.apiKey, model });
    await store.saveIntegrations({ tests: { gemini: { ...result, model } } });
    await store.logActivity({
      actor: req.admin.email,
      actorId: req.admin.id,
      action: result.ok ? 'integration.gemini_verified' : 'integration.gemini_failed',
      entity: 'integration:gemini',
      detail: result.ok ? `Verified ${model} in ${result.latencyMs}ms` : result.error,
      ip: req.ip,
      level: result.ok ? 'info' : 'error',
    });
    res.status(result.ok ? 200 : 502).json({ result });
  }));

  // Real Graph API read of the phone number — proves token and Phone Number ID.
  router.post('/integrations/whatsapp/test', requireAuth, requireRole('owner', 'admin'), testLimiter, asyncHandler(async (req, res) => {
    const whatsapp = await store.whatsappConfig();
    if (!whatsapp.phoneNumberId || !whatsapp.accessToken) {
      throw badRequest('Add the Phone Number ID and access token in Settings before testing WhatsApp.');
    }
    const result = await testWhatsApp({
      phoneNumberId: whatsapp.phoneNumberId,
      accessToken: whatsapp.accessToken,
      apiVersion: whatsapp.apiVersion,
    });
    await store.saveIntegrations({ tests: { whatsapp: result } });
    await store.logActivity({
      actor: req.admin.email,
      actorId: req.admin.id,
      action: result.ok ? 'integration.whatsapp_verified' : 'integration.whatsapp_failed',
      entity: 'integration:whatsapp',
      detail: result.ok ? `Verified ${result.displayPhoneNumber}` : result.error,
      ip: req.ip,
      level: result.ok ? 'info' : 'error',
    });
    res.status(result.ok ? 200 : 502).json({ result });
  }));

  return router;
}
