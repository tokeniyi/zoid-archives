-- Item 2 (User profiles): persisted profile cover.
-- `cover_url` holds either one of the frontend gradient presets or a
-- canonical zoid-media public URL under covers/<user-id>/... (the API
-- verifies uploaded covers before saving, mirroring avatars).
-- NULL means "no custom cover" and the frontend falls back to its default.

alter table public.profiles
  add column if not exists cover_url text;

grant select (cover_url) on public.profiles to anon;
grant select (cover_url) on public.profiles to authenticated;
grant update (cover_url) on public.profiles to authenticated;
