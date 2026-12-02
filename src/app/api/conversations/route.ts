import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";

export async function GET() {
  const supabase = await createClient();
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { data: conversations, error: conversationsError } = await supabase
    .from("conversations")
    .select("id,wa_contact_id,contact_name,last_message_at")
    .eq("user_id", user.id)
    .order("last_message_at", { ascending: false })
    .limit(100);
  if (conversationsError) return NextResponse.json({ error: "Could not load conversations." }, { status: 500 });

  return NextResponse.json({ conversations: conversations ?? [] });
}
