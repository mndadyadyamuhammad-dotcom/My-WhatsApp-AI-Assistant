create extension if not exists pgcrypto;

create table if not exists public.user_settings (
  user_id uuid primary key references auth.users(id) on delete cascade,
  reply_mode text not null default 'manual' check (reply_mode in ('manual', 'automatic')),
  assistant_paused boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.whatsapp_connections (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users(id) on delete cascade,
  waba_id text,
  phone_number_id text unique,
  status text not null default 'disconnected' check (status in ('pending', 'connected', 'disconnected')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.conversations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  wa_contact_id text not null,
  contact_name text,
  last_message_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  unique (user_id, wa_contact_id)
);

create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  whatsapp_message_id text not null unique,
  direction text not null check (direction in ('inbound', 'outbound')),
  body text not null default '',
  status text not null default 'received' check (status in ('received', 'draft', 'pending_approval', 'sent', 'failed', 'rejected')),
  created_at timestamptz not null default now()
);

create table if not exists public.activity_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  event_type text not null,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists conversations_user_last_message_idx on public.conversations(user_id, last_message_at desc);
create index if not exists messages_user_created_idx on public.messages(user_id, created_at desc);
create index if not exists activity_logs_user_created_idx on public.activity_logs(user_id, created_at desc);

alter table public.user_settings enable row level security;
alter table public.whatsapp_connections enable row level security;
alter table public.conversations enable row level security;
alter table public.messages enable row level security;
alter table public.activity_logs enable row level security;

create policy "Users read own settings" on public.user_settings for select using (auth.uid() = user_id);
create policy "Users insert own settings" on public.user_settings for insert with check (auth.uid() = user_id);
create policy "Users update own settings" on public.user_settings for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "Users read own WhatsApp connection" on public.whatsapp_connections for select using (auth.uid() = user_id);
create policy "Users manage own WhatsApp connection" on public.whatsapp_connections for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "Users read own conversations" on public.conversations for select using (auth.uid() = user_id);
create policy "Users read own messages" on public.messages for select using (auth.uid() = user_id);
create policy "Users read own activity" on public.activity_logs for select using (auth.uid() = user_id);

create or replace function public.create_user_defaults()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.user_settings (user_id) values (new.id) on conflict (user_id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created_assistant_defaults on auth.users;
create trigger on_auth_user_created_assistant_defaults after insert on auth.users for each row execute procedure public.create_user_defaults();
