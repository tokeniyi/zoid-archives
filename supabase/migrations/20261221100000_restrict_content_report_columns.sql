-- Restrict browser access to the report identifier returned by a member's own
-- report submission. Supabase's default table grants can otherwise leave broader
-- privileges in place even when only a column-level SELECT grant is intended.
revoke all on table public.content_reports from public, anon, authenticated;

-- Members may create reports and read back only the generated identifier.
grant insert (reporter_id, target_type, target_id, reason, details)
  on table public.content_reports to authenticated;
grant select (id)
  on table public.content_reports to authenticated;
