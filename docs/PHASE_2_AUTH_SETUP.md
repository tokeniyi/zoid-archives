# Phase 2 — Supabase Auth setup

This backend verifies Supabase access tokens and manages application profiles. Email/password signup, sign-in, sign-out, refresh, email confirmation and password-reset delivery are handled by the Supabase Auth client in the frontend; the backend does not store passwords or issue a second token type.

## Local and Cloud project selection

The backend uses the same Supabase SDK and client roles for both Supabase CLI and Supabase Cloud. Select the project through configuration; application services do not contain environment-specific URLs or branching logic.

- `SUPABASE_TARGET=local` loads `.env.local`. This is the default when the variable is not set.
- `SUPABASE_TARGET=cloud` loads `.env.cloud`.
- The target must be set in the process environment **before NestJS starts**, because it selects the environment file. A value written only inside `.env.cloud` cannot select that file.
- Cloud targets require an HTTPS project URL.
- In production, set `SUPABASE_TARGET=cloud` and provide the connection variables through the hosting provider's environment/secret manager. A local environment file is not required.

For local development, copy `.env.example` to `.env.local` and populate it with the values shown by `npx supabase status` after `npx supabase start`. If you already have a `.env` file, copy it to `.env.local` and verify that its URL and keys point to the local CLI project; the backend no longer loads `.env` directly.

For local testing against Cloud, copy `.env.cloud.example` to `.env.cloud`, fill in the Cloud project values, then select it in PowerShell:

```powershell
Copy-Item .env.cloud.example .env.cloud
$env:SUPABASE_TARGET = "cloud"
npm run start:dev
```

Return to the local project with:

```powershell
$env:SUPABASE_TARGET = "local"
npm run start:dev
```

The active target requires these variables:
- `SUPABASE_URL`
- `SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY` — server only; never expose it to the browser.

Keep `.env.local` and `.env.cloud` out of version control. Do not place a service-role key in frontend configuration. The frontend uses the selected project's URL and anon/publishable key only.

The backend has three explicit client roles:
- Public client: anon key; subject to anon grants and RLS.
- User client: anon key plus the verified caller's access token; remains subject to that user's RLS permissions and is created per request.
- Admin client: service-role key; bypasses RLS and is reserved for trusted server operations.

The client factory is independent of the selected target. It receives the validated URL and keys, so switching targets does not require application-code changes. Health checks use the same selected project configuration.

## Supabase Auth dashboard

1. Enable Email as an Auth provider.
2. Configure SMTP/email delivery for production.
3. Customize confirmation and password-reset email templates.
4. Add local and production frontend URLs to the allowed redirect URL list.
5. Set the site URL to the production frontend URL.
6. Choose whether email confirmation is required. When enabled, users must confirm before they can obtain a usable authenticated session.

Google and Apple OAuth are not included in this phase.

## Database migration

Apply migrations to the local Supabase project during local development. Apply the same reviewed migrations to the Cloud project through the project's controlled migration process; selecting a target does not apply or synchronize migrations.

The Phase 2 migration creates `public.profiles`, a signup trigger that always provisions the `member` role, public/private profile access policies and restricted profile update grants.

Review and test migrations before applying them to production. The migration backfills existing Auth users as members as well as provisioning profiles for new signups. Confirm the intended admin account after migration and promote it only through the trusted procedure below.

## Provisioning the sole admin

Admin provisioning is deliberately not exposed through an API or signup metadata. After the intended account exists and its profile row has been created, use a trusted database administration session to promote the verified Auth user UUID:

```sql
update public.profiles
set role = 'admin', updated_at = now()
where id = '<verified-auth-user-uuid>';
```

Verify that exactly one profile has `role = 'admin'`. Never run this statement from a client application or accept the UUID/role from an untrusted request.

## Backend endpoints

- `GET /api/v1/auth/me` — valid Supabase bearer token required.
- `GET /api/v1/profiles` — public directory; optional `q`, `limit`, `cursor`.
- `GET /api/v1/profiles/:profileId` — public profile fields only.
- `GET /api/v1/profiles/me` — authenticated full own profile, including private phone.
- `PATCH /api/v1/profiles/me` — authenticated update of editable profile fields.

Public profile responses never include email or phone. Protected requests return 401 for invalid credentials; role/ownership failures return 403. Public reads use the anon client. Authenticated profile operations use a request-scoped client carrying the caller's token and remain subject to RLS.
