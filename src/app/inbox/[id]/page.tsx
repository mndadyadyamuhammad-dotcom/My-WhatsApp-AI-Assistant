import { redirect } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import ConversationThread from "./ConversationThread";

export default async function ConversationPage({ params }: { params: Promise<{ id: string }> }) {
  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) redirect("/login");
  const { id } = await params;

  const { data: conversation } = await supabase
    .from("conversations")
    .select("id,wa_contact_id,contact_name,last_message_at")
    .eq("id", id)
    .eq("user_id", user.id)
    .maybeSingle();
  if (!conversation) redirect("/inbox");

  const { data: messages } = await supabase
    .from("messages")
    .select("id,direction,body,status,ai_model,created_at")
    .eq("conversation_id", id)
    .eq("user_id", user.id)
    .order("created_at", { ascending: true })
    .limit(200);

  return <main className="shell dashboard">
    <header>
      <div><p className="eyebrow">CONVERSATION</p><h1 style={{ fontSize: "2.2rem" }}>{conversation.contact_name || conversation.wa_contact_id}</h1><p className="muted">{conversation.wa_contact_id}</p></div>
      <Link className="button secondary" href="/inbox">Back to inbox</Link>
    </header>
    <ConversationThread initialMessages={messages ?? []} />
  </main>;
}
