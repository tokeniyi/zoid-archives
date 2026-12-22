do $$
begin
  if not exists (
    select 1 from public.post_comments
    where id = '74000000-0000-4000-8000-000000000001'
      and post_id = '72000000-0000-4000-8000-000000000001'
      and content = 'Legacy Community comment must remain top-level.'
      and parent_comment_id is null
      and status = 'published'
  ) then
    raise exception 'Gap 2 migration did not preserve the legacy Community comment as a top-level row';
  end if;

  if not exists (
    select 1 from public.archive_comments
    where id = '75000000-0000-4000-8000-000000000001'
      and story_id = '73000000-0000-4000-8000-000000000001'
      and content = 'Legacy Archive comment must remain top-level.'
      and parent_comment_id is null
      and status = 'published'
  ) then
    raise exception 'Gap 2 migration did not preserve the legacy Archive comment as a top-level row';
  end if;

  if (select count(*) from public.post_comments
      where post_id = '72000000-0000-4000-8000-000000000001') <> 1 then
    raise exception 'Gap 2 migration changed the legacy Community comment row count';
  end if;

  if (select count(*) from public.archive_comments
      where story_id = '73000000-0000-4000-8000-000000000001') <> 1 then
    raise exception 'Gap 2 migration changed the legacy Archive comment row count';
  end if;
end;
$$;
