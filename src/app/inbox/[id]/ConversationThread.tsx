"use client";

import { useState } from "react";

type Message = {
  id: string;
  direction: "inbound" | "outbound";
  body: string;
  status: string;
  ai_model: string | null;
  created_at: string;
};

export default function ConversationThread({ initialMessages }: { initialMessages: Message[] }) {
  const [messages, setMessages] = useState(initialMessages);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [edited, setEdited] = useState<Record<string, string>>({});

  async function act(messageId: string, action: "draft" | "approve" | "reject") {
    setBusyId(messageId); setError(null);
    try {
      const url = action === "draft" ? `/api/messages/${messageId}/draft` : `/api/messages/${messageId}/approve`;
      const response = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(action === "approve" ? { approvedText: edited[messageId] } : action === "reject" ? { reject: true } : {}),
      });
      const payload = await response.json() as { draft?: Message; status?: string; error?: string };
      if (!response.ok) throw new Error(payload.error ?? "Action failed.");
      if (payload.draft) {
        setMessages((current) => [...current, payload.draft!]);
        setEdited((current) => ({ ...current, [payload.draft!.id]: payload.draft!.body }));
      }
      if (action === "reject") setMessages((current) => current.map((item) => item.id === messageId ? { ...item, status: "rejected" } : item));
      if (action === "approve") setMessages((current) => current.map((item) => item.id === messageId ? { ...item, body: edited[messageId] || item.body, status: "sent" } : item));
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Action failed."); }
    finally { setBusyId(null); }
  }

  return <>
    {error && <p className="error" role="alert">{error}</p>}
    <section className="panel thread">
      {!messages.length && <p className="muted">No messages in this conversation.</p>}
      {messages.map((message) => <article className={`bubble ${message.direction}`} key={message.id}>
        <div className="bubble-meta"><strong>{message.direction === "inbound" ? "Customer" : "Assistant"}</strong><time>{new Date(message.created_at).toLocaleTimeString()}</time></div>
        {message.status === "pending_approval" ? <>
          <label className="draft-label">Draft reply<textarea value={edited[message.id] ?? message.body} onChange={(event) => setEdited((current) => ({ ...current, [message.id]: event.target.value }))} /></label>
          <div className="actions"><button className="button" type="button" disabled={busyId !== null} onClick={() => act(message.id, "approve")}>Approve & send</button><button className="button secondary" type="button" disabled={busyId !== null} onClick={() => act(message.id, "reject")}>Reject</button></div>
          {message.ai_model && <p className="muted">Generated with {message.ai_model}</p>}
        </> : <p>{message.body}</p>}
        {message.status !== "pending_approval" && message.status !== "received" && <span className="message-status">{message.status}</span>}
        {message.direction === "inbound" && message.status === "received" && <button className="button secondary draft-button" type="button" disabled={busyId !== null} onClick={() => act(message.id, "draft")}>Generate AI draft</button>}
      </article>)}
    </section>
  </>;
}
