-- Gap 1: engagement aggregates exclude inactive content/comments and are service-role only.
begin;
create extension if not exists pgtap with schema extensions;
select plan(11);
select ok(
  has_function_privilege('service_role', 'public.get_content_engagement(uuid[],uuid[],uuid)', 'execute')
  and not has_function_privilege('anon', 'public.get_content_engagement(uuid[],uuid[],uuid)', 'execute')
  and not has_function_privilege('authenticated', 'public.get_content_engagement(uuid[],uuid[],uuid)', 'execute'),
  'Only the trusted service role can execute the engagement RPC'
);
insert into auth.users (id,email,email_confirmed_at) values
 ('51000000-0000-4000-8000-000000000001','engagement-owner@example.test',now()),
 ('51000000-0000-4000-8000-000000000002','engagement-other@example.test',now());
insert into public.posts (id,author_id,content,category,status,deleted_at) values
 ('52000000-0000-4000-8000-000000000001','51000000-0000-4000-8000-000000000001','Engagement post fixture','football','published',null),
 ('52000000-0000-4000-8000-000000000002','51000000-0000-4000-8000-000000000001','Deleted engagement post fixture','track','deleted',now());
insert into public.archive_stories (id,author_id,title,location,story_year,category,content,status) values
 ('53000000-0000-4000-8000-000000000001','51000000-0000-4000-8000-000000000001','Engagement archive fixture','Lagos',2024,'football','Archive fixture content long enough to satisfy the story constraint.','published');
insert into public.post_likes (post_id,user_id) values
 ('52000000-0000-4000-8000-000000000001','51000000-0000-4000-8000-000000000001'),
 ('52000000-0000-4000-8000-000000000001','51000000-0000-4000-8000-000000000002');
insert into public.archive_likes (story_id,user_id) values
 ('53000000-0000-4000-8000-000000000001','51000000-0000-4000-8000-000000000001');
insert into public.post_comments (post_id,author_id,content,status) values
 ('52000000-0000-4000-8000-000000000001','51000000-0000-4000-8000-000000000001','Published comment one','published'),
 ('52000000-0000-4000-8000-000000000001','51000000-0000-4000-8000-000000000002','Published comment two','published'),
 ('52000000-0000-4000-8000-000000000001','51000000-0000-4000-8000-000000000002','Deleted comment','deleted');
insert into public.archive_comments (story_id,author_id,content,status) values
 ('53000000-0000-4000-8000-000000000001','51000000-0000-4000-8000-000000000001','Published Archive comment','published'),
 ('53000000-0000-4000-8000-000000000001','51000000-0000-4000-8000-000000000002','Hidden Archive comment','hidden');
set local role service_role;
select is((select like_count from public.get_content_engagement(array['52000000-0000-4000-8000-000000000001']::uuid[],array[]::uuid[],'51000000-0000-4000-8000-000000000001')),2::bigint,'Community like count aggregates unique member likes');
select is((select comment_count from public.get_content_engagement(array['52000000-0000-4000-8000-000000000001']::uuid[],array[]::uuid[],'51000000-0000-4000-8000-000000000001')),2::bigint,'Community comment count excludes deleted comments');
select is((select liked_by_me from public.get_content_engagement(array['52000000-0000-4000-8000-000000000001']::uuid[],array[]::uuid[],'51000000-0000-4000-8000-000000000001')),true,'Community likedByMe uses the verified viewer id');
select is((select liked_by_me from public.get_content_engagement(array['52000000-0000-4000-8000-000000000001']::uuid[],array[]::uuid[],null)),false,'Anonymous Community viewers are not marked as having liked');
select is((select like_count from public.get_content_engagement(array[]::uuid[],array['53000000-0000-4000-8000-000000000001']::uuid[],'51000000-0000-4000-8000-000000000001')),1::bigint,'Archive like count aggregates');
select is((select comment_count from public.get_content_engagement(array[]::uuid[],array['53000000-0000-4000-8000-000000000001']::uuid[],'51000000-0000-4000-8000-000000000001')),1::bigint,'Archive comment count excludes hidden comments');
select is((select liked_by_me from public.get_content_engagement(array[]::uuid[],array['53000000-0000-4000-8000-000000000001']::uuid[],'51000000-0000-4000-8000-000000000001')),true,'Archive likedByMe uses the verified viewer id');
select is((select count(*) from public.get_content_engagement(array['52000000-0000-4000-8000-000000000002']::uuid[],array[]::uuid[],null)),0::bigint,'Deleted Community content is excluded');
select is((select count(*) from public.get_content_engagement(array['52000000-0000-4000-8000-000000000001','52000000-0000-4000-8000-000000000002']::uuid[],array['53000000-0000-4000-8000-000000000001']::uuid[],null)),2::bigint,'One RPC call returns aggregates for a mixed content page');
select is((select comment_count from public.get_content_engagement(array['52000000-0000-4000-8000-000000000001']::uuid[],array[]::uuid[],null)),2::bigint,'Anonymous Community comment counts match authenticated counts');
reset role;
select * from finish();
rollback;
