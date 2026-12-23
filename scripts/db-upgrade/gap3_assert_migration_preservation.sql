do $$
begin
  if not exists (
    select 1
    from public.archive_stories
    where id = '79000000-0000-4000-8000-000000000001'
      and author_id = '78000000-0000-4000-8000-000000000001'
      and title = 'Legacy Archive story before Gap 3'
      and content = 'This existing Archive story must remain unchanged after the Gap 3 migration.'
      and status = 'published'
      and deleted_at is null
  ) then
    raise exception 'Gap 3 migration did not preserve the existing Archive story';
  end if;

  if not exists (
    select 1
    from pg_indexes
    where schemaname = 'public'
      and tablename = 'archive_stories'
      and indexname = 'archive_stories_author_feed_idx'
  ) then
    raise exception 'Gap 3 author feed index was not created';
  end if;
end;
$$;
