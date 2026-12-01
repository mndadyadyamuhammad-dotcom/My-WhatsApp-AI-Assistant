import React, { useState } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { Icon, useToast, Badge, initials, ConfirmDialog } from './ui.jsx';

const NAV = [
  { to: '/', label: 'Dashboard', icon: Icon.dashboard, end: true },
  { to: '/conversations', label: 'Conversations', icon: Icon.chat },
  { to: '/contacts', label: 'Contacts', icon: Icon.users },
  { to: '/assistant', label: 'AI Assistant', icon: Icon.sparkle },
  { to: '/automation', label: 'Automation', icon: Icon.bolt },
  { to: '/settings', label: 'Settings', icon: Icon.settings },
  { to: '/activity', label: 'Audit log', icon: Icon.activity },
];

const MOBILE = NAV.filter((item) => ['/', '/conversations', '/contacts', '/automation', '/settings'].includes(item.to));

const TITLES = {
  '/': ['Dashboard', 'Live overview of your WhatsApp assistant'],
  '/conversations': ['Conversations', 'Monitor and intervene in customer chats'],
  '/contacts': ['Contacts', 'People your assistant talks to'],
  '/assistant': ['AI Assistant', 'Test Gemini against your instructions'],
  '/automation': ['Automation', 'Control replies, hours and emergency stop'],
  '/settings': ['Settings', 'Integrations, security and application info'],
  '/activity': ['Audit log', 'Every administrative action, recorded'],
};

export default function Layout({ children }) {
  const { admin, app } = useAuth();
  const { success, error } = useToast();
  const location = useLocation();
  const navigate = useNavigate();
  const [confirmLogout, setConfirmLogout] = useState(false);
  const [busy, setBusy] = useState(false);

  const [title, subtitle] = TITLES[location.pathname] || TITLES['/'];

  async function logout() {
    setBusy(true);
    try {
      await api.logout();
      success('You have been signed out.', 'Signed out');
      window.location.assign('/');
    } catch (err) {
      error(err.message);
      setBusy(false);
      setConfirmLogout(false);
    }
  }

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-mark">AB</div>
          <div className="brand-text">
            <strong>ABUMUSA AI</strong>
            <span>WhatsApp Assistant</span>
          </div>
        </div>

        <nav aria-label="Main navigation">
          <div className="nav-section">Workspace</div>
          {NAV.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}
            >
              <item.icon className="nav-icon" />
              <span>{item.label}</span>
            </NavLink>
          ))}
        </nav>

        <div className="sidebar-foot">
          <div className="sidebar-card">
            <strong>{admin?.name || 'Administrator'}</strong>
            <span>{admin?.role === 'owner' ? 'Owner account' : admin?.role === 'viewer' ? 'Read-only access' : 'Administrator'}</span>
            <div style={{ marginTop: 10, display: 'flex', alignItems: 'center', gap: 6 }}>
              <span className="badge on-dark">
                <span className="dot" style={{ color: '#7ee2b8' }} />
                {app?.storage === 'supabase' ? 'Supabase' : 'Local store'}
              </span>
            </div>
            <button type="button" className="btn btn-ghost btn-sm btn-block" style={{ marginTop: 10, color: '#dbe6ff', borderColor: 'rgba(255,255,255,0.18)' }} onClick={() => setConfirmLogout(true)}>
              <Icon.logout size={15} /> Sign out
            </button>
          </div>
        </div>
      </aside>

      <div className="main-col">
        <header className="topbar">
          <div className="brand-mark" style={{ width: 34, height: 34, fontSize: 13, borderRadius: 10 }} aria-hidden="true">AB</div>
          <div>
            <div className="topbar-title">{title}</div>
            <div className="topbar-sub">{subtitle}</div>
          </div>
          <div className="topbar-right">
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => navigate('/assistant')} title="Open AI playground">
              <Icon.sparkle size={15} /> <span style={{ display: 'none' }}>Ask AI</span>
            </button>
            <div className="avatar" title={admin?.email}>{initials(admin?.name, admin?.email)}</div>
          </div>
        </header>

        <main className="content">{children}</main>

        <nav className="mobile-nav" aria-label="Mobile navigation">
          {MOBILE.map((item) => (
            <NavLink key={item.to} to={item.to} end={item.end} className={({ isActive }) => (isActive ? 'active' : '')}>
              <item.icon />
              <span>{item.label}</span>
            </NavLink>
          ))}
        </nav>
      </div>

      <ConfirmDialog
        open={confirmLogout}
        title="Sign out of ABUMUSA AI?"
        message="Your session will end on this device. Stored data and integrations stay connected."
        confirmLabel="Sign out"
        busy={busy}
        onCancel={() => setConfirmLogout(false)}
        onConfirm={logout}
      />
      <Badge tone="muted" className="sr-only">{title}</Badge>
    </div>
  );
}
