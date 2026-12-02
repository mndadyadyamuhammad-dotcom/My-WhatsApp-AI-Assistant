alter table public.messages
  add column if not exists outbound_whatsapp_message_id text,
  add column if not exists ai_model text,
  add column if not exists draft_source text;

create index if not exists messages_pending_approval_idx
  on public.messages(conversation_id, status)
  where status = 'pending_approval';
