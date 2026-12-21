-- Phase 6: public contact intake, admin-only enquiry management and private write paths.
create table public.contact_messages (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 2 and 100),
  email text not null check (char_length(email) between 3 and 254),
  topic text not null check (char_length(btrim(topic)) between 2 and 120),
  message text not null check (char_length(btrim(message)) between 10 and 5000),
  status text not null default 'open' check (status in ('open', 'in_progress', 'resolved')),
  created_at timestamptz not null default now()
);

-- Only a one-way SHA-256 digest of the connection peer address is retained.
create table public.contact_rate_limits (
  ip_hash text primary key check (ip_hash ~ '^[0-9a-f]{64}$'),
  window_started_at timestamptz not null,
  request_count integer not null check (request_count > 0)
);

create index contact_messages_status_created_idx on public.contact_messages(status, created_at desc);
alter table public.contact_messages enable row level security;
alter table public.contact_rate_limits enable row level security;

revoke all on public.contact_messages from public, anon, authenticated;
grant select on public.contact_messages to authenticated;
grant update(status) on public.contact_messages to authenticated;
grant select, update(status) on public.contact_messages to service_role;
create policy "admins can read contact messages" on public.contact_messages
  for select to authenticated
  using (exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role = 'admin'));
create policy "admins can update contact message status" on public.contact_messages
  for update to authenticated
  using (exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role = 'admin'))
  with check (exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role = 'admin'));

revoke all on public.contact_rate_limits from public, anon, authenticated, service_role;

create or replace function public.submit_contact_message(
  p_ip_hash text,
  p_name text,
  p_email text,
  p_topic text,
  p_message text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_count integer;
  window_start timestamptz;
  submitted public.contact_messages%rowtype;
begin
  if p_ip_hash !~ '^[0-9a-f]{64}$' then
    raise exception using errcode = '22023', message = 'INVALID_RATE_LIMIT_KEY';
  end if;

  insert into public.contact_rate_limits(ip_hash, window_started_at, request_count)
  values (p_ip_hash, now(), 1)
  on conflict (ip_hash) do update set
    window_started_at = case
      when public.contact_rate_limits.window_started_at <= now() - interval '1 hour' then now()
      else public.contact_rate_limits.window_started_at
    end,
    request_count = case
      when public.contact_rate_limits.window_started_at <= now() - interval '1 hour' then 1
      else public.contact_rate_limits.request_count + 1
    end
  returning request_count, window_started_at into current_count, window_start;

  delete from public.contact_rate_limits
    where window_started_at < now() - interval '2 hours' and ip_hash <> p_ip_hash;

  if current_count > 5 then
    return jsonb_build_object('rateLimited', true);
  end if;

  insert into public.contact_messages(name, email, topic, message)
  values (btrim(p_name), lower(btrim(p_email)), btrim(p_topic), btrim(p_message))
  returning * into submitted;

  return jsonb_build_object('rateLimited', false, 'data', to_jsonb(submitted));
end;
$$;

create or replace function public.update_contact_message_status(
  p_admin_id uuid,
  p_message_id uuid,
  p_status text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  updated public.contact_messages%rowtype;
begin
  if not exists (
    select 1 from public.profiles
    where id = p_admin_id and role = 'admin'
  ) then
    raise insufficient_privilege;
  end if;
  if p_status not in ('open', 'in_progress', 'resolved') then
    raise exception using errcode = '22023', message = 'INVALID_CONTACT_STATUS';
  end if;
  update public.contact_messages
    set status = p_status
    where id = p_message_id
    returning * into updated;
  if not found then raise no_data_found; end if;
  return to_jsonb(updated);
end;
$$;

revoke all on function public.submit_contact_message(text, text, text, text, text) from public, anon, authenticated;
revoke all on function public.update_contact_message_status(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.submit_contact_message(text, text, text, text, text) to service_role;
grant execute on function public.update_contact_message_status(uuid, uuid, text) to service_role;

-- Supabase Storage owns and manages RLS on storage.objects. Do not alter its
-- table-level RLS setting here; this migration only configures the bucket and
-- its policies. Storage's existing RLS enforcement is covered by pgTAP tests.
insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types)
values ('zoid-media', 'zoid-media', true, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "public can read zoid media" on storage.objects;
create policy "public can read zoid media" on storage.objects
  for select to anon, authenticated
  using (bucket_id = 'zoid-media');

-- Explicitly remove any prior broad write policies for this bucket, if present.
drop policy if exists "authenticated users can upload zoid media" on storage.objects;
drop policy if exists "users can upload own zoid media" on storage.objects;
drop policy if exists "users can update own zoid media" on storage.objects;
drop policy if exists "users can delete own zoid media" on storage.objects;
