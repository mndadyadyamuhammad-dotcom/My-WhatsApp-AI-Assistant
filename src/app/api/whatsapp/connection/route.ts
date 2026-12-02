import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { decryptSecret, encryptSecret } from "@/lib/crypto/credentials";

export const runtime = "nodejs";

async function authenticatedUser() {
  const supabase = await createClient();
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user) return null;
  return user;
}

export async function GET() {
  const user = await authenticatedUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const db = createAdminClient();
  const { data, error } = await db
    .from("whatsapp_connections")
    .select("id,waba_id,phone_number_id,status,display_phone_number,connected_at,updated_at")
    .eq("user_id", user.id)
    .maybeSingle();
  if (error) return NextResponse.json({ error: "Could not load connection." }, { status: 500 });
  return NextResponse.json({ connection: data ?? null });
}

export async function PUT(request: NextRequest) {
  const user = await authenticatedUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  let body: { accessToken?: string; wabaId?: string; phoneNumberId?: string };
  try { body = await request.json(); } catch { return NextResponse.json({ error: "Invalid JSON." }, { status: 400 }); }
  const accessToken = body.accessToken?.trim();
  const wabaId = body.wabaId?.trim();
  const phoneNumberId = body.phoneNumberId?.trim();
  if (!accessToken || !wabaId || !phoneNumberId) {
    return NextResponse.json({ error: "Access token, WABA ID, and phone number ID are required." }, { status: 400 });
  }

  try {
    const meta = await fetch(`https://graph.facebook.com/v23.0/${encodeURIComponent(phoneNumberId)}?fields=id,display_phone_number,verified_name`, {
      headers: { Authorization: `Bearer ${accessToken}` },
      cache: "no-store",
    });
    if (!meta.ok) {
      const payload = await meta.json().catch(() => null) as { error?: { message?: string } } | null;
      return NextResponse.json({ error: payload?.error?.message ?? "WhatsApp credentials could not be validated by Meta." }, { status: 400 });
    }
    const verified = await meta.json() as { id?: string; display_phone_number?: string; verified_name?: string };
    if (verified.id !== phoneNumberId) return NextResponse.json({ error: "The verified phone number ID does not match the supplied ID." }, { status: 400 });

    const db = createAdminClient();
    const { data, error } = await db.from("whatsapp_connections").upsert({
      user_id: user.id,
      waba_id: wabaId,
      phone_number_id: phoneNumberId,
      access_token_encrypted: encryptSecret(accessToken),
      display_phone_number: verified.display_phone_number ?? null,
      status: "connected",
      connected_at: new Date().toISOString(),
    }, { onConflict: "user_id" }).select("id,waba_id,phone_number_id,status,display_phone_number,connected_at,updated_at").single();
    if (error) throw error;

    await db.from("activity_logs").insert({ user_id: user.id, event_type: "whatsapp_connected", details: { phone_number_id: phoneNumberId } });
    return NextResponse.json({ connection: data });
  } catch (error) {
    if (error instanceof Error && error.message.includes("CREDENTIALS_ENCRYPTION_KEY")) {
      return NextResponse.json({ error: "Server credential encryption is not configured." }, { status: 503 });
    }
    console.error("WhatsApp connection configuration failed", error);
    return NextResponse.json({ error: "Could not save the WhatsApp connection." }, { status: 500 });
  }
}

export async function DELETE() {
  const user = await authenticatedUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const db = createAdminClient();
  const { error } = await db.from("whatsapp_connections").update({
    status: "disconnected",
    access_token_encrypted: null,
    disconnected_at: new Date().toISOString(),
  }).eq("user_id", user.id);
  if (error) return NextResponse.json({ error: "Could not disconnect WhatsApp." }, { status: 500 });
  await db.from("activity_logs").insert({ user_id: user.id, event_type: "whatsapp_disconnected", details: {} });
  return NextResponse.json({ connection: null });
}
