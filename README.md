# WhatsApp AI Assistant

A development preview of a WhatsApp Business assistant. The current scaffold provides Supabase email authentication, a protected dashboard, database/RLS foundation, and a verified WhatsApp webhook endpoint for storing inbound messages. **It does not yet generate or send replies, connect a WhatsApp account through embedded signup, or include an AI provider.** No connection is shown as active unless a corresponding connection row is configured and the official webhook is verified.

## Six project deliverables

1. **Project guide:** this README covers the current setup and development status.
2. **Architecture:** Next.js App Router serves the UI and server endpoints; Supabase Auth manages users; PostgreSQL with RLS stores per-user settings and conversation data; the Meta Cloud API delivers signed webhooks. AI generation and outbound sending remain upcoming stages.
3. **Roadmap:** configure Supabase and test auth/schema; implement official WhatsApp onboarding and encrypted token storage; build inbox and activity UI; add replaceable AI drafting; add approval/automatic sending with opt-in and WhatsApp policy safeguards; add integration tests and deployment checks.
4. **Privacy/security:** server-only service role and Meta secrets; webhook signature validation; database row-level security; default manual mode and paused assistant; minimize retained message data. Set retention and deletion policies before production.
5. **WhatsApp configuration:** use Meta's official WhatsApp Business Cloud API. Configure a Meta app webhook at `/api/webhooks/whatsapp`, subscribe to `messages`, set the verify token, and set the app secret in the server environment. A message is persisted only when its `phone_number_id` maps to a connected row in `whatsapp_connections`. Do not use WhatsApp Web automation or unofficial libraries.
6. **Development preview disclaimer:** not production-ready; no automated replies, onboarding, or completed compliance review. Test only with authorized Meta test assets until launch requirements are met.

## Requirements and local setup

- Node.js 20 or newer and npm.
- A Supabase project with email authentication enabled.
- For webhook processing: Meta app secret, verification token, and Supabase service role key. Keep server secrets private.

```bash
cp .env.example .env.local
# Fill in the Supabase URL and anon key; server-only values are needed for webhooks.
npm install
# Apply supabase/migrations/202612020001_initial_schema.sql in the Supabase SQL editor or via Supabase CLI.
npm run dev
```

Open `http://localhost:3000`. Sign-up requires email confirmation if enabled in Supabase Auth. The dashboard requires a signed-in user. Missing Supabase public settings leave the homepage available but authentication and dashboard data cannot work.

## Environment variables

- `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`: public Supabase project settings (RLS remains mandatory).
- `SUPABASE_SERVICE_ROLE_KEY`: server only; required for webhook database writes. Never expose or commit it.
- `WHATSAPP_APP_SECRET`: server only; validates `X-Hub-Signature-256` on Meta POSTs.
- `WHATSAPP_VERIFY_TOKEN`: server only; must match Meta's webhook verification configuration.

## Checks

```bash
npm run typecheck
npm run lint
npm run build
```

No dependency installation or build was run in this GitHub-only environment. Confirm these checks in a Node 20+ environment before merging. Do not mark the Meta connection as connected until official onboarding and token validation exist.

## Current limitations

- WhatsApp connection onboarding, encrypted long-lived token storage, outbound API calls, AI response generation, approval actions, automatic mode, settings controls, and activity-log UI are not implemented yet.
- Webhook GET verification is real token comparison; POST requests must have a valid Meta signature. Delivery processing needs Supabase service credentials and a matching `connected` phone number row.
- Do not use real customer messages until authorization, data retention, deletion, privacy notice, and WhatsApp policy compliance are reviewed.
