import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import { EmptyState, Icon, Spinner, timeAgo, useToast } from '../components/ui.jsx';

const STARTERS = [
  'Write a friendly welcome message for a new WhatsApp customer.',
  'Summarise our return policy in three short lines.',
  'Draft a reply for a customer asking about delivery times.',
];

export default function Assistant() {
  const { error } = useToast();
  const [turns, setTurns] = useState([]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [model, setModel] = useState('');
  const [notice, setNotice] = useState('');
  const [configured, setConfigured] = useState(true);
  const endRef = useRef(null);

  useEffect(() => {
    api.settings()
      .then((data) => {
        setModel(data.ai?.model || data.integrations?.gemini?.model || '');
        setConfigured(Boolean(data.integrations?.gemini?.configured));
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [turns, busy]);

  async function send(text) {
    const message = String(text || input).trim();
    if (!message || busy) return;
    const history = turns.map((turn) => ({ role: turn.role, text: turn.text }));
    setTurns((current) => [...current, { role: 'user', text: message, at: new Date().toISOString() }]);
    setInput('');
    setBusy(true);
    setNotice('');
    try {
      const result = await api.chat({ message, history });
      setModel(result.model || model);
      setTurns((current) => [...current, { role: 'assistant', text: result.reply, at: result.createdAt, usage: result.usage }]);
    } catch (err) {
      if (err.status === 503) setConfigured(false);
      setNotice(err.message);
      error(err.message, 'AI request failed');
    } finally {
      setBusy(false);
    }
  }

  function onSubmit(event) {
    event.preventDefault();
    send();
  }

  return (
    <>
      <div className="page-head">
        <div>
          <h1>AI Assistant</h1>
          <p>Test the exact Gemini configuration and system instructions used for WhatsApp replies.</p>
        </div>
        <span className="spacer" />
        <div className="btn-row">
          {model ? <span className="badge info">{model}</span> : null}
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setTurns([])} disabled={!turns.length || busy}>
            Clear conversation
          </button>
        </div>
      </div>

      {!configured ? (
        <div className="banner warn">
          <Icon.alert />
          <div>
            <strong>Gemini is not connected.</strong> Add a Gemini API key in
            <Link to="/settings"> Settings → Integrations</Link> (or set the <code>GEMINI_API_KEY</code> environment
            variable), then test the connection. This playground will report an error until a real request succeeds.
          </div>
        </div>
      ) : null}

      {notice ? <div className="banner danger"><Icon.alert /><div>{notice}</div></div> : null}

      <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
        <div style={{ padding: '14px 16px', borderBottom: '1px solid var(--ink-200)', display: 'flex', alignItems: 'center', gap: 10 }}>
          <span className="stat-icon gold"><Icon.sparkle size={17} /></span>
          <div>
            <strong style={{ fontSize: 14 }}>Gemini playground</strong>
            <div className="card-sub">Prompts are not sent to WhatsApp contacts</div>
          </div>
        </div>

        <div style={{ padding: 16, minHeight: 320, maxHeight: '52vh', overflowY: 'auto', background: '#f7f9fc', display: 'flex', flexDirection: 'column', gap: 10 }}>
          {!turns.length ? (
            <div style={{ margin: 'auto 0' }}>
              <EmptyState
                icon={Icon.sparkle}
                title="Ask the assistant anything"
                message="This uses your saved system prompt, model, temperature and token limit, so you see exactly how customers will be answered."
              />
              <div className="btn-row" style={{ justifyContent: 'center', flexWrap: 'wrap' }}>
                {STARTERS.map((starter) => (
                  <button key={starter} type="button" className="btn btn-ghost btn-sm" onClick={() => send(starter)} disabled={busy}>
                    {starter}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            turns.map((turn, index) => (
              <div key={`${turn.at}-${index}`} className={`msg ${turn.role === 'user' ? 'out' : 'in'}`} style={{ maxWidth: '88%' }}>
                <div style={{ whiteSpace: 'pre-wrap' }}>{turn.text}</div>
                <div className="msg-meta">
                  <span>{turn.role === 'user' ? 'You' : 'ABUMUSA AI'}</span>
                  <span>·</span>
                  <span>{timeAgo(turn.at)}</span>
                  {turn.usage?.totalTokens ? <><span>·</span><span>{turn.usage.totalTokens} tokens</span></> : null}
                </div>
              </div>
            ))
          )}
          {busy ? (
            <div className="msg in" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Spinner dark /> <span style={{ fontSize: 12.5, color: 'var(--ink-500)' }}>Gemini is thinking…</span>
            </div>
          ) : null}
          <div ref={endRef} />
        </div>

        <form onSubmit={onSubmit} style={{ padding: 12, borderTop: '1px solid var(--ink-200)' }}>
          <div className="composer">
            <label className="sr-only" htmlFor="prompt">Prompt</label>
            <textarea
              id="prompt"
              className="textarea"
              rows={1}
              value={input}
              onChange={(event) => setInput(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && !event.shiftKey) {
                  event.preventDefault();
                  send();
                }
              }}
              placeholder="Ask Gemini to draft a reply…"
              maxLength={4000}
            />
            <button type="submit" className="btn btn-primary" disabled={busy || !input.trim()}>
              {busy ? <Spinner /> : <Icon.send size={16} />}
              <span style={{ display: 'none' }}>Send</span>
            </button>
          </div>
          <p className="hint">Enter sends · Shift + Enter adds a new line · Rate limited to 20 requests per minute.</p>
        </form>
      </div>
    </>
  );
}
