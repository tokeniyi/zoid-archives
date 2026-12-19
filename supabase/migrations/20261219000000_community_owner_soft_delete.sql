-- Issue #21: allow only caller-scoped Community post soft deletion.
-- Forward-only: preserves existing posts and all report/audit history.

grant update (status, deleted_at, updated_at) on public.posts to authenticated;

drop policy if exists "authors can soft delete own Community posts" on public.posts;
create policy "authors can soft delete own Community posts"
  on public.posts
  for update
  to authenticated
  using (
    (select auth.uid()) = author_id
    and status = 'published'
    and deleted_at is null
  )
  with check (
    (select auth.uid()) = author_id
    and status = 'deleted'
    and deleted_at is not null
  );

-- Owners need to be able to read their own deleted row so the caller-scoped
-- UPDATE ... RETURNING response can be confirmed without making it public.
create policy "authors can read their own Community posts"
  on public.posts
  for select
  to authenticated
  using ((select auth.uid()) = author_id);
