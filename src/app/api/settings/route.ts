import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

export async function GET() {
  const supabase = await createClient();
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { data, error: settingsError } = await supabase.from("user_settings").select("reply_mode,assistant_paused").eq("user_id", user.id).maybeSingle();
  if (settingsError) return NextResponse.json({ error: "Could not load settings." }, { status: 500 });
  return NextResponse.json({ settings: data ?? { reply_mode: "manual", assistant_paused: true } });
}

export async function PUT(request: NextRequest) {
  const supabase = await createClient();
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  let body: { replyMode?: string; paused?: boolean };
  try { body = await request.json(); } catch { return NextResponse.json({ error: "Invalid JSON." }, { status: 400 }); }
  if (body.replyMode !== undefined && !["manual", "automatic"].includes(body.replyMode)) return NextResponse.json({ error: "Invalid reply mode." }, { status: 400 });
  if (body.paused !== undefined && typeof body.paused !== "boolean") return NextResponse.json({ error: "Invalid paused value." }, { status: 400 });

  if (body.replyMode === "automatic") {
    const db = createAdminClient();
    const { data: connection } = await db.from("whatsapp_connections").select("status").eq("user_id", user.id).maybeSingle();
    if (connection?.status !== "connected") return NextResponse.json({ error: "A verified WhatsApp connection is required before automatic replies can be enabled." }, { status: 409 });
  }

  const updates: Record<string, unknown> = {};
  if (body.replyMode !== undefined) updates.reply_mode = body.replyMode;
  if (body.paused !== undefined) updates.assistant_paused = body.paused;
  updates.updated_at = new Date().toISOString();
  const { data, error: settingsError } = await supabase.from("user_settings").update(updates).eq("user_id", user.id).select("reply_mode,assistant_paused").maybeSingle();
  if (settingsError) return NextResponse.json({ error: "Could not update settings." }, { status: 500 });
  await createAdminClient().from("activity_logs").insert({ user_id: user.id, event_type: "assistant_settings_updated", details: updates });
  return NextResponse.json({ settings: data });
}
