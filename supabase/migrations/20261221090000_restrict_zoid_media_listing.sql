-- Issue #23: public object URLs remain readable, but clients cannot enumerate zoid-media.
-- Public buckets bypass storage.objects RLS for known-path downloads. Listing still
-- requires SELECT access, so this broad bucket-wide policy must not exist.
drop policy if exists "public can read zoid media" on storage.objects;
