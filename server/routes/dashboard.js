import express from 'express';
import { asyncHandler } from '../http.js';
import { requireAuth } from '../middleware.js';
import { config } from '../config.js';

export function createDashboardRouter({ store }) {
  const router = express.Router();
  const startedAt = Date.now();

  router.get('/dashboard', requireAuth, asyncHandler(async (_req, res) => {
    const [stats, automation, ai, gemini, whatsapp, integrations, activity] = await Promise.all([
      store.dashboardStats(),
      store.getAutomation(),
      store.getAiSettings(),
      store.geminiConfig(),
      store.whatsappConfig(),
      store.getIntegrations(),
      store.listActivity(8),
    ]);

    const geminiTest = integrations.tests?.gemini || null;
    const whatsappTest = integrations.tests?.whatsapp || null;

    const assistantState = automation.emergencyStop
      ? 'stopped'
      : automation.aiEnabled && gemini.configured
        ? 'online'
        : 'attention';

    res.json({
      stats,
      assistant: {
        state: assistantState,
        aiEnabled: automation.aiEnabled,
        autoReplyEnabled: automation.autoReplyEnabled,
        emergencyStop: automation.emergencyStop,
        operatingHours: automation.operatingHours,
        maxRepliesPerDay: automation.maxRepliesPerDay,
        model: ai.model || gemini.model,
      },
      gemini: {
        configured: gemini.configured,
        source: gemini.source,
        model: ai.model || gemini.model,
        verified: Boolean(geminiTest?.ok),
        lastCheckedAt: geminiTest?.checkedAt || null,
        lastError: geminiTest && !geminiTest.ok ? geminiTest.error : null,
      },
      whatsapp: {
        configured: whatsapp.configured,
        source: whatsapp.source,
        verified: Boolean(whatsappTest?.ok),
        displayPhoneNumber: whatsappTest?.ok ? whatsappTest.displayPhoneNumber : null,
        verifiedName: whatsappTest?.ok ? whatsappTest.verifiedName : null,
        lastCheckedAt: whatsappTest?.checkedAt || null,
        lastError: whatsappTest && !whatsappTest.ok ? whatsappTest.error : null,
        webhookReady: whatsapp.webhookReady,
        signatureReady: whatsapp.signatureReady,
      },
      storage: {
        kind: store.kind,
        remote: store.kind === 'supabase',
        label: store.kind === 'supabase' ? 'Supabase PostgreSQL' : 'Local encrypted store',
      },
      health: {
        status: automation.emergencyStop ? 'degraded' : 'operational',
        uptimeSeconds: Math.round((Date.now() - startedAt) / 1000),
        version: config.version,
        node: process.version,
        checkedAt: new Date().toISOString(),
        checks: {
          api: 'ok',
          storage: 'ok',
          gemini: gemini.configured ? (geminiTest?.ok ? 'ok' : 'unverified') : 'not_configured',
          whatsapp: whatsapp.configured ? (whatsappTest?.ok ? 'ok' : 'unverified') : 'not_configured',
          webhook: whatsapp.webhookReady ? 'configured' : 'not_configured',
          automation: automation.emergencyStop ? 'stopped' : automation.aiEnabled ? 'enabled' : 'disabled',
        },
      },
      recentActivity: activity,
    });
  }));

  return router;
}
