-- Phase 2: application profiles, trusted member provisioning and row-level security.
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  username text not null,
  display_name text not null,
  avatar_url text,
  bio text,
  phone text,
  location text,
  specialty text,
  is_verified boolean not null default false,
  role text not null default 'member' check (role in ('member', 'admin')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint profiles_username_format check (username ~ '^[a-z0-9_]{3,30}$')
);
create unique index if not exists profiles_username_lower_unique on public.profiles (lower(username));
-- The product has exactly one trusted-provisioned administrator account.
create unique index if not exists profiles_single_admin_unique on public.profiles (role) where role = 'admin';
create index if not exists profiles_created_at_id_idx on public.profiles (created_at desc, id desc);
alter table public.profiles enable row level security;

revoke all on public.profiles from anon, authenticated;
grant select (id, username, display_name, avatar_url, bio, location, specialty, is_verified, created_at)
  on public.profiles to anon;
grant select (id, username, display_name, avatar_url, bio, location, specialty, is_verified, created_at, updated_at, phone, role)
  on public.profiles to authenticated;
grant update (username, display_name, avatar_url, bio, phone, location, specialty, updated_at)
  on public.profiles to authenticated;

create policy "public can read public profile fields" on public.profiles
  for select to anon using (true);
create policy "members can read their own full profile" on public.profiles
  for select to authenticated using ((select auth.uid()) = id);
create policy "members can update their own editable profile fields" on public.profiles
  for update to authenticated using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

create or replace function public.set_profile_updated_at()
returns trigger language plpgsql set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;
create trigger profiles_set_updated_at before update on public.profiles
  for each row execute function public.set_profile_updated_at();

create or replace function public.handle_new_auth_user()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  requested_username text;
  safe_username text;
  requested_display_name text;
begin
  requested_username := coalesce(
    nullif(trim(new.raw_user_meta_data ->> 'username'), ''),
    split_part(coalesce(new.email, 'member'), '@', 1)
  );
  safe_username := lower(regexp_replace(requested_username, '[^a-zA-Z0-9_]', '', 'g'));
  safe_username := left(safe_username, 21);
  if length(safe_username) < 3 then safe_username := 'member'; end if;

  requested_display_name := coalesce(
    nullif(trim(new.raw_user_meta_data ->> 'display_name'), ''),
    nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''),
    requested_username,
    'Member'
  );

  insert into public.profiles (id, username, display_name, role, is_verified)
  values (new.id, safe_username || '_' || left(replace(new.id::text, '-', ''), 8),
    left(requested_display_name, 80), 'member', false);
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute procedure public.handle_new_auth_user();

-- Backfill accounts that existed before this migration; the generated suffix keeps
-- usernames unique without exposing email addresses.
insert into public.profiles (id, username, display_name, role, is_verified)
select
  u.id,
  (case when length(generated.base_username) < 3 then 'member' else generated.base_username end)
    || '_' || left(replace(u.id::text, '-', ''), 8),
  left(coalesce(
    nullif(trim(u.raw_user_meta_data ->> 'display_name'), ''),
    nullif(trim(u.raw_user_meta_data ->> 'full_name'), ''),
    split_part(coalesce(u.email, 'Member'), '@', 1),
    'Member'
  ), 80),
  'member',
  false
from auth.users u
cross join lateral (
  select left(lower(regexp_replace(
    coalesce(nullif(trim(u.raw_user_meta_data ->> 'username'), ''),
      split_part(coalesce(u.email, 'member'), '@', 1)),
    '[^a-zA-Z0-9_]', '', 'g')), 21) as base_username
) generated
on conflict (id) do nothing;

revoke all on function public.handle_new_auth_user() from public, anon, authenticated;
revoke all on function public.set_profile_updated_at() from public, anon, authenticated;
