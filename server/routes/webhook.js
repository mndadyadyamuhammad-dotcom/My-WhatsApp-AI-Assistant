import express from 'express';
import { asyncHandler } from '../http.js';
import { safeEqual, verifyWebhookSignature } from '../security.js';
import { parseInboundMessage } from '../services/whatsapp.js';
import { handleIncomingMessage } from '../services/automation.js';
import { logger } from '../logger.js';

/**
 * Meta WhatsApp Cloud API webhook.
 * GET  — verification handshake (hub.challenge).
 * POST — inbound messages and delivery statuses, deduplicated per message ID.
 */
export function createWebhookRouter({ store }) {
  const router = express.Router();

  router.get('/webhook', asyncHandler(async (req, res) => {
    const mode = req.query['hub.mode'];
    const token = req.query['hub.verify_token'];
    const challenge = req.query['hub.challenge'];
    const { verifyToken } = await store.whatsappConfig();

    if (!verifyToken) {
      res.status(503).json({ error: { message: 'WhatsApp verify token is not configured', status: 503 } });
      return;
    }
    if (mode === 'subscribe' && typeof token === 'string' && safeEqual(token, verifyToken)) {
      logger.info('WhatsApp webhook verification succeeded');
      await store.logActivity({
        actor: 'meta',
        action: 'webhook.verified',
        entity: 'webhook',
        detail: 'Meta webhook verification handshake completed',
      });
      res.status(200).type('text/plain').send(String(challenge ?? ''));
      return;
    }
    await store.logActivity({
      actor: 'meta',
      action: 'webhook.verification_failed',
      entity: 'webhook',
      detail: 'Verify token mismatch',
      level: 'warn',
    });
    res.status(403).json({ error: { message: 'Webhook verification failed', status: 403 } });
  }));

  router.post('/webhook', asyncHandler(async (req, res) => {
    const whatsapp = await store.whatsappConfig();
    const rawBody = req.rawBody || Buffer.from(JSON.stringify(req.body || {}));

    if (whatsapp.appSecret) {
      const signature = req.headers['x-hub-signature-256'];
      if (!verifyWebhookSignature(rawBody, signature, whatsapp.appSecret)) {
        await store.logActivity({
          actor: 'meta',
          action: 'webhook.signature_rejected',
          entity: 'webhook',
          detail: 'Invalid X-Hub-Signature-256',
          level: 'error',
        });
        res.status(401).json({ error: { message: 'Invalid webhook signature', status: 401 } });
        return;
      }
    } else {
      logger.warn('WhatsApp app secret not configured — webhook signature verification skipped');
    }

    const payload = req.body || {};
    if (payload.object && payload.object !== 'whatsapp_business_account') {
      res.status(200).json({ received: true, ignored: 'unsupported object' });
      return;
    }

    const results = [];
    for (const entry of payload.entry || []) {
      for (const change of entry.changes || []) {
        const value = change.value || {};
        const contacts = value.contacts || [];

        for (const message of value.messages || []) {
          if (message.id && (await store.hasWebhookEvent(`msg:${message.id}`))) {
            results.push({ id: message.id, duplicate: true });
            continue;
          }
          if (message.id) await store.recordWebhookEvent(`msg:${message.id}`);
          const inbound = parseInboundMessage(message, contacts);
          try {
            const outcome = await handleIncomingMessage({ store, inbound });
            results.push({ id: message.id, ...outcome });
          } catch (error) {
            logger.error(`Inbound processing failed: ${error.message}`);
            await store.logActivity({
              actor: 'system',
              action: 'webhook.processing_failed',
              entity: `message:${message.id || 'unknown'}`,
              detail: error.message,
              level: 'error',
            });
            results.push({ id: message.id, error: error.message });
          }
        }

        for (const status of value.statuses || []) {
          if (!status.id) continue;
          const existing = await store.findMessageByWaId(status.id);
          if (existing) {
            const mapped = ['sent', 'delivered', 'read', 'failed'].includes(status.status) ? status.status : existing.status;
            await store.updateMessage(existing.id, {
              status: mapped,
              ...(status.errors?.[0]?.title ? { error: status.errors[0].title } : {}),
            });
          }
          results.push({ statusId: status.id, status: status.status });
        }
      }
    }

    await store.logActivity({
      actor: 'meta',
      action: 'webhook.received',
      entity: 'webhook',
      detail: `${results.length} event(s) processed`,
    });
    res.status(200).json({ received: true, processed: results.length });
  }));

  return router;
}
