"use client";

import { FormEvent, useEffect, useState } from "react";

type Settings = { reply_mode: "manual" | "automatic"; assistant_paused: boolean };
type Connection = {
  id: string;
  waba_id: string | null;
  phone_number_id: string | null;
  display_phone_number: string | null;
  status: "pending" | "connected" | "disconnected";
};

export default function DashboardControls({ initialSettings, initialConnection }: {
  initialSettings: Settings;
  initialConnection: Connection | null;
}) {
  const [settings, setSettings] = useState(initialSettings);
  const [connection, setConnection] = useState(initialConnection);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showConnect, setShowConnect] = useState(false);

  async function saveSettings(patch: Partial<{ replyMode: "manual" | "automatic"; paused: boolean }>) {
    setBusy(true); setError(null);
    try {
      const response = await fetch("/api/settings", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(patch) });
      const payload = await response.json() as { settings?: Settings; error?: string };
      if (!response.ok) throw new Error(payload.error ?? "Could not save settings.");
      if (payload.settings) setSettings(payload.settings);
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Could not save settings."); }
    finally { setBusy(false); }
  }

  async function connect(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError(null);
    const form = new FormData(event.currentTarget);
    try {
      const response = await fetch("/api/whatsapp/connection", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          accessToken: String(form.get("accessToken") ?? ""),
          wabaId: String(form.get("wabaId") ?? ""),
          phoneNumberId: String(form.get("phoneNumberId") ?? ""),
        }),
      });
      const payload = await response.json() as { connection?: Connection; error?: string };
      if (!response.ok) throw new Error(payload.error ?? "Could not connect WhatsApp.");
      setConnection(payload.connection ?? null); setShowConnect(false);
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Could not connect WhatsApp."); }
    finally { setBusy(false); }
  }

  async function disconnect() {
    if (!window.confirm("Disconnect WhatsApp and remove the stored access token?")) return;
    setBusy(true); setError(null);
    try {
      const response = await fetch("/api/whatsapp/connection", { method: "DELETE" });
      const payload = await response.json() as { error?: string };
      if (!response.ok) throw new Error(payload.error ?? "Could not disconnect.");
      setConnection(null);
      await saveSettings({ paused: true, replyMode: "manual" });
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Could not disconnect."); }
    finally { setBusy(false); }
  }

  return <>
    {error && <p className="error" role="alert">{error}</p>}
    <section className="panel">
      <h2>WhatsApp connection</h2>
      {connection?.status === "connected" ? <>
        <p><span className="status connected">Connected</span> {connection.display_phone_number ?? connection.phone_number_id}</p>
        <button className="button secondary" type="button" onClick={disconnect} disabled={busy}>Disconnect</button>
      </> : <>
        <p><span className="status">Not connected</span></p>
        <button className="button" type="button" onClick={() => setShowConnect((value) => !value)} disabled={busy}>Configure official API connection</button>
        {showConnect && <form className="form" onSubmit={connect}>
          <label>Meta access token<input name="accessToken" type="password" required autoComplete="off" /></label>
          <label>WhatsApp Business Account ID<input name="wabaId" required /></label>
          <label>Phone number ID<input name="phoneNumberId" required /></label>
          <button className="button" disabled={busy}>{busy ? "Validating…" : "Validate and connect"}</button>
        </form>}
      </>}
    </section>

    <section className="panel">
      <h2>Assistant controls</h2>
      <p>Status: <strong>{settings.assistant_paused ? "Paused" : "Active"}</strong></p>
      <div className="actions">
        <button className="button" type="button" disabled={busy || connection?.status !== "connected"} onClick={() => saveSettings({ paused: false })}>Resume assistant</button>
        <button className="button secondary" type="button" disabled={busy} onClick={() => saveSettings({ paused: true })}>Pause assistant</button>
      </div>
      <label>Reply mode
        <select value={settings.reply_mode} disabled={busy} onChange={(event) => saveSettings({ replyMode: event.target.value as "manual" | "automatic" })}>
          <option value="manual">Manual approval</option>
          <option value="automatic">Automatic replies</option>
        </select>
      </label>
      <p className="muted">Automatic replies send without a review step. Start with manual approval until the assistant is tested and authorized for your use case.</p>
    </section>
  </>;
}
