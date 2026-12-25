-- Item 3 (Sports preferences): persisted favourite sports.
-- `favorite_sports` holds the canonical display names from the
-- frontend SPORTS list (e.g. 'Football', 'Table Tennis'). The API
-- validates every value against that list before saving; the empty
-- array means the member has not picked any sports yet.
-- Owner-only: no anon/public grants, so public profile reads never
-- expose another member's preferences.

alter table public.profiles
  add column if not exists favorite_sports text[] not null default '{}';

grant select (favorite_sports) on public.profiles to authenticated;
grant update (favorite_sports) on public.profiles to authenticated;
