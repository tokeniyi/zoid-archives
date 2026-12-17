-- Archive cover images are optional. This is a forward migration because the
-- earlier Phase 4 migration may already have been applied in local or Cloud projects.
alter table public.archive_stories
  alter column cover_image_path drop not null;

-- Keep image paths member-scoped when supplied, while allowing NULL. A supplied
-- path must identify an object below the caller's archive namespace, not the
-- namespace directory itself.
drop policy "members submit own published Archive stories" on public.archive_stories;
create policy "members submit own published Archive stories"
  on public.archive_stories for insert to authenticated with check (
    (select auth.uid()) = author_id
    and status = 'published'
    and deleted_at is null
    and (
      cover_image_path is null
      or (
        cover_image_path like ('archives/' || (select auth.uid())::text || '/%')
        and char_length(cover_image_path) > char_length('archives/' || (select auth.uid())::text || '/')
      )
    )
    and exists (
      select 1 from public.sport_categories c
      where c.slug = category and c.is_active and c.archives_enabled
    )
  );

drop policy "authors update own published Archive stories" on public.archive_stories;
create policy "authors update own published Archive stories"
  on public.archive_stories for update to authenticated
  using ((select auth.uid()) = author_id and status = 'published' and deleted_at is null)
  with check (
    (select auth.uid()) = author_id
    and status = 'published'
    and deleted_at is null
    and (
      cover_image_path is null
      or (
        cover_image_path like ('archives/' || (select auth.uid())::text || '/%')
        and char_length(cover_image_path) > char_length('archives/' || (select auth.uid())::text || '/')
      )
    )
    and exists (
      select 1 from public.sport_categories c
      where c.slug = category and c.is_active and c.archives_enabled
    )
  );
