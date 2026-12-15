# Proposed Supabase database design

This is the approved architectural direction for the ZOID Community + Archives backend. Documentation only; no migration has been applied. Use UUID primary keys and UTC `timestamptz`. Supabase Auth owns identity.

## Core design rules

1. **Two distinct publishing domains:** `posts` for everyday Community updates and `archive_stories` for long-form athlete stories. Do not create a generic shared `content` table.
2. Both domains share a category vocabulary but have separate records, feeds, comments, interaction tables and API routes.
3. Sport categories stored on records are `football`, `basketball`, `baseball` and `track`. `general` is a feed filter meaning “all categories in this section”; it is not stored on a content row.
4. Public reads do not require authentication. Protected mutations require an authenticated member/admin and explicit authorization.
5. Archive stories publish immediately on successful member submission. No moderation queue. Admin can remove reported/inappropriate content after publication.
6. Exactly one admin is provisioned through trusted operations. Visitor is an unauthenticated state, not a database role.

## Tables

### Identity and roles

| Table | Key columns | Relationships and constraints |
|---|---|---|
| `profiles` | `id`, `username`, `display_name`, `avatar_url`, `bio`, `phone`, `location`, `specialty`, `is_verified`, `role`, timestamps | `id` PK/FK to `auth.users(id)`; unique normalized username; `role` constrained to `member` or `admin`; role and verification are not user-editable. |

Visitors have no profile row. Every signed-in account is a member unless the one trusted admin identity is provisioned as admin. Signup must never accept a role field. Protect admin assignment with restricted SQL/service operations and document the admin user UUID in deployment secrets/configuration as appropriate.

### Community domain

| Table | Key columns | Relationships and constraints |
|---|---|---|
| `posts` | `id`, `author_id`, `content`, `category`, `image_path`, `hashtags text[]`, `status`, timestamps | Author FK to profiles; category check in `football/basketball/baseball/track`; status defaults to `published`; owner controls edits/deletes. |
| `post_comments` | `id`, `post_id`, `author_id`, `content`, `status`, timestamps | FKs to posts/profiles. |
| `post_likes` | `post_id`, `user_id`, `created_at` | Composite PK `(post_id,user_id)`. |
| `post_reposts` | `post_id`, `user_id`, `created_at` | Composite PK `(post_id,user_id)`. |
| `post_bookmarks` | `post_id`, `user_id`, `created_at` | Composite PK `(post_id,user_id)`. |
| `follows` | `follower_id`, `following_id`, `created_at` | Composite PK; both FKs to profiles; check no self-follow. |

### Archives domain

| Table | Key columns | Relationships and constraints |
|---|---|---|
| `archive_stories` | `id`, `author_id`, `title`, `location`, `story_year`, `category`, `kit`, `pull_quote`, `content`, `cover_image_path`, `status`, `featured`, timestamps | Author FK; category check in `football/basketball/baseball/track`; status defaults to `published`; immediate publication. |
| `archive_comments` | `id`, `story_id`, `author_id`, `content`, `status`, timestamps | FKs to archive_stories/profiles; authenticated author required. |
| `archive_likes` | `story_id`, `user_id`, `created_at` | Composite PK. |
| `archive_bookmarks` | `story_id`, `user_id`, `created_at` | Composite PK. |
| `archive_reads` | `story_id`, `user_id`, `first_read_at`, `last_read_at` | Composite PK; upsert last-read time. |

The Archive model is intentionally not a subtype of `posts`. Archive-specific metadata and long-form content remain independent.

### Reports and administration

| Table | Key columns | Relationships and constraints |
|---|---|---|
| `content_reports` | `id`, `reporter_id` nullable if guest reporting is approved, `target_type`, `target_id`, `reason`, `details`, `status`, `reviewed_by`, `reviewed_at`, `resolution_note`, timestamps | `target_type` constrained to `post` or `archive_story`; status `open/reviewed/dismissed/actioned`; reviewed_by references admin profile. Since target can be in two tables, validate target existence in service/trigger; index target tuple and status. |
| `admin_audit_logs` | `id`, `admin_id`, `action`, `target_type`, `target_id`, `reason`, `metadata jsonb`, `created_at` | Append-only audit record for admin removals and event-management actions. Restrict inserts to trusted server path; no public read. |

Admin removal should soft-hide the target (`status='removed'` or equivalent) and preserve report/audit history. Avoid hard deletion except for a separately approved privacy/legal process.

### Events, RSVPs and contact

| Table | Key columns | Relationships and constraints |
|---|---|---|
| `events` | `id`, `title`, `description`, `starts_at`, `ends_at`, `timezone`, `location`, `division`, `capacity`, `registration_closes_at`, `image_path`, `status`, `created_by`, timestamps | Creator FK; capacity non-negative; status `draft/published/cancelled`; admin-only writes. |
| `event_rsvps` | `event_id`, `user_id`, `status`, timestamps | Composite PK `(event_id,user_id)`; status `confirmed/cancelled`; member writes only for self. |
| `contact_messages` | `id`, `name`, `email`, `topic`, `message`, `status`, `created_at` | Public insert only; admin-only read/update. |

Capacity is the maximum number of confirmed RSVPs. A transaction/RPC must lock or atomically update the event/registration count, reject registrations if full, cancelled, unpublished or past the optional close time, and prevent concurrent overbooking. Cancelling a confirmed RSVP frees a place immediately. A waitlist is not included initially.

## Feed and category semantics

- `GET /posts?category=general` returns all visible Community posts, regardless of their stored sport category.
- `GET /posts?category=football` returns only Community posts in Football.
- `GET /archives?category=general` returns all visible Archive stories.
- `GET /archives?category=football` returns only Archive stories in Football.
- Same category values and filtering semantics apply to Basketball, Baseball and Track.
- Omitted category may default to `general`.
- Do not join Community and Archive rows into a single feed response.

Use check constraints or a shared PostgreSQL enum for the four sport values. The API may accept `general` as a query-only sentinel but must reject it for create/update content payloads.

## Indexes

- `posts(status, created_at desc, id desc)`, `posts(category, status, created_at desc)`, `posts(author_id, created_at desc)`.
- `post_comments(post_id, status, created_at)`.
- `archive_stories(status, created_at desc, id desc)`, `archive_stories(category, status, created_at desc)`, `archive_stories(author_id, created_at desc)`.
- `archive_comments(story_id, status, created_at)`.
- `events(status, starts_at)`.
- `event_rsvps(event_id, status)`, `event_rsvps(user_id, status)`.
- `content_reports(status, created_at desc)`, `content_reports(target_type, target_id)`.
- `follows(following_id)` in addition to composite PK.
- `contact_messages(status, created_at desc)`.

Add full-text/GIN indexes only when search requirements and query plans justify them.

## RLS and authorization baseline

Enable RLS on every application table. Public read and protected write are deliberately separate.

- `profiles`: public select only safe profile fields (consider a public view); users update only editable fields for `auth.uid()`; role and verification are immutable to the user.
- `posts`: public select of published/non-removed posts; insert requires authenticated profile and author_id = `auth.uid()`; update/delete by owner under policy; admin removal through trusted admin authorization.
- `post_comments`: public select where parent post is public; insert requires authenticated author = `auth.uid()`; owner/admin moderation for removal.
- Likes/reposts/bookmarks: authenticated user can read/write only their own interaction rows; parent visibility applies.
- `follows`: relationship reads may be public; insert/delete only when follower is `auth.uid()`.
- `archive_stories`: public select of published/non-removed stories; member insert requires author_id = `auth.uid()` and status forced to published; owner edits only permitted fields; admin can remove through guarded policy/service path.
- `archive_comments`: public select for public parent story; authenticated insert linked to `auth.uid()`.
- Archive interactions: authenticated user-scoped writes; parent visibility applies.
- `content_reports`: insert only under approved reporting policy; only admin can read/review/resolve. Guest reporting requires abuse controls and carefully scoped RLS.
- `admin_audit_logs`: no public read/write; trusted admin server path only.
- `events`: public select of published events; insert/update/delete only for the sole admin.
- `event_rsvps`: authenticated member can create/cancel only their own RSVP; use a transactional RPC/guarded service operation for capacity. Do not allow direct client writes that bypass capacity checks.
- `contact_messages`: public insert with strict validation/rate limit; admin-only read/update.

NestJS guards/DTO validation and RLS are defence in depth. Public read endpoints should not require a token. For protected routes, missing/invalid token returns 401; authenticated but disallowed actor returns 403. Never use the service-role key to bypass checks without enforcing equivalent authorization in NestJS.

## Seed and migration strategy

Frontend seed arrays include `INITIAL_POSTS`, `INITIAL_STORIES` and `COMMUNITY_EVENTS`. Decide which editorial seed records should be imported. Use idempotent SQL with stable source IDs; do not fabricate Auth users. localStorage data is browser-specific and needs an explicit authenticated export/import only if it is real user content.

## Excluded

No products, carts, orders, inventory, delivery, checkout, sales metrics or storefront administration. No Prisma or other ORM.
