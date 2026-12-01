import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { api } from '../api.js';
import {
  Badge, ConfirmDialog, EmptyState, Field, Icon, Loading, Modal, Spinner,
  initials, timeAgo, useToast,
} from '../components/ui.jsx';

const EMPTY = { name: '', phone: '', email: '', company: '', tags: '', notes: '', status: 'active' };

export default function Contacts() {
  const { success, error } = useToast();
  const [contacts, setContacts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState(null); // { id?, ...fields }
  const [form, setForm] = useState(EMPTY);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [detail, setDetail] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [pendingDelete, setPendingDelete] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const load = useCallback(async (term = search) => {
    try {
      const data = await api.contacts(term);
      setContacts(data.contacts || []);
    } catch (err) {
      error(err.message);
    } finally {
      setLoading(false);
    }
  }, [error, search]);

  useEffect(() => {
    const timer = setTimeout(() => load(search), search ? 300 : 0);
    return () => clearTimeout(timer);
  }, [search, load]);

  const stats = useMemo(() => ({
    total: contacts.length,
    active: contacts.filter((item) => item.status === 'active').length,
    restricted: contacts.filter((item) => item.status !== 'active').length,
  }), [contacts]);

  function openCreate() {
    setEditing({});
    setForm(EMPTY);
    setFormError('');
  }

  function openEdit(contact) {
    setEditing(contact);
    setForm({
      name: contact.name || '',
      phone: contact.phone || '',
      email: contact.email || '',
      company: contact.company || '',
      tags: (contact.tags || []).join(', '),
      notes: contact.notes || '',
      status: contact.status || 'active',
    });
    setFormError('');
  }

  function update(key, value) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  async function save(event) {
    event.preventDefault();
    setFormError('');
    if (!form.name.trim() || !form.phone.trim()) {
      setFormError('Name and phone number are required.');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        name: form.name.trim(),
        phone: form.phone.trim(),
        email: form.email.trim(),
        company: form.company.trim(),
        notes: form.notes.trim(),
        status: form.status,
        tags: form.tags.split(',').map((tag) => tag.trim()).filter(Boolean),
      };
      if (editing?.id) {
        await api.updateContact(editing.id, payload);
        success('Contact updated.', 'Saved');
      } else {
        await api.createContact(payload);
        success('Contact added.', 'Saved');
      }
      setEditing(null);
      await load();
    } catch (err) {
      setFormError(err.message);
    } finally {
      setSaving(false);
    }
  }

  async function openDetail(contact) {
    setDetail({ contact, messages: [], conversation: null });
    setDetailLoading(true);
    try {
      const data = await api.contact(contact.id);
      setDetail(data);
    } catch (err) {
      error(err.message);
    } finally {
      setDetailLoading(false);
    }
  }

  async function remove() {
    if (!pendingDelete) return;
    setDeleting(true);
    try {
      await api.deleteContact(pendingDelete.id);
      success('Contact deleted.', 'Removed');
      setPendingDelete(null);
      setDetail(null);
      await load();
    } catch (err) {
      error(err.message);
    } finally {
      setDeleting(false);
    }
  }

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Contacts</h1>
          <p>{stats.total} stored · {stats.active} active · {stats.restricted} restricted or blocked</p>
        </div>
        <span className="spacer" />
        <button type="button" className="btn btn-primary btn-sm" onClick={openCreate}>
          <Icon.plus size={15} /> Add contact
        </button>
      </div>

      <div className="card">
        <div className="field" style={{ marginBottom: 12 }}>
          <label className="label" htmlFor="contact-search">Search contacts</label>
          <input
            id="contact-search"
            className="input"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Name, phone number, company or tag…"
          />
        </div>

        {loading ? (
          <Loading label="Loading contacts…" />
        ) : contacts.length ? (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Contact</th>
                  <th>Phone</th>
                  <th>Company</th>
                  <th>Status</th>
                  <th>Updated</th>
                  <th aria-label="Actions" />
                </tr>
              </thead>
              <tbody>
                {contacts.map((contact) => (
                  <tr key={contact.id}>
                    <td>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        <span className="avatar">{initials(contact.name, contact.phone)}</span>
                        <div>
                          <button type="button" className="link-button" onClick={() => openDetail(contact)}>{contact.name || 'Unnamed'}</button>
                          <div className="hint" style={{ margin: 0 }}>{contact.email || 'No email'}</div>
                        </div>
                      </div>
                    </td>
                    <td className="mono" style={{ fontSize: 12.5 }}>{contact.phone}</td>
                    <td>{contact.company || '—'}</td>
                    <td>
                      <Badge tone={contact.status === 'active' ? 'ok' : contact.status === 'restricted' ? 'warn' : 'danger'} dot>
                        {contact.status}
                      </Badge>
                    </td>
                    <td style={{ whiteSpace: 'nowrap' }}>{timeAgo(contact.updatedAt || contact.createdAt)}</td>
                    <td>
                      <div className="btn-row" style={{ justifyContent: 'flex-end' }}>
                        <button type="button" className="btn btn-ghost btn-sm" onClick={() => openDetail(contact)}>View</button>
                        <button type="button" className="btn btn-ghost btn-sm" onClick={() => openEdit(contact)}>Edit</button>
                        <button type="button" className="btn btn-ghost btn-sm" onClick={() => setPendingDelete(contact)} aria-label={`Delete ${contact.name}`}>
                          <Icon.trash size={15} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState
            icon={Icon.users}
            title={search ? 'No contacts match your search' : 'No contacts yet'}
            message={search ? 'Try a different name, number or tag.' : 'Add a contact manually, or let incoming WhatsApp messages create them automatically.'}
            action={!search ? <button type="button" className="btn btn-primary" onClick={openCreate}>Add your first contact</button> : null}
          />
        )}
      </div>

      <Modal
        open={Boolean(editing)}
        title={editing?.id ? 'Edit contact' : 'Add contact'}
        onClose={() => setEditing(null)}
        footer={(
          <>
            <button type="button" className="btn btn-ghost" onClick={() => setEditing(null)} disabled={saving}>Cancel</button>
            <button type="submit" form="contact-form" className="btn btn-primary" disabled={saving}>
              {saving ? <Spinner /> : <Icon.check size={16} />} {editing?.id ? 'Save changes' : 'Create contact'}
            </button>
          </>
        )}
      >
        <form id="contact-form" onSubmit={save} noValidate>
          {formError ? <div className="banner danger" style={{ marginTop: 0 }}><Icon.alert /><div>{formError}</div></div> : null}
          <div className="form-grid">
            <Field label="Full name" htmlFor="c-name" required>
              <input id="c-name" className="input" value={form.name} onChange={(event) => update('name', event.target.value)} placeholder="Aisha Bello" required />
            </Field>
            <Field label="WhatsApp number" htmlFor="c-phone" required hint="Include the country code, e.g. +2348012345678.">
              <input id="c-phone" className="input" value={form.phone} onChange={(event) => update('phone', event.target.value)} placeholder="+2348012345678" required />
            </Field>
            <Field label="Email" htmlFor="c-email">
              <input id="c-email" className="input" type="email" value={form.email} onChange={(event) => update('email', event.target.value)} placeholder="aisha@example.com" />
            </Field>
            <Field label="Company" htmlFor="c-company">
              <input id="c-company" className="input" value={form.company} onChange={(event) => update('company', event.target.value)} placeholder="Bello Trading" />
            </Field>
            <Field label="Tags" htmlFor="c-tags" hint="Comma separated, up to 10.">
              <input id="c-tags" className="input" value={form.tags} onChange={(event) => update('tags', event.target.value)} placeholder="vip, wholesale" />
            </Field>
            <Field label="Status" htmlFor="c-status" hint="Restricted and blocked contacts never receive automated replies.">
              <select id="c-status" className="input" value={form.status} onChange={(event) => update('status', event.target.value)}>
                <option value="active">Active</option>
                <option value="restricted">Restricted</option>
                <option value="blocked">Blocked</option>
              </select>
            </Field>
          </div>
          <Field label="Notes" htmlFor="c-notes">
            <textarea id="c-notes" className="textarea" rows="3" maxLength="2000" value={form.notes} onChange={(event) => update('notes', event.target.value)} placeholder="Context the team should know." />
          </Field>
        </form>
      </Modal>

      <Modal
        open={Boolean(detail)}
        title="Contact details"
        onClose={() => setDetail(null)}
        footer={(
          <>
            <button type="button" className="btn btn-ghost" onClick={() => setDetail(null)}>Close</button>
            <button type="button" className="btn btn-ghost" onClick={() => { const current = detail.contact; setDetail(null); openEdit(current); }}>Edit</button>
            <button type="button" className="btn btn-danger" onClick={() => setPendingDelete(detail.contact)}>Delete</button>
          </>
        )}
      >
        {detailLoading ? <Loading label="Loading contact…" /> : detail?.contact ? (
          <>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 14 }}>
              <span className="avatar" style={{ width: 46, height: 46, fontSize: 15 }}>{initials(detail.contact.name, detail.contact.phone)}</span>
              <div>
                <strong style={{ fontSize: 15 }}>{detail.contact.name}</strong>
                <div className="hint" style={{ margin: 0 }}>{detail.contact.phone}</div>
              </div>
              <span className="spacer" />
              <Badge tone={detail.contact.status === 'active' ? 'ok' : 'warn'} dot>{detail.contact.status}</Badge>
            </div>
            <dl style={{ margin: '0 0 14px' }}>
              <div className="kv"><dt>Email</dt><dd>{detail.contact.email || '—'}</dd></div>
              <div className="kv"><dt>Company</dt><dd>{detail.contact.company || '—'}</dd></div>
              <div className="kv"><dt>Tags</dt><dd>{(detail.contact.tags || []).length ? detail.contact.tags.join(', ') : '—'}</dd></div>
              <div className="kv"><dt>Added</dt><dd>{timeAgo(detail.contact.createdAt)}</dd></div>
              <div className="kv"><dt>Notes</dt><dd>{detail.contact.notes || '—'}</dd></div>
            </dl>
            <h4 style={{ fontSize: 13, margin: '0 0 8px' }}>Conversation history</h4>
            {detail.messages?.length ? (
              <div className="thread-body" style={{ maxHeight: 260, padding: 0 }}>
                {detail.messages.map((message) => (
                  <div key={message.id} className={`msg ${message.direction === 'outbound' ? 'out' : 'in'}`}>
                    <div style={{ whiteSpace: 'pre-wrap' }}>{message.body}</div>
                    <div className="msg-meta">
                      <span>{message.direction === 'outbound' ? 'Sent' : 'Received'}</span>
                      <span>·</span>
                      <span>{timeAgo(message.createdAt)}</span>
                      {message.status ? <><span>·</span><span>{message.status}</span></> : null}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="hint">No messages exchanged with this contact yet.</p>
            )}
          </>
        ) : null}
      </Modal>

      <ConfirmDialog
        open={Boolean(pendingDelete)}
        title="Delete contact?"
        message={pendingDelete ? `${pendingDelete.name || pendingDelete.phone} will be removed from contacts. Conversation history is kept for auditing.` : ''}
        confirmLabel="Delete contact"
        danger
        busy={deleting}
        onCancel={() => setPendingDelete(null)}
        onConfirm={remove}
      />
    </>
  );
}
