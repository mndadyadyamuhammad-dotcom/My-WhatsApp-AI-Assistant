import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;
  const { data: conversation, error: conversationError } = await supabase
    .from("conversations")
    .select("id,wa_contact_id,contact_name,last_message_at")
    .eq("id", id)
    .eq("user_id", user.id)
    .maybeSingle();
  if (conversationError) return NextResponse.json({ error: "Could not load conversation." }, { status: 500 });
  if (!conversation) return NextResponse.json({ error: "Conversation not found." }, { status: 404 });

  const { data: messages, error: messagesError } = await supabase
    .from("messages")
    .select("id,direction,body,status,ai_model,created_at")
    .eq("conversation_id", id)
    .eq("user_id", user.id)
    .order("created_at", { ascending: true })
    .limit(200);
  if (messagesError) return NextResponse.json({ error: "Could not load messages." }, { status: 500 });

  return NextResponse.json({ conversation, messages: messages ?? [] });
}
