# Proposed Supabase database design

Initial relational proposal derived from the audited frontend. This is documentation only; no migration has been applied. Use UUID primary keys and UTC `timestamptz`. Supabase Auth is the identity provider.

## Tables

| Table | Key columns | Relationships and constraints |
|---|---|---|
| `profiles` | `id`, `username`, `display_name`, `avatar_url`, `bio`, `phone`, `location`, `specialty`, `is_verified`, `role`, timestamps | `id` PK/FK to `auth.users(id)`; unique normalized username. Role/verification are server-controlled. |
| `posts` | `id`, `author_id`, `content`, `category`, `image_path`, `hashtags text[]`, timestamps | Author FK to profiles; owner controls mutations. |
| `post_comments` | `id`, `post_id`, `author_id`, `content`, timestamps | FKs to posts/profiles; cascade with post. |
| `post_likes` | `post_id`, `user_id`, `created_at` | Composite PK `(post_id,user_id)`. |
| `post_reposts` | `post_id`, `user_id`, `created_at` | Composite PK `(post_id,user_id)`. |
| `post_bookmarks` | `post_id`, `user_id`, `created_at` | Composite PK `(post_id,user_id)`. |
| `follows` | `follower_id`, `following_id`, `created_at` | Composite PK; both FKs to profiles; check no self-follow. |
| `archive_stories` | `id`, `author_id`, `title`, `location`, `story_year`, `category`, `kit`, `pull_quote`, `content`, `cover_image_path`, `status`, `featured`, timestamps | Author FK; category constrained to ZOID SPORTS/TRACK/COURT; proposed status draft/pending/published/rejected. |
| `archive_comments` | `id`, `story_id`, `author_id`, `content`, timestamps | FKs to stories/profiles. Guest comments need product decision. |
| `archive_likes` | `story_id`, `user_id`, `created_at` | Composite PK. |
| `archive_bookmarks` | `story_id`, `user_id`, `created_at` | Composite PK. |
| `archive_reads` | `story_id`, `user_id`, `first_read_at`, `last_read_at` | Composite PK; upsert last-read time. |
| `events` | `id`, `title`, `description`, `starts_at`, `ends_at`, `timezone`, `location`, `division`, `capacity`, `image_path`, `status`, `created_by`, timestamps | Creator FK; non-negative capacity; draft/published/cancelled status. |
| `event_rsvps` | `event_id`, `user_id`, `status`, timestamps | Composite PK; confirmed/cancelled. Capacity must be enforced transactionally. |
| `contact_messages` | `id`, `name`, `email`, `topic`, `message`, `status`, `created_at` | Public insert only; staff-only reads/updates. |

## Relationships

- `auth.users 1—1 profiles`.
- Profiles have many posts, comments, archive stories, archive comments and created events.
- Posts have comments and many-to-many user relations via likes, reposts and bookmarks.
- Profiles follow profiles through directed `follows`.
- Archive stories have comments and many-to-many likes/bookmarks/read records.
- Events have many RSVPs, one per user/event.

## Indexes

- `posts(created_at desc, id desc)`, `posts(author_id, created_at desc)`.
- `post_comments(post_id, created_at)`.
- `archive_stories(status, created_at desc)`, `archive_stories(category, story_year desc)`.
- `archive_comments(story_id, created_at)`.
- `events(status, starts_at)`.
- `event_rsvps(event_id, status)`, `event_rsvps(user_id, status)`.
- `follows(following_id)` in addition to composite PK.
- `contact_messages(status, created_at desc)`.

Start with PostgreSQL full-text search and GIN indexes only if the agreed search requirements need them. No external search service is proposed.

## RLS baseline

Enable RLS on every application table.

- Profiles: public read of approved public fields; authenticated users update only their editable fields. Role and verification cannot be changed by the profile owner.
- Posts: public read (or authenticated-only if confirmed); authenticated insert as self; owner update/delete.
- Comments: visibility follows parent; authenticated insert as self; owner delete, moderator override only after role policy exists.
- Likes/reposts/bookmarks: users select/mutate only their own rows.
- Follows: public relationship read; insert/delete only where follower is `auth.uid()`.
- Archive stories: public read of published stories only; author edits own draft/pending; moderation transitions restricted to moderator/admin.
- Archive interactions: user-scoped writes; parent story visibility applies.
- Events: public read of published events; RSVP writes only for current user; event management restricted to approved managers.
- Contact messages: public insert with strict validation; no public select; staff-only read/update.

Use DB constraints for uniqueness and referential integrity. RSVP capacity changes must run in a transaction or RPC to prevent overbooking. RLS does not replace NestJS DTO validation.

## Seed and migration strategy

The frontend contains `INITIAL_POSTS`, `INITIAL_STORIES` and `COMMUNITY_EVENTS`. Decide whether these are editorial seed data to import into Supabase or remain static during initial launch. If imported, use explicit idempotent SQL seed scripts with stable source identifiers. Do not seed demo users as real Auth identities.

localStorage data is browser-specific and cannot be migrated centrally from this backend repository. If it contains real user content, design an authenticated client export/import flow with ownership verification and deduplication.

## Excluded

No products, carts, orders, inventory, delivery, checkout, sales metrics or storefront administration. No Prisma or other ORM.
