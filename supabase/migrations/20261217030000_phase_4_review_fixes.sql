-- Phase 4 review fixes: data-driven shared categories, required Archive imagery,
-- and database-enforced append-only moderation audit history.

create table public.sport_categories (
  slug text primary key check (slug <> 'general' and slug ~ '^[a-z0-9]+(-[a-z0-9]+)*
  name text not null check (char_length(btrim(name)) between 1 and 80),
  community_enabled boolean not null default true,
  archives_enabled boolean not null default true,
  is_active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

insert into public.sport_categories (slug, name, sort_order)
values
  ('football', 'Football', 10),
  ('basketball', 'Basketball', 20),
  ('baseball', 'Baseball', 30),
  ('track', 'Track', 40);

alter table public.sport_categories enable row level security;
grant select on public.sport_categories to anon, authenticated;
grant all on public.sport_categories to service_role;
create policy "public can read active sport categories"
  on public.sport_categories for select to anon, authenticated
  using (is_active = true);

-- A category must be active and enabled for its own domain before members can
-- create or reclassify content in that domain.
drop policy "members can create their own Community posts" on public.posts;
create policy "members can create their own Community posts" on public.posts
  for insert to authenticated with check (
    (select auth.uid()) = author_id and status = 'published' and deleted_at is null
    and (image_path is null or image_path like ('posts/' || (select auth.uid())::text || '/%'))
    and exists (select 1 from public.sport_categories c
      where c.slug = category and c.is_active and c.community_enabled)
  );

drop policy "authors can update their own Community posts" on public.posts;
create policy "authors can update their own Community posts" on public.posts
  for update to authenticated using ((select auth.uid()) = author_id and status = 'published' and deleted_at is null)
  with check (
    (select auth.uid()) = author_id and status = 'published' and deleted_at is null
    and (image_path is null or image_path like ('posts/' || (select auth.uid())::text || '/%'))
    and exists (select 1 from public.sport_categories c
      where c.slug = category and c.is_active and c.community_enabled)
  );

drop policy "members submit own published Archive stories" on public.archive_stories;
create policy "members submit own published Archive stories" on public.archive_stories
  for insert to authenticated with check (
    (select auth.uid()) = author_id and status = 'published' and deleted_at is null
    and cover_image_path like ('archives/' || (select auth.uid())::text || '/%')
    and exists (select 1 from public.sport_categories c
      where c.slug = category and c.is_active and c.archives_enabled)
  );

drop policy "authors update own published Archive stories" on public.archive_stories;
create policy "authors update own published Archive stories" on public.archive_stories
  for update to authenticated using ((select auth.uid()) = author_id and status = 'published' and deleted_at is null)
  with check (
    (select auth.uid()) = author_id and status = 'published' and deleted_at is null
    and cover_image_path like ('archives/' || (select auth.uid())::text || '/%')
    and exists (select 1 from public.sport_categories c
      where c.slug = category and c.is_active and c.archives_enabled)
  );

alter table public.posts drop constraint if exists posts_category_check;
alter table public.posts
  add constraint posts_category_fkey
  foreign key (category) references public.sport_categories(slug)
  on update cascade on delete restrict;

alter table public.archive_stories drop constraint if exists archive_stories_category_check;
alter table public.archive_stories
  add constraint archive_stories_category_fkey
  foreign key (category) references public.sport_categories(slug)
  on update cascade on delete restrict;

-- New Archive stories must always have an image. Abort rather than invent or discard
-- images if a developer has already inserted incomplete local stories.
do $$
begin
  if exists (select 1 from public.archive_stories where cover_image_path is null) then
    raise exception 'Cannot enforce Archive cover images: existing stories have no cover_image_path. Add valid member-owned image paths, then rerun this migration.';
  end if;
end;
$$;

alter table public.archive_stories
  alter column cover_image_path set not null;

-- A table grant alone is insufficient for an append-only audit guarantee because
-- service_role bypasses RLS. Enforce immutability in PostgreSQL itself.
create or replace function public.prevent_admin_audit_log_mutation()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'admin_audit_logs is append-only';
end;
$$;

create trigger admin_audit_logs_prevent_mutation
before update or delete on public.admin_audit_logs
for each row execute function public.prevent_admin_audit_log_mutation();

revoke all on function public.prevent_admin_audit_log_mutation() from public, anon, authenticated;
revoke all on public.admin_audit_logs from service_role, anon, authenticated;
grant insert on public.admin_audit_logs to service_role;
),
  name text not null check (char_length(btrim(name)) between 1 and 80),
  community_enabled boolean not null default true,
  archives_enabled boolean not null default true,
  is_active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

insert into public.sport_categories (slug, name, sort_order)
values
  ('football', 'Football', 10),
  ('basketball', 'Basketball', 20),
  ('baseball', 'Baseball', 30),
  ('track', 'Track', 40);

alter table public.sport_categories enable row level security;
grant select on public.sport_categories to anon, authenticated;
grant all on public.sport_categories to service_role;
create policy "public can read active sport categories"
  on public.sport_categories for select to anon, authenticated
  using (is_active = true);

-- A category must be active and enabled for its own domain before members can
-- create or reclassify content in that domain.
drop policy "members can create their own Community posts" on public.posts;
create policy "members can create their own Community posts" on public.posts
  for insert to authenticated with check (
    (select auth.uid()) = author_id and status = 'published' and deleted_at is null
    and (image_path is null or image_path like ('posts/' || (select auth.uid())::text || '/%'))
    and exists (select 1 from public.sport_categories c
      where c.slug = category and c.is_active and c.community_enabled)
  );

drop policy "authors can update their own Community posts" on public.posts;
create policy "authors can update their own Community posts" on public.posts
  for update to authenticated using ((select auth.uid()) = author_id and status = 'published' and deleted_at is null)
  with check (
    (select auth.uid()) = author_id and status = 'published' and deleted_at is null
    and (image_path is null or image_path like ('posts/' || (select auth.uid())::text || '/%'))
    and exists (select 1 from public.sport_categories c
      where c.slug = category and c.is_active and c.community_enabled)
  );

drop policy "members submit own published Archive stories" on public.archive_stories;
create policy "members submit own published Archive stories" on public.archive_stories
  for insert to authenticated with check (
    (select auth.uid()) = author_id and status = 'published' and deleted_at is null
    and cover_image_path like ('archives/' || (select auth.uid())::text || '/%')
    and exists (select 1 from public.sport_categories c
      where c.slug = category and c.is_active and c.archives_enabled)
  );

drop policy "authors update own published Archive stories" on public.archive_stories;
create policy "authors update own published Archive stories" on public.archive_stories
  for update to authenticated using ((select auth.uid()) = author_id and status = 'published' and deleted_at is null)
  with check (
    (select auth.uid()) = author_id and status = 'published' and deleted_at is null
    and cover_image_path like ('archives/' || (select auth.uid())::text || '/%')
    and exists (select 1 from public.sport_categories c
      where c.slug = category and c.is_active and c.archives_enabled)
  );

alter table public.posts drop constraint if exists posts_category_check;
alter table public.posts
  add constraint posts_category_fkey
  foreign key (category) references public.sport_categories(slug)
  on update cascade on delete restrict;

alter table public.archive_stories drop constraint if exists archive_stories_category_check;
alter table public.archive_stories
  add constraint archive_stories_category_fkey
  foreign key (category) references public.sport_categories(slug)
  on update cascade on delete restrict;

-- New Archive stories must always have an image. Abort rather than invent or discard
-- images if a developer has already inserted incomplete local stories.
do $$
begin
  if exists (select 1 from public.archive_stories where cover_image_path is null) then
    raise exception 'Cannot enforce Archive cover images: existing stories have no cover_image_path. Add valid member-owned image paths, then rerun this migration.';
  end if;
end;
$$;

alter table public.archive_stories
  alter column cover_image_path set not null;

-- A table grant alone is insufficient for an append-only audit guarantee because
-- service_role bypasses RLS. Enforce immutability in PostgreSQL itself.
create or replace function public.prevent_admin_audit_log_mutation()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'admin_audit_logs is append-only';
end;
$$;

create trigger admin_audit_logs_prevent_mutation
before update or delete on public.admin_audit_logs
for each row execute function public.prevent_admin_audit_log_mutation();

revoke all on function public.prevent_admin_audit_log_mutation() from public, anon, authenticated;
revoke all on public.admin_audit_logs from service_role, anon, authenticated;
grant insert on public.admin_audit_logs to service_role;

-- Owner deletion is a narrow caller-scoped update, not a service-role write.
grant update(status, deleted_at) on public.archive_stories to authenticated;
create policy "authors can soft delete own Archive stories"
  on public.archive_stories for update to authenticated
  using ((select auth.uid()) = author_id and status = 'published' and deleted_at is null)
  with check ((select auth.uid()) = author_id and status = 'deleted' and deleted_at is not null);
