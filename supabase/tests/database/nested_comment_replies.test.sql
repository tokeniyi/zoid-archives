-- Gap 2: one-level replies, likes, safe deleted placeholders and audited comment moderation.
begin;
create extension if not exists pgtap with schema extensions;
select plan(47);

select ok(
  has_function_privilege('service_role', 'public.get_comment_page(text,uuid,uuid,integer,timestamp with time zone,uuid,uuid)', 'execute'),
  'service_role can execute the server-side comment page RPC'
);
select ok(
  not has_function_privilege('anon', 'public.get_comment_page(text,uuid,uuid,integer,timestamp with time zone,uuid,uuid)', 'execute'),
  'anon cannot execute the comment page RPC'
);
select ok(
  not has_function_privilege('authenticated', 'public.get_comment_page(text,uuid,uuid,integer,timestamp with time zone,uuid,uuid)', 'execute'),
  'authenticated cannot execute the comment page RPC'
);
select ok(
  has_function_privilege('authenticated', 'public.soft_delete_comment(text,uuid,uuid)', 'execute'),
  'authenticated can invoke caller-scoped owner deletion'
);
select ok(
  not has_function_privilege('anon', 'public.soft_delete_comment(text,uuid,uuid)', 'execute'),
  'anon cannot invoke owner deletion'
);
select ok(
  not has_function_privilege('authenticated', 'public.validate_post_comment_parent()', 'execute'),
  'authenticated cannot directly invoke the Community parent trigger function'
);
select ok(
  not has_function_privilege('authenticated', 'public.validate_archive_comment_parent()', 'execute'),
  'authenticated cannot directly invoke the Archive parent trigger function'
);
select ok(
  not has_column_privilege('authenticated', 'public.post_comments', 'status', 'update'),
  'authenticated cannot directly update Community comment status'
);
select ok(
  not has_column_privilege('authenticated', 'public.archive_comments', 'status', 'update'),
  'authenticated cannot directly update Archive comment status'
);

select ok(
  has_table_privilege('authenticated', 'public.post_comment_likes', 'select')
  and has_table_privilege('authenticated', 'public.post_comment_likes', 'insert')
  and has_table_privilege('authenticated', 'public.post_comment_likes', 'delete')
  and not has_table_privilege('authenticated', 'public.post_comment_likes', 'update')
  and not has_table_privilege('anon', 'public.post_comment_likes', 'select'),
  'Community comment likes have only the intended authenticated grants'
);
select ok(
  has_table_privilege('authenticated', 'public.archive_comment_likes', 'select')
  and has_table_privilege('authenticated', 'public.archive_comment_likes', 'insert')
  and has_table_privilege('authenticated', 'public.archive_comment_likes', 'delete')
  and not has_table_privilege('authenticated', 'public.archive_comment_likes', 'update')
  and not has_table_privilege('anon', 'public.archive_comment_likes', 'select'),
  'Archive comment likes have only the intended authenticated grants'
);

insert into auth.users (id,email,email_confirmed_at) values
 ('61000000-0000-4000-8000-000000000001','thread-owner@example.test',now()),
 ('61000000-0000-4000-8000-000000000002','thread-other@example.test',now()),
 ('61000000-0000-4000-8000-000000000003','thread-admin@example.test',now());

update public.profiles set role = 'admin'
where id = '61000000-0000-4000-8000-000000000003';

insert into public.posts (id,author_id,content,category) values
 ('62000000-0000-4000-8000-000000000001','61000000-0000-4000-8000-000000000001','Thread fixture post one','football'),
 ('62000000-0000-4000-8000-000000000002','61000000-0000-4000-8000-000000000001','Thread fixture post two','basketball');

insert into public.archive_stories (id,author_id,title,location,story_year,category,content) values
 ('63000000-0000-4000-8000-000000000001','61000000-0000-4000-8000-000000000001','Thread fixture story one','Lagos',2020,'football','A sufficiently long archive story used for comment thread tests.'),
 ('63000000-0000-4000-8000-000000000002','61000000-0000-4000-8000-000000000001','Thread fixture story two','Abuja',2021,'track','Another sufficiently long archive story used for comment thread tests.');

insert into public.post_comments (id,post_id,author_id,content) values
 ('64000000-0000-4000-8000-000000000001','62000000-0000-4000-8000-000000000001','61000000-0000-4000-8000-000000000001','Community top-level comment'),
 ('64000000-0000-4000-8000-000000000002','62000000-0000-4000-8000-000000000002','61000000-0000-4000-8000-000000000001','Different post comment'),
 ('64000000-0000-4000-8000-000000000003','62000000-0000-4000-8000-000000000001','61000000-0000-4000-8000-000000000001','Comment to soft-delete');

insert into public.archive_comments (id,story_id,author_id,content) values
 ('65000000-0000-4000-8000-000000000001','63000000-0000-4000-8000-000000000001','61000000-0000-4000-8000-000000000001','Archive top-level comment'),
 ('65000000-0000-4000-8000-000000000002','63000000-0000-4000-8000-000000000002','61000000-0000-4000-8000-000000000001','Different story comment');

select is(
  (select count(*)::bigint from public.post_comments where parent_comment_id is null),
  3::bigint,
  'Comments inserted without a parent ID are top-level by default'
);

set local role authenticated;
set local request.jwt.claim.sub = '61000000-0000-4000-8000-000000000001';
set local request.jwt.claims = '{"sub":"61000000-0000-4000-8000-000000000001","role":"authenticated"}';

select lives_ok(
  $$
    insert into public.post_comments (id,post_id,author_id,parent_comment_id,content)
    values (
      '64000000-0000-4000-8000-000000000011',
      '62000000-0000-4000-8000-000000000001',
      '61000000-0000-4000-8000-000000000001',
      '64000000-0000-4000-8000-000000000001',
      'Valid first-level reply'
    )
  $$,
  'A member can create a reply to a published top-level comment'
);

reset role;
set local role service_role;
select throws_ok(
  $$update public.post_comments
    set parent_comment_id = '64000000-0000-4000-8000-000000000002'
    where id = '64000000-0000-4000-8000-000000000002'$$,
  '23514',
  NULL,
  'A comment cannot become its own parent'
);
select throws_ok(
  $$update public.post_comments
    set parent_comment_id = '64000000-0000-4000-8000-000000000002'
    where id = '64000000-0000-4000-8000-000000000001'$$,
  '23514',
  NULL,
  'A top-level comment with replies cannot become a reply'
);
reset role;
set local role authenticated;
set local request.jwt.claim.sub = '61000000-0000-4000-8000-000000000002';
set local request.jwt.claims = '{"sub":"61000000-0000-4000-8000-000000000002","role":"authenticated"}';

select throws_ok(
  $$select public.soft_delete_comment(
    'post',
    '62000000-0000-4000-8000-000000000001',
    '64000000-0000-4000-8000-000000000011'
  )$$,
  'P0002',
  NULL,
  'A different member cannot delete another member reply'
);

reset role;
select is(
  (select status from public.post_comments where id = '64000000-0000-4000-8000-000000000011'),
  'published',
  'A different member cannot delete another member reply'
);

set local role authenticated;
set local request.jwt.claim.sub = '61000000-0000-4000-8000-000000000001';
set local request.jwt.claims = '{"sub":"61000000-0000-4000-8000-000000000001","role":"authenticated"}';

select throws_ok(
  $$
    insert into public.post_comments (post_id,author_id,parent_comment_id,content)
    values (
      '62000000-0000-4000-8000-000000000001',
      '61000000-0000-4000-8000-000000000001',
      '64000000-0000-4000-8000-000000000011',
      'Nested reply is forbidden'
    )
  $$,
  '23514',
  NULL,
  'A reply to a reply is rejected by the database'
);

select throws_ok(
  $$
    insert into public.post_comments (post_id,author_id,parent_comment_id,content)
    values (
      '62000000-0000-4000-8000-000000000002',
      '61000000-0000-4000-8000-000000000001',
      '64000000-0000-4000-8000-000000000001',
      'Cross-post reply is forbidden'
    )
  $$,
  '23514',
  NULL,
  'A reply to another post comment is rejected'
);

select lives_ok(
  $$select public.soft_delete_comment(
    'post',
    '62000000-0000-4000-8000-000000000001',
    '64000000-0000-4000-8000-000000000003'
  )$$,
  'A comment owner can soft-delete their own comment'
);

select is(
  (select count(*)::bigint from public.post_comments
   where id = '64000000-0000-4000-8000-000000000003'),
  0::bigint,
  'A browser role cannot read the deleted comment body directly'
);

select throws_ok(
  $$
    insert into public.post_comments (post_id,author_id,parent_comment_id,content)
    values (
      '62000000-0000-4000-8000-000000000001',
      '61000000-0000-4000-8000-000000000001',
      '64000000-0000-4000-8000-000000000003',
      'Reply to deleted parent is forbidden'
    )
  $$,
  '23514',
  NULL,
  'A reply to a deleted parent is rejected'
);

select lives_ok(
  $$
    insert into public.archive_comments (id,story_id,author_id,parent_comment_id,content)
    values (
      '65000000-0000-4000-8000-000000000011',
      '63000000-0000-4000-8000-000000000001',
      '61000000-0000-4000-8000-000000000001',
      '65000000-0000-4000-8000-000000000001',
      'Valid Archive reply'
    )
  $$,
  'A member can create a reply to a published Archive comment'
);

select throws_ok(
  $$
    insert into public.archive_comments (story_id,author_id,parent_comment_id,content)
    values (
      '63000000-0000-4000-8000-000000000002',
      '61000000-0000-4000-8000-000000000001',
      '65000000-0000-4000-8000-000000000001',
      'Cross-story reply is forbidden'
    )
  $$,
  '23514',
  NULL,
  'A reply to another story comment is rejected'
);

select throws_ok(
  $$
    insert into public.archive_comments (story_id,author_id,parent_comment_id,content)
    values (
      '63000000-0000-4000-8000-000000000001',
      '61000000-0000-4000-8000-000000000001',
      '65000000-0000-4000-8000-000000000011',
      'Nested Archive reply is forbidden'
    )
  $$,
  '23514',
  NULL,
  'An Archive reply to another reply is rejected'
);

select lives_ok(
  $$select public.soft_delete_comment(
    'archive',
    '63000000-0000-4000-8000-000000000001',
    '65000000-0000-4000-8000-000000000001'
  )$$,
  'An Archive comment owner can hide their own comment'
);

select throws_ok(
  $$
    insert into public.archive_comments (story_id,author_id,parent_comment_id,content)
    values (
      '63000000-0000-4000-8000-000000000001',
      '61000000-0000-4000-8000-000000000001',
      '65000000-0000-4000-8000-000000000001',
      'Reply to hidden Archive parent is forbidden'
    )
  $$,
  '23514',
  NULL,
  'A reply to a hidden Archive parent is rejected'
);

select public.soft_delete_comment(
  'archive',
  '63000000-0000-4000-8000-000000000002',
  '65000000-0000-4000-8000-000000000002'
);

reset role;
set local role service_role;

select is(
  (select content from public.get_comment_page(
    'archive','63000000-0000-4000-8000-000000000001',null,20,null,null,null
  ) where comment_id = '65000000-0000-4000-8000-000000000001'),
  null::text,
  'A hidden Archive parent with live replies is returned without its body'
);

select is(
  (select author_id from public.get_comment_page(
    'archive','63000000-0000-4000-8000-000000000001',null,20,null,null,null
  ) where comment_id = '65000000-0000-4000-8000-000000000001'),
  null::uuid,
  'A deleted-parent placeholder does not expose its author ID'
);

select is(
  (select is_deleted from public.get_comment_page(
    'archive','63000000-0000-4000-8000-000000000001',null,20,null,null,null
  ) where comment_id = '65000000-0000-4000-8000-000000000001'),
  true,
  'A hidden Archive parent is marked as a deleted placeholder'
);

select is(
  (select reply_count from public.get_comment_page(
    'archive','63000000-0000-4000-8000-000000000001',null,20,null,null,null
  ) where comment_id = '65000000-0000-4000-8000-000000000001'),
  1::bigint,
  'The deleted-parent placeholder retains its live reply count'
);

select is(
  (select count(*)::bigint from public.get_comment_page(
    'post','62000000-0000-4000-8000-000000000001',null,20,null,null,null
  ) where comment_id = '64000000-0000-4000-8000-000000000003'),
  0::bigint,
  'A deleted Community comment without live replies is omitted'
);

select is(
  (select count(*)::bigint from public.get_comment_page(
    'archive','63000000-0000-4000-8000-000000000002',null,20,null,null,null
  ) where comment_id = '65000000-0000-4000-8000-000000000002'),
  0::bigint,
  'A hidden Archive comment without live replies is omitted'
);

reset role;
set local role authenticated;
set local request.jwt.claim.sub = '61000000-0000-4000-8000-000000000001';
set local request.jwt.claims = '{"sub":"61000000-0000-4000-8000-000000000001","role":"authenticated"}';

insert into public.post_comment_likes (comment_id,user_id)
values ('64000000-0000-4000-8000-000000000011','61000000-0000-4000-8000-000000000001')
on conflict do nothing;
insert into public.post_comment_likes (comment_id,user_id)
values ('64000000-0000-4000-8000-000000000011','61000000-0000-4000-8000-000000000001')
on conflict do nothing;

select is(
  (select count(*)::bigint from public.post_comment_likes
   where comment_id = '64000000-0000-4000-8000-000000000011'),
  1::bigint,
  'Repeated Community comment likes are idempotent'
);

select throws_ok(
  $$
    insert into public.post_comment_likes (comment_id,user_id)
    values ('64000000-0000-4000-8000-000000000011','61000000-0000-4000-8000-000000000002')
  $$,
  '42501',
  NULL,
  'A member cannot create a comment like for another user'
);

reset role;
set local role authenticated;
set local request.jwt.claim.sub = '61000000-0000-4000-8000-000000000002';
set local request.jwt.claims = '{"sub":"61000000-0000-4000-8000-000000000002","role":"authenticated"}';

delete from public.post_comment_likes
where comment_id = '64000000-0000-4000-8000-000000000011'
  and user_id = '61000000-0000-4000-8000-000000000001';

reset role;
select is(
  (select count(*)::bigint from public.post_comment_likes
   where comment_id = '64000000-0000-4000-8000-000000000011'),
  1::bigint,
  'A member cannot remove another member comment like'
);

set local role authenticated;
set local request.jwt.claim.sub = '61000000-0000-4000-8000-000000000001';
set local request.jwt.claims = '{"sub":"61000000-0000-4000-8000-000000000001","role":"authenticated"}';

insert into public.archive_comment_likes (comment_id,user_id)
values ('65000000-0000-4000-8000-000000000011','61000000-0000-4000-8000-000000000001')
on conflict do nothing;
insert into public.archive_comment_likes (comment_id,user_id)
values ('65000000-0000-4000-8000-000000000011','61000000-0000-4000-8000-000000000001')
on conflict do nothing;

reset role;
select is(
  (select count(*)::bigint from public.archive_comment_likes
   where comment_id = '65000000-0000-4000-8000-000000000011'),
  1::bigint,
  'Repeated Archive comment likes are idempotent'
);

set local role service_role;
select lives_ok(
  $$
    select public.moderate_comment(
      '61000000-0000-4000-8000-000000000003',
      'post_comment',
      '64000000-0000-4000-8000-000000000011',
      'remove',
      'pgTAP comment moderation'
    )
  $$,
  'Admin moderation removes a reply through the audited RPC'
);

reset role;
select is(
  (select status from public.post_comments where id = '64000000-0000-4000-8000-000000000011'),
  'deleted',
  'Admin moderation marks the reply deleted'
);

select is(
  (select count(*)::bigint from public.admin_audit_logs
   where admin_id = '61000000-0000-4000-8000-000000000003'
     and target_type = 'post_comment'
     and target_id = '64000000-0000-4000-8000-000000000011'
     and action = 'comment_removed'),
  1::bigint,
  'Admin comment moderation appends exactly one matching audit record'
);

set local role service_role;
select lives_ok(
  $$
    select public.moderate_comment(
      '61000000-0000-4000-8000-000000000003',
      'post_comment',
      '64000000-0000-4000-8000-000000000011',
      'restore',
      'pgTAP comment restoration'
    )
  $$,
  'Admin moderation restores a reply through the audited RPC'
);

reset role;
select is(
  (select status from public.post_comments where id = '64000000-0000-4000-8000-000000000011'),
  'published',
  'Admin moderation restores the reply to published status'
);

select is(
  (select count(*)::bigint from public.admin_audit_logs
   where admin_id = '61000000-0000-4000-8000-000000000003'
     and target_type = 'post_comment'
     and target_id = '64000000-0000-4000-8000-000000000011'
     and action = 'comment_restored'),
  1::bigint,
  'Admin restoration appends the matching audit record'
);

set local role service_role;
select lives_ok(
  $$
    insert into public.admin_audit_logs (admin_id, action, target_type, target_id, reason)
    values (
      '61000000-0000-4000-8000-000000000003',
      'event_created',
      'event',
      '66000000-0000-4000-8000-000000000001',
      'Ensure the comment migration retains Events audit constraints'
    )
  $$,
  'Existing Events audit actions and target types remain valid'
);
reset role;

set local role authenticated;
set local request.jwt.claim.sub = '61000000-0000-4000-8000-000000000001';
set local request.jwt.claims = '{"sub":"61000000-0000-4000-8000-000000000001","role":"authenticated"}';

select lives_ok(
  $$
    insert into public.content_reports (reporter_id,target_type,target_id,reason)
    values (
      '61000000-0000-4000-8000-000000000001',
      'archive_comment',
      '65000000-0000-4000-8000-000000000011',
      'spam'
    )
  $$,
  'A member can report an active Archive reply'
);

reset role;
select is(
  (select count(*)::bigint from public.content_reports
   where target_type = 'archive_comment'
     and target_id = '65000000-0000-4000-8000-000000000011'),
  1::bigint,
  'Comment reply reports are persisted under their domain-specific target type'
);

set local role authenticated;
set local request.jwt.claim.sub = '61000000-0000-4000-8000-000000000001';
set local request.jwt.claims = '{"sub":"61000000-0000-4000-8000-000000000001","role":"authenticated"}';

select throws_ok(
  $$
    select * from public.get_comment_page(
      'post','62000000-0000-4000-8000-000000000001',null,20,null,null,null
    )
  $$,
  '42501',
  NULL,
  'Browser roles cannot execute the server-only comment page RPC'
);

reset role;
select * from finish();
rollback;
