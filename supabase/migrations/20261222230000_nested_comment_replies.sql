-- Gap 2: one-level replies, comment likes, safe deleted-parent placeholders and audited moderation.
-- Community and Archive retain separate comment tables, so each domain has a dedicated likes table.
-- Existing comment rows are preserved and remain top-level (parent_comment_id IS NULL).

alter table public.post_comments
  add column parent_comment_id uuid;

alter table public.archive_comments
  add column parent_comment_id uuid;

alter table public.post_comments
  add constraint post_comments_id_post_id_key unique (id, post_id),
  add constraint post_comments_parent_same_post_fk
    foreign key (parent_comment_id, post_id)
    references public.post_comments (id, post_id)
    on delete restrict;

alter table public.archive_comments
  add constraint archive_comments_id_story_id_key unique (id, story_id),
  add constraint archive_comments_parent_same_story_fk
    foreign key (parent_comment_id, story_id)
    references public.archive_comments (id, story_id)
    on delete restrict;

create index post_comments_top_level_feed_idx
  on public.post_comments (post_id, created_at, id)
  where parent_comment_id is null and status in ('published', 'deleted');

create index post_comments_parent_replies_idx
  on public.post_comments (parent_comment_id, created_at, id)
  where parent_comment_id is not null and status = 'published';

create index archive_comments_top_level_feed_idx
  on public.archive_comments (story_id, created_at, id)
  where parent_comment_id is null and status in ('published', 'hidden');

create index archive_comments_parent_replies_idx
  on public.archive_comments (parent_comment_id, created_at, id)
  where parent_comment_id is not null and status = 'published';

create table public.post_comment_likes (
  comment_id uuid not null references public.post_comments(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (comment_id, user_id)
);

create table public.archive_comment_likes (
  comment_id uuid not null references public.archive_comments(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (comment_id, user_id)
);

create index post_comment_likes_user_idx
  on public.post_comment_likes (user_id, created_at desc);

create index archive_comment_likes_user_idx
  on public.archive_comment_likes (user_id, created_at desc);

alter table public.post_comment_likes enable row level security;
alter table public.archive_comment_likes enable row level security;

-- Supabase default privileges can expose new public tables broadly, so reset grants
-- explicitly before adding the narrow browser and backend permissions.
revoke all on table public.post_comment_likes, public.archive_comment_likes
  from public, anon, authenticated, service_role;
grant select, insert, delete on public.post_comment_likes, public.archive_comment_likes to authenticated;
grant all on public.post_comment_likes, public.archive_comment_likes to service_role;
grant select, insert, update, delete on public.post_comments, public.archive_comments to service_role;

-- Browser clients must not bypass owner deletion or admin moderation by changing
-- comment status or hard-deleting comment evidence directly.
revoke update, delete on table public.post_comments, public.archive_comments
  from public, anon, authenticated;
revoke update (status, updated_at) on public.post_comments, public.archive_comments
  from public, anon, authenticated;

grant insert (parent_comment_id) on public.post_comments, public.archive_comments to authenticated;

create policy "members read own Community comment likes"
  on public.post_comment_likes for select to authenticated
  using ((select auth.uid()) = user_id);

create policy "members like published Community comments as themselves"
  on public.post_comment_likes for insert to authenticated
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.post_comments c
      join public.posts p on p.id = c.post_id
      where c.id = comment_id and c.status = 'published'
        and p.status = 'published' and p.deleted_at is null
    )
  );

create policy "members remove own Community comment likes"
  on public.post_comment_likes for delete to authenticated
  using ((select auth.uid()) = user_id);

create policy "members read own Archive comment likes"
  on public.archive_comment_likes for select to authenticated
  using ((select auth.uid()) = user_id);

create policy "members like published Archive comments as themselves"
  on public.archive_comment_likes for insert to authenticated
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.archive_comments c
      join public.archive_stories s on s.id = c.story_id
      where c.id = comment_id and c.status = 'published'
        and s.status = 'published' and s.deleted_at is null
    )
  );

create policy "members remove own Archive comment likes"
  on public.archive_comment_likes for delete to authenticated
  using ((select auth.uid()) = user_id);

-- Owner deletion is a narrow SECURITY DEFINER RPC. It derives identity from the
-- verified caller JWT and never exposes deleted body/author fields through RLS.
create or replace function public.soft_delete_comment(
  p_comment_type text,
  p_content_id uuid,
  p_comment_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller_id uuid := auth.uid();
  affected integer;
begin
  if caller_id is null then
    raise insufficient_privilege;
  end if;
  if p_comment_type not in ('post', 'archive') then
    raise invalid_parameter_value;
  end if;

  if p_comment_type = 'post' then
    update public.post_comments c
      set status = 'deleted', updated_at = now()
      where c.id = p_comment_id
        and c.post_id = p_content_id
        and c.author_id = caller_id
        and c.status = 'published'
        and exists (
          select 1 from public.posts p
          where p.id = c.post_id and p.status = 'published' and p.deleted_at is null
        );
  else
    update public.archive_comments c
      set status = 'hidden', updated_at = now()
      where c.id = p_comment_id
        and c.story_id = p_content_id
        and c.author_id = caller_id
        and c.status = 'published'
        and exists (
          select 1 from public.archive_stories s
          where s.id = c.story_id and s.status = 'published' and s.deleted_at is null
        );
  end if;

  get diagnostics affected = row_count;
  if affected = 0 then
    raise no_data_found;
  end if;

  return jsonb_build_object('id', p_comment_id, 'deleted', true);
end;
$$;

create or replace function public.validate_post_comment_parent()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare parent_row public.post_comments%rowtype;
begin
  if new.parent_comment_id is null then
    return new;
  end if;
  if new.parent_comment_id = new.id
     or exists (
       select 1 from public.post_comments child
       where child.parent_comment_id = new.id
     ) then
    raise exception using
      errcode = '23514',
      message = 'A comment with replies cannot become a reply, and a comment cannot parent itself.';
  end if;

  select * into parent_row
  from public.post_comments
  where id = new.parent_comment_id and post_id = new.post_id
  for share;

  if not found or parent_row.parent_comment_id is not null or parent_row.status <> 'published' then
    raise exception using
      errcode = '23514',
      message = 'A reply must target a published top-level comment on the same post.';
  end if;

  return new;
end;
$$;

create or replace function public.validate_archive_comment_parent()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare parent_row public.archive_comments%rowtype;
begin
  if new.parent_comment_id is null then
    return new;
  end if;
  if new.parent_comment_id = new.id
     or exists (
       select 1 from public.archive_comments child
       where child.parent_comment_id = new.id
     ) then
    raise exception using
      errcode = '23514',
      message = 'A comment with replies cannot become a reply, and a comment cannot parent itself.';
  end if;

  select * into parent_row
  from public.archive_comments
  where id = new.parent_comment_id and story_id = new.story_id
  for share;

  if not found or parent_row.parent_comment_id is not null or parent_row.status <> 'published' then
    raise exception using
      errcode = '23514',
      message = 'A reply must target a published top-level comment on the same story.';
  end if;

  return new;
end;
$$;

create trigger post_comments_validate_parent
  before insert or update of parent_comment_id on public.post_comments
  for each row execute function public.validate_post_comment_parent();

create trigger archive_comments_validate_parent
  before insert or update of parent_comment_id on public.archive_comments
  for each row execute function public.validate_archive_comment_parent();

-- This server-only RPC returns one page with redacted placeholders and batched engagement.
create or replace function public.get_comment_page(
  p_comment_type text,
  p_content_id uuid,
  p_parent_comment_id uuid,
  p_limit integer,
  p_cursor_created_at timestamptz,
  p_cursor_id uuid,
  p_viewer_id uuid
)
returns table (
  comment_type text,
  content_id uuid,
  comment_id uuid,
  parent_comment_id uuid,
  author_id uuid,
  content text,
  created_at timestamptz,
  updated_at timestamptz,
  is_deleted boolean,
  reply_count bigint,
  like_count bigint,
  liked_by_me boolean
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if p_comment_type not in ('post', 'archive') then
    raise exception using errcode = '22023', message = 'Unsupported comment type.';
  end if;
  if p_content_id is null or p_limit < 1 or p_limit > 50 then
    raise exception using errcode = '22023', message = 'Invalid comment page arguments.';
  end if;

  return query
  with requested_rows as (
    select
      'post'::text as kind, c.post_id as resource_id, c.id, c.parent_comment_id,
      c.author_id, c.content, c.status, c.created_at, c.updated_at
    from public.post_comments c
    where p_comment_type = 'post'
      and c.post_id = p_content_id
      and c.parent_comment_id is not distinct from p_parent_comment_id
    union all
    select
      'archive'::text as kind, c.story_id as resource_id, c.id, c.parent_comment_id,
      c.author_id, c.content, c.status, c.created_at, c.updated_at
    from public.archive_comments c
    where p_comment_type = 'archive'
      and c.story_id = p_content_id
      and c.parent_comment_id is not distinct from p_parent_comment_id
  ),
  visible_rows as (
    select r.*
    from requested_rows r
    where r.status = 'published'
      or (
        p_parent_comment_id is null
        and (
          (r.kind = 'post' and r.status = 'deleted' and exists (
            select 1 from public.post_comments child
            where child.parent_comment_id = r.id and child.status = 'published'
          ))
          or
          (r.kind = 'archive' and r.status = 'hidden' and exists (
            select 1 from public.archive_comments child
            where child.parent_comment_id = r.id and child.status = 'published'
          ))
        )
      )
  ),
  page_rows as (
    select v.*
    from visible_rows v
    where p_cursor_created_at is null
      or (v.created_at, v.id) > (p_cursor_created_at, p_cursor_id)
    order by v.created_at asc, v.id asc
    limit (p_limit + 1)
  ),
  post_likes as (
    select l.comment_id, count(*)::bigint as like_count,
      coalesce(bool_or(l.user_id = p_viewer_id), false) as liked_by_me
    from public.post_comment_likes l
    join page_rows p on p.kind = 'post' and p.id = l.comment_id
    group by l.comment_id
  ),
  archive_likes as (
    select l.comment_id, count(*)::bigint as like_count,
      coalesce(bool_or(l.user_id = p_viewer_id), false) as liked_by_me
    from public.archive_comment_likes l
    join page_rows p on p.kind = 'archive' and p.id = l.comment_id
    group by l.comment_id
  ),
  post_replies as (
    select child.parent_comment_id, count(*)::bigint as reply_count
    from public.post_comments child
    join page_rows p on p.kind = 'post' and p.id = child.parent_comment_id
    where child.status = 'published'
    group by child.parent_comment_id
  ),
  archive_replies as (
    select child.parent_comment_id, count(*)::bigint as reply_count
    from public.archive_comments child
    join page_rows p on p.kind = 'archive' and p.id = child.parent_comment_id
    where child.status = 'published'
    group by child.parent_comment_id
  )
  select
    p.kind,
    p.resource_id,
    p.id,
    p.parent_comment_id,
    case when p.status = 'published' then p.author_id else null end,
    case when p.status = 'published' then p.content else null end,
    p.created_at,
    p.updated_at,
    p.status <> 'published',
    coalesce(pr.reply_count, ar.reply_count, 0::bigint),
    case when p.status = 'published'
      then coalesce(pl.like_count, al.like_count, 0::bigint)
      else 0::bigint
    end,
    case when p.status = 'published'
      then coalesce(pl.liked_by_me, al.liked_by_me, false)
      else false
    end
  from page_rows p
  left join post_likes pl on p.kind = 'post' and pl.comment_id = p.id
  left join archive_likes al on p.kind = 'archive' and al.comment_id = p.id
  left join post_replies pr on p.kind = 'post' and pr.parent_comment_id = p.id
  left join archive_replies ar on p.kind = 'archive' and ar.parent_comment_id = p.id
  order by p.created_at asc, p.id asc;
end;
$$;

-- Admin removals/restores on comments share the existing append-only audit log.
alter table public.admin_audit_logs
  drop constraint admin_audit_logs_action_check,
  drop constraint admin_audit_logs_target_type_check;

alter table public.admin_audit_logs
  add constraint admin_audit_logs_action_check
    check (action in ('content_removed', 'content_restored', 'report_reviewed', 'event_created', 'event_updated', 'event_cancelled', 'comment_removed', 'comment_restored')),
  add constraint admin_audit_logs_target_type_check
    check (target_type in ('post', 'archive_story', 'report', 'event', 'post_comment', 'archive_comment'));

create or replace function public.moderate_comment(
  p_admin_id uuid,
  p_comment_type text,
  p_comment_id uuid,
  p_action text,
  p_reason text
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare affected integer; next_status text; audit_type text;
begin
  if not exists(select 1 from public.profiles where id = p_admin_id and role = 'admin') then
    raise insufficient_privilege;
  end if;
  if p_comment_type not in ('post_comment', 'archive_comment')
     or p_action not in ('remove', 'restore') then
    raise invalid_parameter_value;
  end if;

  next_status := case
    when p_action = 'remove' then case when p_comment_type = 'post_comment' then 'deleted' else 'hidden' end
    else 'published'
  end;

  if p_comment_type = 'post_comment' then
    update public.post_comments
      set status = next_status, updated_at = now()
      where id = p_comment_id
        and (p_action <> 'restore' or status = 'deleted');
  else
    update public.archive_comments
      set status = next_status, updated_at = now()
      where id = p_comment_id
        and (p_action <> 'restore' or status = 'hidden');
  end if;

  get diagnostics affected = row_count;
  if affected = 0 then
    raise no_data_found;
  end if;

  audit_type := p_comment_type;
  insert into public.admin_audit_logs (admin_id, action, target_type, target_id, reason)
  values (
    p_admin_id,
    case when p_action = 'remove' then 'comment_removed' else 'comment_restored' end,
    audit_type,
    p_comment_id,
    p_reason
  );

  return jsonb_build_object(
    'id', p_comment_id,
    'targetType', p_comment_type,
    'action', p_action
  );
end;
$$;

-- Existing content reports remain valid; comment and reply reports are additive.
alter table public.content_reports
  drop constraint content_reports_target_type_check;

alter table public.content_reports
  add constraint content_reports_target_type_check
    check (target_type in ('post', 'archive_story', 'post_comment', 'archive_comment'));

revoke all on function public.validate_post_comment_parent() from public, anon, authenticated;
revoke all on function public.validate_archive_comment_parent() from public, anon, authenticated;
revoke all on function public.get_comment_page(text, uuid, uuid, integer, timestamptz, uuid, uuid)
  from public, anon, authenticated;
revoke all on function public.soft_delete_comment(text, uuid, uuid)
  from public, anon, authenticated;
revoke all on function public.moderate_comment(uuid, text, uuid, text, text)
  from public, anon, authenticated;

grant execute on function public.get_comment_page(text, uuid, uuid, integer, timestamptz, uuid, uuid)
  to service_role;
grant execute on function public.soft_delete_comment(text, uuid, uuid)
  to authenticated;
grant execute on function public.moderate_comment(uuid, text, uuid, text, text)
  to service_role;
