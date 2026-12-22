-- Gap 1: return engagement aggregates for a whole visible content page in one RPC.
-- Browser roles cannot call this function; the API supplies only a verified viewer id.
create or replace function public.get_content_engagement(
  p_post_ids uuid[] default array[]::uuid[],
  p_archive_ids uuid[] default array[]::uuid[],
  p_viewer_id uuid default null
)
returns table (content_type text, content_id uuid, like_count bigint, comment_count bigint, liked_by_me boolean)
language sql stable security definer set search_path = ''
as $$
  with requested_content as (
    select 'post'::text as content_type, p.id as content_id
    from public.posts p
    where p.id = any(coalesce(p_post_ids, array[]::uuid[]))
      and p.status = 'published' and p.deleted_at is null
    union all
    select 'archive'::text as content_type, s.id as content_id
    from public.archive_stories s
    where s.id = any(coalesce(p_archive_ids, array[]::uuid[]))
      and s.status = 'published' and s.deleted_at is null
  ),
  post_like_counts as (
    select l.post_id as content_id, count(*)::bigint as like_count,
      coalesce(bool_or(l.user_id = p_viewer_id), false) as liked_by_me
    from public.post_likes l
    where l.post_id = any(coalesce(p_post_ids, array[]::uuid[]))
    group by l.post_id
  ),
  archive_like_counts as (
    select l.story_id as content_id, count(*)::bigint as like_count,
      coalesce(bool_or(l.user_id = p_viewer_id), false) as liked_by_me
    from public.archive_likes l
    where l.story_id = any(coalesce(p_archive_ids, array[]::uuid[]))
    group by l.story_id
  ),
  -- All published comment rows count, including reply entries stored in the same table.
  post_comment_counts as (
    select c.post_id as content_id, count(*)::bigint as comment_count
    from public.post_comments c
    where c.post_id = any(coalesce(p_post_ids, array[]::uuid[])) and c.status = 'published'
    group by c.post_id
  ),
  -- Hidden/moderated Archive comments are excluded by the published-only predicate.
  archive_comment_counts as (
    select c.story_id as content_id, count(*)::bigint as comment_count
    from public.archive_comments c
    where c.story_id = any(coalesce(p_archive_ids, array[]::uuid[])) and c.status = 'published'
    group by c.story_id
  )
  select r.content_type, r.content_id,
    coalesce(pl.like_count, al.like_count, 0::bigint),
    coalesce(pc.comment_count, ac.comment_count, 0::bigint),
    coalesce(pl.liked_by_me, al.liked_by_me, false)
  from requested_content r
  left join post_like_counts pl on r.content_type = 'post' and pl.content_id = r.content_id
  left join archive_like_counts al on r.content_type = 'archive' and al.content_id = r.content_id
  left join post_comment_counts pc on r.content_type = 'post' and pc.content_id = r.content_id
  left join archive_comment_counts ac on r.content_type = 'archive' and ac.content_id = r.content_id;
$$;

revoke all on function public.get_content_engagement(uuid[], uuid[], uuid) from public, anon, authenticated;
grant execute on function public.get_content_engagement(uuid[], uuid[], uuid) to service_role;
