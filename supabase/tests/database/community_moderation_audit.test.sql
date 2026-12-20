-- Issue #21: database-backed Community deletion and moderation audit tests.
-- Run with: npx supabase test db
-- All fixtures, privilege changes, and content transitions are rolled back.

begin;

create extension if not exists pgtap with schema extensions;

select plan(16);

-- Auth user inserts fire handle_new_auth_user(), creating member profiles.
insert into auth.users (id, email, email_confirmed_at)
values
  ('10000000-0000-4000-8000-000000000001', 'community-owner@example.test', now()),
  ('10000000-0000-4000-8000-000000000002', 'community-other@example.test', now()),
  ('10000000-0000-4000-8000-000000000003', 'community-admin@example.test', now());

update public.profiles
set role = 'admin'
where id = '10000000-0000-4000-8000-000000000003';

insert into public.posts (id, author_id, content, category)
values
  (
    '20000000-0000-4000-8000-000000000001',
    '10000000-0000-4000-8000-000000000001',
    'Owner deletion fixture',
    'football'
  ),
  (
    '20000000-0000-4000-8000-000000000002',
    '10000000-0000-4000-8000-000000000002',
    'Cross-owner deletion fixture',
    'basketball'
  ),
  (
    '20000000-0000-4000-8000-000000000003',
    '10000000-0000-4000-8000-000000000002',
    'Admin moderation fixture',
    'track'
  );

-- Owner can transition only their own published post into the deleted state.
set local role authenticated;
set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000001';
set local request.jwt.claims = '{"sub":"10000000-0000-4000-8000-000000000001","role":"authenticated"}';

select lives_ok(
  $$
    update public.posts
    set status = 'deleted', deleted_at = now(), updated_at = now()
    where id = '20000000-0000-4000-8000-000000000001'
  $$,
  'A post owner can soft-delete their own published post'
);

reset role;

select is(
  (select status from public.posts where id = '20000000-0000-4000-8000-000000000001'),
  'deleted',
  'Owner deletion persists the deleted status'
);

set local role authenticated;
set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000001';
set local request.jwt.claims = '{"sub":"10000000-0000-4000-8000-000000000001","role":"authenticated"}';

select is(
  (select count(*) from public.posts where id = '20000000-0000-4000-8000-000000000001'),
  1::bigint,
  'The owner can read their own soft-deleted post'
);

reset role;

set local role authenticated;
set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000002';
set local request.jwt.claims = '{"sub":"10000000-0000-4000-8000-000000000002","role":"authenticated"}';

select is(
  (select count(*) from public.posts where id = '20000000-0000-4000-8000-000000000001'),
  0::bigint,
  'Another member cannot read the owner-only deleted post'
);

reset role;

-- A different authenticated member cannot change another member's post.
set local role authenticated;
set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000001';
set local request.jwt.claims = '{"sub":"10000000-0000-4000-8000-000000000001","role":"authenticated"}';

select is(
  (
    with changed as (
      update public.posts
      set status = 'deleted', deleted_at = now(), updated_at = now()
      where id = '20000000-0000-4000-8000-000000000002'
      returning id
    )
    select count(*) from changed
  ),
  0::bigint,
  'A member cannot soft-delete another member post'
);

-- A member cannot restore a post after its owner has deleted it.
select is(
  (
    with changed as (
      update public.posts
      set status = 'published', deleted_at = null, updated_at = now()
      where id = '20000000-0000-4000-8000-000000000001'
      returning id
    )
    select count(*) from changed
  ),
  0::bigint,
  'An owner cannot use the soft-delete policy to restore a deleted post'
);

reset role;

select is(
  (select status from public.posts where id = '20000000-0000-4000-8000-000000000002'),
  'published',
  'Cross-owner update leaves the other member post published'
);

select is(
  (select status from public.posts where id = '20000000-0000-4000-8000-000000000001'),
  'deleted',
  'Owner cannot restore the deleted post'
);

-- Admin removal must go through the privileged moderation function and create
-- its audit row in the same transaction.
set local role service_role;

select lives_ok(
  $$
    select public.moderate_content(
      '10000000-0000-4000-8000-000000000003',
      'post',
      '20000000-0000-4000-8000-000000000003',
      'remove',
      'pgTAP moderation integration test'
    )
  $$,
  'The trusted admin moderation function removes a Community post'
);

reset role;

select is(
  (select status from public.posts where id = '20000000-0000-4000-8000-000000000003'),
  'deleted',
  'Admin moderation soft-deletes the target post'
);

select is(
  (
    select count(*)
    from public.admin_audit_logs
    where admin_id = '10000000-0000-4000-8000-000000000003'
      and target_id = '20000000-0000-4000-8000-000000000003'
      and action = 'content_removed'
      and reason = 'pgTAP moderation integration test'
  ),
  1::bigint,
  'Admin moderation creates exactly one matching audit record'
);

-- Browser roles have no read or write privileges on audit records.
set local role authenticated;
set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000001';
set local request.jwt.claims = '{"sub":"10000000-0000-4000-8000-000000000001","role":"authenticated"}';

select throws_ok(
  $$select * from public.admin_audit_logs$$,
  '42501',
  'Authenticated members cannot read moderation audit records'
);

select throws_ok(
  $$
    insert into public.admin_audit_logs (admin_id, action, target_type, target_id, reason)
    values (
      '10000000-0000-4000-8000-000000000003',
      'content_removed',
      'post',
      '20000000-0000-4000-8000-000000000002',
      'unauthorized audit insert'
    )
  $$,
  '42501',
  'Authenticated members cannot insert moderation audit records'
);

reset role;

-- Prove the trigger is a second line of defence even if a future grant
-- accidentally gives service_role UPDATE/DELETE. These grants are rolled back.
grant update, delete on public.admin_audit_logs to service_role;
set local role service_role;

select throws_ok(
  $$update public.admin_audit_logs set reason = 'tampered by service_role'$$,
  'P0001',
  'admin_audit_logs is append-only',
  'The database trigger rejects audit record updates, including service_role'
);

select throws_ok(
  $$delete from public.admin_audit_logs$$,
  'P0001',
  'admin_audit_logs is append-only',
  'The database trigger rejects audit record deletion, including service_role'
);

reset role;

select is(
  (
    select reason
    from public.admin_audit_logs
    where target_id = '20000000-0000-4000-8000-000000000003'
  ),
  'pgTAP moderation integration test',
  'Rejected mutations leave the audit record unchanged'
);

select * from finish();

rollback;
