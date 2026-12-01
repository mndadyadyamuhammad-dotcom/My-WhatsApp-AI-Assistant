import express from 'express';
import { asyncHandler, badRequest, conflict, notFound, vEmail, vPhone, vString, vStringArray, vEnum } from '../http.js';
import { requireAuth } from '../middleware.js';

export function createContactsRouter({ store }) {
  const router = express.Router();

  router.get('/contacts', requireAuth, asyncHandler(async (req, res) => {
    const contacts = await store.listContacts({
      search: req.query.search || '',
      status: req.query.status || '',
      limit: Math.min(Number(req.query.limit) || 200, 500),
    });
    res.json({ contacts });
  }));

  router.post('/contacts', requireAuth, asyncHandler(async (req, res) => {
    const phone = vPhone(req.body?.phone);
    const name = vString(req.body?.name, 'Name', { min: 1, max: 80 });
    if (await store.findContactByPhone(phone)) throw conflict('A contact with that phone number already exists');
    const contact = await store.createContact({
      name,
      phone,
      email: req.body?.email ? vEmail(req.body.email) : '',
      company: vString(req.body?.company, 'Company', { max: 120, required: false }),
      tags: req.body?.tags ? vStringArray(req.body.tags, 'Tags', { max: 10 }) : [],
      notes: vString(req.body?.notes, 'Notes', { max: 2000, required: false }),
      status: vEnum(req.body?.status, 'Status', ['active', 'restricted', 'blocked'], 'active'),
      source: 'dashboard',
    });
    await store.logActivity({
      actor: req.admin.email,
      actorId: req.admin.id,
      action: 'contact.created',
      entity: `contact:${contact.id}`,
      detail: `Added ${contact.name} (${contact.phone})`,
      ip: req.ip,
    });
    res.status(201).json({ contact });
  }));

  router.get('/contacts/:id', requireAuth, asyncHandler(async (req, res) => {
    const contact = await store.getContact(req.params.id);
    if (!contact) throw notFound('Contact not found');
    const conversation = await store.findConversationByPhone(contact.phone);
    const messages = conversation ? await store.conversationMessages(conversation.id, 100) : [];
    res.json({ contact, conversation, messages });
  }));

  router.put('/contacts/:id', requireAuth, asyncHandler(async (req, res) => {
    const contact = await store.getContact(req.params.id);
    if (!contact) throw notFound('Contact not found');
    const patch = {};
    if (req.body?.name !== undefined) patch.name = vString(req.body.name, 'Name', { min: 1, max: 80 });
    if (req.body?.phone !== undefined) {
      const phone = vPhone(req.body.phone);
      const existing = await store.findContactByPhone(phone);
      if (existing && existing.id !== contact.id) throw conflict('Another contact already uses that phone number');
      patch.phone = phone;
    }
    if (req.body?.email !== undefined) patch.email = req.body.email ? vEmail(req.body.email) : '';
    if (req.body?.company !== undefined) patch.company = vString(req.body.company, 'Company', { max: 120, required: false });
    if (req.body?.notes !== undefined) patch.notes = vString(req.body.notes, 'Notes', { max: 2000, required: false });
    if (req.body?.tags !== undefined) patch.tags = vStringArray(req.body.tags, 'Tags', { max: 10 });
    if (req.body?.status !== undefined) patch.status = vEnum(req.body.status, 'Status', ['active', 'restricted', 'blocked'], 'active');
    if (!Object.keys(patch).length) throw badRequest('No supported fields were provided');

    const updated = await store.updateContact(contact.id, patch);
    if (patch.name || patch.phone) {
      const conversation = await store.findConversationByPhone(contact.phone);
      if (conversation) {
        await store.updateConversation(conversation.id, {
          ...(patch.name ? { contactName: patch.name } : {}),
          ...(patch.phone ? { phone: patch.phone } : {}),
        });
      }
    }
    await store.logActivity({
      actor: req.admin.email,
      actorId: req.admin.id,
      action: 'contact.updated',
      entity: `contact:${contact.id}`,
      detail: `Updated ${updated.name || updated.phone}`,
      ip: req.ip,
    });
    res.json({ contact: updated });
  }));

  router.delete('/contacts/:id', requireAuth, asyncHandler(async (req, res) => {
    const contact = await store.getContact(req.params.id);
    if (!contact) throw notFound('Contact not found');
    await store.deleteContact(contact.id);
    await store.logActivity({
      actor: req.admin.email,
      actorId: req.admin.id,
      action: 'contact.deleted',
      entity: `contact:${contact.id}`,
      detail: `Removed ${contact.name || contact.phone}`,
      ip: req.ip,
      level: 'warn',
    });
    res.json({ ok: true });
  }));

  return router;
}
