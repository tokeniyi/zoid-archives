-- Issue #23: public known-path downloads remain public; anonymous listing is denied.
-- Authenticated listing retains the prior authenticated-user access.
-- Run with: npx supabase test db
-- The Storage HTTP API smoke checks are documented in supabase/README.md.

begin;

create extension if not exists pgtap with schema extensions;

select plan(11);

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

insert into storage.objects (id, bucket_id, name)
values (
  '30000000-0000-4000-8000-000000000002',
  'zoid-media',
  'avatars/10000000-0000-4000-8000-000000000001/fixture.webp'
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
    values ('zoid-media', 'avatars/fixture/anonymous-write.webp')
  $$,
  '42501'
);

update storage.objects
set name = 'posts/fixture/anonymous-update.webp'
where id = '30000000-0000-4000-8000-000000000001';

select throws_ok(
  $$delete from storage.objects where id = '30000000-0000-4000-8000-000000000001'$$,
  '42501'
);

reset role;

select is(
  (select name from storage.objects where id = '30000000-0000-4000-8000-000000000001'),
  'posts/fixture/public-known-path.webp',
  'Anonymous clients cannot update Storage objects'
);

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

select is(
  (
    select count(*)
    from storage.objects
    where id = '30000000-0000-4000-8000-000000000002'
      and bucket_id = 'zoid-media'
      and name like 'avatars/%'
  ),
  1::bigint,
  'Authenticated clients retain access to avatar objects in their bucket'
);

select throws_ok(
  $$
    insert into storage.objects (bucket_id, name)
    values ('zoid-media', 'avatars/fixture/authenticated-write.webp')
  $$,
  '42501'
);

update storage.objects
set name = 'posts/fixture/authenticated-update.webp'
where id = '30000000-0000-4000-8000-000000000001';

select throws_ok(
  $$delete from storage.objects where id = '30000000-0000-4000-8000-000000000001'$$,
  '42501'
);

reset role;

select is(
  (select name from storage.objects where id = '30000000-0000-4000-8000-000000000001'),
  'posts/fixture/public-known-path.webp',
  'Authenticated clients cannot update Storage objects'
);

select * from finish();

rollback;
