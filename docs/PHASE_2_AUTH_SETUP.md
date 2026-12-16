# Phase 2 — Supabase Auth setup

This backend verifies Supabase access tokens and manages application profiles. Email/password signup, sign-in, sign-out, refresh, email confirmation and password-reset delivery are handled by the Supabase Auth client in the frontend; the backend does not store passwords or issue a second token type.

## Environment

Backend environment variables:
- `SUPABASE_URL`
- `SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY` — server only; never expose it to the browser.

The frontend uses the Supabase project URL and anon/publishable key only.

## Supabase Auth dashboard

1. Enable Email as an Auth provider.
2. Configure SMTP/email delivery for production.
3. Customize confirmation and password-reset email templates.
4. Add local and production frontend URLs to the allowed redirect URL list.
5. Set the site URL to the production frontend URL.
6. Choose whether email confirmation is required. When enabled, users must confirm before they can obtain a usable authenticated session.

Google and Apple OAuth are not included in this phase.

## Database migration

Apply `supabase/migrations/20261216000000_phase_2_auth_profiles.sql` to the intended Supabase project. It creates `public.profiles`, a signup trigger that always provisions the `member` role, public/private profile access policies and restricted profile update grants.

Review and test the migration before applying it to production. The migration backfills existing Auth users as members as well as provisioning profiles for new signups. Confirm the intended admin account after migration and promote it only through the trusted procedure below.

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
