-- Phase 5: public events, admin management and transactionally enforced RSVPs.
create table public.events (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(btrim(title)) between 3 and 160),
  description text not null check (char_length(btrim(description)) between 1 and 5000),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  timezone text not null check (char_length(btrim(timezone)) between 1 and 64),
  location text not null check (char_length(btrim(location)) between 1 and 240),
  division text not null check (division in ('ZOID TRACK', 'ZOID SPORTS', 'ZOID COURT')),
  registration_required boolean not null default true,
  capacity integer check (capacity is null or capacity >= 0),
  registration_closes_at timestamptz,
  image_path text,
  status text not null default 'draft' check (status in ('draft', 'published', 'cancelled')),
  created_by uuid not null references public.profiles(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint events_valid_schedule check (ends_at > starts_at),
  constraint events_registration_deadline check (not registration_required or registration_closes_at is null or registration_closes_at <= starts_at)
);

create table public.event_rsvps (
  event_id uuid not null references public.events(id) on delete restrict,
  user_id uuid not null references public.profiles(id) on delete restrict,
  status text not null default 'confirmed' check (status in ('confirmed', 'cancelled')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (event_id, user_id)
);

create index events_public_feed_idx on public.events(starts_at, id) where status = 'published';
create index events_status_idx on public.events(status, starts_at, id);
create index event_rsvps_capacity_idx on public.event_rsvps(event_id, status);
create index event_rsvps_member_idx on public.event_rsvps(user_id, status);

alter table public.events enable row level security;
alter table public.event_rsvps enable row level security;

revoke all on public.events from anon, authenticated;
grant select (id, title, description, starts_at, ends_at, timezone, location, division, registration_required, capacity, registration_closes_at, image_path, status, created_at, updated_at) on public.events to anon, authenticated;
grant select on public.event_rsvps to authenticated;
grant select, insert, update on public.events, public.event_rsvps to service_role;
revoke insert, update, delete on public.events from anon, authenticated;
revoke insert, update, delete on public.event_rsvps from anon, authenticated;

create policy "public can read published events" on public.events
  for select to anon, authenticated using (status = 'published');
create policy "members can read their own event RSVPs" on public.event_rsvps
  for select to authenticated using ((select auth.uid()) = user_id);

-- Extend the existing append-only audit vocabulary without rewriting Phase 4 history.
alter table public.admin_audit_logs drop constraint if exists admin_audit_logs_action_check;
alter table public.admin_audit_logs add constraint admin_audit_logs_action_check
  check (action in ('content_removed', 'content_restored', 'report_reviewed', 'event_created', 'event_updated', 'event_cancelled'));
alter table public.admin_audit_logs drop constraint if exists admin_audit_logs_target_type_check;
alter table public.admin_audit_logs add constraint admin_audit_logs_target_type_check
  check (target_type in ('post', 'archive_story', 'report', 'event'));

create or replace function public.manage_event(
  p_admin_id uuid,
  p_action text,
  p_event_id uuid,
  p_payload jsonb
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  e public.events%rowtype;
  confirmed_count integer;
  audit_action text;
begin
  if not exists (select 1 from public.profiles where id = p_admin_id and role = 'admin') then
    raise insufficient_privilege;
  end if;

  if p_action = 'create' then
    insert into public.events (
      title, description, starts_at, ends_at, timezone, location, division,
      registration_required, capacity, registration_closes_at, image_path, status, created_by
    ) values (
      p_payload->>'title',
      p_payload->>'description',
      (p_payload->>'starts_at')::timestamptz,
      (p_payload->>'ends_at')::timestamptz,
      p_payload->>'timezone',
      p_payload->>'location',
      p_payload->>'division',
      coalesce((p_payload->>'registration_required')::boolean, true),
      (p_payload->>'capacity')::integer,
      (p_payload->>'registration_closes_at')::timestamptz,
      p_payload->>'image_path',
      coalesce(p_payload->>'status', 'draft'),
      p_admin_id
    ) returning * into e;
    audit_action := 'event_created';
  elsif p_action in ('update', 'cancel') then
    select * into e from public.events where id = p_event_id for update;
    if not found then raise no_data_found; end if;

    if p_action = 'cancel' then
      update public.events set status = 'cancelled', updated_at = now()
        where id = p_event_id returning * into e;
      audit_action := 'event_cancelled';
    else
      update public.events set
        title = case when p_payload ? 'title' then p_payload->>'title' else title end,
        description = case when p_payload ? 'description' then p_payload->>'description' else description end,
        starts_at = case when p_payload ? 'starts_at' then (p_payload->>'starts_at')::timestamptz else starts_at end,
        ends_at = case when p_payload ? 'ends_at' then (p_payload->>'ends_at')::timestamptz else ends_at end,
        timezone = case when p_payload ? 'timezone' then p_payload->>'timezone' else timezone end,
        location = case when p_payload ? 'location' then p_payload->>'location' else location end,
        division = case when p_payload ? 'division' then p_payload->>'division' else division end,
        registration_required = case when p_payload ? 'registration_required' then (p_payload->>'registration_required')::boolean else registration_required end,
        capacity = case when p_payload ? 'capacity' then (p_payload->>'capacity')::integer else capacity end,
        registration_closes_at = case when p_payload ? 'registration_closes_at' then (p_payload->>'registration_closes_at')::timestamptz else registration_closes_at end,
        image_path = case when p_payload ? 'image_path' then p_payload->>'image_path' else image_path end,
        status = case when p_payload ? 'status' then p_payload->>'status' else status end,
        updated_at = now()
      where id = p_event_id returning * into e;

      select count(*) into confirmed_count from public.event_rsvps
        where event_id = p_event_id and status = 'confirmed';
      if e.registration_required and e.capacity is not null and confirmed_count > e.capacity then
        raise exception using errcode = '23514', message = 'CAPACITY_BELOW_CONFIRMED_RSVPS';
      end if;
      audit_action := case when e.status = 'cancelled' then 'event_cancelled' else 'event_updated' end;
    end if;
  else
    raise invalid_parameter_value;
  end if;

  insert into public.admin_audit_logs(admin_id, action, target_type, target_id, reason, metadata)
  values (
    p_admin_id, audit_action, 'event', e.id,
    case when audit_action = 'event_cancelled' then 'Event cancelled by administrator' else 'Event ' || p_action || ' by administrator' end,
    jsonb_build_object('registrationRequired', e.registration_required, 'status', e.status, 'capacity', e.capacity)
  );
  return to_jsonb(e);
end;
$$;

create or replace function public.manage_event_rsvp(
  p_user_id uuid,
  p_event_id uuid,
  p_action text
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  e public.events%rowtype;
  existing public.event_rsvps%rowtype;
  confirmed_count integer;
begin
  if not exists (select 1 from public.profiles where id = p_user_id and role in ('member', 'admin')) then
    raise insufficient_privilege;
  end if;
  select * into e from public.events where id = p_event_id for update;
  if not found then raise no_data_found; end if;

  if not e.registration_required then
    raise exception using errcode = 'P0001', message = 'REGISTRATION_NOT_REQUIRED';
  end if;

  if p_action = 'register' then
    if e.status <> 'published' then
      raise exception using errcode = 'P0001', message = 'EVENT_NOT_AVAILABLE';
    end if;
    select * into existing from public.event_rsvps
      where event_id = p_event_id and user_id = p_user_id for update;
    if found and existing.status = 'confirmed' then
      return jsonb_build_object('eventId', p_event_id, 'status', 'confirmed', 'alreadyRegistered', true);
    end if;
    if now() >= coalesce(e.registration_closes_at, e.starts_at) then
      raise exception using errcode = 'P0001', message = 'REGISTRATION_CLOSED';
    end if;
    select count(*) into confirmed_count from public.event_rsvps
      where event_id = p_event_id and status = 'confirmed';
    if e.capacity is not null and confirmed_count >= e.capacity then
      raise exception using errcode = 'P0001', message = 'EVENT_FULL';
    end if;
    insert into public.event_rsvps(event_id, user_id, status)
      values (p_event_id, p_user_id, 'confirmed')
      on conflict (event_id, user_id) do update
        set status = 'confirmed', updated_at = now();
    return jsonb_build_object('eventId', p_event_id, 'status', 'confirmed', 'alreadyRegistered', false);
  elsif p_action = 'cancel' then
    update public.event_rsvps set status = 'cancelled', updated_at = now()
      where event_id = p_event_id and user_id = p_user_id and status = 'confirmed';
    return jsonb_build_object('eventId', p_event_id, 'status', 'cancelled', 'changed', found);
  else
    raise invalid_parameter_value;
  end if;
end;
$$;

create or replace function public.get_event_availability(p_event_ids uuid[])
returns table(event_id uuid, confirmed_count bigint)
language sql
security definer
set search_path = ''
as $$
  select e.id,
    case when e.registration_required then
      (select count(*) from public.event_rsvps r where r.event_id = e.id and r.status = 'confirmed')
    else 0 end as confirmed_count
  from public.events e
  where e.id = any(p_event_ids) and e.status = 'published';
$$;

revoke all on function public.manage_event(uuid, text, uuid, jsonb) from public, anon, authenticated;
revoke all on function public.manage_event_rsvp(uuid, uuid, text) from public, anon, authenticated;
revoke all on function public.get_event_availability(uuid[]) from public;
grant execute on function public.manage_event(uuid, text, uuid, jsonb) to service_role;
grant execute on function public.manage_event_rsvp(uuid, uuid, text) to service_role;
grant execute on function public.get_event_availability(uuid[]) to anon, authenticated;
