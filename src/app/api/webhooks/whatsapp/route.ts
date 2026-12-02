import { createHmac, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const mode = url.searchParams.get("hub.mode");
  const token = url.searchParams.get("hub.verify_token");
  const challenge = url.searchParams.get("hub.challenge");
  if (mode === "subscribe" && token && token === process.env.WHATSAPP_VERIFY_TOKEN && challenge) return new Response(challenge, { status: 200 });
  return new Response("Webhook verification failed", { status: 403 });
}

export async function POST(request: Request) {
  const appSecret = process.env.WHATSAPP_APP_SECRET;
  if (!appSecret) return NextResponse.json({ error: "Webhook is not configured." }, { status: 503 });
  const rawBody = await request.text();
  const signature = request.headers.get("x-hub-signature-256") ?? "";
  const expected = `sha256=${createHmac("sha256", appSecret).update(rawBody).digest("hex")}`;
  const providedBuffer = Buffer.from(signature);
  const expectedBuffer = Buffer.from(expected);
  if (providedBuffer.length !== expectedBuffer.length || !timingSafeEqual(providedBuffer, expectedBuffer)) return NextResponse.json({ error: "Invalid signature." }, { status: 401 });
  let payload: MetaWebhookPayload;
  try { payload = JSON.parse(rawBody) as MetaWebhookPayload; } catch { return NextResponse.json({ error: "Invalid JSON." }, { status: 400 }); }
  if (payload.object !== "whatsapp_business_account") return NextResponse.json({ received: true });
  try {
    const db = createAdminClient();
    for (const entry of payload.entry ?? []) for (const change of entry.changes ?? []) {
      const value = change.value;
      const phoneId = value.metadata?.phone_number_id;
      if (!phoneId) continue;
      const { data: connection } = await db.from("whatsapp_connections").select("user_id").eq("phone_number_id", phoneId).eq("status", "connected").maybeSingle();
      if (!connection) continue;
      const contacts = new Map((value.contacts ?? []).map((contact) => [contact.wa_id, contact.profile?.name ?? null]));
      for (const message of value.messages ?? []) {
        if (!message.id || !message.from) continue;
        const body = message.text?.body ?? (message.type === "text" ? "" : `[${message.type ?? "unsupported"} message]`);
        const { data: conversation, error: conversationError } = await db.from("conversations").upsert({ user_id: connection.user_id, wa_contact_id: message.from, contact_name: contacts.get(message.from) ?? null, last_message_at: new Date(Number(message.timestamp ?? 0) * 1000).toISOString() }, { onConflict: "user_id,wa_contact_id" }).select("id").single();
        if (conversationError) throw conversationError;
        const { error: messageError } = await db.from("messages").upsert({ user_id: connection.user_id, conversation_id: conversation.id, whatsapp_message_id: message.id, direction: "inbound", body, status: "received" }, { onConflict: "whatsapp_message_id" });
        if (messageError) throw messageError;
      }
    }
    return NextResponse.json({ received: true });
  } catch (error) {
    console.error("WhatsApp webhook persistence failed", error);
    return NextResponse.json({ error: "Webhook processing failed." }, { status: 500 });
  }
}

type MetaWebhookPayload = {
  object?: string;
  entry?: Array<{ changes?: Array<{ value?: { metadata?: { phone_number_id?: string }; contacts?: Array<{ wa_id: string; profile?: { name?: string } }>; messages?: Array<{ id?: string; from?: string; timestamp?: string; type?: string; text?: { body?: string } }> } }> }>;
};
