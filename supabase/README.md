# Supabase

This directory holds the local configuration for your Supabase project, along with its migrations and functions. Local database seeding is currently disabled because no reviewed seed dataset has been approved. If seed data is introduced later, add an intentional, deterministic SQL file and update `db.seed` in `config.jsonc` to reference it. Commit project configuration and migrations, but leave out local CLI state such as `.temp/` and any file with secrets, like `functions/.env`.

Run `supabase --help` to see what the CLI can do, or read the [local development guide](https://supabase.com/docs/guides/local-development).

[Supabase](https://supabase.com) is an open source Postgres development platform.


## Database integration tests

Database tests use pgTAP and run against the local Supabase database after all migrations have been applied:

```powershell
npx supabase start
npx supabase db reset
npx supabase test db
```

The Community moderation suite at `tests/database/community_moderation_audit.test.sql` verifies caller-scoped owner soft deletion, cross-owner denial, admin moderation/audit creation, browser-role audit isolation, and trigger-enforced audit immutability. Each test runs in a transaction and rolls back its fixtures and temporary privilege changes.

The Storage access suite at `tests/database/zoid_media_access.test.sql` verifies that `zoid-media` remains public, anonymous clients cannot enumerate its objects, authenticated clients retain listing access, and browser roles cannot write, update or delete objects. Each pgTAP test runs in a transaction and rolls back its fixtures and temporary privilege changes.

The pgTAP suite verifies database policy behavior. Also smoke-test the local Storage HTTP API after `npx supabase start` and `npx supabase db reset`: fetch a known public object URL as an anonymous client (must succeed), attempt `storage.from('zoid-media').list()` as an anonymous client (must be denied or return no objects) and as an authenticated client (must retain listing access), and create/use a signed upload through the API. GitHub Actions currently runs the NestJS build and Jest tests; it does not run this local Storage/pgTAP workflow.

The public-download check above covers the untransformed public object URL. Supabase image-transformation requests still require a matching `storage.objects` SELECT policy; anonymous transformed-image requests are not covered by this policy change and must be tested separately if the frontend uses transformations.

`npx supabase db reset` recreates the local database from the committed migrations. Seed execution is disabled until an intentional, reviewed dataset is approved; no editorial records or Auth users are created by reset. The command removes existing local database data. Do not point this workflow at a production project. Use only the disposable local Supabase database.
