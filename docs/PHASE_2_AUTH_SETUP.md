# Phase 2 — Supabase Auth setup

This backend verifies Supabase access tokens and manages application profiles. Email/password signup, sign-in, sign-out, refresh, email confirmation and password-reset delivery are handled by the Supabase Auth client in the frontend; the backend does not store passwords or issue a second token type.

## Environment and project selection

The local Supabase CLI project and the hosted Supabase Cloud project are separate environments. They have independent Auth settings, Storage buckets, secrets and data. A setting in the local CLI configuration is not evidence of the corresponding hosted setting.

The backend uses the same Supabase SDK and client roles for both projects. Select the project through configuration; application services do not contain environment-specific URLs or branching logic.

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

## Local Supabase CLI configuration

`supabase/config.jsonc` configures the Supabase CLI's **local development stack**. Its localhost site URL and redirect allow-list, local SMTP capture server, Auth email settings, password setting, CAPTCHA setting, and Storage bucket definitions are local defaults for that stack. They do not configure a separately hosted Supabase Cloud project.

In particular:

- Local Auth uses `http://localhost:5173` as its site URL and permits the listed localhost redirect URLs.
- Local email is captured by the local SMTP testing service; external SMTP is disabled in the local configuration. Captured messages are for development and are not delivered to real inboxes.
- The local configuration enables email confirmations and sets an eight-character minimum password length. These are local values, not approved production policy.
- Local CAPTCHA is disabled. This is not a production security decision.
- The local Storage configuration declares `zoid-media` as public with a 5 MiB limit and JPEG, PNG and WebP MIME types. It also declares a separate private `images` bucket. These declarations describe the local stack only.

Do not copy these values wholesale into the hosted project. Configure each environment deliberately and verify it independently.

## Production Auth requirements and decisions

Complete and review the following against the **production frontend origin and hosted Supabase project** before enabling production email/password flows. These are deployment requirements and decisions; they are not claims about the hosted project's current settings.

### Site URL and redirect allow-list

- Set the hosted Auth **Site URL** to the canonical production frontend origin (for example, `https://<production-frontend-host>`). Replace the placeholder with the real deployed origin; do not use localhost.
- Add each exact production callback/redirect URL used by signup confirmation, sign-in and password-reset flows to the hosted Auth **Additional Redirect URLs** allow-list. Include only required URLs and paths; avoid broad wildcards.
- Keep localhost URLs only where they are intentionally needed for local development. Add preview/staging origins only if those environments are approved and require Auth redirects.
- Verify the frontend's actual redirect targets against the hosted allow-list before release. This repository does not establish the production frontend hostname.

### Email delivery and templates

The repository uses dedicated branded templates for signup confirmation and password recovery. See [Supabase Auth email templates](AUTH_EMAIL_TEMPLATES.md) for the local configuration, template variables, hosted-dashboard setup and verification checklist.


- Configure a real production email delivery provider/SMTP service in the hosted project's Auth settings. Local SMTP capture is not production email delivery.
- Verify the SMTP host, port, username, sender address/name, TLS requirements and provider credentials in the hosted dashboard/secret configuration. Do not commit credentials.
- Confirm that signup confirmation and password-reset messages are delivered to real inboxes and that their links return to the intended production frontend routes.
- Review the hosted confirmation and password-reset templates, sender identity and deliverability (including the provider's domain authentication requirements).

### Email confirmation, password policy and CAPTCHA

These settings require an explicit production security/product decision. The local values in `supabase/config.jsonc` do not settle that decision.

- **Email confirmation:** decide whether a new account must confirm its email before obtaining a usable session. Record the approved policy and verify the hosted Auth setting matches it. The existing Auth setup expects confirmation to be configured deliberately.
- **Minimum password length and complexity:** choose and document the production minimum length and any supported complexity requirement in the hosted Auth settings. Do not infer the production policy from the local eight-character minimum or the local empty `password_requirements` value.
- **CAPTCHA:** decide whether signup/sign-in or other exposed Auth flows require CAPTCHA, select a supported provider if enabled, and configure its production site and secret keys securely. Local CAPTCHA is disabled and does not imply that production should be disabled.

The production release checklist is incomplete until these three decisions have owners and approved values. This repository does not currently record the chosen production values.

## Production Storage expectations

The API contract expects the hosted project to provide a public `zoid-media` bucket for uploaded images:

- Public object downloads by a known object path are intentional.
- Anonymous object listing must be denied; authenticated listing permissions must match the Storage RLS policy and application requirements.
- Permit only JPEG, PNG and WebP uploads, with a maximum file size of 5 MiB (5,242,880 bytes).
- The API generates object paths under the `posts/`, `archives/` and `events/` prefixes and issues path-bound signed upload URLs. Browser-role direct writes must remain denied.
- The service-role key is server-only and must never be returned to the browser.

These are the application's production bucket expectations, not evidence that the hosted bucket or its policies currently match them. The local `images` bucket is private and is not a substitute for the API's `zoid-media` bucket. Before release, inspect the hosted bucket's public/private setting, size/MIME restrictions and `storage.objects` policies, and reconcile them with the migrations and API contract. Do not change the hosted bucket based solely on the local CLI config.

## Hosted project verification record

**Hosted Auth and Storage settings have not been verified by this repository documentation.** No authenticated inspection of the hosted project's Auth dashboard or Storage configuration was available for this review. Therefore, no current hosted Site URL, redirect allow-list, SMTP provider, confirmation policy, password policy, CAPTCHA state, bucket setting or Storage policy is asserted here.

When an authorized operator performs the check, record the hosted project/environment, inspection date, reviewer and observed values in the deployment record. Do not record secret values. Re-check after material configuration changes.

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
