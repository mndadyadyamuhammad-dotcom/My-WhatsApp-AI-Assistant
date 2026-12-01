import React, { useState } from 'react';
import { api } from '../api.js';
import { Field, Icon, Spinner, useToast } from '../components/ui.jsx';

const FEATURES = [
  'Gemini-powered replies with full conversation context',
  'Official WhatsApp Cloud API delivery and status tracking',
  'Contact, conversation and automation control in one place',
  'Encrypted secrets, hashed passwords and audited actions',
];

export default function Login({ setupRequired, app, onAuthenticated }) {
  const { success, error } = useToast();
  const [form, setForm] = useState({ name: '', email: '', password: '', confirm: '' });
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  const isSetup = setupRequired;

  function update(key, value) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  async function submit(event) {
    event.preventDefault();
    setMessage('');
    if (isSetup && form.password !== form.confirm) {
      setMessage('Passwords do not match.');
      return;
    }
    setBusy(true);
    try {
      if (isSetup) {
        await api.setup({ name: form.name.trim(), email: form.email.trim(), password: form.password });
        success('Owner account created. Welcome to ABUMUSA AI.', 'Setup complete');
      } else {
        await api.login({ email: form.email.trim(), password: form.password });
        success('Signed in successfully.');
      }
      await onAuthenticated();
    } catch (err) {
      setMessage(err.message || 'Sign in failed.');
      error(err.message || 'Sign in failed.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="auth-shell">
      <section className="auth-features">
        <div className="brand" style={{ padding: 0, marginBottom: 26 }}>
          <div className="brand-mark">AB</div>
          <div className="brand-text">
            <strong style={{ color: '#fff' }}>ABUMUSA AI</strong>
            <span>Intelligent WhatsApp Assistant</span>
          </div>
        </div>
        <h2>Your WhatsApp desk,<br />powered by Gemini.</h2>
        <p>
          Answer customers instantly, keep every conversation on record and stay in control with
          emergency stop, audit logging and verified integrations.
        </p>
        <ul>
          {FEATURES.map((feature) => (
            <li key={feature}><Icon.check size={18} />{feature}</li>
          ))}
        </ul>
      </section>

      <section className="auth-panel">
        <form className="auth-card" onSubmit={submit} noValidate>
          <div className="auth-brand">
            <div className="brand-mark">AB</div>
            <div>
              <h1 style={{ fontSize: 18, marginBottom: 2 }}>{isSetup ? 'Create your owner account' : 'Administrator sign in'}</h1>
              <p style={{ fontSize: 12, color: 'var(--ink-500)' }}>
                {isSetup ? 'First run — this account becomes the owner.' : 'Secure access to the ABUMUSA AI dashboard.'}
              </p>
            </div>
          </div>

          {isSetup ? (
            <div className="banner">
              <Icon.shield />
              <div>
                <strong>No administrator exists yet.</strong> Create the owner account now. Credentials are
                hashed with scrypt and never stored in plain text.
              </div>
            </div>
          ) : null}

          {message ? (
            <div className="banner danger" role="alert">
              <Icon.alert />
              <div>{message}</div>
            </div>
          ) : null}

          {isSetup ? (
            <Field label="Full name" htmlFor="name" required>
              <input
                id="name"
                className="input"
                value={form.name}
                onChange={(event) => update('name', event.target.value)}
                autoComplete="name"
                placeholder="Musa Abdullahi"
                required
              />
            </Field>
          ) : null}

          <Field label="Email address" htmlFor="email" required>
            <input
              id="email"
              className="input"
              type="email"
              value={form.email}
              onChange={(event) => update('email', event.target.value)}
              autoComplete="username"
              placeholder="admin@company.com"
              required
            />
          </Field>

          <Field
            label="Password"
            htmlFor="password"
            required
            hint={isSetup ? 'At least 10 characters. Stored as a scrypt hash.' : undefined}
          >
            <input
              id="password"
              className="input"
              type="password"
              value={form.password}
              onChange={(event) => update('password', event.target.value)}
              autoComplete={isSetup ? 'new-password' : 'current-password'}
              placeholder="••••••••••"
              required
            />
          </Field>

          {isSetup ? (
            <Field label="Confirm password" htmlFor="confirm" required>
              <input
                id="confirm"
                className="input"
                type="password"
                value={form.confirm}
                onChange={(event) => update('confirm', event.target.value)}
                autoComplete="new-password"
                placeholder="••••••••••"
                required
              />
            </Field>
          ) : null}

          <button type="submit" className="btn btn-primary btn-block" disabled={busy} style={{ marginTop: 6 }}>
            {busy ? <Spinner /> : <Icon.key size={16} />}
            {isSetup ? 'Create account & continue' : 'Sign in'}
          </button>

          <p style={{ fontSize: 11.5, color: 'var(--ink-500)', marginTop: 16, lineHeight: 1.6, textAlign: 'center' }}>
            {app?.storage === 'supabase' ? 'Supabase PostgreSQL storage' : 'Local encrypted store'} · v{app?.version || '1.0.0'} · {app?.environment || 'production'}
          </p>
        </form>
      </section>
    </div>
  );
}
