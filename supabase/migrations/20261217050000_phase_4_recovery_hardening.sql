-- Phase 4 recovery hardening. Forward-only and independent of sport_categories.
do $$
begin
  if exists (select 1 from public.posts where category not in ('football','basketball','baseball','track')) then
    raise exception 'Phase 4 recovery blocked: posts contain categories outside football, basketball, baseball and track.';
  end if;
  if exists (select 1 from public.archive_stories where category not in ('football','basketball','baseball','track')) then
    raise exception 'Phase 4 recovery blocked: Archive stories contain categories outside football, basketball, baseball and track.';
  end if;
end;
$$;
alter table public.posts drop constraint if exists posts_category_fkey;
alter table public.archive_stories drop constraint if exists archive_stories_category_fkey;

-- Keep the historical table for migration compatibility, but remove the abandoned
-- dynamic-category surface: no backend endpoint or client role can query it.
drop policy if exists "public can read active sport categories" on public.sport_categories;
revoke all on public.sport_categories from public,anon,authenticated,service_role;
do $$
begin
  if not exists (select 1 from pg_constraint where conrelid='public.posts'::regclass and conname='posts_phase4_fixed_category_check') then
    alter table public.posts add constraint posts_phase4_fixed_category_check check (category in ('football','basketball','baseball','track'));
  end if;
  if not exists (select 1 from pg_constraint where conrelid='public.archive_stories'::regclass and conname='archive_stories_phase4_fixed_category_check') then
    alter table public.archive_stories add constraint archive_stories_phase4_fixed_category_check check (category in ('football','basketball','baseball','track'));
  end if;
end;
$$;
alter table public.archive_stories alter column cover_image_path drop not null;
alter table public.archive_stories drop constraint if exists archive_stories_cover_image_path_valid;
alter table public.archive_stories add constraint archive_stories_cover_image_path_valid
  check (cover_image_path is null or (
    cover_image_path=btrim(cover_image_path)
    and char_length(cover_image_path)<=500
    and cover_image_path like ('archives/'||author_id::text||'/%')
    and cover_image_path ~ ('^archives/'||author_id::text||'/[^/][^[:cntrl:]]*$')
    and position('..' in cover_image_path)=0
    and position('/./' in '/'||cover_image_path||'/')=0
    and position(chr(92) in cover_image_path)=0
    and cover_image_path !~ '(^|/)[[:space:]]|[[:space:]](/|$)'
    and position('//' in cover_image_path)=0
    and right(cover_image_path,1)<>'/'
  ));
drop policy if exists "public can read published Community posts" on public.posts;
create policy "public can read published Community posts" on public.posts for select to anon,authenticated
  using(status='published' and deleted_at is null);
drop policy if exists "members can create their own Community posts" on public.posts;
create policy "members can create their own Community posts" on public.posts for insert to authenticated with check(
  (select auth.uid())=author_id and status='published' and deleted_at is null
  and (image_path is null or image_path like ('posts/'||(select auth.uid())::text||'/%'))
);
drop policy if exists "authors can update their own Community posts" on public.posts;
create policy "authors can update their own Community posts" on public.posts for update to authenticated
  using((select auth.uid())=author_id and status='published' and deleted_at is null)
  with check((select auth.uid())=author_id and status='published' and deleted_at is null
    and (image_path is null or image_path like ('posts/'||(select auth.uid())::text||'/%')));
drop policy if exists "public read published Archive stories" on public.archive_stories;
create policy "public read published Archive stories" on public.archive_stories for select to anon,authenticated
  using(status='published' and deleted_at is null);
drop policy if exists "authors can read their own Archive stories" on public.archive_stories;
create policy "authors can read their own Archive stories" on public.archive_stories for select to authenticated
  using((select auth.uid())=author_id);
drop policy if exists "members submit own published Archive stories" on public.archive_stories;
create policy "members submit own published Archive stories" on public.archive_stories for insert to authenticated with check(
  (select auth.uid())=author_id and status='published' and deleted_at is null
  and (cover_image_path is null or (
    cover_image_path=btrim(cover_image_path)
    and cover_image_path like ('archives/'||(select auth.uid())::text||'/%')
    and cover_image_path ~ ('^archives/'||(select auth.uid())::text||'/[^/][^[:cntrl:]]*$')
    and position('..' in cover_image_path)=0
    and position('/./' in '/'||cover_image_path||'/')=0
    and position(chr(92) in cover_image_path)=0
    and cover_image_path !~ '(^|/)[[:space:]]|[[:space:]](/|$)'
    and position('//' in cover_image_path)=0
    and right(cover_image_path,1)<>'/'
  ))
);
drop policy if exists "authors update own published Archive stories" on public.archive_stories;
create policy "authors update own published Archive stories" on public.archive_stories for update to authenticated
  using((select auth.uid())=author_id and status='published' and deleted_at is null)
  with check((select auth.uid())=author_id and status='published' and deleted_at is null
    and (cover_image_path is null or (
      cover_image_path=btrim(cover_image_path)
      and cover_image_path like ('archives/'||(select auth.uid())::text||'/%')
      and cover_image_path ~ ('^archives/'||(select auth.uid())::text||'/[^/][^[:cntrl:]]*$')
      and position('..' in cover_image_path)=0
    and position('/./' in '/'||cover_image_path||'/')=0
    and position(chr(92) in cover_image_path)=0
    and cover_image_path !~ '(^|/)[[:space:]]|[[:space:]](/|$)'
      and position('//' in cover_image_path)=0
      and right(cover_image_path,1)<>'/'
    )));
grant update(status,deleted_at,updated_at) on public.archive_stories to authenticated;
drop policy if exists "authors can soft delete own Archive stories" on public.archive_stories;
create policy "authors can soft delete own Archive stories" on public.archive_stories for update to authenticated
  using((select auth.uid())=author_id and status='published' and deleted_at is null)
  with check((select auth.uid())=author_id and status='deleted' and deleted_at is not null);
create or replace function public.prevent_admin_audit_log_mutation()
returns trigger language plpgsql set search_path='' as $$
begin raise exception 'admin_audit_logs is append-only'; end;
$$;
drop trigger if exists admin_audit_logs_prevent_mutation on public.admin_audit_logs;
create trigger admin_audit_logs_prevent_mutation before update or delete on public.admin_audit_logs
  for each row execute function public.prevent_admin_audit_log_mutation();
revoke all on function public.prevent_admin_audit_log_mutation() from public,anon,authenticated,service_role;
revoke all on public.admin_audit_logs from public,anon,authenticated,service_role;
grant insert on public.admin_audit_logs to service_role;
