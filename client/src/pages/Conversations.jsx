import React, { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../api.js';
import {
  Badge, ConfirmDialog, EmptyState, Icon, Loading, Spinner, initials, timeAgo, useToast,
} from '../components/ui.jsx';

const FILTERS = [
  { value: '', label: 'All' },
  { value: 'active', label: 'Active' },
  { value: 'paused', label: 'Paused' },
  { value: 'closed', label: 'Closed' },
];

export default function Conversations() {
  const { success, error } = useToast();
  const [list, setList] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('');
  const [activeId, setActiveId] = useState(null);
  const [thread, setThread] = useState(null);
  const [threadLoading, setThreadLoading] = useState(false);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [pendingDelete, setPendingDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const endRef = useRef(null);

  const loadList = useCallback(async (term = search) => {
    try {
      const data = await api.conversations(term);
      setList(data.conversations || []);
    } catch (err) {
      error(err.message);
    } finally {
      setLoading(false);
    }
  }, [error, search]);

  useEffect(() => {
    const timer = setTimeout(() => loadList(search), search ? 300 : 0);
    return () => clearTimeout(timer);
  }, [search, loadList]);

  const open = useCallback(async (id) => {
    setActiveId(id);
    setThreadLoading(true);
    try {
      const data = await api.conversation(id);
      setThread(data);
      if (data.conversation?.unreadCount) {
        await api.markRead(id).catch(() => {});
        setList((current) => current.map((item) => (item.id === id ? { ...item, unreadCount: 0 } : item)));
      }
    } catch (err) {
      error(err.message);
    } finally {
      setThreadLoading(false);
    }
  }, [error]);

  useEffect(() => {
    if (!activeId && list.length) open(list[0].id);
  }, [list, activeId, open]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'end' });
  }, [thread, threadLoading]);

  async function send(event) {
    event.preventDefault();
    const body = draft.trim();
    if (!body || !activeId || sending) return;
    setSending(true);
    try {
      const result = await api.sendMessage(activeId, { body });
      setThread((current) => (current ? { ...current, messages: [...current.messages, result.message] } : current));
      setDraft('');
      success('Message sent through WhatsApp.', 'Sent');
      loadList();
    } catch (err) {
      error(err.message, 'Message not sent');
    } finally {
      setSending(false);
    }
  }

  async function patchConversation(patch, message) {
    if (!activeId) return;
    try {
      const result = await api.updateConversation(activeId, patch);
      setThread((current) => (current ? { ...current, conversation: result.conversation } : current));
      setList((current) => current.map((item) => (item.id === activeId ? { ...item, ...result.conversation } : item)));
      if (message) success(message);
    } catch (err) {
      error(err.message);
    }
  }

  async function remove() {
    if (!activeId) return;
    setDeleting(true);
    try {
      await api.deleteConversation(activeId);
      success('Conversation deleted.', 'Removed');
      setPendingDelete(false);
      setThread(null);
      setActiveId(null);
      await loadList();
    } catch (err) {
      error(err.message);
    } finally {
      setDeleting(false);
    }
  }

  const visible = filter ? list.filter((item) => item.status === filter) : list;
  const conversation = thread?.conversation;

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Conversations</h1>
          <p>Every WhatsApp thread, with AI replies, delivery status and administrator intervention.</p>
        </div>
        <span className="spacer" />
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => { loadList(); if (activeId) open(activeId); }}>
          <Icon.refresh size={15} /> Refresh
        </button>
      </div>

      <div className="chat-layout">
        <div className="conv-list">
          <div style={{ padding: 12, borderBottom: '1px solid var(--ink-200)' }}>
            <label className="sr-only" htmlFor="conv-search">Search conversations</label>
            <input
              id="conv-search"
              className="input"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search name or number…"
            />
            <div className="btn-row" style={{ marginTop: 10, gap: 6 }}>
              {FILTERS.map((item) => (
                <button
                  key={item.value}
                  type="button"
                  className={`btn btn-sm ${filter === item.value ? 'btn-primary' : 'btn-ghost'}`}
                  onClick={() => setFilter(item.value)}
                  aria-pressed={filter === item.value}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          {loading ? (
            <Loading label="Loading conversations…" />
          ) : visible.length ? (
            visible.map((item) => (
              <button
                key={item.id}
                type="button"
                className={`conv-item ${item.id === activeId ? 'active' : ''}`}
                onClick={() => open(item.id)}
              >
                <span className="conv-avatar">{initials(item.contactName, item.phone)}</span>
                <span className="conv-body">
                  <span className="conv-name">
                    {item.contactName || item.phone}
                    {item.unreadCount ? <span className="badge gold" style={{ marginLeft: 6 }}>{item.unreadCount}</span> : null}
                  </span>
                  <span className="conv-preview">{item.lastMessagePreview || 'No messages yet'}</span>
                </span>
                <span style={{ display: 'grid', gap: 6, justifyItems: 'end' }}>
                  <span className="conv-preview">{timeAgo(item.lastMessageAt || item.updatedAt)}</span>
                  <Badge tone={item.status === 'active' ? 'ok' : item.status === 'paused' ? 'warn' : 'muted'}>{item.status}</Badge>
                </span>
              </button>
            ))
          ) : (
            <EmptyState
              icon={Icon.chat}
              title={search || filter ? 'No matching conversations' : 'No conversations yet'}
              message={search || filter ? 'Adjust the search or filter.' : 'Conversations appear here as soon as a WhatsApp message arrives through the webhook.'}
            />
          )}
        </div>

        <div className="thread">
          {threadLoading && !conversation ? (
            <Loading label="Opening conversation…" />
          ) : conversation ? (
            <>
              <div className="thread-head">
                <span className="avatar">{initials(conversation.contactName, conversation.phone)}</span>
                <div>
                  <strong style={{ fontSize: 14 }}>{conversation.contactName || conversation.phone}</strong>
                  <div className="hint" style={{ margin: 0 }}>{conversation.phone}</div>
                </div>
                <span className="spacer" />
                <Badge tone={conversation.automation ? 'ok' : 'warn'} dot>{conversation.automation ? 'AI on' : 'AI off'}</Badge>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => patchConversation({ automation: !conversation.automation }, conversation.automation ? 'AI paused for this chat.' : 'AI resumed for this chat.')}
                >
                  {conversation.automation ? 'Pause AI' : 'Resume AI'}
                </button>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => patchConversation({ status: conversation.status === 'active' ? 'paused' : 'active' }, conversation.status === 'active' ? 'Conversation paused.' : 'Conversation resumed.')}
                >
                  {conversation.status === 'active' ? 'Pause chat' : 'Resume chat'}
                </button>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setPendingDelete(true)} aria-label="Delete conversation">
                  <Icon.trash size={15} />
                </button>
              </div>

              <div className="thread-body">
                {thread.messages?.length ? thread.messages.map((message) => (
                  <div key={message.id} className={`msg ${message.direction === 'outbound' ? 'out' : 'in'} ${message.source === 'ai' ? 'ai' : ''}`}>
                    <div style={{ whiteSpace: 'pre-wrap' }}>{message.body}</div>
                    <div className="msg-meta">
                      <span>{message.direction === 'outbound' ? (message.source === 'ai' ? 'AI reply' : 'Agent') : 'Customer'}</span>
                      <span>·</span>
                      <span>{timeAgo(message.createdAt)}</span>
                      {message.status ? <><span>·</span><span>{message.status}</span></> : null}
                    </div>
                    {message.error ? <div className="msg-meta" style={{ color: 'var(--red-600)' }}>{message.error}</div> : null}
                  </div>
                )) : (
                  <EmptyState icon={Icon.chat} title="No messages in this thread" message="Send the first reply below." />
                )}
                <div ref={endRef} />
              </div>

              <form className="composer" onSubmit={send} style={{ padding: 12, borderTop: '1px solid var(--ink-200)' }}>
                <label className="sr-only" htmlFor="reply">Reply</label>
                <textarea
                  id="reply"
                  className="textarea"
                  rows={1}
                  maxLength={4096}
                  value={draft}
                  onChange={(event) => setDraft(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' && !event.shiftKey) {
                      event.preventDefault();
                      send(event);
                    }
                  }}
                  placeholder="Write a reply to send through WhatsApp…"
                />
                <button type="submit" className="btn btn-primary" disabled={sending || !draft.trim()}>
                  {sending ? <Spinner /> : <Icon.send size={16} />}
                  <span style={{ display: 'none' }}>Send</span>
                </button>
              </form>
            </>
          ) : (
            <EmptyState
              icon={Icon.chat}
              title="Select a conversation"
              message="Choose a thread from the list to read the history and reply."
            />
          )}
        </div>
      </div>

      <ConfirmDialog
        open={pendingDelete}
        title="Delete conversation?"
        message="All messages in this thread will be permanently removed. This cannot be undone."
        confirmLabel="Delete conversation"
        danger
        busy={deleting}
        onCancel={() => setPendingDelete(false)}
        onConfirm={remove}
      />
    </>
  );
}
