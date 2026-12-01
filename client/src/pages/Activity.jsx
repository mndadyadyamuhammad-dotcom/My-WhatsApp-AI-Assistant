import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { api } from '../api.js';
import { Badge, EmptyState, Icon, Loading, timeAgo, useToast } from '../components/ui.jsx';

const LEVELS = [
  { value: '', label: 'All events' },
  { value: 'info', label: 'Information' },
  { value: 'warn', label: 'Warnings' },
  { value: 'error', label: 'Errors' },
];

export default function Activity() {
  const { error } = useToast();
  const [entries, setEntries] = useState([]);
  const [loading, setLoading] = useState(true);
  const [level, setLevel] = useState('');
  const [query, setQuery] = useState('');
  const [limit, setLimit] = useState(100);

  const load = useCallback(async (nextLimit = limit) => {
    setLoading(true);
    try {
      const data = await api.activity(nextLimit);
      setEntries(data.activity || []);
    } catch (err) {
      error(err.message);
    } finally {
      setLoading(false);
    }
  }, [error, limit]);

  useEffect(() => { load(); }, [load]);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return entries.filter((entry) => {
      if (level && (entry.level || 'info') !== level) return false;
      if (!needle) return true;
      return [entry.action, entry.detail, entry.actor, entry.entity, entry.ip]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(needle));
    });
  }, [entries, level, query]);

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Audit log</h1>
          <p>Every administrative action, incoming message and AI reply recorded by the server.</p>
        </div>
        <span className="spacer" />
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => load()} disabled={loading}>
          <Icon.refresh size={15} /> Refresh
        </button>
      </div>

      <div className="card">
        <div className="form-grid" style={{ marginBottom: 14 }}>
          <div className="field" style={{ marginBottom: 0 }}>
            <label className="label" htmlFor="search">Search</label>
            <input id="search" className="input" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Action, administrator, detail…" />
          </div>
          <div className="field" style={{ marginBottom: 0 }}>
            <label className="label" htmlFor="level">Severity</label>
            <select id="level" className="input" value={level} onChange={(event) => setLevel(event.target.value)}>
              {LEVELS.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
            </select>
          </div>
        </div>

        {loading ? (
          <Loading label="Loading activity…" />
        ) : filtered.length ? (
          <>
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>When</th>
                    <th>Action</th>
                    <th>Detail</th>
                    <th>Actor</th>
                    <th>Severity</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((entry) => (
                    <tr key={entry.id}>
                      <td style={{ whiteSpace: 'nowrap' }}>{timeAgo(entry.createdAt)}</td>
                      <td><span className="mono" style={{ fontSize: 12 }}>{entry.action}</span></td>
                      <td>{entry.detail || entry.entity || '—'}</td>
                      <td>{entry.actor || 'system'}</td>
                      <td><Badge tone={entry.level === 'error' ? 'danger' : entry.level === 'warn' ? 'warn' : 'muted'}>{entry.level || 'info'}</Badge></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="btn-row" style={{ marginTop: 14 }}>
              <span className="hint" style={{ margin: 0 }}>{filtered.length} of {entries.length} events shown</span>
              <span className="spacer" />
              {entries.length >= limit && limit < 200 ? (
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => { setLimit(200); load(200); }}>
                  Load more
                </button>
              ) : null}
            </div>
          </>
        ) : (
          <EmptyState
            icon={Icon.activity}
            title={entries.length ? 'No matching events' : 'No activity recorded yet'}
            message={entries.length ? 'Adjust the search or severity filter.' : 'Actions appear here as soon as the dashboard is used.'}
          />
        )}
      </div>
    </>
  );
}
