import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import {
  Badge, ConfirmDialog, Field, Icon, Loading, Modal, Spinner, Toggle,
  formatDate, timeAgo, useToast,
} from '../components/ui.jsx';

const TABS = [
  { id: 'ai', label: 'AI behaviour' },
  { id: 'gemini', label: 'Gemini AI' },
  { id: 'whatsapp', label: 'WhatsApp Cloud API' },
  { id: 'webhook', label: 'Webhook' },
  { id: 'notifications', label: 'Notifications' },
  { id: 'security', label: 'Security' },
  { id: 'about', label: 'About' },
];

const API_VERSIONS = ['v19.0', 'v20.0', 'v21.0', 'v22.0', 'v23.0'];
const NOTIF_KEY = 'abumusa.notifications';

function readPrefs() {
  try {
    const raw = localStorage.getItem(NOTIF_KEY);
    if (!raw) return { browser: false, sound: true };
    const parsed = JSON.parse(raw);
    return { browser: Boolean(parsed.browser), sound: parsed.sound !== false };
  } catch {
    return { browser: false, sound: true };
  }
}

function normaliseTest(result) {
  const raw = result?.test || result?.result || result || {};
  const ok = Boolean(raw.ok ?? raw.success ?? raw.connected ?? result?.ok);
  const message = raw.message || raw.detail || raw.error
    || (ok ? 'Connection verified against the live provider.' : 'The provider did not confirm the connection.');
  return {
    ok,
    message,
    model: raw.model || '',
    latencyMs: raw.latencyMs || raw.latency || null,
    account: raw.displayPhoneNumber || raw.verifiedName || raw.account || '',
    at: raw.at || new Date().toISOString(),
  };
}

export default function Settings() {
  const { admin, refresh } = useAuth();
  const { success, error, warn } = useToast();
  const [tab, setTab] = useState('ai');
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState('');
  const [formError, setFormError] = useState('');

  const [ai, setAi] = useState(null);
  const [gemini, setGemini] = useState({ model: '', apiKey: '', clearApiKey: false });
  const [whatsapp, setWhatsapp] = useState({
    phoneNumberId: '', businessAccountId: '', apiVersion: 'v21.0',
    accessToken: '', verifyToken: '', appSecret: '',
    clearAccessToken: false, clearVerifyToken: false, clearAppSecret: false,
  });
  const [tests, setTests] = useState({});
  const [prefs, setPrefs] = useState(readPrefs);
  const [password, setPassword] = useState({ currentPassword: '', newPassword: '', confirm: '' });
  const [admins, setAdmins] = useState([]);
  const [adminModal, setAdminModal] = useState(null);
  const [adminForm, setAdminForm] = useState({ name: '', email: '', password: '', role: 'admin' });
  const [pendingAdminDelete, setPendingAdminDelete] = useState(null);

  const isOwner = admin?.role === 'owner';
  const canEdit = admin?.role === 'owner' || admin?.role === 'admin';

  const load = useCallback(async () => {
    try {
      const result = await api.settings();
      setData(result);
      setAi(result.ai);
      setTests(result.integrations?.tests || {});
      setGemini({ model: result.integrations?.gemini?.model || 'gemini-2.0-flash', apiKey: '', clearApiKey: false });
      setWhatsapp((current) => ({
        ...current,
        phoneNumberId: result.integrations?.whatsapp?.phoneNumberId || '',
        businessAccountId: result.integrations?.whatsapp?.businessAccountId || '',
        apiVersion: result.integrations?.whatsapp?.apiVersion || 'v21.0',
      }));
      if (isOwner) {
        const list = await api.admins().catch(() => ({ admins: [] }));
        setAdmins(list.admins || []);
      }
    } catch (err) {
      error(err.message);
    } finally {
      setLoading(false);
    }
  }, [error, isOwner]);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    try { localStorage.setItem(NOTIF_KEY, JSON.stringify(prefs)); } catch { /* storage unavailable */ }
  }, [prefs]);

  const geminiState = data?.integrations?.gemini;
  const whatsappState = data?.integrations?.whatsapp;

  async function saveAi(event) {
    event.preventDefault();
    setFormError('');
    setBusy('ai');
    try {
      const result = await api.saveAi({
        systemPrompt: ai.systemPrompt,
        model: ai.model,
        temperature: Number(ai.temperature),
        maxOutputTokens: Number(ai.maxOutputTokens),
        historyLimit: Number(ai.historyLimit),
      });
      setAi({ ...ai, ...result.ai });
      success('AI behaviour saved.', 'Saved');
    } catch (err) {
      setFormError(err.message);
    } finally {
      setBusy('');
    }
  }

  async function saveGemini(event) {
    event.preventDefault();
    setFormError('');
    setBusy('gemini');
    try {
      const payload = { model: gemini.model };
      if (gemini.clearApiKey) payload.clearApiKey = true;
      else if (gemini.apiKey.trim()) payload.apiKey = gemini.apiKey.trim();
      const result = await api.saveGemini(payload);
      setData((current) => ({ ...current, integrations: { ...current.integrations, gemini: { ...current.integrations.gemini, ...result.gemini } } }));
      setTests(result.tests || {});
      setGemini((current) => ({ ...current, apiKey: '', clearApiKey: false }));
      success('Gemini configuration saved. Run a connection test to confirm it works.', 'Saved');
    } catch (err) {
      setFormError(err.message);
    } finally {
      setBusy('');
    }
  }

  async function saveWhatsApp(event) {
    event.preventDefault();
    setFormError('');
    setBusy('whatsapp');
    try {
      const payload = {
        phoneNumberId: whatsapp.phoneNumberId.trim(),
        businessAccountId: whatsapp.businessAccountId.trim(),
        apiVersion: whatsapp.apiVersion,
      };
      if (whatsapp.clearAccessToken) payload.clearAccessToken = true;
      else if (whatsapp.accessToken.trim()) payload.accessToken = whatsapp.accessToken.trim();
      if (whatsapp.clearVerifyToken) payload.clearVerifyToken = true;
      else if (whatsapp.verifyToken.trim()) payload.verifyToken = whatsapp.verifyToken.trim();
      if (whatsapp.clearAppSecret) payload.clearAppSecret = true;
      else if (whatsapp.appSecret.trim()) payload.appSecret = whatsapp.appSecret.trim();
      const result = await api.saveWhatsApp(payload);
      setData((current) => ({ ...current, integrations: { ...current.integrations, whatsapp: { ...current.integrations.whatsapp, ...result.whatsapp } } }));
      setTests(result.tests || {});
      setWhatsapp((current) => ({ ...current, accessToken: '', verifyToken: '', appSecret: '', clearAccessToken: false, clearVerifyToken: false, clearAppSecret: false }));
      success('WhatsApp Cloud API configuration saved.', 'Saved');
    } catch (err) {
      setFormError(err.message);
    } finally {
      setBusy('');
    }
  }

  async function runTest(kind) {
    setBusy(`test-${kind}`);
    try {
      const result = kind === 'gemini' ? await api.testGemini() : await api.testWhatsApp();
      const normalised = normaliseTest(result);
      setTests((current) => ({ ...current, [kind]: normalised }));
      if (normalised.ok) success(normalised.message, kind === 'gemini' ? 'Gemini connected' : 'WhatsApp connected');
      else warn(normalised.message, kind === 'gemini' ? 'Gemini not connected' : 'WhatsApp not connected');
    } catch (err) {
      const normalised = { ok: false, message: err.message, at: new Date().toISOString() };
      setTests((current) => ({ ...current, [kind]: normalised }));
      error(err.message, kind === 'gemini' ? 'Gemini test failed' : 'WhatsApp test failed');
    } finally {
      setBusy('');
    }
  }

  async function changePassword(event) {
    event.preventDefault();
    setFormError('');
    if (password.newPassword !== password.confirm) {
      setFormError('The new passwords do not match.');
      return;
    }
    setBusy('password');
    try {
      await api.changePassword({ currentPassword: password.currentPassword, newPassword: password.newPassword });
      success('Password updated. Signing you out…', 'Done');
      setPassword({ currentPassword: '', newPassword: '', confirm: '' });
      setTimeout(() => refresh(), 900);
    } catch (err) {
      setFormError(err.message);
    } finally {
      setBusy('');
    }
  }

  async function createAdmin(event) {
    event.preventDefault();
    setFormError('');
    setBusy('admin');
    try {
      await api.createAdmin(adminForm);
      const list = await api.admins();
      setAdmins(list.admins || []);
      setAdminModal(null);
      setAdminForm({ name: '', email: '', password: '', role: 'admin' });
      success('Administrator created.', 'Saved');
    } catch (err) {
      setFormError(err.message);
    } finally {
      setBusy('');
    }
  }

  async function deleteAdmin() {
    if (!pendingAdminDelete) return;
    setBusy('admin');
    try {
      await api.deleteAdmin(pendingAdminDelete.id);
      setAdmins((current) => current.filter((item) => item.id !== pendingAdminDelete.id));
      setPendingAdminDelete(null);
      success('Administrator removed.', 'Removed');
    } catch (err) {
      error(err.message);
    } finally {
      setBusy('');
    }
  }

  async function toggleBrowserNotifications(next) {
    if (!next) {
      setPrefs((current) => ({ ...current, browser: false }));
      return;
    }
    if (typeof Notification === 'undefined') {
      warn('This browser does not support desktop notifications.');
      return;
    }
    const permission = await Notification.requestPermission();
    if (permission !== 'granted') {
      warn('Desktop notifications were blocked. Enable them in your browser settings.');
      return;
    }
    setPrefs((current) => ({ ...current, browser: true }));
    new Notification('ABUMUSA AI notifications enabled', { body: 'You will be alerted to new conversations and failures.' });
  }

  async function copyWebhook() {
    const url = data?.webhook?.url;
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      success('Webhook URL copied.', 'Copied');
    } catch {
      warn('Copy failed — select the URL manually.');
    }
  }

  const testBadge = useMemo(() => (kind) => {
    const test = tests?.[kind];
    if (!test) return <Badge tone="muted">Not tested</Badge>;
    return test.ok ? <Badge tone="ok" dot>Verified</Badge> : <Badge tone="danger" dot>Failed</Badge>;
  }, [tests]);

  if (loading || !data || !ai) return <Loading label="Loading settings…" />;

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Settings</h1>
          <p>Configure AI behaviour, provider credentials, webhooks and administrator security.</p>
        </div>
        <span className="spacer" />
        <Badge tone={isOwner ? 'gold' : 'info'}>{admin?.role}</Badge>
      </div>

      <div className="tabs" role="tablist" aria-label="Settings sections">
        {TABS.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={tab === item.id}
            className={`tab ${tab === item.id ? 'active' : ''}`}
            onClick={() => { setTab(item.id); setFormError(''); }}
          >
            {item.label}
          </button>
        ))}
      </div>

      {formError ? <div className="banner danger"><Icon.alert /><div>{formError}</div></div> : null}

      {tab === 'ai' ? (
        <form className="card" onSubmit={saveAi}>
          <div className="card-head">
            <div>
              <h3>AI assistant behaviour</h3>
              <p className="hint" style={{ margin: 0 }}>Applies to WhatsApp automation and the in-dashboard assistant.</p>
            </div>
          </div>
          <Field label="System instructions" htmlFor="ai-prompt" required hint="Describe the business, tone and boundaries. 10–4000 characters.">
            <textarea
              id="ai-prompt"
              className="textarea"
              rows="7"
              maxLength={4000}
              value={ai.systemPrompt || ''}
              onChange={(event) => setAi({ ...ai, systemPrompt: event.target.value })}
              disabled={!canEdit}
            />
          </Field>
          <div className="form-grid">
            <Field label="Gemini model" htmlFor="ai-model" hint="Must be a model enabled for your API key.">
              <select id="ai-model" className="input" value={ai.model || ''} onChange={(event) => setAi({ ...ai, model: event.target.value })} disabled={!canEdit}>
                {(geminiState?.models || []).map((model) => <option key={model} value={model}>{model}</option>)}
                {!(geminiState?.models || []).includes(ai.model) && ai.model ? <option value={ai.model}>{ai.model}</option> : null}
              </select>
            </Field>
            <Field label="Temperature" htmlFor="ai-temp" hint="0 = precise, 2 = creative.">
              <input id="ai-temp" className="input" type="number" min="0" max="2" step="0.1" value={ai.temperature} onChange={(event) => setAi({ ...ai, temperature: event.target.value })} disabled={!canEdit} />
            </Field>
            <Field label="Max output tokens" htmlFor="ai-max" hint="64–8192.">
              <input id="ai-max" className="input" type="number" min="64" max="8192" step="32" value={ai.maxOutputTokens} onChange={(event) => setAi({ ...ai, maxOutputTokens: event.target.value })} disabled={!canEdit} />
            </Field>
            <Field label="Context messages" htmlFor="ai-history" hint="How many previous messages to resend for context (0–40).">
              <input id="ai-history" className="input" type="number" min="0" max="40" value={ai.historyLimit} onChange={(event) => setAi({ ...ai, historyLimit: event.target.value })} disabled={!canEdit} />
            </Field>
          </div>
          <div className="btn-row" style={{ justifyContent: 'flex-end' }}>
            <button type="submit" className="btn btn-primary" disabled={!canEdit || busy === 'ai'}>
              {busy === 'ai' ? <Spinner /> : <Icon.check size={16} />} Save AI settings
            </button>
          </div>
        </form>
      ) : null}

      {tab === 'gemini' ? (
        <form className="card" onSubmit={saveGemini}>
          <div className="card-head">
            <div>
              <h3>Google Gemini</h3>
              <p className="hint" style={{ margin: 0 }}>Keys are encrypted at rest with AES-256-GCM and never returned to the browser.</p>
            </div>
            <span className="spacer" />
            {testBadge('gemini')}
          </div>

          <div className="kv"><dt>Status</dt><dd><Badge tone={geminiState?.configured ? 'ok' : 'warn'} dot>{geminiState?.configured ? 'API key configured' : 'Not configured'}</Badge></dd></div>
          <div className="kv"><dt>Key source</dt><dd>{geminiState?.source === 'environment' ? 'Environment variable (GEMINI_API_KEY)' : geminiState?.source === 'database' ? 'Saved in settings' : '—'}</dd></div>
          <div className="kv"><dt>Stored key</dt><dd className="mono">{geminiState?.apiKeyMasked || '—'}</dd></div>
          <div className="kv"><dt>Active model</dt><dd className="mono">{geminiState?.model}</dd></div>
          {tests?.gemini ? (
            <div className={`banner ${tests.gemini.ok ? 'ok' : 'warn'}`}>
              <Icon.info />
              <div>
                <strong>{tests.gemini.ok ? 'Last test passed' : 'Last test failed'}</strong>
                <div>{tests.gemini.message}</div>
                <div className="hint" style={{ margin: 0 }}>
                  {formatDate(tests.gemini.at)}{tests.gemini.latencyMs ? ` · ${tests.gemini.latencyMs} ms` : ''}{tests.gemini.model ? ` · ${tests.gemini.model}` : ''}
                </div>
              </div>
            </div>
          ) : null}

          <div className="form-grid">
            <Field label="Model" htmlFor="gem-model" hint="Used for both automation and the dashboard assistant.">
              <select id="gem-model" className="input" value={gemini.model} onChange={(event) => setGemini({ ...gemini, model: event.target.value })} disabled={!isOwner}>
                {(geminiState?.models || []).map((model) => <option key={model} value={model}>{model}</option>)}
              </select>
            </Field>
            <Field label="API key" htmlFor="gem-key" hint={geminiState?.apiKeyMasked ? 'Leave blank to keep the stored key.' : 'Create a key in Google AI Studio.'}>
              <input
                id="gem-key"
                className="input"
                type="password"
                autoComplete="off"
                value={gemini.apiKey}
                onChange={(event) => setGemini({ ...gemini, apiKey: event.target.value })}
                placeholder={geminiState?.apiKeyMasked || 'AIza…'}
                disabled={!isOwner}
              />
            </Field>
          </div>
          {isOwner && geminiState?.apiKeyMasked ? (
            <label className="check-row" style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 13 }}>
              <input type="checkbox" checked={gemini.clearApiKey} onChange={(event) => setGemini({ ...gemini, clearApiKey: event.target.checked })} />
              Remove the stored key and fall back to the environment variable
            </label>
          ) : null}
          {!isOwner ? <p className="hint">Only an owner can change provider credentials.</p> : null}

          <div className="btn-row" style={{ justifyContent: 'flex-end' }}>
            <button type="button" className="btn btn-ghost" onClick={() => runTest('gemini')} disabled={busy === 'test-gemini' || !geminiState?.configured}>
              {busy === 'test-gemini' ? <Spinner /> : <Icon.bolt size={16} />} Test connection
            </button>
            <button type="submit" className="btn btn-primary" disabled={!isOwner || busy === 'gemini'}>
              {busy === 'gemini' ? <Spinner /> : <Icon.check size={16} />} Save Gemini
            </button>
          </div>
        </form>
      ) : null}

      {tab === 'whatsapp' ? (
        <form className="card" onSubmit={saveWhatsApp}>
          <div className="card-head">
            <div>
              <h3>WhatsApp Business Cloud API</h3>
              <p className="hint" style={{ margin: 0 }}>Meta Graph API credentials. Tokens are encrypted and never displayed in full.</p>
            </div>
            <span className="spacer" />
            {testBadge('whatsapp')}
          </div>

          <div className="kv"><dt>Status</dt><dd><Badge tone={whatsappState?.configured ? 'ok' : 'warn'} dot>{whatsappState?.configured ? 'Credentials configured' : 'Not configured'}</Badge></dd></div>
          <div className="kv"><dt>Webhook verify token</dt><dd>{whatsappState?.webhookReady ? <Badge tone="ok" dot>Ready</Badge> : <Badge tone="warn" dot>Missing</Badge>}</dd></div>
          <div className="kv"><dt>Signature validation</dt><dd>{whatsappState?.signatureReady ? <Badge tone="ok" dot>App secret set</Badge> : <Badge tone="warn" dot>App secret missing</Badge>}</dd></div>
          <div className="kv"><dt>Access token</dt><dd className="mono">{whatsappState?.accessTokenMasked || '—'}</dd></div>
          <div className="kv"><dt>Verify token</dt><dd className="mono">{whatsappState?.verifyTokenMasked || '—'}</dd></div>
          <div className="kv"><dt>App secret</dt><dd className="mono">{whatsappState?.appSecretMasked || '—'}</dd></div>
          {tests?.whatsapp ? (
            <div className={`banner ${tests.whatsapp.ok ? 'ok' : 'warn'}`}>
              <Icon.info />
              <div>
                <strong>{tests.whatsapp.ok ? 'Last test passed' : 'Last test failed'}</strong>
                <div>{tests.whatsapp.message}</div>
                <div className="hint" style={{ margin: 0 }}>{formatDate(tests.whatsapp.at)}{tests.whatsapp.account ? ` · ${tests.whatsapp.account}` : ''}</div>
              </div>
            </div>
          ) : null}

          <div className="form-grid">
            <Field label="Phone Number ID" htmlFor="wa-phone" hint="Meta app → WhatsApp → API setup.">
              <input id="wa-phone" className="input" value={whatsapp.phoneNumberId} onChange={(event) => setWhatsapp({ ...whatsapp, phoneNumberId: event.target.value })} placeholder="123456789012345" disabled={!isOwner} />
            </Field>
            <Field label="Business Account ID" htmlFor="wa-waba">
              <input id="wa-waba" className="input" value={whatsapp.businessAccountId} onChange={(event) => setWhatsapp({ ...whatsapp, businessAccountId: event.target.value })} placeholder="987654321098765" disabled={!isOwner} />
            </Field>
            <Field label="Access token" htmlFor="wa-token" hint={whatsappState?.accessTokenMasked ? 'Leave blank to keep the stored token.' : 'Permanent system user token recommended.'}>
              <input id="wa-token" className="input" type="password" autoComplete="off" value={whatsapp.accessToken} onChange={(event) => setWhatsapp({ ...whatsapp, accessToken: event.target.value })} placeholder={whatsappState?.accessTokenMasked || 'EAAG…'} disabled={!isOwner} />
            </Field>
            <Field label="Webhook verify token" htmlFor="wa-verify" hint="Any strong random string; enter the same value in Meta.">
              <input id="wa-verify" className="input" type="password" autoComplete="off" value={whatsapp.verifyToken} onChange={(event) => setWhatsapp({ ...whatsapp, verifyToken: event.target.value })} placeholder={whatsappState?.verifyTokenMasked || 'verify token'} disabled={!isOwner} />
            </Field>
            <Field label="App secret" htmlFor="wa-secret" hint="Enables X-Hub-Signature-256 validation of webhook payloads.">
              <input id="wa-secret" className="input" type="password" autoComplete="off" value={whatsapp.appSecret} onChange={(event) => setWhatsapp({ ...whatsapp, appSecret: event.target.value })} placeholder={whatsappState?.appSecretMasked || 'app secret'} disabled={!isOwner} />
            </Field>
            <Field label="Graph API version" htmlFor="wa-version">
              <select id="wa-version" className="input" value={whatsapp.apiVersion} onChange={(event) => setWhatsapp({ ...whatsapp, apiVersion: event.target.value })} disabled={!isOwner}>
                {API_VERSIONS.map((version) => <option key={version} value={version}>{version}</option>)}
              </select>
            </Field>
          </div>

          {isOwner ? (
            <div style={{ display: 'grid', gap: 8, marginBottom: 12 }}>
              {whatsappState?.accessTokenMasked ? (
                <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 13 }}>
                  <input type="checkbox" checked={whatsapp.clearAccessToken} onChange={(event) => setWhatsapp({ ...whatsapp, clearAccessToken: event.target.checked })} />
                  Clear stored access token
                </label>
              ) : null}
              {whatsappState?.verifyTokenMasked ? (
                <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 13 }}>
                  <input type="checkbox" checked={whatsapp.clearVerifyToken} onChange={(event) => setWhatsapp({ ...whatsapp, clearVerifyToken: event.target.checked })} />
                  Clear stored verify token
                </label>
              ) : null}
              {whatsappState?.appSecretMasked ? (
                <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 13 }}>
                  <input type="checkbox" checked={whatsapp.clearAppSecret} onChange={(event) => setWhatsapp({ ...whatsapp, clearAppSecret: event.target.checked })} />
                  Clear stored app secret
                </label>
              ) : null}
            </div>
          ) : <p className="hint">Only an owner can change provider credentials.</p>}

          <div className="btn-row" style={{ justifyContent: 'flex-end' }}>
            <button type="button" className="btn btn-ghost" onClick={() => runTest('whatsapp')} disabled={busy === 'test-whatsapp' || !whatsappState?.configured}>
              {busy === 'test-whatsapp' ? <Spinner /> : <Icon.bolt size={16} />} Test connection
            </button>
            <button type="submit" className="btn btn-primary" disabled={!isOwner || busy === 'whatsapp'}>
              {busy === 'whatsapp' ? <Spinner /> : <Icon.check size={16} />} Save WhatsApp
            </button>
          </div>
        </form>
      ) : null}

      {tab === 'webhook' ? (
        <div className="card">
          <div className="card-head">
            <div>
              <h3>Webhook configuration</h3>
              <p className="hint" style={{ margin: 0 }}>Point the Meta app subscription at this URL and reuse the verify token above.</p>
            </div>
          </div>
          <Field label="Callback URL" htmlFor="hook-url" hint="GET is used for verification, POST receives message events.">
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <input id="hook-url" className="input mono" readOnly value={data.webhook?.url || ''} style={{ flex: '1 1 260px' }} />
              <button type="button" className="btn btn-ghost" onClick={copyWebhook}><Icon.copy size={16} /> Copy</button>
            </div>
          </Field>
          <div className="kv"><dt>Path</dt><dd className="mono">{data.webhook?.path}</dd></div>
          <div className="kv"><dt>Verify token</dt><dd>{data.webhook?.verifyTokenSet ? <Badge tone="ok" dot>Configured</Badge> : <Badge tone="warn" dot>Not configured</Badge>}</dd></div>
          <div className="kv"><dt>Payload signatures</dt><dd>{data.webhook?.signatureReady ? <Badge tone="ok" dot>Enforced</Badge> : <Badge tone="warn" dot>App secret missing</Badge>}</dd></div>
          <div className="kv"><dt>Duplicate protection</dt><dd>Message IDs are deduplicated before processing</dd></div>
          <div className="banner">
            <Icon.info />
            <div>
              <strong>Meta setup steps</strong>
              <ol style={{ margin: '6px 0 0 18px', padding: 0, fontSize: 13, lineHeight: 1.7 }}>
                <li>Open Meta App → WhatsApp → Configuration → Webhook → Edit.</li>
                <li>Paste the callback URL above and the same verify token saved in Settings.</li>
                <li>Subscribe to the <span className="mono">messages</span> field.</li>
                <li>Send a WhatsApp message to the business number and watch it appear under Conversations.</li>
              </ol>
            </div>
          </div>
        </div>
      ) : null}

      {tab === 'notifications' ? (
        <div className="card">
          <div className="card-head">
            <div>
              <h3>Notifications</h3>
              <p className="hint" style={{ margin: 0 }}>Preferences are stored in this browser.</p>
            </div>
          </div>
          <div className="kv">
            <dt>Desktop notifications</dt>
            <dd>
              <Toggle checked={prefs.browser} onChange={toggleBrowserNotifications} label="Desktop notifications" />
            </dd>
          </div>
          <div className="kv">
            <dt>In-app alerts</dt>
            <dd>
              <Toggle checked={prefs.sound} onChange={(next) => setPrefs((current) => ({ ...current, sound: next }))} label="In-app alerts" />
            </dd>
          </div>
          <div className="banner">
            <Icon.info />
            <div>
              <strong>Email and SMS delivery</strong>
              <div style={{ fontSize: 13, lineHeight: 1.6 }}>
                Email/SMS alerts require an SMTP or SMS provider, which is not configured on this deployment.
                In-app toasts and browser notifications work without extra credentials.
              </div>
            </div>
          </div>
        </div>
      ) : null}

      {tab === 'security' ? (
        <>
          <form className="card" onSubmit={changePassword} style={{ marginBottom: 16 }}>
            <div className="card-head">
              <div>
                <h3>Change your password</h3>
                <p className="hint" style={{ margin: 0 }}>Minimum {data.security?.passwordMinLength || 10} characters. All sessions are revoked afterwards.</p>
              </div>
            </div>
            <div className="form-grid">
              <Field label="Current password" htmlFor="pw-current" required>
                <input id="pw-current" className="input" type="password" autoComplete="current-password" value={password.currentPassword} onChange={(event) => setPassword({ ...password, currentPassword: event.target.value })} required />
              </Field>
              <Field label="New password" htmlFor="pw-new" required>
                <input id="pw-new" className="input" type="password" autoComplete="new-password" value={password.newPassword} onChange={(event) => setPassword({ ...password, newPassword: event.target.value })} required />
              </Field>
              <Field label="Confirm new password" htmlFor="pw-confirm" required>
                <input id="pw-confirm" className="input" type="password" autoComplete="new-password" value={password.confirm} onChange={(event) => setPassword({ ...password, confirm: event.target.value })} required />
              </Field>
            </div>
            <div className="btn-row" style={{ justifyContent: 'flex-end' }}>
              <button type="submit" className="btn btn-primary" disabled={busy === 'password'}>
                {busy === 'password' ? <Spinner /> : <Icon.key size={16} />} Update password
              </button>
            </div>
          </form>

          <div className="card" style={{ marginBottom: 16 }}>
            <div className="card-head">
              <div>
                <h3>Administrators</h3>
                <p className="hint" style={{ margin: 0 }}>Owner accounts manage credentials; admins operate the assistant; viewers are read-only.</p>
              </div>
              <span className="spacer" />
              {isOwner ? <button type="button" className="btn btn-primary btn-sm" onClick={() => { setAdminForm({ name: '', email: '', password: '', role: 'admin' }); setFormError(''); setAdminModal(true); }}><Icon.plus size={15} /> Add administrator</button> : null}
            </div>
            {isOwner ? (
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr><th>Name</th><th>Email</th><th>Role</th><th>Last sign-in</th><th aria-label="Actions" /></tr>
                  </thead>
                  <tbody>
                    {admins.map((entry) => (
                      <tr key={entry.id}>
                        <td>{entry.name}{entry.id === admin.id ? ' (you)' : ''}</td>
                        <td className="mono" style={{ fontSize: 12.5 }}>{entry.email}</td>
                        <td><Badge tone={entry.role === 'owner' ? 'gold' : entry.role === 'admin' ? 'info' : 'muted'}>{entry.role}</Badge></td>
                        <td>{entry.lastLoginAt ? timeAgo(entry.lastLoginAt) : '—'}</td>
                        <td style={{ textAlign: 'right' }}>
                          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setPendingAdminDelete(entry)} disabled={entry.id === admin.id} aria-label={`Remove ${entry.email}`}>
                            <Icon.trash size={15} />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : <p className="hint">Only an owner can list or manage administrators.</p>}
          </div>

          <div className="card">
            <div className="card-head"><h3>Security posture</h3></div>
            <div className="kv"><dt>Password hashing</dt><dd>scrypt with per-account salt</dd></div>
            <div className="kv"><dt>Secret storage</dt><dd>{data.security?.secretStorage}</dd></div>
            <div className="kv"><dt>Session lifetime</dt><dd>{data.security?.sessionTtlDays} days (httpOnly cookie)</dd></div>
            <div className="kv"><dt>CSRF protection</dt><dd><Badge tone="ok" dot>{data.security?.csrfProtection}</Badge></dd></div>
            <div className="kv"><dt>Rate limiting</dt><dd><Badge tone="ok" dot>{data.security?.rateLimiting}</Badge></dd></div>
            <div className="kv"><dt>Audit logging</dt><dd><Badge tone="ok" dot>Enabled</Badge></dd></div>
          </div>
        </>
      ) : null}

      {tab === 'about' ? (
        <div className="card">
          <div className="card-head">
            <div>
              <h3>{data.app?.name}</h3>
              <p className="hint" style={{ margin: 0 }}>Intelligent WhatsApp assistant for Gemini-powered business conversations.</p>
            </div>
          </div>
          <div className="kv"><dt>Version</dt><dd className="mono">{data.app?.version}</dd></div>
          <div className="kv"><dt>Environment</dt><dd className="mono">{data.app?.environment}</dd></div>
          <div className="kv"><dt>Runtime</dt><dd className="mono">{data.app?.node}</dd></div>
          <div className="kv"><dt>Data storage</dt><dd>{data.storage?.label} {data.storage?.remote ? <Badge tone="ok" dot>Remote</Badge> : <Badge tone="warn" dot>Local fallback</Badge>}</dd></div>
          <div className="kv"><dt>Supabase URL</dt><dd>{data.storage?.supabaseUrlConfigured ? <Badge tone="ok" dot>Configured</Badge> : <Badge tone="muted">Not configured</Badge>}</dd></div>
          <div className="kv"><dt>Database URL</dt><dd>{data.storage?.databaseUrlConfigured ? <Badge tone="ok" dot>Configured</Badge> : <Badge tone="muted">Not configured</Badge>}</dd></div>
          <div className="banner">
            <Icon.info />
            <div>
              <strong>API surface</strong>
              <div className="mono" style={{ fontSize: 12, lineHeight: 1.8, marginTop: 4 }}>
                GET /health · GET /api · POST /api/chat · GET /api/conversations<br />
                GET /webhook · POST /webhook · GET /api/dashboard · /api/contacts · /api/settings
              </div>
            </div>
          </div>
        </div>
      ) : null}

      <Modal
        open={Boolean(adminModal)}
        title="Add administrator"
        onClose={() => setAdminModal(null)}
        footer={(
          <>
            <button type="button" className="btn btn-ghost" onClick={() => setAdminModal(null)} disabled={busy === 'admin'}>Cancel</button>
            <button type="submit" form="admin-form" className="btn btn-primary" disabled={busy === 'admin'}>
              {busy === 'admin' ? <Spinner /> : <Icon.check size={16} />} Create account
            </button>
          </>
        )}
      >
        <form id="admin-form" onSubmit={createAdmin}>
          {formError ? <div className="banner danger" style={{ marginTop: 0 }}><Icon.alert /><div>{formError}</div></div> : null}
          <Field label="Name" htmlFor="adm-name" required>
            <input id="adm-name" className="input" value={adminForm.name} onChange={(event) => setAdminForm({ ...adminForm, name: event.target.value })} required />
          </Field>
          <Field label="Email" htmlFor="adm-email" required>
            <input id="adm-email" className="input" type="email" value={adminForm.email} onChange={(event) => setAdminForm({ ...adminForm, email: event.target.value })} required />
          </Field>
          <Field label="Temporary password" htmlFor="adm-password" required hint={`At least ${data.security?.passwordMinLength || 10} characters.`}>
            <input id="adm-password" className="input" type="password" autoComplete="new-password" value={adminForm.password} onChange={(event) => setAdminForm({ ...adminForm, password: event.target.value })} required />
          </Field>
          <Field label="Role" htmlFor="adm-role">
            <select id="adm-role" className="input" value={adminForm.role} onChange={(event) => setAdminForm({ ...adminForm, role: event.target.value })}>
              <option value="admin">Admin — full operations</option>
              <option value="viewer">Viewer — read only</option>
            </select>
          </Field>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(pendingAdminDelete)}
        title="Remove administrator?"
        message={pendingAdminDelete ? `${pendingAdminDelete.email} will lose access immediately and all their sessions will be revoked.` : ''}
        confirmLabel="Remove account"
        danger
        busy={busy === 'admin'}
        onCancel={() => setPendingAdminDelete(null)}
        onConfirm={deleteAdmin}
      />
    </>
  );
}
