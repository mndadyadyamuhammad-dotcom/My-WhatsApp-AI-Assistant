import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { decryptSecret } from "@/lib/crypto/credentials";

export const runtime = "nodejs";

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;
  let body: { approvedText?: string; reject?: boolean } = {};
  try { body = await request.json(); } catch { body = {}; }

  const db = createAdminClient();
  const { data: draft, error: draftError } = await db
    .from("messages")
    .select("id,user_id,conversation_id,body,status")
    .eq("id", id)
    .eq("user_id", user.id)
    .eq("direction", "outbound")
    .eq("status", "pending_approval")
    .single();
  if (draftError || !draft) return NextResponse.json({ error: "Pending draft not found." }, { status: 404 });

  if (body.reject) {
    await db.from("messages").update({ status: "rejected" }).eq("id", id);
    await db.from("activity_logs").insert({ user_id: user.id, event_type: "ai_reply_rejected", details: { draft_message_id: id } });
    return NextResponse.json({ status: "rejected" });
  }

  const approvedText = typeof body.approvedText === "string" ? body.approvedText.trim() : draft.body;
  if (!approvedText) return NextResponse.json({ error: "Reply text cannot be empty." }, { status: 400 });

  const { data: settings } = await db.from("user_settings").select("assistant_paused").eq("user_id", user.id).maybeSingle();
  if (settings?.assistant_paused) return NextResponse.json({ error: "The assistant is paused. Resume it before sending." }, { status: 409 });

  const { data: conversation } = await db.from("conversations").select("wa_contact_id").eq("id", draft.conversation_id).eq("user_id", user.id).maybeSingle();
  if (!conversation) return NextResponse.json({ error: "Conversation not found." }, { status: 404 });

  const { data: connection } = await db
    .from("whatsapp_connections")
    .select("phone_number_id,access_token_encrypted,status")
    .eq("user_id", user.id)
    .eq("status", "connected")
    .maybeSingle();
  if (!connection?.phone_number_id || !connection.access_token_encrypted) {
    return NextResponse.json({ error: "A verified WhatsApp connection is required before sending." }, { status: 409 });
  }

  try {
    const accessToken = decryptSecret(connection.access_token_encrypted);
    const response = await fetch(`https://graph.facebook.com/v23.0/${encodeURIComponent(connection.phone_number_id)}/messages`, {
      method: "POST",
      headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
      body: JSON.stringify({ messaging_product: "whatsapp", recipient_type: "individual", to: conversation.wa_contact_id, type: "text", text: { body: approvedText } }),
    });
    const payload = await response.json().catch(() => null) as { messages?: Array<{ id?: string }>; error?: { message?: string } } | null;
    if (!response.ok) throw new Error(payload?.error?.message ?? "WhatsApp sending failed.");
    const whatsappMessageId = payload?.messages?.[0]?.id;

    await db.from("messages").update({
      body: approvedText,
      status: "sent",
      outbound_whatsapp_message_id: whatsappMessageId ?? null,
    }).eq("id", id);
    await db.from("activity_logs").insert({
      user_id: user.id,
      event_type: "approved_reply_sent",
      details: { draft_message_id: id, whatsapp_message_id: whatsappMessageId ?? null },
    });
    return NextResponse.json({ status: "sent", whatsapp_message_id: whatsappMessageId ?? null });
  } catch (error) {
    await db.from("messages").update({ status: "failed" }).eq("id", id);
    await db.from("activity_logs").insert({ user_id: user.id, event_type: "approved_reply_failed", details: { draft_message_id: id, error: error instanceof Error ? error.message : "Unknown error" } });
    return NextResponse.json({ error: error instanceof Error ? error.message : "WhatsApp sending failed." }, { status: 502 });
  }
}
