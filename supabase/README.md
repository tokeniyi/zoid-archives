# Supabase

This directory holds the local configuration for your Supabase project, along with the migrations, functions, and seed data you add over time. Commit it to version control, but leave out local CLI state such as `.temp/` and any file with secrets, like `functions/.env`.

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

`npx supabase db reset` recreates the local database from the committed migrations and seed; it removes existing local database data. Do not point this workflow at a production project. Use only the disposable local Supabase database.
