import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import { Badge, EmptyState, Icon, Loading, StatCard, timeAgo, useToast } from '../components/ui.jsx';

function statusTone(value) {
  if (value === 'ok' || value === 'operational' || value === 'enabled' || value === 'configured') return 'ok';
  if (value === 'unverified' || value === 'degraded' || value === 'disabled') return 'warn';
  if (value === 'not_configured' || value === 'stopped') return 'danger';
  return 'muted';
}

export default function Dashboard() {
  const { success, error } = useToast();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [testing, setTesting] = useState('');
  const [stopBusy, setStopBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const payload = await api.dashboard();
      setData(payload);
    } catch (err) {
      error(err.message);
    } finally {
      setLoading(false);
    }
  }, [error]);

  useEffect(() => { load(); }, [load]);

  async function runTest(kind) {
    setTesting(kind);
    try {
      const result = kind === 'gemini' ? await api.testGemini() : await api.testWhatsApp();
      const test = kind === 'gemini' ? result.gemini : result.whatsapp;
      if (test?.ok) success(`${kind === 'gemini' ? 'Gemini' : 'WhatsApp'} responded successfully.`, 'Connection verified');
      else error(test?.error || 'Connection test failed.', 'Connection test failed');
      await load();
    } catch (err) {
      error(err.message);
    } finally {
      setTesting('');
    }
  }

  async function toggleStop(active) {
    setStopBusy(true);
    try {
      await api.emergencyStop(active);
      success(active ? 'All automated replies are halted.' : 'Automated replies resumed.', active ? 'Emergency stop engaged' : 'Automation resumed');
      await load();
    } catch (err) {
      error(err.message);
    } finally {
      setStopBusy(false);
    }
  }

  if (loading) return <Loading label="Loading dashboard…" />;
  if (!data) {
    return (
      <EmptyState
        icon={Icon.alert}
        title="Dashboard unavailable"
        message="The dashboard data could not be loaded."
        action={<button type="button" className="btn btn-primary" onClick={load}>Try again</button>}
      />
    );
  }

  const { stats, assistant, gemini, whatsapp, storage, health, recentActivity } = data;

  return (
    <>
      {assistant.emergencyStop ? (
        <div className="emergency-bar" role="alert">
          <Icon.alert size={20} />
          <div>
            <strong>Emergency stop is engaged</strong>
            <span>No automated replies will be sent until you resume automation.</span>
          </div>
          <span className="spacer" />
          <button type="button" className="btn btn-gold btn-sm" onClick={() => toggleStop(false)} disabled={stopBusy}>
            <Icon.play size={15} /> Resume automation
          </button>
        </div>
      ) : null}

      <section className="hero">
        <span className="eyebrow" style={{ color: 'var(--gold-400)' }}>ABUMUSA AI · Control centre</span>
        <h1>Welcome back. Your assistant is {assistant.state === 'online' ? 'online' : assistant.state === 'stopped' ? 'stopped' : 'waiting for configuration'}.</h1>
        <p>
          {stats.received} messages received · {stats.sent} replies sent · {stats.aiReplies} answered by AI.
          {' '}Model: {assistant.model || 'not selected'}.
        </p>
        <div className="hero-meta">
          <Badge tone={assistant.aiEnabled ? 'ok' : 'warn'} dot>{assistant.aiEnabled ? 'AI automation on' : 'AI automation off'}</Badge>
          <Badge tone={assistant.autoReplyEnabled ? 'ok' : 'warn'} dot>{assistant.autoReplyEnabled ? 'Auto replies on' : 'Auto replies off'}</Badge>
          <Badge tone={gemini.verified ? 'ok' : gemini.configured ? 'warn' : 'danger'} dot>
            Gemini {gemini.verified ? 'verified' : gemini.configured ? 'unverified' : 'not configured'}
          </Badge>
          <Badge tone={whatsapp.verified ? 'ok' : whatsapp.configured ? 'warn' : 'danger'} dot>
            WhatsApp {whatsapp.verified ? 'verified' : whatsapp.configured ? 'unverified' : 'not configured'}
          </Badge>
          <Badge tone="on-dark">{storage.label}</Badge>
        </div>
      </section>

      {(!gemini.configured || !whatsapp.configured) ? (
        <div className="banner warn">
          <Icon.info />
          <div>
            <strong>Connect your providers to go live.</strong> The dashboard, contacts and conversations work now.
            Automated WhatsApp replies need a Gemini API key and WhatsApp Cloud API credentials, configured in
            <Link to="/settings"> Settings → Integrations</Link>. Statuses stay “unverified” until a real API test passes.
          </div>
        </div>
      ) : null}

      <div className="stat-grid">
        <StatCard label="Contacts" value={stats.contacts} foot="People stored" icon={Icon.users} />
        <StatCard label="Conversations" value={stats.conversations} foot={`${stats.activeConversations} active · ${stats.pausedConversations} paused`} icon={Icon.chat} />
        <StatCard label="Messages received" value={stats.received} foot={`${stats.received24h} in last 24h`} icon={Icon.whatsapp} tone="green" />
        <StatCard label="Messages sent" value={stats.sent} foot={`${stats.sent24h} in last 24h`} icon={Icon.send} tone="gold" />
        <StatCard label="AI replies" value={stats.aiReplies} foot={`${stats.automationRate}% of sent replies`} icon={Icon.sparkle} />
        <StatCard label="Unread" value={stats.unread} foot="Awaiting attention" icon={Icon.chat} tone={stats.unread ? 'red' : ''} />
        <StatCard label="Response rate" value={`${stats.responseRate}%`} foot="Replies per received message" icon={Icon.activity} />
        <StatCard label="Failed sends" value={stats.failed} foot="Delivery errors recorded" icon={Icon.alert} tone={stats.failed ? 'red' : ''} />
      </div>

      <h2 className="section-title">Integrations</h2>
      <div className="grid-2">
        <div className="card">
          <div className="card-head">
            <span className="stat-icon gold"><Icon.sparkle size={17} /></span>
            <div>
              <h3>Google Gemini</h3>
              <div className="card-sub">Language model for customer replies</div>
            </div>
            <span className="spacer" />
            <Badge tone={gemini.verified ? 'ok' : gemini.configured ? 'warn' : 'danger'} dot>
              {gemini.verified ? 'Verified' : gemini.configured ? 'Unverified' : 'Not configured'}
            </Badge>
          </div>
          <dl style={{ margin: 0 }}>
            <div className="kv"><dt>Model</dt><dd>{gemini.model || '—'}</dd></div>
            <div className="kv"><dt>Key source</dt><dd>{gemini.source === 'environment' ? 'Environment variable' : gemini.source === 'dashboard' ? 'Saved in dashboard' : 'Not provided'}</dd></div>
            <div className="kv"><dt>Last test</dt><dd>{gemini.lastCheckedAt ? timeAgo(gemini.lastCheckedAt) : 'Never tested'}</dd></div>
          </dl>
          {gemini.lastError ? <div className="banner danger" style={{ marginTop: 12, marginBottom: 0 }}><Icon.alert /><div>{gemini.lastError}</div></div> : null}
          <div className="btn-row" style={{ marginTop: 14 }}>
            <button type="button" className="btn btn-primary btn-sm" onClick={() => runTest('gemini')} disabled={testing === 'gemini' || !gemini.configured}>
              <Icon.refresh size={15} /> {testing === 'gemini' ? 'Testing…' : 'Test connection'}
            </button>
            <Link to="/settings" className="btn btn-ghost btn-sm">Configure</Link>
          </div>
        </div>

        <div className="card">
          <div className="card-head">
            <span className="stat-icon green"><Icon.whatsapp size={17} /></span>
            <div>
              <h3>WhatsApp Cloud API</h3>
              <div className="card-sub">Meta Business messaging channel</div>
            </div>
            <span className="spacer" />
            <Badge tone={whatsapp.verified ? 'ok' : whatsapp.configured ? 'warn' : 'danger'} dot>
              {whatsapp.verified ? 'Verified' : whatsapp.configured ? 'Unverified' : 'Not configured'}
            </Badge>
          </div>
          <dl style={{ margin: 0 }}>
            <div className="kv"><dt>Number</dt><dd>{whatsapp.displayPhoneNumber || '—'}</dd></div>
            <div className="kv"><dt>Business name</dt><dd>{whatsapp.verifiedName || '—'}</dd></div>
            <div className="kv"><dt>Webhook verification</dt><dd>{whatsapp.webhookReady ? 'Token set' : 'Missing token'}</dd></div>
            <div className="kv"><dt>Signature validation</dt><dd>{whatsapp.signatureReady ? 'App secret set' : 'Missing app secret'}</dd></div>
          </dl>
          {whatsapp.lastError ? <div className="banner danger" style={{ marginTop: 12, marginBottom: 0 }}><Icon.alert /><div>{whatsapp.lastError}</div></div> : null}
          <div className="btn-row" style={{ marginTop: 14 }}>
            <button type="button" className="btn btn-primary btn-sm" onClick={() => runTest('whatsapp')} disabled={testing === 'whatsapp' || !whatsapp.configured}>
              <Icon.refresh size={15} /> {testing === 'whatsapp' ? 'Testing…' : 'Test connection'}
            </button>
            <Link to="/settings" className="btn btn-ghost btn-sm">Configure</Link>
          </div>
        </div>
      </div>

      <h2 className="section-title">Automation & system health</h2>
      <div className="grid-2">
        <div className="card">
          <div className="card-head">
            <h3>Automation</h3>
            <span className="spacer" />
            <Badge tone={assistant.emergencyStop ? 'danger' : assistant.aiEnabled ? 'ok' : 'warn'} dot>
              {assistant.emergencyStop ? 'Stopped' : assistant.aiEnabled ? 'Running' : 'Paused'}
            </Badge>
          </div>
          <dl style={{ margin: 0 }}>
            <div className="kv"><dt>AI replies</dt><dd>{assistant.aiEnabled ? 'Enabled' : 'Disabled'}</dd></div>
            <div className="kv"><dt>Automatic replies</dt><dd>{assistant.autoReplyEnabled ? 'Enabled' : 'Disabled'}</dd></div>
            <div className="kv"><dt>Daily reply limit</dt><dd>{assistant.maxRepliesPerDay === 0 ? 'Unlimited' : `${assistant.maxRepliesPerDay} / day`}</dd></div>
            <div className="kv">
              <dt>Operating hours</dt>
              <dd>{assistant.operatingHours?.enabled ? `${assistant.operatingHours.start}–${assistant.operatingHours.end} ${assistant.operatingHours.timezone}` : 'Always on'}</dd>
            </div>
          </dl>
          <div className="btn-row" style={{ marginTop: 14 }}>
            <Link to="/automation" className="btn btn-ghost btn-sm">Automation settings</Link>
            <button
              type="button"
              className={`btn btn-sm ${assistant.emergencyStop ? 'btn-gold' : 'btn-danger'}`}
              onClick={() => toggleStop(!assistant.emergencyStop)}
              disabled={stopBusy}
            >
              <Icon.alert size={15} /> {assistant.emergencyStop ? 'Release stop' : 'Emergency stop'}
            </button>
          </div>
        </div>

        <div className="card">
          <div className="card-head">
            <h3>System health</h3>
            <span className="spacer" />
            <Badge tone={statusTone(health.status)} dot>{health.status}</Badge>
          </div>
          <dl style={{ margin: 0 }}>
            <div className="kv"><dt>API</dt><dd><Badge tone={statusTone(health.checks.api)}>{health.checks.api}</Badge></dd></div>
            <div className="kv"><dt>Storage</dt><dd><Badge tone="ok">{storage.kind === 'supabase' ? 'supabase' : 'local'}</Badge></dd></div>
            <div className="kv"><dt>Gemini</dt><dd><Badge tone={statusTone(health.checks.gemini)}>{health.checks.gemini}</Badge></dd></div>
            <div className="kv"><dt>WhatsApp</dt><dd><Badge tone={statusTone(health.checks.whatsapp)}>{health.checks.whatsapp}</Badge></dd></div>
            <div className="kv"><dt>Webhook</dt><dd><Badge tone={statusTone(health.checks.webhook)}>{health.checks.webhook}</Badge></dd></div>
            <div className="kv"><dt>Uptime</dt><dd>{Math.floor(health.uptimeSeconds / 60)}m {health.uptimeSeconds % 60}s</dd></div>
            <div className="kv"><dt>Version</dt><dd>v{health.version} · {health.node}</dd></div>
          </dl>
        </div>
      </div>

      <h2 className="section-title">Recent activity</h2>
      <div className="card">
        <div className="card-head">
          <h3>Latest events</h3>
          <span className="spacer" />
          <Link to="/activity" className="btn btn-ghost btn-sm">Full audit log</Link>
        </div>
        {recentActivity?.length ? (
          <ul className="list-plain">
            {recentActivity.map((entry) => (
              <li key={entry.id}>
                <span className={`activity-dot ${entry.level || ''}`} />
                <div className="activity-main">
                  <strong>{entry.action}</strong>
                  <span>{entry.detail || entry.entity} · {entry.actor || 'system'}</span>
                </div>
                <span className="activity-time">{timeAgo(entry.createdAt)}</span>
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState
            icon={Icon.activity}
            title="No activity yet"
            message="Administrative actions, incoming messages and AI replies will appear here."
          />
        )}
      </div>
    </>
  );
}
