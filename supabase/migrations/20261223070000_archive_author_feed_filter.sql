-- Gap 3: index the public Archive feed when filtered by author.
-- The existing query already restricts results to published, non-deleted stories.
-- This partial index matches that predicate and the stable created_at/id ordering.

create index archive_stories_author_feed_idx
  on public.archive_stories (author_id, created_at desc, id desc)
  where status = 'published' and deleted_at is null;
