import React, { useCallback, useEffect, useState } from 'react';
import { api } from '../api.js';
import { Badge, EmptyState, Icon, Loading, useToast } from '../components/ui.jsx';

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export default function Automation() {
  const { success, error } = useToast();
  const [form, setForm] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [stopBusy, setStopBusy] = useState(false);
  const [restricted, setRestricted] = useState('');

  const load = useCallback(async () => {
    try {
      const data = await api.settings();
      setForm({
        aiEnabled: data.automation.aiEnabled,
        autoReplyEnabled: data.automation.autoReplyEnabled,
        emergencyStop: data.automation.emergencyStop,
        maxRepliesPerDay: data.automation.maxRepliesPerDay,
        replyDelayMs: data.automation.replyDelayMs,
        fallbackMessage: data.automation.fallbackMessage || '',
        restrictedContacts: data.automation.restrictedContacts || [],
        operatingHours: {
          enabled: Boolean(data.automation.operatingHours?.enabled),
          start: data.automation.operatingHours?.start || '09:00',
          end: data.automation.operatingHours?.end || '18:00',
          timezone: data.automation.operatingHours?.timezone || 'UTC',
          days: data.automation.operatingHours?.days || [1, 2, 3, 4, 5],
        },
      });
      setRestricted((data.automation.restrictedContacts || []).join(', '));
    } catch (err) {
      error(err.message);
    } finally {
      setLoading(false);
    }
  }, [error]);

  useEffect(() => { load(); }, [load]);

  function set(key, value) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  function setHours(key, value) {
    setForm((current) => ({ ...current, operatingHours: { ...current.operatingHours, [key]: value } }));
  }

  function toggleDay(day) {
    setForm((current) => {
      const days = current.operatingHours.days.includes(day)
        ? current.operatingHours.days.filter((item) => item !== day)
        : [...current.operatingHours.days, day].sort();
      return { ...current, operatingHours: { ...current.operatingHours, days } };
    });
  }

  async function save() {
    setSaving(true);
    try {
      const payload = {
        aiEnabled: form.aiEnabled,
        autoReplyEnabled: form.autoReplyEnabled,
        maxRepliesPerDay: Number(form.maxRepliesPerDay) || 0,
        replyDelayMs: Number(form.replyDelayMs) || 0,
        fallbackMessage: form.fallbackMessage,
        restrictedContacts: restricted.split(',').map((item) => item.trim()).filter(Boolean),
        operatingHours: form.operatingHours,
      };
      const result = await api.saveAutomation(payload);
      setForm((current) => ({ ...current, ...result.automation }));
      success('Automation settings saved.', 'Saved');
    } catch (err) {
      error(err.message, 'Could not save');
    } finally {
      setSaving(false);
    }
  }

  async function emergency(active) {
    setStopBusy(true);
    try {
      const result = await api.emergencyStop(active);
      setForm((current) => ({ ...current, emergencyStop: result.automation.emergencyStop }));
      success(active ? 'Automated replies halted immediately.' : 'Automated replies resumed.', active ? 'Emergency stop engaged' : 'Automation resumed');
    } catch (err) {
      error(err.message);
    } finally {
      setStopBusy(false);
    }
  }

  if (loading) return <Loading label="Loading automation settings…" />;
  if (!form) return <EmptyState icon={Icon.alert} title="Settings unavailable" message="Could not load automation settings." action={<button type="button" className="btn btn-primary" onClick={load}>Try again</button>} />;

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Automation control</h1>
          <p>Decide when ABUMUSA AI answers, how many replies it sends and when it must stop.</p>
        </div>
      </div>

      <div className={`card ${form.emergencyStop ? 'emergency-card' : ''}`} style={{ borderColor: form.emergencyStop ? 'var(--red-500)' : undefined }}>
        <div className="card-head">
          <span className="stat-icon red"><Icon.alert size={17} /></span>
          <div>
            <h3>Emergency stop</h3>
            <div className="card-sub">Immediately blocks every automated reply, including AI answers</div>
          </div>
          <span className="spacer" />
          <Badge tone={form.emergencyStop ? 'danger' : 'ok'} dot>{form.emergencyStop ? 'Engaged' : 'Released'}</Badge>
        </div>
        <p style={{ fontSize: 13, color: 'var(--ink-500)', marginTop: 0 }}>
          Incoming messages are still recorded while stopped, so you can reply manually from Conversations.
          Releasing the stop restores the AI and automatic reply settings below.
        </p>
        <button
          type="button"
          className={`btn ${form.emergencyStop ? 'btn-gold' : 'btn-danger'}`}
          onClick={() => emergency(!form.emergencyStop)}
          disabled={stopBusy}
        >
          <Icon.alert size={16} />
          {stopBusy ? 'Applying…' : form.emergencyStop ? 'Release emergency stop' : 'Engage emergency stop'}
        </button>
      </div>

      <div className="grid-2">
        <div className="card">
          <div className="card-head"><h3>Reply behaviour</h3></div>
          <div className="switch">
            <div className="switch-text">
              <strong>AI automation</strong>
              <span>Use Gemini to answer incoming messages.</span>
            </div>
            <label className="toggle">
              <input type="checkbox" checked={form.aiEnabled} onChange={(event) => set('aiEnabled', event.target.checked)} />
              <span className="sr-only">AI automation</span>
            </label>
          </div>
          <div className="switch">
            <div className="switch-text">
              <strong>Automatic replies</strong>
              <span>Send the AI answer back through WhatsApp automatically.</span>
            </div>
            <label className="toggle">
              <input type="checkbox" checked={form.autoReplyEnabled} onChange={(event) => set('autoReplyEnabled', event.target.checked)} />
              <span className="sr-only">Automatic replies</span>
            </label>
          </div>
          <div className="form-grid">
            <div className="field">
              <label className="label" htmlFor="maxReplies">Maximum replies per day</label>
              <input id="maxReplies" className="input" type="number" min="0" max="5000" value={form.maxRepliesPerDay} onChange={(event) => set('maxRepliesPerDay', event.target.value)} />
              <span className="hint">0 means unlimited.</span>
            </div>
            <div className="field">
              <label className="label" htmlFor="delay">Reply delay (ms)</label>
              <input id="delay" className="input" type="number" min="0" max="60000" step="250" value={form.replyDelayMs} onChange={(event) => set('replyDelayMs', event.target.value)} />
              <span className="hint">Human-like pause before sending.</span>
            </div>
          </div>
          <div className="field">
            <label className="label" htmlFor="fallback">Fallback message</label>
            <textarea id="fallback" className="textarea" rows="2" maxLength="1000" value={form.fallbackMessage} onChange={(event) => set('fallbackMessage', event.target.value)} placeholder="Thanks for your message — a team member will reply shortly." />
            <span className="hint">Sent when the AI is unavailable or a limit is reached.</span>
          </div>
          <div className="field">
            <label className="label" htmlFor="restricted">Restricted contacts</label>
            <textarea id="restricted" className="textarea" rows="2" value={restricted} onChange={(event) => setRestricted(event.target.value)} placeholder="+2348012345678, +2348098765432" />
            <span className="hint">Comma-separated phone numbers that never receive automated replies.</span>
          </div>
        </div>

        <div className="card">
          <div className="card-head"><h3>Business operating hours</h3></div>
          <div className="switch">
            <div className="switch-text">
              <strong>Only reply during operating hours</strong>
              <span>Outside these hours messages are recorded without an automatic answer.</span>
            </div>
            <label className="toggle">
              <input type="checkbox" checked={form.operatingHours.enabled} onChange={(event) => setHours('enabled', event.target.checked)} />
              <span className="sr-only">Operating hours</span>
            </label>
          </div>
          <div className="form-grid">
            <div className="field">
              <label className="label" htmlFor="start">Opens</label>
              <input id="start" className="input" type="time" value={form.operatingHours.start} onChange={(event) => setHours('start', event.target.value)} disabled={!form.operatingHours.enabled} />
            </div>
            <div className="field">
              <label className="label" htmlFor="end">Closes</label>
              <input id="end" className="input" type="time" value={form.operatingHours.end} onChange={(event) => setHours('end', event.target.value)} disabled={!form.operatingHours.enabled} />
            </div>
          </div>
          <div className="field">
            <label className="label" htmlFor="tz">Timezone</label>
            <input id="tz" className="input" value={form.operatingHours.timezone} onChange={(event) => setHours('timezone', event.target.value)} placeholder="Africa/Lagos" disabled={!form.operatingHours.enabled} />
            <span className="hint">IANA timezone name, for example Africa/Lagos or Europe/London.</span>
          </div>
          <div className="field">
            <span className="label">Active days</span>
            <div className="btn-row" style={{ flexWrap: 'wrap' }}>
              {DAYS.map((day, index) => (
                <button
                  key={day}
                  type="button"
                  className={`btn btn-sm ${form.operatingHours.days.includes(index) ? 'btn-primary' : 'btn-ghost'}`}
                  onClick={() => toggleDay(index)}
                  disabled={!form.operatingHours.enabled}
                  aria-pressed={form.operatingHours.days.includes(index)}
                >
                  {day}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      <div className="btn-row" style={{ marginTop: 4 }}>
        <button type="button" className="btn btn-primary" onClick={save} disabled={saving}>
          <Icon.check size={16} /> {saving ? 'Saving…' : 'Save automation settings'}
        </button>
        <button type="button" className="btn btn-ghost" onClick={load} disabled={saving}>Reset changes</button>
      </div>
    </>
  );
}
