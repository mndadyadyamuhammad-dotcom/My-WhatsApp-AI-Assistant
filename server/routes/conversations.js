import express from 'express';
import { asyncHandler, badRequest, notFound, vBoolean, vEnum, vString } from '../http.js';
import { requireAuth } from '../middleware.js';
import { sendManualReply } from '../services/automation.js';

export function createConversationsRouter({ store }) {
  const router = express.Router();

  router.get('/conversations', requireAuth, asyncHandler(async (req, res) => {
    const conversations = await store.listConversations({
      search: req.query.search || '',
      status: req.query.status || '',
      limit: Math.min(Number(req.query.limit) || 100, 500),
    });
    res.json({ conversations });
  }));

  router.get('/conversations/:id', requireAuth, asyncHandler(async (req, res) => {
    const conversation = await store.getConversation(req.params.id);
    if (!conversation) throw notFound('Conversation not found');
    const [messages, contact] = await Promise.all([
      store.conversationMessages(conversation.id, 300),
      conversation.contactId ? store.getContact(conversation.contactId) : null,
    ]);
    res.json({ conversation, messages, contact });
  }));

  router.patch('/conversations/:id', requireAuth, asyncHandler(async (req, res) => {
    const conversation = await store.getConversation(req.params.id);
    if (!conversation) throw notFound('Conversation not found');
    const patch = {};
    if (req.body?.status !== undefined) {
      patch.status = vEnum(req.body.status, 'Status', ['active', 'paused', 'closed'], 'active');
    }
    if (req.body?.automation !== undefined) patch.automation = vBoolean(req.body.automation, 'Automation');
    if (!Object.keys(patch).length) throw badRequest('Provide status or automation');
    if (patch.status === 'active' && !('automation' in patch)) patch.automation = true;
    const updated = await store.updateConversation(conversation.id, patch);
    await store.logActivity({
      actor: req.admin.email,
      actorId: req.admin.id,
      action: 'conversation.updated',
      entity: `conversation:${conversation.id}`,
      detail: `Status: ${updated.status}${'automation' in patch ? `, automation: ${updated.automation ? 'on' : 'off'}` : ''}`,
      ip: req.ip,
    });
    res.json({ conversation: updated });
  }));

  router.post('/conversations/:id/read', requireAuth, asyncHandler(async (req, res) => {
    const conversation = await store.getConversation(req.params.id);
    if (!conversation) throw notFound('Conversation not found');
    const updated = await store.updateConversation(conversation.id, { unreadCount: 0 });
    res.json({ conversation: updated });
  }));

  router.post('/conversations/:id/messages', requireAuth, asyncHandler(async (req, res) => {
    const conversation = await store.getConversation(req.params.id);
    if (!conversation) throw notFound('Conversation not found');
    const body = vString(req.body?.body, 'Message', { min: 1, max: 4096 });
    const message = await sendManualReply({ store, conversation, body, admin: req.admin });
    res.status(201).json({ message });
  }));

  router.delete('/conversations/:id', requireAuth, asyncHandler(async (req, res) => {
    const conversation = await store.getConversation(req.params.id);
    if (!conversation) throw notFound('Conversation not found');
    const messages = await store.conversationMessages(conversation.id, 500);
    for (const message of messages) await store.driver.remove('messages', message.id);
    await store.deleteConversation(conversation.id);
    await store.logActivity({
      actor: req.admin.email,
      actorId: req.admin.id,
      action: 'conversation.deleted',
      entity: `conversation:${conversation.id}`,
      detail: `Deleted conversation with ${conversation.phone}`,
      ip: req.ip,
      level: 'warn',
    });
    res.json({ ok: true });
  }));

  return router;
}
