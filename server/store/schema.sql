-- ABUMUSA AI — PostgreSQL / Supabase schema.
-- Applied idempotently at server start when DATABASE_URL is configured.
-- Row Level Security is enabled with no permissive policies: browser clients
-- cannot read these tables. All access goes through the authenticated server.

CREATE TABLE IF NOT EXISTS public.admins (
  id uuid PRIMARY KEY,
  email text NOT NULL UNIQUE,
  name text NOT NULL,
  password_hash text NOT NULL,
  role text NOT NULL DEFAULT 'admin',
  created_at timestamptz NOT NULL DEFAULT now(),
  last_login_at timestamptz
);

CREATE TABLE IF NOT EXISTS public.sessions (
  id uuid PRIMARY KEY,
  token_hash text NOT NULL UNIQUE,
  admin_id uuid NOT NULL REFERENCES public.admins(id) ON DELETE CASCADE,
  ip text,
  user_agent text,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS sessions_admin_idx ON public.sessions (admin_id);

CREATE TABLE IF NOT EXISTS public.contacts (
  id uuid PRIMARY KEY,
  name text,
  phone text NOT NULL UNIQUE,
  email text,
  company text,
  tags jsonb NOT NULL DEFAULT '[]'::jsonb,
  notes text,
  status text NOT NULL DEFAULT 'active',
  source text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.conversations (
  id uuid PRIMARY KEY,
  contact_id uuid REFERENCES public.contacts(id) ON DELETE SET NULL,
  phone text NOT NULL,
  contact_name text,
  status text NOT NULL DEFAULT 'active',
  automation boolean NOT NULL DEFAULT true,
  unread_count integer NOT NULL DEFAULT 0,
  last_message_at timestamptz,
  last_message_preview text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS conversations_phone_idx ON public.conversations (phone);

CREATE TABLE IF NOT EXISTS public.messages (
  id uuid PRIMARY KEY,
  conversation_id uuid NOT NULL REFERENCES public.conversations(id) ON DELETE CASCADE,
  contact_id uuid,
  direction text NOT NULL,
  source text NOT NULL DEFAULT 'whatsapp',
  body text,
  wa_message_id text UNIQUE,
  status text NOT NULL DEFAULT 'received',
  error text,
  model text,
  tokens integer,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS messages_conversation_idx ON public.messages (conversation_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.activity_logs (
  id uuid PRIMARY KEY,
  actor text,
  actor_id uuid,
  action text NOT NULL,
  entity text,
  detail text,
  ip text,
  level text NOT NULL DEFAULT 'info',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS activity_created_idx ON public.activity_logs (created_at DESC);

CREATE TABLE IF NOT EXISTS public.webhook_events (
  id text PRIMARY KEY,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.settings (
  key text PRIMARY KEY,
  value jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.admins ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.contacts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.activity_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.webhook_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.settings ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.admins, public.sessions, public.contacts, public.conversations,
  public.messages, public.activity_logs, public.webhook_events, public.settings FROM anon, authenticated;
