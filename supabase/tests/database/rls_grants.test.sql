-- Issue #27: PostgreSQL integration coverage for grants and row-level security.
-- Run against a clean local Supabase database with: npx supabase test db
-- Fixtures and role changes are isolated in this transaction and rolled back.

begin;

create extension if not exists pgtap with schema extensions;

select plan(33);

select is(
  (
    select count(*)::bigint
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where c.relkind = 'r'
      and c.relrowsecurity
      and (
        (n.nspname = 'public' and c.relname = any(array[
          'profiles', 'posts', 'post_comments', 'post_likes', 'post_reposts',
          'post_bookmarks', 'follows', 'archive_stories', 'archive_comments',
          'archive_likes', 'archive_bookmarks', 'archive_reads', 'content_reports',
          'admin_audit_logs', 'events', 'event_rsvps', 'contact_messages',
          'contact_rate_limits'
        ]))
        or (n.nspname = 'storage' and c.relname = 'objects')
      )
  ),
  19::bigint,
  'RLS is enabled on every application table and storage.objects'
);

select ok(
  has_column_privilege('anon', 'public.profiles', 'username', 'select')
  and has_column_privilege('anon', 'public.profiles', 'display_name', 'select'),
  'Anonymous users can read approved public profile columns'
);
select ok(
  not has_column_privilege('anon', 'public.profiles', 'phone', 'select')
  and not has_column_privilege('anon', 'public.profiles', 'role', 'select'),
  'Anonymous users cannot read private profile columns'
);
select ok(
  has_function_privilege('service_role', 'public.moderate_content(uuid,text,uuid,text,text)', 'execute')
  and has_function_privilege('service_role', 'public.review_content_report(uuid,uuid,text,text)', 'execute')
  and not has_function_privilege('authenticated', 'public.moderate_content(uuid,text,uuid,text,text)', 'execute')
  and not has_function_privilege('authenticated', 'public.review_content_report(uuid,uuid,text,text)', 'execute'),
  'Moderation and report-review RPCs are service-role only'
);
select ok(
  has_function_privilege('service_role', 'public.manage_event(uuid,text,uuid,jsonb)', 'execute')
  and has_function_privilege('service_role', 'public.manage_event_rsvp(uuid,uuid,text)', 'execute')
  and not has_function_privilege('authenticated', 'public.manage_event(uuid,text,uuid,jsonb)', 'execute')
  and not has_function_privilege('authenticated', 'public.manage_event_rsvp(uuid,uuid,text)', 'execute'),
  'Event-management and RSVP RPCs are service-role only'
);
select ok(
  has_function_privilege('service_role', 'public.submit_contact_message(text,text,text,text,text)', 'execute')
  and has_function_privilege('service_role', 'public.update_contact_message_status(uuid,uuid,text)', 'execute')
  and not has_function_privilege('anon', 'public.submit_contact_message(text,text,text,text,text)', 'execute')
  and not has_function_privilege('authenticated', 'public.update_contact_message_status(uuid,uuid,text)', 'execute'),
  'Contact submission and administration RPCs are service-role only'
);

insert into auth.users (id, email, email_confirmed_at)
values
  ('41000000-0000-4000-8000-000000000001', 'rls-owner@example.test', now()),
  ('41000000-0000-4000-8000-000000000002', 'rls-other@example.test', now()),
  ('41000000-0000-4000-8000-000000000003', 'rls-admin@example.test', now());

update public.profiles
set role = 'admin'
where id = '41000000-0000-4000-8000-000000000003';

update public.profiles
set phone = '+10000000001'
where id = '41000000-0000-4000-8000-000000000001';

insert into public.posts (id, author_id, content, category, status, deleted_at)
values
  ('42000000-0000-4000-8000-000000000001', '41000000-0000-4000-8000-000000000001',
   'Published owner post for RLS tests', 'football', 'published', null),
  ('42000000-0000-4000-8000-000000000002', '41000000-0000-4000-8000-000000000002',
   'Published other post for RLS tests', 'basketball', 'published', null),
  ('42000000-0000-4000-8000-000000000003', '41000000-0000-4000-8000-000000000001',
   'Deleted owner post for RLS tests', 'track', 'deleted', now());

insert into public.archive_stories (id, author_id, title, location, story_year, category, content, status, deleted_at)
values
  ('43000000-0000-4000-8000-000000000001', '41000000-0000-4000-8000-000000000001',
   'Published owner archive', 'Lagos', 2024, 'football',
   'This archive story has enough content for the database constraint.', 'published', null),
  ('43000000-0000-4000-8000-000000000002', '41000000-0000-4000-8000-000000000002',
   'Deleted other archive', 'Abuja', 2023, 'track',
   'This deleted archive story has enough content for the database constraint.', 'deleted', now());

insert into public.post_bookmarks (post_id, user_id)
values
  ('42000000-0000-4000-8000-000000000001', '41000000-0000-4000-8000-000000000001'),
  ('42000000-0000-4000-8000-000000000002', '41000000-0000-4000-8000-000000000002');

insert into public.archive_bookmarks (story_id, user_id)
values
  ('43000000-0000-4000-8000-000000000001', '41000000-0000-4000-8000-000000000001'),
  ('43000000-0000-4000-8000-000000000001', '41000000-0000-4000-8000-000000000002');

insert into public.archive_reads (story_id, user_id)
values
  ('43000000-0000-4000-8000-000000000001', '41000000-0000-4000-8000-000000000001'),
  ('43000000-0000-4000-8000-000000000001', '41000000-0000-4000-8000-000000000002');

insert into public.content_reports (id, reporter_id, target_type, target_id, reason)
values
  (
    '44000000-0000-4000-8000-000000000001', '41000000-0000-4000-8000-000000000001',
    'post', '42000000-0000-4000-8000-000000000002', 'spam'
  ),
  (
    '44000000-0000-4000-8000-000000000002', '41000000-0000-4000-8000-000000000002',
    'post', '42000000-0000-4000-8000-000000000001', 'spam'
  );

insert into public.events (
  id, title, description, starts_at, ends_at, timezone, location, division,
  registration_required, capacity, status, created_by
)
values
  ('45000000-0000-4000-8000-000000000001', 'Published RLS event',
   'Event used to verify public event visibility.', now() + interval '2 days',
   now() + interval '2 days 2 hours', 'UTC', 'Lagos', 'ZOID SPORTS',
   true, 10, 'published', '41000000-0000-4000-8000-000000000003'),
  ('45000000-0000-4000-8000-000000000002', 'Draft RLS event',
   'Draft event must remain private.', now() + interval '3 days',
   now() + interval '3 days 2 hours', 'UTC', 'Lagos', 'ZOID SPORTS',
   true, 10, 'draft', '41000000-0000-4000-8000-000000000003');

insert into public.event_rsvps (event_id, user_id)
values
  ('45000000-0000-4000-8000-000000000001', '41000000-0000-4000-8000-000000000001'),
  ('45000000-0000-4000-8000-000000000001', '41000000-0000-4000-8000-000000000002');

insert into public.contact_messages (id, name, email, topic, message)
values (
  '46000000-0000-4000-8000-000000000001',
  'RLS Test', 'rls-contact@example.test', 'Integration test',
  'Contact message used to verify administrator-only access.'
);

set local role anon;

select is((select count(*) from public.posts where status = 'published'),
  2::bigint, 'Anonymous users can read published Community posts');
select is((select count(*) from public.archive_stories where status = 'published'),
  1::bigint, 'Anonymous users can read published Archive stories only');
select is((select count(*) from public.events),
  1::bigint, 'Anonymous users can read published events but not drafts');
select throws_ok(
  $query$select phone from public.profiles where id = '41000000-0000-4000-8000-000000000001'$query$,
  '42501'
);

reset role;

set local role authenticated;
set local request.jwt.claim.sub = '41000000-0000-4000-8000-000000000001';
set local request.jwt.claims = '{"sub":"41000000-0000-4000-8000-000000000001","role":"authenticated"}';

select is((select count(*) from public.profiles),
  1::bigint, 'An authenticated member can read only their own full profile');
select lives_ok(
  $$update public.profiles set phone = '+10000000002' where id = '41000000-0000-4000-8000-000000000001'$$,
  'A member can update their own editable profile fields'
);
select is((select count(*) from public.posts where status = 'published'),
  2::bigint, 'Members can read all published Community posts');
select is((select count(*) from public.posts where id = '42000000-0000-4000-8000-000000000003'),
  1::bigint, 'An owner can read their own deleted Community post');
select is((select count(*) from public.archive_stories where id = '43000000-0000-4000-8000-000000000002'),
  0::bigint, 'A member cannot read another owner’s deleted Archive story');
select is((select count(*) from public.post_bookmarks),
  1::bigint, 'A member can read only their own Community bookmarks');
select is((select count(*) from public.archive_bookmarks),
  1::bigint, 'A member can read only their own Archive bookmarks');
select is((select count(*) from public.archive_reads),
  1::bigint, 'A member can read only their own Archive reading history');
select lives_ok(
  $query$insert into public.content_reports (reporter_id, target_type, target_id, reason)
    values (
      '41000000-0000-4000-8000-000000000001',
      'post',
      '42000000-0000-4000-8000-000000000002',
      'spam'
    )
    returning id$query$,
  'A member can submit a report and receive its generated identifier'
);
select is(
  (select count(id) from public.content_reports),
  2::bigint,
  'A member can read only their own report identifiers'
);
select is(
  (select count(id) from public.content_reports where id = '44000000-0000-4000-8000-000000000002'),
  0::bigint,
  'A member cannot read another member report identifier'
);
select throws_ok(
  $query$insert into public.content_reports (reporter_id, target_type, target_id, reason)
    values (
      '41000000-0000-4000-8000-000000000002',
      'post',
      '42000000-0000-4000-8000-000000000002',
      'spam'
    )$query$,
  '42501'
);
select ok(
  has_column_privilege('authenticated', 'public.content_reports', 'id', 'select')
  and not has_table_privilege('authenticated', 'public.content_reports', 'select')
  and not has_column_privilege('authenticated', 'public.content_reports', 'reason', 'select')
  and not has_column_privilege('authenticated', 'public.content_reports', 'details', 'select')
  and not has_column_privilege('authenticated', 'public.content_reports', 'status', 'select')
  and not has_column_privilege('authenticated', 'public.content_reports', 'reviewed_by', 'select')
  and not has_column_privilege('authenticated', 'public.content_reports', 'reviewed_at', 'select')
  and not has_column_privilege('authenticated', 'public.content_reports', 'resolution_note', 'select')
  and not has_column_privilege('authenticated', 'public.content_reports', 'reporter_id', 'select')
  and not has_column_privilege('authenticated', 'public.content_reports', 'target_type', 'select')
  and not has_column_privilege('authenticated', 'public.content_reports', 'target_id', 'select'),
  'Members can read report identifiers only, not report details'
);
select throws_ok(
  $query$select reason, details, status from public.content_reports$query$,
  '42501'
);
select is((select count(*) from public.event_rsvps),
  1::bigint, 'A member can read only their own event RSVP');
select is((select count(*) from public.contact_messages),
  0::bigint, 'An ordinary member cannot read administrator contact enquiries');
select throws_ok(
  $query$insert into public.posts (author_id, content, category)
    values ('41000000-0000-4000-8000-000000000002', 'Spoofed author post', 'football')$query$,
  '42501'
);
update public.posts
set content = 'Cross-user modification'
where id = '42000000-0000-4000-8000-000000000002';
select throws_ok(
  $$select public.moderate_content(
      '41000000-0000-4000-8000-000000000003',
      'post', '42000000-0000-4000-8000-000000000001', 'remove', 'unauthorized'
    )$$,
  '42501'
);

reset role;

select is(
  (select content from public.posts where id = '42000000-0000-4000-8000-000000000002'),
  'Published other post for RLS tests',
  'A member cannot update another member’s post'
);

set local role service_role;

select throws_ok(
  $$select public.moderate_content(
      '41000000-0000-4000-8000-000000000002',
      'post', '42000000-0000-4000-8000-000000000001', 'remove', 'non-admin identity'
    )$$,
  '42501'
);
select lives_ok(
  $$select public.moderate_content(
      '41000000-0000-4000-8000-000000000003',
      'post', '42000000-0000-4000-8000-000000000001', 'remove', 'admin integration test'
    )$$,
  'The moderation RPC accepts a verified administrator identity'
);

reset role;

select is((select status from public.posts where id = '42000000-0000-4000-8000-000000000001'),
  'deleted', 'The authorized moderation operation changes the target post');
select is(
  (
    select count(*) from public.admin_audit_logs
    where target_id = '42000000-0000-4000-8000-000000000001'
      and admin_id = '41000000-0000-4000-8000-000000000003'
      and action = 'content_removed'
  ),
  1::bigint, 'The authorized moderation operation writes its audit record'
);

select * from finish();

rollback;
