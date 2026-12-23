# ZOID Community & Archives API

NestJS REST API for ZOID community, athlete archives, events and contact.

**Stack:** NestJS + TypeScript, Supabase Auth, Supabase PostgreSQL and Supabase Storage. No ORM, Redis, microservices or separate database.

## Contact and media upload rules

- Public contact form requires a name (2–100 chars), valid email (max 254), topic (2–120 chars) and message (10–5,000 chars).
- Contact submissions are limited to 5 per client IP per fixed one-hour window, anchored on the first submission. PostgreSQL enforces the limit atomically and stores only a SHA-256 IP digest.
- By default, the API uses the socket peer address. Set `TRUST_RAILWAY_PROXY=true` only when the API is reached through Railway's public HTTP edge and every other caller that can reach the listener is trusted. Railway overwrites `X-Real-IP` on public-edge requests; the API accepts it only when it is a single valid IP address. `X-Forwarded-For` is never used. A missing or malformed `X-Real-IP`, or a disabled setting, falls back to the socket address.
- Railway private-network traffic does not pass through the public edge and can therefore forge `X-Real-IP`. Enabling this setting trusts private callers in the same Railway project/environment as well; keep it disabled unless those callers are trusted.
- Enquiry statuses are `open`, `in_progress` and `resolved`; only admins can read or update enquiries.
- Images use the public `zoid-media` bucket, allow JPEG/PNG/WebP only, and are limited to 5 MiB. Public downloads by known object path are allowed; anonymous object listing is denied. Authenticated users retain object listing access.
- Upload purposes are `posts`, `archives` and `events`. The API creates paths scoped to the verified user and issues path-bound signed upload URLs. Browser-role direct writes are denied.
- The service-role key remains server-only.

## Scope

In scope: profiles, community posts/interactions, archive stories/submissions, events/RSVPs, contact enquiries, image uploads, authentication and authorization.

Out of scope: storefront, products, cart, checkout, orders, delivery, inventory and commerce administration.

## Status

Phase 1 backend foundation and Phase 2 authentication/profile/access-control implementation are merged into `main`. Phase 3 implements the Community API and its Supabase schema. Phase 4 implements Archives and content moderation. Phase 5 implements Events and RSVP capacity. Phase 6 implements Contact and signed media uploads. See [audit](docs/CODEBASE_AUDIT.md), [database design](docs/DATABASE_DESIGN.md), [API contract](docs/API_CONTRACT.md), [roadmap](docs/IMPLEMENTATION_ROADMAP.md) and [Phase 2 Auth setup](docs/PHASE_2_AUTH_SETUP.md).

## Requirements and setup

- Node.js 20+
- npm 10+ (or compatible package manager)
- Supabase CLI for local development, and/or a Supabase Cloud project

Install dependencies and create a local environment file:

```powershell
npm ci
Copy-Item .env.example .env.local
```

If you already have a local `.env` file, copy it to `.env.local` and confirm its URL and keys are from `npx supabase status`. The backend no longer loads `.env` directly.

Start the local Supabase stack and copy its API URL, anon key and service-role key from `npx supabase status` into `.env.local`:

```powershell
npx supabase start
npx supabase status
```

The backend defaults to the local target and loads `.env.local`. Start it with:

```powershell
npm run start:dev
```

To run the backend against Supabase Cloud from a local machine, create `.env.cloud` from `.env.cloud.example`, fill it with the Cloud project's URL and keys, and select that target **before** starting NestJS:

```powershell
Copy-Item .env.cloud.example .env.cloud
$env:SUPABASE_TARGET = "cloud"
npm run start:dev
```

To switch back to local:

```powershell
$env:SUPABASE_TARGET = "local"
npm run start:dev
```

For production, set `SUPABASE_TARGET=cloud` and inject the Cloud project's `SUPABASE_URL`, `SUPABASE_ANON_KEY` and `SUPABASE_SERVICE_ROLE_KEY` through the hosting provider's environment/secret configuration. Do not commit `.env.local`, `.env.cloud` or real keys.

**Local and Cloud are separate Supabase projects.** Changing `SUPABASE_TARGET` changes which project the backend connects to; it does not synchronize data, Auth settings, Storage buckets, secrets or migrations. Apply and verify migrations against each project deliberately.

### Local configuration versus production configuration

`supabase/config.jsonc` is the Supabase CLI's local-development configuration. Its localhost Auth URLs, local SMTP capture, email-confirmation setting, eight-character password minimum, disabled CAPTCHA and local Storage bucket declarations are not production settings and must not be copied into the hosted project as a group.

Production has separate deployment requirements:

- Set the hosted Auth Site URL to the real production frontend origin and allow-list only the exact production Auth callback/redirect URLs required by the frontend.
- Configure real email delivery/SMTP in the hosted Auth project; local SMTP capture does not deliver production email.
- Explicitly approve the production email-confirmation policy, minimum password length/complexity and CAPTCHA policy/provider. The local values do not decide these settings.
- Provision and verify the hosted `zoid-media` bucket against the API requirements: public known-path downloads, no anonymous object listing, JPEG/PNG/WebP only and a 5 MiB maximum. Keep direct browser-role writes denied and preserve the intended authenticated listing policy.

The current hosted Auth and Storage configuration has **not** been verified as part of this repository review. These items are requirements/checklist entries, not claims about the live hosted project. See [Phase 2 Auth setup](docs/PHASE_2_AUTH_SETUP.md) for the detailed production checklist and the required hosted-verification record.

Default API: `http://localhost:3000`; health check: `GET /api/v1/health`.

## Commands

- `npm run start:dev` — watch mode
- `npm run build` — production build
- `npm run start:prod` — run compiled API
- `npm run format`
- `npm test` / `npm run test:watch` / `npm run test:cov`

## Design principles

- Community and Archives have independent APIs and content tables; both use the same four fixed sport categories: `football`, `basketball`, `baseball` and `track`.
- Archive cover images are optional; when supplied, the path must identify an object in the submitting member's `archives/<user-id>/` namespace.
- NestJS owns HTTP routing, validation, orchestration and business rules.
- Supabase Auth owns identity and credentials.
- Supabase PostgreSQL owns persistent application data.
- Supabase Storage owns uploaded media.
- The service-role secret is server-only.
- Use database constraints and RLS as defence in depth.
- Version routes under `/api/v1`.

Frontend audit: [eddy-mfon/Zoid](https://github.com/eddy-mfon/Zoid), `main`. Backend repository: [tokeniyi/zoid-archives](https://github.com/tokeniyi/zoid-archives).
