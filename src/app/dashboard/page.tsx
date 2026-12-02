import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import DashboardControls from "./DashboardControls";

export default async function DashboardPage() {
  const supabase = await createClient();
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user) redirect("/login");

  const [{ data: settings }, { data: connection }, { count }] = await Promise.all([
    supabase.from("user_settings").select("reply_mode, assistant_paused").eq("user_id", user.id).maybeSingle(),
    supabase.from("whatsapp_connections").select("id,waba_id,phone_number_id,status,display_phone_number").eq("user_id", user.id).maybeSingle(),
    supabase.from("conversations").select("id", { count: "exact", head: true }).eq("user_id", user.id),
  ]);

  return <main className="shell dashboard">
    <header>
      <div><p className="eyebrow">DASHBOARD</p><h1 style={{ fontSize: "2.5rem" }}>Your assistant</h1><p className="muted">Signed in as {user.email}</p></div>
      <form action="/auth/signout" method="post"><button className="button secondary">Sign out</button></form>
    </header>

    <DashboardControls
      initialSettings={{
        reply_mode: settings?.reply_mode === "automatic" ? "automatic" : "manual",
        assistant_paused: settings?.assistant_paused !== false,
      }}
      initialConnection={connection ?? null}
    />

    <section className="panel">
      <h2>Conversations</h2>
      <p>{count ?? 0} conversations recorded.</p>
      <p className="muted">Open a conversation through a dedicated inbox view in the next stage. Incoming webhook messages are persisted here when the phone number ID is connected.</p>
    </section>
  </main>;
}
