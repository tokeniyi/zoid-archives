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

The suite verifies effective PostgreSQL RLS and grants, including profile privacy, cross-user Community and Archive isolation, private interactions, report access, event/RSVP access, administrator-only contact access, privileged RPC authorization, moderation audit creation and audit immutability. The Storage suite verifies public-bucket configuration, anonymous listing denial, authenticated listing access and browser-role write denial.

Each pgTAP file runs in a transaction and rolls back its fixtures and temporary privilege changes. `npx supabase db reset` recreates the local database from the committed migrations. Seed execution is disabled until an intentional, reviewed dataset is approved; no editorial records or Auth users are created by reset. The reset command removes existing local database data. Never point this workflow at a production project.

GitHub Actions runs the NestJS build and Jest unit tests, then starts a disposable local Supabase stack, resets it from the migration chain and runs the pgTAP integration suite. No hosted-project credentials or production secrets are required.

The Storage pgTAP suite validates database policy enforcement. Public known-path download and the path-bound signed-upload HTTP flow should also be smoke-tested against local Supabase when validating the API/Storage integration; the database tests do not claim to verify hosted Storage behaviour or the live signed-upload HTTP exchange.
