-- Phase 4: independent Archive domain, reports and audited admin moderation.
create table public.archive_stories (
 id uuid primary key default gen_random_uuid(), author_id uuid not null references public.profiles(id) on delete restrict,
 title text not null check(char_length(btrim(title)) between 3 and 160), location text not null check(char_length(btrim(location)) between 1 and 120),
 story_year integer not null check(story_year between 1800 and 2200), category text not null check(category in('football','basketball','baseball','track')),
 kit text check(kit is null or char_length(kit)<=120), pull_quote text check(pull_quote is null or char_length(pull_quote)<=500),
 content text not null check(char_length(btrim(content)) between 20 and 30000), cover_image_path text,
 status text not null default 'published' check(status in('published','deleted','removed')), deleted_at timestamptz,
 featured boolean not null default false, created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 check(cover_image_path is null or cover_image_path like('archives/'||author_id::text||'/%'))
);
create table public.archive_comments(
 id uuid primary key default gen_random_uuid(),story_id uuid not null references public.archive_stories(id) on delete restrict,
 author_id uuid not null references public.profiles(id) on delete restrict,content text not null check(char_length(btrim(content)) between 1 and 2000),
 status text not null default 'published' check(status in('published','hidden')),created_at timestamptz not null default now(),updated_at timestamptz not null default now()
);
create table public.archive_likes(story_id uuid not null references public.archive_stories(id) on delete cascade,user_id uuid not null references public.profiles(id) on delete cascade,created_at timestamptz not null default now(),primary key(story_id,user_id));
create table public.archive_bookmarks(story_id uuid not null references public.archive_stories(id) on delete cascade,user_id uuid not null references public.profiles(id) on delete cascade,created_at timestamptz not null default now(),primary key(story_id,user_id));
create table public.archive_reads(story_id uuid not null references public.archive_stories(id) on delete cascade,user_id uuid not null references public.profiles(id) on delete cascade,first_read_at timestamptz not null default now(),last_read_at timestamptz not null default now(),primary key(story_id,user_id));
create table public.content_reports(
 id uuid primary key default gen_random_uuid(),reporter_id uuid references public.profiles(id) on delete set null,
 target_type text not null check(target_type in('post','archive_story')),target_id uuid not null,
 reason text not null check(char_length(btrim(reason)) between 1 and 64),details text check(details is null or char_length(details)<=2000),
 status text not null default 'open' check(status in('open','reviewed','dismissed','actioned')),
 reviewed_by uuid references public.profiles(id) on delete set null,reviewed_at timestamptz,resolution_note text check(resolution_note is null or char_length(resolution_note)<=1000),
 created_at timestamptz not null default now(),updated_at timestamptz not null default now()
);
create table public.admin_audit_logs(
 id uuid primary key default gen_random_uuid(),admin_id uuid not null references public.profiles(id) on delete restrict,
 action text not null check(action in('content_removed','content_restored','report_reviewed')),
 target_type text not null check(target_type in('post','archive_story','report')),target_id uuid not null,reason text not null,
 metadata jsonb not null default '{}'::jsonb,created_at timestamptz not null default now()
);
create index archive_stories_feed_idx on public.archive_stories(created_at desc,id desc) where status='published' and deleted_at is null;
create index archive_stories_category_idx on public.archive_stories(category,created_at desc,id desc) where status='published' and deleted_at is null;
create index archive_stories_author_idx on public.archive_stories(author_id,created_at desc);
create index archive_comments_story_idx on public.archive_comments(story_id,created_at,id) where status='published';
create index archive_likes_user_idx on public.archive_likes(user_id,created_at desc);
create index archive_bookmarks_user_idx on public.archive_bookmarks(user_id,created_at desc);
create index archive_reads_user_idx on public.archive_reads(user_id,last_read_at desc);
create index content_reports_queue_idx on public.content_reports(status,created_at desc);
create index content_reports_target_idx on public.content_reports(target_type,target_id);
alter table public.archive_stories enable row level security;
alter table public.archive_comments enable row level security;
alter table public.archive_likes enable row level security;
alter table public.archive_bookmarks enable row level security;
alter table public.archive_reads enable row level security;
alter table public.content_reports enable row level security;
alter table public.admin_audit_logs enable row level security;
grant select on public.archive_stories to anon,authenticated;
grant insert(author_id,title,location,story_year,category,kit,pull_quote,content,cover_image_path) on public.archive_stories to authenticated;
grant update(title,location,story_year,category,kit,pull_quote,content,cover_image_path,updated_at) on public.archive_stories to authenticated;
grant select on public.archive_comments to anon,authenticated;
grant insert(story_id,author_id,content) on public.archive_comments to authenticated;
grant select,insert,delete on public.archive_likes,public.archive_bookmarks to authenticated;
grant select on public.archive_reads to authenticated;
grant insert(story_id,user_id,last_read_at) on public.archive_reads to authenticated;
grant update(story_id,user_id,last_read_at) on public.archive_reads to authenticated;
grant insert(reporter_id,target_type,target_id,reason,details) on public.content_reports to authenticated;
grant all on public.archive_stories,public.archive_comments,public.archive_likes,public.archive_bookmarks,public.archive_reads,public.content_reports,public.admin_audit_logs to service_role;
grant select,update on public.posts to service_role;
grant select on public.profiles to service_role;
create policy "public read published Archive stories" on public.archive_stories for select to anon,authenticated using(status='published' and deleted_at is null);
create policy "members submit own published Archive stories" on public.archive_stories for insert to authenticated with check((select auth.uid())=author_id and status='published' and deleted_at is null and (cover_image_path is null or cover_image_path like('archives/'||(select auth.uid())::text||'/%')));
create policy "authors update own published Archive stories" on public.archive_stories for update to authenticated using((select auth.uid())=author_id and status='published' and deleted_at is null) with check((select auth.uid())=author_id and status='published' and deleted_at is null and (cover_image_path is null or cover_image_path like('archives/'||(select auth.uid())::text||'/%')));
create policy "public read comments on published Archive stories" on public.archive_comments for select to anon,authenticated using(status='published' and exists(select 1 from public.archive_stories s where s.id=story_id and s.status='published' and s.deleted_at is null));
create policy "members comment on published Archive stories" on public.archive_comments for insert to authenticated with check((select auth.uid())=author_id and status='published' and exists(select 1 from public.archive_stories s where s.id=story_id and s.status='published' and s.deleted_at is null));
create policy "public read Archive likes" on public.archive_likes for select to anon,authenticated using(exists(select 1 from public.archive_stories s where s.id=story_id and s.status='published' and s.deleted_at is null));
create policy "members like as themselves" on public.archive_likes for insert to authenticated with check((select auth.uid())=user_id and exists(select 1 from public.archive_stories s where s.id=story_id and s.status='published' and s.deleted_at is null));
create policy "members remove own Archive likes" on public.archive_likes for delete to authenticated using((select auth.uid())=user_id);
create policy "members read own Archive bookmarks" on public.archive_bookmarks for select to authenticated using((select auth.uid())=user_id);
create policy "members bookmark as themselves" on public.archive_bookmarks for insert to authenticated with check((select auth.uid())=user_id and exists(select 1 from public.archive_stories s where s.id=story_id and s.status='published' and s.deleted_at is null));
create policy "members remove own Archive bookmarks" on public.archive_bookmarks for delete to authenticated using((select auth.uid())=user_id);
create policy "members read own Archive history" on public.archive_reads for select to authenticated using((select auth.uid())=user_id);
create policy "members record own Archive reads" on public.archive_reads for insert to authenticated with check((select auth.uid())=user_id and exists(select 1 from public.archive_stories s where s.id=story_id and s.status='published' and s.deleted_at is null));
create policy "members update own Archive history" on public.archive_reads for update to authenticated using((select auth.uid())=user_id) with check((select auth.uid())=user_id and exists(select 1 from public.archive_stories s where s.id=story_id and s.status='published' and s.deleted_at is null));
create policy "members report as themselves" on public.content_reports for insert to authenticated with check((select auth.uid())=reporter_id and status='open' and reviewed_by is null and reviewed_at is null);

-- These invoker functions are executable only by the backend service role. Each action and audit insert is atomic.
create or replace function public.moderate_content(p_admin_id uuid,p_target_type text,p_target_id uuid,p_action text,p_reason text)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare affected integer; next_status text;
begin
 if not exists(select 1 from public.profiles where id=p_admin_id and role='admin') then raise insufficient_privilege; end if;
 if p_action not in('remove','restore') or p_target_type not in('post','archive_story') then raise invalid_parameter_value; end if;
 next_status:=case when p_action='remove' then case when p_target_type='post' then 'deleted' else 'removed' end else 'published' end;
 if p_target_type='post' then
  update public.posts set status=next_status,deleted_at=case when p_action='remove' then now() else null end,updated_at=now()
   where id=p_target_id and (p_action<>'restore' or status='deleted');
 else
  update public.archive_stories set status=next_status,deleted_at=case when p_action='remove' then now() else null end,updated_at=now()
   where id=p_target_id and (p_action<>'restore' or status in ('removed','deleted'));
 end if;
 get diagnostics affected=row_count;if affected=0 then raise no_data_found;end if;
 insert into public.admin_audit_logs(admin_id,action,target_type,target_id,reason)
 values(p_admin_id,case when p_action='remove' then 'content_removed' else 'content_restored' end,p_target_type,p_target_id,p_reason);
 return jsonb_build_object('id',p_target_id,'targetType',p_target_type,'action',p_action);
end;$$;
create or replace function public.review_content_report(p_admin_id uuid,p_report_id uuid,p_status text,p_resolution_note text)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare r public.content_reports%rowtype;
begin
 if not exists(select 1 from public.profiles where id=p_admin_id and role='admin') then raise insufficient_privilege;end if;
 if p_status not in('reviewed','dismissed','actioned') then raise invalid_parameter_value;end if;
 update public.content_reports set status=p_status,reviewed_by=p_admin_id,reviewed_at=now(),resolution_note=p_resolution_note,updated_at=now()
  where id=p_report_id returning * into r;
 if not found then raise no_data_found;end if;
 insert into public.admin_audit_logs(admin_id,action,target_type,target_id,reason,metadata)
 values(p_admin_id,'report_reviewed','report',p_report_id,coalesce(p_resolution_note,'Report status updated'),jsonb_build_object('status',p_status));
 return jsonb_build_object('id',r.id,'status',r.status,'reviewedAt',r.reviewed_at);
end;$$;
revoke all on function public.moderate_content(uuid,text,uuid,text,text) from public,anon,authenticated;
revoke all on function public.review_content_report(uuid,uuid,text,text) from public,anon,authenticated;
grant execute on function public.moderate_content(uuid,text,uuid,text,text) to service_role;
grant execute on function public.review_content_report(uuid,uuid,text,text) to service_role;
revoke all on public.admin_audit_logs from anon,authenticated;
