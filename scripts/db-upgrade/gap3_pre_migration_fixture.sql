-- Insert a legacy Archive story before the Gap 3 forward-only index migration.
insert into auth.users (id, email, email_confirmed_at)
values (
  '78000000-0000-4000-8000-000000000001',
  'gap3-upgrade-preservation@example.test',
  now()
);

insert into public.archive_stories (
  id, author_id, title, location, story_year, category, content, status, deleted_at
)
values (
  '79000000-0000-4000-8000-000000000001',
  '78000000-0000-4000-8000-000000000001',
  'Legacy Archive story before Gap 3',
  'Lagos',
  2024,
  'football',
  'This existing Archive story must remain unchanged after the Gap 3 migration.',
  'published',
  null
);
