-- Allow members to receive the database-generated ID from their own report insert.
-- Column-level SELECT and row-level filtering prevent access to report details or other reports.
grant select(id) on public.content_reports to authenticated;
create policy "members read own report identifiers"
 on public.content_reports for select to authenticated
 using ((select auth.uid()) = reporter_id);
