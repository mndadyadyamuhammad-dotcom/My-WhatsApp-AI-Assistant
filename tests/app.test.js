import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const TEST_SECRET = 'test-session-secret-0123456789-abcdefghijklmnopqrstuvwxyz';
const APP_SECRET = 'meta-app-secret-for-tests';
const VERIFY_TOKEN = 'verify-token-for-tests';
const OWNER_EMAIL = 'owner@abumusa.test';
const OWNER_PASSWORD = 'OwnerPassw0rd!2024';

const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'abumusa-test-'));

process.env.NODE_ENV = 'test';
process.env.DATA_DIR = dataDir;
process.env.APP_SECRET = TEST_SECRET;
process.env.ADMIN_EMAIL = OWNER_EMAIL;
process.env.ADMIN_PASSWORD = OWNER_PASSWORD;
process.env.ADMIN_NAME = 'Test Owner';
process.env.WHATSAPP_VERIFY_TOKEN = VERIFY_TOKEN;
process.env.WHATSAPP_APP_SECRET = APP_SECRET;
process.env.WHATSAPP_PHONE_NUMBER_ID = '111222333';
process.env.GEMINI_API_KEY = '';
delete process.env.SUPABASE_URL;
delete process.env.DATABASE_URL;

let server;
let baseUrl;
let cookie = '';

const CSRF = { 'x-appjet-csrf': '1' };

function signed(body) {
  const raw = JSON.stringify(body);
  const signature = createHmac('sha256', APP_SECRET).update(raw).digest('hex');
  return { raw, signature: `sha256=${signature}` };
}

async function api(pathname, { method = 'GET', body, headers = {}, auth = true } = {}) {
  const response = await fetch(`${baseUrl}${pathname}`, {
    method,
    headers: {
      'content-type': 'application/json',
      ...CSRF,
      ...(auth && cookie ? { cookie } : {}),
      ...headers,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  let payload = {};
  try { payload = text ? JSON.parse(text) : {}; } catch { payload = { raw: text }; }
  return { status: response.status, payload, text, headers: response.headers };
}

async function login() {
  const result = await api('/api/auth/login', {
    method: 'POST',
    body: { email: OWNER_EMAIL, password: OWNER_PASSWORD },
    auth: false,
  });
  assert.equal(result.status, 200, `login failed: ${result.text}`);
  const setCookie = result.headers.get('set-cookie') || '';
  cookie = setCookie.split(';')[0];
  assert.ok(cookie.startsWith('abumusa_session='), 'session cookie must be issued');
  return result.payload;
}

before(async () => {
  const { createApp } = await import('../server/index.js');
  const { app } = await createApp();
  server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  await new Promise((resolve) => server.close(resolve));
  fs.rmSync(dataDir, { recursive: true, force: true });
});

describe('public surface', () => {
  it('reports health for the platform probe', async () => {
    const result = await api('/health', { auth: false });
    assert.equal(result.status, 200);
    assert.equal(result.payload.status, 'ok');
    assert.equal(result.payload.service, 'abumusa-ai');
    assert.equal(result.payload.storage, 'local');
  });

  it('publishes the documented endpoint catalogue', async () => {
    const result = await api('/api', { auth: false });
    assert.equal(result.status, 200);
    assert.equal(result.payload.name, 'ABUMUSA AI');
    assert.ok(result.payload.endpoints.public.includes('POST /webhook'));
    assert.ok(result.payload.endpoints.chat.includes('POST /api/chat'));
  });
});

describe('authentication', () => {
  it('rejects protected endpoints without a session', async () => {
    const result = await api('/api/dashboard', { auth: false });
    assert.equal(result.status, 401);
  });

  it('rejects an incorrect password', async () => {
    const result = await api('/api/auth/login', {
      method: 'POST',
      body: { email: OWNER_EMAIL, password: 'wrong-password-value' },
      auth: false,
    });
    assert.equal(result.status, 401);
  });

  it('signs an owner in and exposes the session', async () => {
    const payload = await login();
    assert.equal(payload.admin.email, OWNER_EMAIL);
    assert.equal(payload.admin.role, 'owner');
    assert.equal(payload.admin.passwordHash, undefined, 'password hashes must never leave the server');

    const me = await api('/api/auth/me');
    assert.equal(me.status, 200);
    assert.equal(me.payload.admin.email, OWNER_EMAIL);
  });

  it('requires the CSRF header on mutating requests', async () => {
    const response = await fetch(`${baseUrl}/api/contacts`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({ name: 'No CSRF', phone: '+2348000000001' }),
    });
    assert.ok([403, 401].includes(response.status), `expected rejection, got ${response.status}`);
  });
});

describe('dashboard and settings', () => {
  it('returns real statistics', async () => {
    const result = await api('/api/dashboard');
    assert.equal(result.status, 200);
    assert.ok(result.payload.stats && typeof result.payload.stats.contacts === 'number');
    assert.ok(Array.isArray(result.payload.recentActivity));
    assert.equal(result.payload.assistant.emergencyStop, false);
    assert.equal(result.payload.storage.kind, 'local');
  });

  it('exposes storage state without lying about Supabase', async () => {
    const result = await api('/api/settings');
    assert.equal(result.status, 200);
    assert.equal(result.payload.storage.kind, 'local');
    assert.equal(result.payload.storage.remote, false);
    assert.equal(result.payload.integrations.gemini.configured, false);
    assert.equal(result.payload.security.csrfProtection, 'enabled');
    assert.ok(result.payload.webhook.url.endsWith('/webhook'));
  });

  it('validates AI setting bounds', async () => {
    const result = await api('/api/settings/ai', { method: 'PUT', body: { temperature: 9 } });
    assert.equal(result.status, 400);
  });
});

describe('contacts', () => {
  let created;

  it('creates a contact', async () => {
    const result = await api('/api/contacts', {
      method: 'POST',
      body: { name: 'Aisha Bello', phone: '+2348012345678', company: 'Bello Trading', tags: ['vip'] },
    });
    assert.equal(result.status, 201, result.text);
    assert.equal(result.payload.contact.name, 'Aisha Bello');
    assert.deepEqual(result.payload.contact.tags, ['vip']);
    created = result.payload.contact;
  });

  it('rejects a duplicate phone number', async () => {
    const result = await api('/api/contacts', { method: 'POST', body: { name: 'Dup', phone: '+2348012345678' } });
    assert.equal(result.status, 409);
  });

  it('rejects invalid input', async () => {
    const result = await api('/api/contacts', { method: 'POST', body: { name: '', phone: 'not-a-phone' } });
    assert.equal(result.status, 400);
  });

  it('finds contacts by search term', async () => {
    const result = await api('/api/contacts?search=Aisha');
    assert.equal(result.status, 200);
    assert.equal(result.payload.contacts.length, 1);
  });

  it('updates and reads a contact', async () => {
    const result = await api(`/api/contacts/${created.id}`, { method: 'PUT', body: { company: 'Bello Group', status: 'restricted' } });
    assert.equal(result.status, 200);
    assert.equal(result.payload.contact.company, 'Bello Group');

    const detail = await api(`/api/contacts/${created.id}`);
    assert.equal(detail.status, 200);
    assert.equal(detail.payload.contact.status, 'restricted');
    assert.ok(Array.isArray(detail.payload.messages));
  });
});

describe('AI assistant', () => {
  it('reports missing Gemini instead of faking a reply', async () => {
    const result = await api('/api/chat', { method: 'POST', body: { message: 'Hello' } });
    assert.equal(result.status, 503);
    assert.equal(result.payload.error.code, 'gemini_not_configured');
    assert.equal(result.payload.reply, undefined);
  });
});

describe('WhatsApp webhook', () => {
  it('refuses verification with the wrong token', async () => {
    const result = await api('/webhook?hub.mode=subscribe&hub.verify_token=wrong&hub.challenge=42', { auth: false });
    assert.equal(result.status, 403);
  });

  it('echoes the challenge with the configured token', async () => {
    const saved = await api('/api/settings/integrations/whatsapp', {
      method: 'PUT',
      body: { verifyToken: VERIFY_TOKEN },
    });
    assert.equal(saved.status, 200, saved.text);

    const result = await api(`/webhook?hub.mode=subscribe&hub.verify_token=${VERIFY_TOKEN}&hub.challenge=98765`, { auth: false });
    assert.equal(result.status, 200);
    assert.equal(result.text, '98765');
  });

  it('rejects unsigned payloads when an app secret is set', async () => {
    const result = await api('/webhook', { method: 'POST', body: { object: 'whatsapp_business_account', entry: [] }, auth: false });
    assert.equal(result.status, 401);
  });

  it('processes a signed inbound message once', async () => {
    const payload = {
      object: 'whatsapp_business_account',
      entry: [{
        id: 'waba-id',
        changes: [{
          field: 'messages',
          value: {
            contacts: [{ profile: { name: 'Test Sender' }, wa_id: '2348099998888' }],
            messages: [{ id: 'wamid.unique-001', from: '2348099998888', timestamp: '1700000000', type: 'text', text: { body: 'Do you deliver?' } }],
          },
        }],
      }],
    };
    const { raw, signature } = signed(payload);

    const first = await fetch(`${baseUrl}/webhook`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-hub-signature-256': signature },
      body: raw,
    });
    assert.equal(first.status, 200);

    const list = await api('/api/conversations');
    assert.equal(list.status, 200);
    const thread = list.payload.conversations.find((item) => item.phone.endsWith('2348099998888'));
    assert.ok(thread, 'inbound message must create a conversation');

    const before = await api(`/api/conversations/${thread.id}`);
    const countBefore = before.payload.messages.length;

    const duplicate = await fetch(`${baseUrl}/webhook`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-hub-signature-256': signature },
      body: raw,
    });
    assert.equal(duplicate.status, 200);

    const afterCount = await api(`/api/conversations/${thread.id}`);
    assert.equal(afterCount.payload.messages.length, countBefore, 'duplicate deliveries must not duplicate messages');
  });
});

describe('automation controls', () => {
  it('engages the emergency stop immediately', async () => {
    const result = await api('/api/automation/emergency-stop', { method: 'POST', body: { active: true } });
    assert.equal(result.status, 200);
    assert.equal(result.payload.automation.emergencyStop, true);

    const settings = await api('/api/settings');
    assert.equal(settings.payload.automation.emergencyStop, true);

    const resumed = await api('/api/automation/emergency-stop', { method: 'POST', body: { active: false } });
    assert.equal(resumed.payload.automation.emergencyStop, false);
  });

  it('records administrative actions in the audit log', async () => {
    const result = await api('/api/activity?limit=50');
    assert.equal(result.status, 200);
    const actions = result.payload.activity.map((entry) => entry.action);
    assert.ok(actions.includes('automation.emergency_stop'), `expected emergency stop in ${actions.join(',')}`);
    assert.ok(actions.includes('webhook.verified'));
  });
});

describe('session teardown', () => {
  it('invalidates the session on logout', async () => {
    const result = await api('/api/auth/logout', { method: 'POST' });
    assert.equal(result.status, 200);
    const me = await api('/api/auth/me');
    assert.equal(me.status, 200);
    assert.equal(me.payload.admin, null);
  });
});
