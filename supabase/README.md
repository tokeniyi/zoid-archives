# Supabase

This directory holds the local configuration for your Supabase project, along with its migrations and functions. Local database seeding is currently disabled because no reviewed seed dataset has been approved. If seed data is introduced later, add an intentional, deterministic SQL file and update `db.seed` in `config.jsonc` to reference it. Commit project configuration and migrations, but leave out local CLI state such as `.temp/` and any file with secrets, like `functions/.env`.

Run `supabase --help` to see what the CLI can do, or read the [local development guide](https://supabase.com/docs/guides/local-development).

[Supabase](https://supabase.com) is an open source Postgres development platform.

## Database integration tests

Database tests use pgTAP and run against a clean local Supabase database after the complete committed migration chain has been applied:

```powershell
npx supabase start
npx supabase db reset
npx supabase test db
```

To run the Storage HTTP integration checks locally after starting Supabase, load the ephemeral local connection values and run:

```bash
eval "$(npx supabase status -o env)"
SUPABASE_URL="$API_URL" \
SUPABASE_ANON_KEY="$ANON_KEY" \
SUPABASE_SERVICE_ROLE_KEY="$SERVICE_ROLE_KEY" \
  node scripts/storage-integration.mjs
```

The suite verifies effective PostgreSQL RLS and grants, including profile privacy, cross-user Community and Archive isolation, private interactions, report access, event/RSVP access, administrator-only contact access, privileged RPC authorization, moderation audit creation and audit immutability. The Storage pgTAP suite verifies public-bucket configuration, anonymous listing denial, authenticated object access and browser-role write denial, including the avatar namespace. A separate HTTP integration script exercises the local Storage API: direct anonymous upload denial, service-issued signed upload, public known-path download and anonymous listing denial. The NestJS HTTP integration suite also covers avatar signing, upload, profile verification and public retrieval, plus fake signatures, oversized and missing objects, cross-user path rejection, legacy URL preservation and safe replacement.

The NestJS HTTP integration runner is `npm run test:integration`. After building the API and starting local Supabase, load the ephemeral connection values with `eval "$(npx supabase status -o env)"`, then pass `SUPABASE_TARGET=local`, `NODE_ENV=test`, `PORT=3100`, `API_PREFIX=api/v1`, `SUPABASE_URL="$API_URL"`, `SUPABASE_ANON_KEY="$ANON_KEY"` and `SUPABASE_SERVICE_ROLE_KEY="$SERVICE_ROLE_KEY"` to the command. It starts the compiled NestJS server, creates a disposable local Auth user, and exercises the real Community and Archive HTTP routes. It creates test content in the local database; run `npx supabase db reset` before a fresh run. Never point this runner at a hosted project.

Each pgTAP file runs in a transaction and rolls back its fixtures and temporary privilege changes. `npx supabase db reset` recreates the local database from the committed migrations. Seed execution is disabled until an intentional, reviewed dataset is approved; no editorial records or Auth users are created by reset. The reset command removes existing local database data. Never point this workflow at a production project.

GitHub Actions runs the NestJS build and Jest unit tests, then starts a disposable local Supabase stack, resets it from the migration chain, runs the pgTAP suite, executes `scripts/storage-integration.mjs` against the local Storage HTTP API, and runs the NestJS HTTP integration suite against the same local stack. The HTTP test obtains the ephemeral local API URL and keys from `supabase status`; no hosted-project credentials or production secrets are required.

The Storage pgTAP suite validates database policy enforcement. The HTTP integration script additionally verifies that an anonymous direct upload is rejected, a service-issued path-bound signed upload succeeds, the resulting object can be downloaded by its known public path, and anonymous listing does not reveal it. These checks run against disposable local Supabase; they do not claim to verify hosted-project configuration.
