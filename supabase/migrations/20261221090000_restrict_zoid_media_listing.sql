-- Issue #23: preserve public known-path downloads and authenticated listing, deny anonymous listing.
-- Public buckets bypass storage.objects RLS for known-path downloads. Listing still
-- requires SELECT access, so replace the broad anon/authenticated policy with an
-- authenticated-only policy. No anonymous SELECT policy is granted.
drop policy if exists "public can read zoid media" on storage.objects;

create policy "authenticated can list zoid media" on storage.objects
  for select to authenticated
  using (bucket_id = 'zoid-media');
