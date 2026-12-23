-- Seed data against the pre-Gap-2 schema. The CI upgrade check applies the new
-- migration only after these legacy rows have been inserted.
insert into auth.users (id, email, email_confirmed_at)
values (
  '71000000-0000-4000-8000-000000000001',
  'gap2-upgrade-preservation@example.test',
  now()
);

insert into public.posts (id, author_id, content, category)
values (
  '72000000-0000-4000-8000-000000000001',
  '71000000-0000-4000-8000-000000000001',
  'Legacy Community post used for the Gap 2 migration upgrade check',
  'football'
);

insert into public.archive_stories (
  id, author_id, title, location, story_year, category, content
)
values (
  '73000000-0000-4000-8000-000000000001',
  '71000000-0000-4000-8000-000000000001',
  'Legacy Archive story',
  'Lagos',
  2024,
  'football',
  'Legacy Archive story content sufficiently long for the migration upgrade fixture.'
);

insert into public.post_comments (id, post_id, author_id, content)
values (
  '74000000-0000-4000-8000-000000000001',
  '72000000-0000-4000-8000-000000000001',
  '71000000-0000-4000-8000-000000000001',
  'Legacy Community comment must remain top-level.'
);

insert into public.archive_comments (id, story_id, author_id, content)
values (
  '75000000-0000-4000-8000-000000000001',
  '73000000-0000-4000-8000-000000000001',
  '71000000-0000-4000-8000-000000000001',
  'Legacy Archive comment must remain top-level.'
);
