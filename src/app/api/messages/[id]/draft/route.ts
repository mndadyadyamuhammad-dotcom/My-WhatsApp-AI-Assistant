import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { generateReply } from "@/lib/ai/openai";

export const runtime = "nodejs";

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;
  const db = createAdminClient();

  const { data: inbound, error: inboundError } = await db
    .from("messages")
    .select("id,user_id,conversation_id,body,status,draft_source")
    .eq("id", id)
    .eq("user_id", user.id)
    .eq("direction", "inbound")
    .single();
  if (inboundError || !inbound) return NextResponse.json({ error: "Message not found." }, { status: 404 });

  const { data: settings } = await db
    .from("user_settings")
    .select("assistant_paused")
    .eq("user_id", user.id)
    .maybeSingle();
  if (settings?.assistant_paused) return NextResponse.json({ error: "The assistant is paused." }, { status: 409 });

  const { data: recent } = await db
    .from("messages")
    .select("direction,body")
    .eq("conversation_id", inbound.conversation_id)
    .order("created_at", { ascending: true })
    .limit(12);

  try {
    const draft = await generateReply({
      incomingMessage: inbound.body,
      recentMessages: (recent ?? []).filter((item) => item.direction === "inbound" || item.direction === "outbound"),
    });

    const { data: draftMessage, error: draftError } = await db.from("messages").insert({
      user_id: user.id,
      conversation_id: inbound.conversation_id,
      whatsapp_message_id: `draft_${crypto.randomUUID()}`,
      direction: "outbound",
      body: draft.text,
      status: "pending_approval",
      ai_model: draft.model,
      draft_source: "openai",
    }).select("id,body,status,ai_model,created_at").single();
    if (draftError) throw draftError;

    await db.from("activity_logs").insert({
      user_id: user.id,
      event_type: "ai_reply_drafted",
      details: { inbound_message_id: id, draft_message_id: draftMessage.id, model: draft.model },
    });

    return NextResponse.json({ draft: draftMessage });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Reply generation failed.";
    await db.from("activity_logs").insert({
      user_id: user.id,
      event_type: "ai_reply_failed",
      details: { inbound_message_id: id, error: message },
    }).catch(() => undefined);
    return NextResponse.json({ error: message }, { status: message === "OpenAI is not configured." ? 503 : 502 });
  }
}
