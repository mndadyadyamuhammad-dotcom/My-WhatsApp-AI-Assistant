import React, { useCallback, useEffect, useState } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { api } from './api.js';
import { AuthContext } from './auth.jsx';
import { ToastProvider, Spinner } from './components/ui.jsx';
import Layout from './components/Layout.jsx';
import Login from './pages/Login.jsx';
import Dashboard from './pages/Dashboard.jsx';
import Assistant from './pages/Assistant.jsx';
import Contacts from './pages/Contacts.jsx';
import Conversations from './pages/Conversations.jsx';
import Automation from './pages/Automation.jsx';
import Settings from './pages/Settings.jsx';
import Activity from './pages/Activity.jsx';

export default function App() {
  const [session, setSession] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const refresh = useCallback(async () => {
    try {
      const data = await api.session();
      setSession(data);
      setError('');
    } catch (err) {
      setError(err.message || 'Unable to reach the server.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { refresh(); }, [refresh]);

  if (loading) {
    return (
      <div className="auth-shell">
        <div className="auth-panel" style={{ gridColumn: '1 / -1' }}>
          <div style={{ display: 'grid', placeItems: 'center', gap: 14, color: '#cfe0ff' }}>
            <div className="brand-mark" style={{ width: 54, height: 54, fontSize: 20 }}>AB</div>
            <Spinner />
            <span style={{ fontSize: 13, letterSpacing: '0.04em' }}>Starting ABUMUSA AI…</span>
          </div>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="auth-shell">
        <div className="auth-panel" style={{ gridColumn: '1 / -1' }}>
          <div className="auth-card" style={{ textAlign: 'center' }}>
            <h1>Connection problem</h1>
            <p className="lead">{error}</p>
            <button type="button" className="btn btn-primary btn-block" onClick={() => { setLoading(true); refresh(); }}>
              Retry connection
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!session?.admin) {
    return (
      <ToastProvider>
        <Login setupRequired={Boolean(session?.setupRequired)} app={session?.app} onAuthenticated={refresh} />
      </ToastProvider>
    );
  }

  return (
    <AuthContext.Provider value={{ admin: session.admin, app: session.app, refresh }}>
      <ToastProvider>
        <Layout>
          <Routes>
            <Route path="/" element={<Dashboard />} />
            <Route path="/assistant" element={<Assistant />} />
            <Route path="/contacts" element={<Contacts />} />
            <Route path="/conversations" element={<Conversations />} />
            <Route path="/automation" element={<Automation />} />
            <Route path="/settings" element={<Settings />} />
            <Route path="/activity" element={<Activity />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Layout>
      </ToastProvider>
    </AuthContext.Provider>
  );
}
