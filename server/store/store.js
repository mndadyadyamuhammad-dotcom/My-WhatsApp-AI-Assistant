import { config } from '../config.js';
import { decryptSecret, encryptSecret } from '../security.js';

export const AI_DEFAULTS = {
  systemPrompt:
    'You are ABUMUSA AI, the intelligent WhatsApp assistant for this business. Reply professionally, warmly and concisely (under 900 characters). Answer in the language the customer uses. Never invent prices, availability or policies you were not given. If you are unsure or the request needs a human, say so and offer to hand over to the team.',
  model: '',
  temperature: 0.7,
  maxOutputTokens: 600,
  historyLimit: 12,
};

export const AUTOMATION_DEFAULTS = {
  aiEnabled: true,
  autoReplyEnabled: true,
  emergencyStop: false,
  operatingHours: {
    enabled: false,
    start: '09:00',
    end: '18:00',
    timezone: 'UTC',
    days: [1, 2, 3, 4, 5],
  },
  maxRepliesPerDay: 50,
  replyDelayMs: 0,
  restrictedContacts: [],
  fallbackMessage: 'Thank you for your message. A member of our team will reply to you shortly.',
};

export const INTEGRATION_DEFAULTS = {
  gemini: { apiKeyEnc: '', model: '' },
  whatsapp: {
    phoneNumberId: '',
    businessAccountId: '',
    accessTokenEnc: '',
    verifyTokenEnc: '',
    appSecretEnc: '',
    apiVersion: '',
  },
  tests: { gemini: null, whatsapp: null },
};

function mergeDeep(base, patch) {
  const out = Array.isArray(base) ? [...base] : { ...base };
  for (const [key, value] of Object.entries(patch || {})) {
    if (value && typeof value === 'object' && !Array.isArray(value) && base?.[key] && typeof base[key] === 'object' && !Array.isArray(base[key])) {
      out[key] = mergeDeep(base[key], value);
    } else {
      out[key] = value;
    }
  }
  return out;
}

function normalisePhone(phone) {
  return String(phone || '').replace(/[^\d+]/g, '');
}

export class Store {
  constructor(driver) {
    this.driver = driver;
    this.kind = driver.kind;
  }

  /* ------------------------------ settings ------------------------------ */

  async getSetting(key, defaults) {
    const rows = await this.driver.select('settings', { key }, { limit: 1, orderBy: null });
    return mergeDeep(defaults, rows[0]?.value || {});
  }

  async setSetting(key, value) {
    await this.driver.upsert('settings', 'key', { key, value, updatedAt: new Date().toISOString() });
    return value;
  }

  getAiSettings() {
    return this.getSetting('ai', AI_DEFAULTS);
  }

  async saveAiSettings(patch) {
    const current = await this.getAiSettings();
    const next = mergeDeep(current, patch);
    await this.setSetting('ai', next);
    return next;
  }

  getAutomation() {
    return this.getSetting('automation', AUTOMATION_DEFAULTS);
  }

  async saveAutomation(patch) {
    const current = await this.getAutomation();
    const next = mergeDeep(current, patch);
    await this.setSetting('automation', next);
    return next;
  }

  async getIntegrations() {
    return this.getSetting('integrations', INTEGRATION_DEFAULTS);
  }

  async saveIntegrations(patch) {
    const current = await this.getIntegrations();
    const next = mergeDeep(current, patch);
    await this.setSetting('integrations', next);
    return next;
  }

  /** Resolves the effective Gemini credentials (environment wins over stored). */
  async geminiConfig() {
    const integrations = await this.getIntegrations();
    const stored = integrations.gemini || {};
    const storedKey = await decryptSecret(stored.apiKeyEnc);
    const apiKey = config.env.gemini.apiKey || storedKey;
    const model = stored.model || config.env.gemini.model;
    const source = config.env.gemini.apiKey ? 'environment' : storedKey ? 'dashboard' : 'none';
    return { apiKey, model, source, configured: Boolean(apiKey && model) };
  }

  /** Resolves the effective WhatsApp Cloud API credentials. */
  async whatsappConfig() {
    const integrations = await this.getIntegrations();
    const stored = integrations.whatsapp || {};
    const env = config.env.whatsapp;
    const pick = (envValue, storedValue) => envValue || storedValue || '';
    const accessToken = pick(env.accessToken, await decryptSecret(stored.accessTokenEnc));
    const verifyToken = pick(env.verifyToken, await decryptSecret(stored.verifyTokenEnc));
    const appSecret = pick(env.appSecret, await decryptSecret(stored.appSecretEnc));
    const phoneNumberId = pick(env.phoneNumberId, stored.phoneNumberId);
    const businessAccountId = pick(env.businessAccountId, stored.businessAccountId);
    const apiVersion = pick(env.apiVersion, stored.apiVersion) || 'v21.0';
    const source = env.accessToken || env.phoneNumberId ? 'environment' : accessToken ? 'dashboard' : 'none';
    return {
      phoneNumberId,
      businessAccountId,
      accessToken,
      verifyToken,
      appSecret,
      apiVersion,
      source,
      configured: Boolean(phoneNumberId && accessToken),
      webhookReady: Boolean(verifyToken),
      signatureReady: Boolean(appSecret),
    };
  }

  /* ------------------------------- admins ------------------------------- */

  countAdmins() {
    return this.driver.count('admins');
  }

  listAdmins() {
    return this.driver.select('admins', {}, { limit: 100, orderBy: 'createdAt', direction: 'asc' });
  }

  async findAdminByEmail(email) {
    const rows = await this.driver.select('admins', { email: String(email).toLowerCase() }, { limit: 1, orderBy: null });
    return rows[0] || null;
  }

  async findAdminById(id) {
    const rows = await this.driver.select('admins', { id }, { limit: 1, orderBy: null });
    return rows[0] || null;
  }

  createAdmin(data) {
    return this.driver.insert('admins', {
      id: undefined,
      email: String(data.email).toLowerCase(),
      name: data.name,
      passwordHash: data.passwordHash,
      role: data.role || 'admin',
      createdAt: new Date().toISOString(),
      lastLoginAt: null,
    });
  }

  updateAdmin(id, patch) {
    return this.driver.update('admins', id, patch);
  }

  deleteAdmin(id) {
    return this.driver.remove('admins', id);
  }

  /* ------------------------------ sessions ------------------------------ */

  createSession(data) {
    return this.driver.insert('sessions', {
      tokenHash: data.tokenHash,
      adminId: data.adminId,
      ip: data.ip || '',
      userAgent: data.userAgent || '',
      createdAt: new Date().toISOString(),
      expiresAt: data.expiresAt,
    });
  }

  async findSession(tokenHash) {
    const rows = await this.driver.select('sessions', { tokenHash }, { limit: 1, orderBy: null });
    return rows[0] || null;
  }

  deleteSession(tokenHash) {
    return this.driver.select('sessions', { tokenHash }, { limit: 1, orderBy: null }).then(async (rows) => {
      if (!rows[0]) return false;
      return this.driver.remove('sessions', rows[0].id);
    });
  }

  async deleteSessionsForAdmin(adminId) {
    const rows = await this.driver.select('sessions', { adminId }, { limit: 200, orderBy: null });
    for (const row of rows) await this.driver.remove('sessions', row.id);
    return rows.length;
  }

  async purgeExpiredSessions() {
    const rows = await this.driver.select('sessions', {}, { limit: 1000, orderBy: 'expiresAt', direction: 'asc' });
    const now = new Date().toISOString();
    let removed = 0;
    for (const row of rows) {
      if (row.expiresAt && row.expiresAt < now) {
        await this.driver.remove('sessions', row.id);
        removed += 1;
      }
    }
    return removed;
  }

  /* ------------------------------ contacts ------------------------------ */

  async listContacts({ search = '', status = '', limit = 200 } = {}) {
    const rows = await this.driver.select('contacts', {}, { limit: 2000, orderBy: 'createdAt', direction: 'desc' });
    const term = String(search || '').trim().toLowerCase();
    return rows
      .filter((row) => (status ? row.status === status : true))
      .filter((row) => {
        if (!term) return true;
        return [row.name, row.phone, row.email, row.company, ...(row.tags || [])]
          .filter(Boolean)
          .some((value) => String(value).toLowerCase().includes(term));
      })
      .slice(0, limit);
  }

  async getContact(id) {
    const rows = await this.driver.select('contacts', { id }, { limit: 1, orderBy: null });
    return rows[0] || null;
  }

  async findContactByPhone(phone) {
    const rows = await this.driver.select('contacts', { phone: normalisePhone(phone) }, { limit: 1, orderBy: null });
    return rows[0] || null;
  }

  createContact(data) {
    const now = new Date().toISOString();
    return this.driver.insert('contacts', {
      name: data.name || '',
      phone: normalisePhone(data.phone),
      email: data.email || '',
      company: data.company || '',
      tags: data.tags || [],
      notes: data.notes || '',
      status: data.status || 'active',
      source: data.source || 'dashboard',
      createdAt: now,
      updatedAt: now,
    });
  }

  updateContact(id, patch) {
    const next = { ...patch, updatedAt: new Date().toISOString() };
    if (next.phone) next.phone = normalisePhone(next.phone);
    return this.driver.update('contacts', id, next);
  }

  deleteContact(id) {
    return this.driver.remove('contacts', id);
  }

  async ensureContactForPhone(phone, name) {
    const existing = await this.findContactByPhone(phone);
    if (existing) {
      if (name && !existing.name) return this.updateContact(existing.id, { name });
      return existing;
    }
    return this.createContact({ phone, name: name || '', source: 'whatsapp' });
  }

  /* --------------------------- conversations --------------------------- */

  async listConversations({ search = '', status = '', limit = 100 } = {}) {
    const rows = await this.driver.select('conversations', {}, { limit: 1000, orderBy: 'lastMessageAt', direction: 'desc' });
    const term = String(search || '').trim().toLowerCase();
    return rows
      .filter((row) => (status ? row.status === status : true))
      .filter((row) => {
        if (!term) return true;
        return [row.contactName, row.phone, row.lastMessagePreview]
          .filter(Boolean)
          .some((value) => String(value).toLowerCase().includes(term));
      })
      .slice(0, limit);
  }

  async getConversation(id) {
    const rows = await this.driver.select('conversations', { id }, { limit: 1, orderBy: null });
    return rows[0] || null;
  }

  async findConversationByPhone(phone) {
    const rows = await this.driver.select('conversations', { phone: normalisePhone(phone) }, {
      limit: 1,
      orderBy: 'createdAt',
      direction: 'desc',
    });
    return rows[0] || null;
  }

  createConversation(data) {
    const now = new Date().toISOString();
    return this.driver.insert('conversations', {
      contactId: data.contactId || null,
      phone: normalisePhone(data.phone),
      contactName: data.contactName || '',
      status: data.status || 'active',
      automation: data.automation !== false,
      unreadCount: 0,
      lastMessageAt: now,
      lastMessagePreview: '',
      createdAt: now,
      updatedAt: now,
    });
  }

  updateConversation(id, patch) {
    return this.driver.update('conversations', id, { ...patch, updatedAt: new Date().toISOString() });
  }

  deleteConversation(id) {
    return this.driver.remove('conversations', id);
  }

  async ensureConversationForPhone(phone, contactName, contactId) {
    const existing = await this.findConversationByPhone(phone);
    if (existing) {
      if ((contactName && !existing.contactName) || (contactId && !existing.contactId)) {
        return this.updateConversation(existing.id, {
          contactName: existing.contactName || contactName || '',
          contactId: existing.contactId || contactId || null,
        });
      }
      return existing;
    }
    return this.createConversation({ phone, contactName, contactId });
  }

  async conversationMessages(conversationId, limit = 200) {
    const rows = await this.driver.select('messages', { conversationId }, {
      limit,
      orderBy: 'createdAt',
      direction: 'desc',
    });
    return rows.reverse();
  }

  /** Chronological Gemini chat history (user/model turns). */
  async conversationHistory(conversationId, limit = 12) {
    const rows = await this.conversationMessages(conversationId, Math.max(limit * 2, 20));
    return rows
      .filter((row) => row.body && row.status !== 'failed')
      .slice(-limit)
      .map((row) => ({ role: row.direction === 'in' ? 'user' : 'assistant', text: row.body }));
  }

  /* ------------------------------ messages ------------------------------ */

  addMessage(data) {
    return this.driver.insert('messages', {
      conversationId: data.conversationId,
      contactId: data.contactId || null,
      direction: data.direction,
      source: data.source || 'whatsapp',
      body: data.body || '',
      waMessageId: data.waMessageId || null,
      status: data.status || 'received',
      error: data.error || null,
      model: data.model || null,
      tokens: data.tokens ?? null,
      createdAt: data.createdAt || new Date().toISOString(),
    });
  }

  updateMessage(id, patch) {
    return this.driver.update('messages', id, patch);
  }

  async findMessageByWaId(waMessageId) {
    const rows = await this.driver.select('messages', { waMessageId }, { limit: 1, orderBy: null });
    return rows[0] || null;
  }

  async messageStats() {
    const dayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    const [received, sent, aiReplies, failed, received24h, sent24h] = await Promise.all([
      this.driver.count('messages', { direction: 'in' }),
      this.driver.count('messages', { direction: 'out' }),
      this.driver.count('messages', { direction: 'out', source: 'ai' }),
      this.driver.count('messages', { status: 'failed' }),
      this.driver.count('messages', { direction: 'in', createdAt: { gte: dayAgo } }),
      this.driver.count('messages', { direction: 'out', createdAt: { gte: dayAgo } }),
    ]);
    return { received, sent, aiReplies, failed, received24h, sent24h };
  }

  async repliesSince(conversationId, sinceIso) {
    return this.driver.count('messages', {
      conversationId,
      direction: 'out',
      createdAt: { gte: sinceIso },
    });
  }

  /* ------------------------------- activity ------------------------------ */

  async logActivity(entry) {
    return this.driver.insert('activityLogs', {
      actor: entry.actor || 'system',
      actorId: entry.actorId || null,
      action: entry.action,
      entity: entry.entity || '',
      detail: entry.detail || '',
      ip: entry.ip || '',
      level: entry.level || 'info',
      createdAt: new Date().toISOString(),
    });
  }

  listActivity(limit = 50) {
    return this.driver.select('activityLogs', {}, { limit, orderBy: 'createdAt', direction: 'desc' });
  }

  /* ------------------------------ webhooks ------------------------------ */

  async hasWebhookEvent(id) {
    const rows = await this.driver.select('webhookEvents', { id }, { limit: 1, orderBy: null });
    return Boolean(rows[0]);
  }

  async recordWebhookEvent(id) {
    try {
      await this.driver.insert('webhookEvents', { id, createdAt: new Date().toISOString() });
      return true;
    } catch {
      return false;
    }
  }

  /* -------------------------------- stats -------------------------------- */

  async dashboardStats() {
    const [contacts, conversations, activeConversations, messages] = await Promise.all([
      this.driver.count('contacts'),
      this.driver.count('conversations'),
      this.driver.count('conversations', { status: 'active' }),
      this.messageStats(),
    ]);
    const conversationRows = await this.driver.select('conversations', {}, { limit: 1000, orderBy: 'lastMessageAt', direction: 'desc' });
    const unread = conversationRows.reduce((total, row) => total + (row.unreadCount || 0), 0);
    return {
      contacts,
      conversations,
      activeConversations,
      pausedConversations: conversations - activeConversations,
      unread,
      ...messages,
      automationRate: messages.received ? Math.round((messages.aiReplies / messages.received) * 100) : 0,
      responseRate: messages.received ? Math.round((messages.sent / messages.received) * 100) : 0,
    };
  }
}
