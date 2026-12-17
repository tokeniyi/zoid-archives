-- Phase 3: Community posts, comments, interactions and follows.
create table public.posts (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null references public.profiles(id) on delete restrict,
  content text not null check (char_length(trim(content)) between 1 and 5000),
  category text not null check (category in ('football', 'basketball', 'baseball', 'track')),
  hashtags text[] not null default '{}',
  image_path text,
  status text not null default 'published' check (status in ('published', 'deleted')),
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint posts_deleted_state_consistent check ((status = 'deleted') = (deleted_at is not null))
);

create table public.post_comments (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.posts(id) on delete restrict,
  author_id uuid not null references public.profiles(id) on delete restrict,
  content text not null check (char_length(trim(content)) between 1 and 2000),
  status text not null default 'published' check (status in ('published', 'deleted')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.post_likes (
  post_id uuid not null references public.posts(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (post_id, user_id)
);

create table public.post_reposts (
  post_id uuid not null references public.posts(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (post_id, user_id)
);

create table public.post_bookmarks (
  post_id uuid not null references public.posts(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (post_id, user_id)
);

create table public.follows (
  follower_id uuid not null references public.profiles(id) on delete cascade,
  following_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (follower_id, following_id),
  constraint follows_no_self_follow check (follower_id <> following_id)
);

create index posts_feed_idx on public.posts (created_at desc, id desc)
  where status = 'published' and deleted_at is null;
create index posts_category_feed_idx on public.posts (category, created_at desc, id desc)
  where status = 'published' and deleted_at is null;
create index posts_author_feed_idx on public.posts (author_id, created_at desc, id desc);
create index post_comments_post_feed_idx on public.post_comments (post_id, created_at, id)
  where status = 'published';
create index post_likes_user_idx on public.post_likes (user_id, created_at desc);
create index post_reposts_user_idx on public.post_reposts (user_id, created_at desc);
create index post_bookmarks_user_idx on public.post_bookmarks (user_id, created_at desc);
create index follows_following_idx on public.follows (following_id, created_at desc);
create index follows_follower_idx on public.follows (follower_id, created_at desc);

alter table public.posts enable row level security;
alter table public.post_comments enable row level security;
alter table public.post_likes enable row level security;
alter table public.post_reposts enable row level security;
alter table public.post_bookmarks enable row level security;
alter table public.follows enable row level security;

grant select on public.posts to anon, authenticated;
grant insert (author_id, content, category, hashtags, image_path) on public.posts to authenticated;
grant update (content, category, hashtags, image_path, updated_at) on public.posts to authenticated;
grant select on public.post_comments to anon, authenticated;
grant insert (post_id, author_id, content) on public.post_comments to authenticated;
grant select, insert, delete on public.post_likes, public.post_reposts, public.post_bookmarks to authenticated;
grant select on public.follows to anon, authenticated;
grant insert, delete on public.follows to authenticated;

create policy "public can read published Community posts" on public.posts
  for select to anon, authenticated using (status = 'published' and deleted_at is null);
create policy "members can create their own Community posts" on public.posts
  for insert to authenticated with check ((select auth.uid()) = author_id and status = 'published' and deleted_at is null
    and (image_path is null or image_path like ('posts/' || (select auth.uid())::text || '/%')));
create policy "authors can update their own Community posts" on public.posts
  for update to authenticated using ((select auth.uid()) = author_id and status = 'published' and deleted_at is null)
  with check ((select auth.uid()) = author_id and status = 'published' and deleted_at is null
    and (image_path is null or image_path like ('posts/' || (select auth.uid())::text || '/%')));

create policy "public can read comments on published Community posts" on public.post_comments
  for select to anon, authenticated using (
    status = 'published' and exists (
      select 1 from public.posts p where p.id = post_id and p.status = 'published' and p.deleted_at is null
    )
  );
create policy "members can comment on published Community posts" on public.post_comments
  for insert to authenticated with check (
    (select auth.uid()) = author_id and status = 'published' and exists (
      select 1 from public.posts p where p.id = post_id and p.status = 'published' and p.deleted_at is null
    )
  );

create policy "public can read Community likes" on public.post_likes
  for select to anon, authenticated using (exists (
    select 1 from public.posts p where p.id = post_id and p.status = 'published' and p.deleted_at is null
  ));
create policy "members can like as themselves" on public.post_likes
  for insert to authenticated with check ((select auth.uid()) = user_id and exists (
    select 1 from public.posts p where p.id = post_id and p.status = 'published' and p.deleted_at is null
  ));
create policy "members can remove their own likes" on public.post_likes
  for delete to authenticated using ((select auth.uid()) = user_id);

create policy "public can read Community reposts" on public.post_reposts
  for select to anon, authenticated using (exists (
    select 1 from public.posts p where p.id = post_id and p.status = 'published' and p.deleted_at is null
  ));
create policy "members can repost as themselves" on public.post_reposts
  for insert to authenticated with check ((select auth.uid()) = user_id and exists (
    select 1 from public.posts p where p.id = post_id and p.status = 'published' and p.deleted_at is null
  ));
create policy "members can remove their own reposts" on public.post_reposts
  for delete to authenticated using ((select auth.uid()) = user_id);

create policy "members can read their own post bookmarks" on public.post_bookmarks
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "members can bookmark as themselves" on public.post_bookmarks
  for insert to authenticated with check ((select auth.uid()) = user_id and exists (
    select 1 from public.posts p where p.id = post_id and p.status = 'published' and p.deleted_at is null
  ));
create policy "members can remove their own post bookmarks" on public.post_bookmarks
  for delete to authenticated using ((select auth.uid()) = user_id);

create policy "public can read follow relationships" on public.follows
  for select to anon, authenticated using (true);
create policy "members can follow as themselves" on public.follows
  for insert to authenticated with check ((select auth.uid()) = follower_id and follower_id <> following_id);
create policy "members can unfollow as themselves" on public.follows
  for delete to authenticated using ((select auth.uid()) = follower_id);

create or replace function public.set_community_updated_at()
returns trigger language plpgsql set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger posts_set_updated_at before update on public.posts
  for each row execute function public.set_community_updated_at();
create trigger post_comments_set_updated_at before update on public.post_comments
  for each row execute function public.set_community_updated_at();

revoke all on function public.set_community_updated_at() from public, anon, authenticated;
