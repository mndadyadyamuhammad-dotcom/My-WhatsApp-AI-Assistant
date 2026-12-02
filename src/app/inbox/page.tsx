import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export default async function InboxPage() {
  const supabase = await createClient();
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user) redirect("/login");

  const { data: conversations } = await supabase
    .from("conversations")
    .select("id,wa_contact_id,contact_name,last_message_at")
    .eq("user_id", user.id)
    .order("last_message_at", { ascending: false })
    .limit(100);

  return <main className="shell dashboard">
    <header>
      <div><p className="eyebrow">INBOX</p><h1 style={{ fontSize: "2.5rem" }}>Conversations</h1></div>
      <Link className="button secondary" href="/dashboard">Dashboard</Link>
    </header>
    <section className="panel">
      {!conversations?.length ? <p className="muted">No WhatsApp conversations have been received yet.</p> :
        <div className="conversation-list">
          {conversations.map((conversation) => <Link className="conversation-row" href={`/inbox/${conversation.id}`} key={conversation.id}>
            <div><strong>{conversation.contact_name || conversation.wa_contact_id}</strong><p className="muted">{conversation.wa_contact_id}</p></div>
            <time className="muted">{new Date(conversation.last_message_at).toLocaleString()}</time>
          </Link>)}
        </div>
      }
    </section>
  </main>;
}
