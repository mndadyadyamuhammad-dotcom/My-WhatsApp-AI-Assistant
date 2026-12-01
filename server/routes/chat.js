import express from 'express';
import { asyncHandler, badRequest, vInt, vString } from '../http.js';
import { requireAuth, rateLimit } from '../middleware.js';
import { generateReply } from '../services/gemini.js';

/**
 * Dashboard AI playground. Authenticated and rate limited so the stored
 * Gemini key cannot be abused. Reports 503 when Gemini is not configured.
 */
export function createChatRouter({ store }) {
  const router = express.Router();
  const limiter = rateLimit({ windowMs: 60 * 1000, max: 20, scope: 'chat' });

  router.post('/chat', requireAuth, limiter, asyncHandler(async (req, res) => {
    const message = vString(req.body?.message, 'Message', { min: 1, max: 4000 });
    const gemini = await store.geminiConfig();
    const ai = await store.getAiSettings();
    if (!gemini.apiKey) {
      res.status(503).json({
        error: {
          message: 'Gemini is not configured. Add GEMINI_API_KEY or save a key in Settings → Integrations.',
          status: 503,
          code: 'gemini_not_configured',
        },
      });
      return;
    }

    const history = Array.isArray(req.body?.history)
      ? req.body.history
          .slice(-20)
          .map((turn) => ({
            role: turn?.role === 'assistant' || turn?.role === 'model' ? 'assistant' : 'user',
            text: String(turn?.text || turn?.content || '').slice(0, 4000),
          }))
          .filter((turn) => turn.text)
      : [];

    const reply = await generateReply({
      apiKey: gemini.apiKey,
      model: ai.model || gemini.model,
      systemPrompt: ai.systemPrompt,
      history: [...history, { role: 'user', text: message }],
      temperature: ai.temperature,
      maxOutputTokens: ai.maxOutputTokens,
    });

    await store.logActivity({
      actor: req.admin.email,
      actorId: req.admin.id,
      action: 'ai.playground',
      entity: 'chat',
      detail: `Test prompt answered with ${reply.model}`,
      ip: req.ip,
    });

    res.json({
      reply: reply.text,
      model: reply.model,
      provider: 'google-gemini',
      usage: reply.tokens,
      createdAt: new Date().toISOString(),
    });
  }));

  return router;
}

export { vInt };
