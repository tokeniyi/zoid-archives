-- Issue #23: public known-path downloads remain public; anonymous listing is denied.
-- Authenticated listing retains the prior authenticated-user access.
-- Run with: npx supabase test db
-- The Storage HTTP API smoke checks are documented in supabase/README.md.

begin;

create extension if not exists pgtap with schema extensions;

select plan(10);

-- The bucket remains public; this preserves known-path public downloads.
select is(
  (select public from storage.buckets where id = 'zoid-media'),
  true,
  'zoid-media remains a public bucket for known-path downloads'
);

select is(
  (
    select count(*)
    from pg_policies
    where schemaname = 'storage'
      and tablename = 'objects'
      and policyname = 'public can read zoid media'
  ),
  0::bigint,
  'The former broad public SELECT policy is absent'
);

-- Seed an object as the test owner so role-scoped SELECT checks cover an
-- existing object rather than an empty bucket.
insert into storage.objects (id, bucket_id, name)
values (
  '30000000-0000-4000-8000-000000000001',
  'zoid-media',
  'posts/fixture/public-known-path.webp'
);

set local role anon;

select is(
  (select count(*) from storage.objects where bucket_id = 'zoid-media'),
  0::bigint,
  'Anonymous clients cannot list zoid-media objects'
);

select throws_ok(
  $$
    insert into storage.objects (bucket_id, name)
    values ('zoid-media', 'posts/fixture/anonymous-write.webp')
  $$,
  '42501',
  'Anonymous clients cannot insert Storage objects'
);

select is(
  (
    with changed as (
      update storage.objects
      set name = 'posts/fixture/anonymous-update.webp'
      where id = '30000000-0000-4000-8000-000000000001'
      returning id
    )
    select count(*) from changed
  ),
  0::bigint,
  'Anonymous clients cannot update Storage objects'
);

select is(
  (
    with removed as (
      delete from storage.objects
      where id = '30000000-0000-4000-8000-000000000001'
      returning id
    )
    select count(*) from removed
  ),
  0::bigint,
  'Anonymous clients cannot delete Storage objects'
);

reset role;

set local role authenticated;
set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000001';
set local request.jwt.claims = '{"sub":"10000000-0000-4000-8000-000000000001","role":"authenticated"}';

select is(
  (
    select count(*)
    from storage.objects
    where id = '30000000-0000-4000-8000-000000000001'
      and bucket_id = 'zoid-media'
  ),
  1::bigint,
  'Authenticated clients retain access to the existing zoid-media object'
);

select throws_ok(
  $$
    insert into storage.objects (bucket_id, name)
    values ('zoid-media', 'posts/fixture/authenticated-write.webp')
  $$,
  '42501',
  'Authenticated clients cannot insert Storage objects'
);

select is(
  (
    with changed as (
      update storage.objects
      set name = 'posts/fixture/authenticated-update.webp'
      where id = '30000000-0000-4000-8000-000000000001'
      returning id
    )
    select count(*) from changed
  ),
  0::bigint,
  'Authenticated clients cannot update Storage objects'
);

select is(
  (
    with removed as (
      delete from storage.objects
      where id = '30000000-0000-4000-8000-000000000001'
      returning id
    )
    select count(*) from removed
  ),
  0::bigint,
  'Authenticated clients cannot delete Storage objects'
);

reset role;

select * from finish();

rollback;
