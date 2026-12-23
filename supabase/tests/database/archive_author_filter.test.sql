-- Gap 3: public Archive author filtering and non-public story visibility.
begin;

create extension if not exists pgtap with schema extensions;
select plan(11);

select ok(
  to_regclass('public.archive_stories_author_feed_idx') is not null,
  'the author-filtered public feed has its matching partial index'
);

insert into auth.users (id, email, email_confirmed_at)
values
  ('76000000-0000-4000-8000-000000000001', 'gap3-author@example.test', now()),
  ('76000000-0000-4000-8000-000000000002', 'gap3-other@example.test', now());

insert into public.archive_stories (
  id, author_id, title, location, story_year, category, content, status, deleted_at
)
values
  (
    '77000000-0000-4000-8000-000000000001',
    '76000000-0000-4000-8000-000000000001',
    'Gap 3 published story by author A',
    'Lagos', 2024, 'football',
    'Published story content for the Archive author-filter database tests.',
    'published', null
  ),
  (
    '77000000-0000-4000-8000-000000000002',
    '76000000-0000-4000-8000-000000000002',
    'Gap 3 published story by author B',
    'Abuja', 2023, 'track',
    'Another published story for a different Archive author in database tests.',
    'published', null
  ),
  (
    '77000000-0000-4000-8000-000000000003',
    '76000000-0000-4000-8000-000000000001',
    'Gap 3 deleted story by author A',
    'Lagos', 2022, 'basketball',
    'Deleted story content must not be visible in the public Archive feed.',
    'deleted', now()
  ),
  (
    '77000000-0000-4000-8000-000000000004',
    '76000000-0000-4000-8000-000000000001',
    'Gap 3 removed story by author A',
    'Lagos', 2021, 'baseball',
    'Removed story content must not be visible in the public Archive feed.',
    'removed', now()
  );

set local role anon;

select is(
  (select count(*)::bigint from public.archive_stories
   where author_id = '76000000-0000-4000-8000-000000000001'),
  1::bigint,
  'anonymous author-filtered reads expose only that author published story'
);

select is(
  (select count(*)::bigint from public.archive_stories
   where author_id = '76000000-0000-4000-8000-000000000002'),
  1::bigint,
  'anonymous reads can filter another author without exposing other statuses'
);

select is(
  (select count(*)::bigint from public.archive_stories
   where id in (
     '77000000-0000-4000-8000-000000000003',
     '77000000-0000-4000-8000-000000000004'
   )),
  0::bigint,
  'deleted and removed stories are not visible to anonymous readers'
);

select is(
  (select count(*)::bigint from public.archive_stories),
  2::bigint,
  'anonymous Archive feed reads contain published stories only'
);

reset role;
set local role authenticated;
set local request.jwt.claim.sub = '76000000-0000-4000-8000-000000000002';
set local request.jwt.claims = '{"sub":"76000000-0000-4000-8000-000000000002","role":"authenticated"}';

select is(
  (select count(*)::bigint from public.archive_stories
   where author_id = '76000000-0000-4000-8000-000000000001'),
  1::bigint,
  'another authenticated member can read only the public stories for the requested author'
);

select is(
  (select count(*)::bigint from public.archive_stories
   where id in (
     '77000000-0000-4000-8000-000000000003',
     '77000000-0000-4000-8000-000000000004'
   )),
  0::bigint,
  'deleted and removed stories are not visible to another authenticated member'
);

select is(
  (select count(*)::bigint from public.archive_stories),
  2::bigint,
  'authenticated Archive feed reads contain published stories only'
);

reset role;
set local role service_role;

select throws_ok(
  $$insert into public.archive_stories (
      author_id, title, location, story_year, category, content, status
    ) values (
      '76000000-0000-4000-8000-000000000001',
      'Gap 3 draft status fixture', 'Lagos', 2024, 'football',
      'This status is not part of the current Archive schema.', 'draft'
    )$$,
  '23514',
  null,
  'the current Archive status constraint does not permit draft rows'
);

select throws_ok(
  $$insert into public.archive_stories (
      author_id, title, location, story_year, category, content, status
    ) values (
      '76000000-0000-4000-8000-000000000001',
      'Gap 3 pending status fixture', 'Lagos', 2024, 'football',
      'This status is not part of the current Archive schema.', 'pending'
    )$$,
  '23514',
  null,
  'the current Archive status constraint does not permit pending rows'
);

select throws_ok(
  $$insert into public.archive_stories (
      author_id, title, location, story_year, category, content, status
    ) values (
      '76000000-0000-4000-8000-000000000001',
      'Gap 3 rejected status fixture', 'Lagos', 2024, 'football',
      'This status is not part of the current Archive schema.', 'rejected'
    )$$,
  '23514',
  null,
  'the current Archive status constraint does not permit rejected rows'
);

reset role;
select * from finish();
rollback;
