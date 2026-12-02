import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export default async function DashboardPage() {
  const supabase = await createClient();
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user) redirect("/login");
  const { data: settings } = await supabase.from("user_settings").select("reply_mode, assistant_paused").eq("user_id", user.id).maybeSingle();
  const { count } = await supabase.from("conversations").select("id", { count: "exact", head: true }).eq("user_id", user.id);
  return <main className="shell dashboard">
    <header><div><p className="eyebrow">DASHBOARD</p><h1 style={{ fontSize: "2.5rem" }}>Your assistant</h1><p className="muted">Signed in as {user.email}</p></div><form action="/auth/signout" method="post"><button className="button secondary">Sign out</button></form></header>
    <section className="panel"><h2>Assistant status</h2><p><span className="status">Not connected</span></p><p className="muted">WhatsApp connection is not configured. This dashboard does not imply a live connection.</p></section>
    <section className="panel"><h2>Reply settings</h2><p>Mode: <strong>{settings?.reply_mode ?? "manual approval (default)"}</strong></p><p>Status: <strong>{settings?.assistant_paused === false ? "Active" : "Paused"}</strong></p><p className="muted">Reply controls will be enabled after a verified WhatsApp connection is configured.</p></section>
    <section className="panel"><h2>Conversations</h2><p>{count ?? 0} conversations recorded.</p></section>
  </main>;
}
