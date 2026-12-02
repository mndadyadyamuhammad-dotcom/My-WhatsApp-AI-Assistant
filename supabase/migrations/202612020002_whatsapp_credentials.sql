alter table public.whatsapp_connections
  add column if not exists access_token_encrypted text,
  add column if not exists display_phone_number text,
  add column if not exists connected_at timestamptz,
  add column if not exists disconnected_at timestamptz;

comment on column public.whatsapp_connections.access_token_encrypted is 'AES-256-GCM encrypted Meta access token; never return this field to client APIs.';
