import { generateReply } from './gemini.js';
import { sendTextMessage } from './whatsapp.js';

function normalisePhone(phone) {
  return String(phone || '').replace(/[^\d+]/g, '');
}

function startOfUtcDay() {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())).toISOString();
}

/** Operating-hours check in the configured timezone (defaults to UTC). */
export function withinOperatingHours(hours, now = new Date()) {
  if (!hours?.enabled) return true;
  let weekday;
  let minutes;
  try {
    const formatter = new Intl.DateTimeFormat('en-GB', {
      timeZone: hours.timezone || 'UTC',
      hour: '2-digit',
      minute: '2-digit',
      weekday: 'short',
      hour12: false,
    });
    const parts = formatter.formatToParts(now);
    const get = (type) => parts.find((part) => part.type === type)?.value;
    const dayIndex = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(get('weekday'));
    weekday = dayIndex === -1 ? now.getUTCDay() : dayIndex;
    minutes = Number(get('hour')) * 60 + Number(get('minute'));
  } catch {
    weekday = now.getUTCDay();
    minutes = now.getUTCHours() * 60 + now.getUTCMinutes();
  }
  const days = Array.isArray(hours.days) && hours.days.length ? hours.days : [0, 1, 2, 3, 4, 5, 6];
  if (!days.includes(weekday)) return false;
  const toMinutes = (value) => {
    const [h, m] = String(value || '00:00').split(':').map(Number);
    return (h || 0) * 60 + (m || 0);
  };
  const start = toMinutes(hours.start);
  const end = toMinutes(hours.end);
  if (start === end) return true;
  return start < end ? minutes >= start && minutes < end : minutes >= start || minutes < end;
}

/** Decides whether an automated reply may be sent right now. */
export async function evaluateAutomation({ store, automation, contact, conversation, gemini, whatsapp }) {
  if (automation.emergencyStop) return { allowed: false, reason: 'Emergency stop is active' };
  if (!automation.aiEnabled) return { allowed: false, reason: 'AI automation is disabled' };
  if (!automation.autoReplyEnabled) return { allowed: false, reason: 'Automatic replies are disabled' };
  if (!whatsapp.configured) return { allowed: false, reason: 'WhatsApp Cloud API is not configured' };
  if (!gemini.configured) return { allowed: false, reason: 'Gemini API key is not configured' };
  if (contact?.status === 'blocked') return { allowed: false, reason: 'Contact is blocked' };
  if (contact?.status === 'restricted') return { allowed: false, reason: 'Contact is restricted' };
  const restricted = (automation.restrictedContacts || []).map(normalisePhone);
  if (restricted.includes(normalisePhone(conversation.phone))) {
    return { allowed: false, reason: 'Phone number is on the restricted list' };
  }
  if (conversation.status !== 'active') return { allowed: false, reason: `Conversation is ${conversation.status}` };
  if (conversation.automation === false) return { allowed: false, reason: 'Automation is disabled for this conversation' };
  if (!withinOperatingHours(automation.operatingHours)) {
    return { allowed: false, reason: 'Outside configured business hours' };
  }
  if (automation.maxRepliesPerDay > 0) {
    const used = await store.repliesSince(conversation.id, startOfUtcDay());
    if (used >= automation.maxRepliesPerDay) {
      return { allowed: false, reason: `Daily reply limit reached (${automation.maxRepliesPerDay})` };
    }
  }
  return { allowed: true, reason: 'Automation allowed' };
}

/**
 * Stores an inbound WhatsApp message and, when every automation guard passes,
 * generates a Gemini reply and delivers it through the Cloud API.
 */
export async function handleIncomingMessage({ store, inbound }) {
  const phone = normalisePhone(inbound.from);
  if (inbound.waMessageId) {
    const existing = await store.findMessageByWaId(inbound.waMessageId);
    if (existing) return { duplicate: true, messageId: existing.id };
  }

  const contact = await store.ensureContactForPhone(phone, inbound.name);
  const conversation = await store.ensureConversationForPhone(phone, inbound.name || contact.name, contact.id);

  const message = await store.addMessage({
    conversationId: conversation.id,
    contactId: contact.id,
    direction: 'in',
    source: 'whatsapp',
    body: inbound.body,
    waMessageId: inbound.waMessageId,
    status: 'received',
    createdAt: inbound.timestamp,
  });

  await store.updateConversation(conversation.id, {
    unreadCount: (conversation.unreadCount || 0) + 1,
    lastMessageAt: inbound.timestamp || new Date().toISOString(),
    lastMessagePreview: String(inbound.body || '').slice(0, 140),
  });

  await store.logActivity({
    actor: 'whatsapp',
    action: 'message.received',
    entity: `conversation:${conversation.id}`,
    detail: `Message from ${phone}`,
    level: 'info',
  });

  const [gemini, whatsapp, automation, ai] = await Promise.all([
    store.geminiConfig(),
    store.whatsappConfig(),
    store.getAutomation(),
    store.getAiSettings(),
  ]);

  const decision = await evaluateAutomation({ store, automation, contact, conversation, gemini, whatsapp });
  if (!decision.allowed) {
    await store.logActivity({
      actor: 'system',
      action: 'reply.skipped',
      entity: `conversation:${conversation.id}`,
      detail: decision.reason,
      level: 'warn',
    });
    return { replied: false, reason: decision.reason, messageId: message.id };
  }

  let reply;
  try {
    const history = await store.conversationHistory(conversation.id, ai.historyLimit || 12);
    reply = await generateReply({
      apiKey: gemini.apiKey,
      model: ai.model || gemini.model,
      systemPrompt: ai.systemPrompt,
      history,
      temperature: ai.temperature,
      maxOutputTokens: ai.maxOutputTokens,
    });
  } catch (error) {
    await store.addMessage({
      conversationId: conversation.id,
      contactId: contact.id,
      direction: 'out',
      source: 'ai',
      body: '',
      status: 'failed',
      error: error.message,
    });
    await store.logActivity({
      actor: 'system',
      action: 'ai.failed',
      entity: `conversation:${conversation.id}`,
      detail: error.message,
      level: 'error',
    });
    return { replied: false, error: error.message, messageId: message.id };
  }

  try {
    const sent = await sendTextMessage({
      phoneNumberId: whatsapp.phoneNumberId,
      accessToken: whatsapp.accessToken,
      apiVersion: whatsapp.apiVersion,
      to: phone,
      body: reply.text,
    });
    const outbound = await store.addMessage({
      conversationId: conversation.id,
      contactId: contact.id,
      direction: 'out',
      source: 'ai',
      body: reply.text,
      waMessageId: sent.waMessageId,
      status: sent.waMessageId ? 'sent' : 'failed',
      model: reply.model,
      tokens: reply.tokens,
    });
    await store.updateConversation(conversation.id, {
      unreadCount: 0,
      lastMessageAt: new Date().toISOString(),
      lastMessagePreview: reply.text.slice(0, 140),
    });
    await store.logActivity({
      actor: 'ai',
      action: 'message.sent',
      entity: `conversation:${conversation.id}`,
      detail: `AI reply delivered to ${phone}`,
      level: 'info',
    });
    return { replied: true, messageId: outbound.id, waMessageId: sent.waMessageId };
  } catch (error) {
    await store.addMessage({
      conversationId: conversation.id,
      contactId: contact.id,
      direction: 'out',
      source: 'ai',
      body: reply.text,
      status: 'failed',
      error: error.message,
    });
    await store.logActivity({
      actor: 'system',
      action: 'message.failed',
      entity: `conversation:${conversation.id}`,
      detail: error.message,
      level: 'error',
    });
    return { replied: false, error: error.message, messageId: message.id };
  }
}

/** Administrator intervention: send a manual WhatsApp reply. */
export async function sendManualReply({ store, conversation, body, admin }) {
  const whatsapp = await store.whatsappConfig();
  const sent = await sendTextMessage({
    phoneNumberId: whatsapp.phoneNumberId,
    accessToken: whatsapp.accessToken,
    apiVersion: whatsapp.apiVersion,
    to: conversation.phone,
    body,
  });
  const message = await store.addMessage({
    conversationId: conversation.id,
    contactId: conversation.contactId,
    direction: 'out',
    source: 'admin',
    body,
    waMessageId: sent.waMessageId,
    status: sent.waMessageId ? 'sent' : 'failed',
  });
  await store.updateConversation(conversation.id, {
    unreadCount: 0,
    lastMessageAt: new Date().toISOString(),
    lastMessagePreview: body.slice(0, 140),
  });
  await store.logActivity({
    actor: admin?.email || 'admin',
    actorId: admin?.id || null,
    action: 'message.sent_manual',
    entity: `conversation:${conversation.id}`,
    detail: `Manual reply to ${conversation.phone}`,
  });
  return message;
}
