# Supabase database design

Approved target design for ZOID Community, Archives and Events. Implemented schema changes are tracked as forward-only files under `supabase/migrations/`; this document describes the target model. Use UUID primary keys and UTC `timestamptz`. Supabase Auth owns identity.

## Core rules

1. Separate publishing domains: `posts` for everyday Community updates and `archive_stories` for long-form stories. No generic shared content table.
2. Separate feeds, comments and interaction tables; use the same fixed four-value sport-category contract.
3. Both domains store only `football`, `basketball`, `baseball` or `track`. `general` is an unfiltered feed query, not a stored category; there is no dynamic category catalogue.
4. Public reads need no authentication. Mutations require an authenticated member/admin plus role/ownership authorization.
5. Archive submissions publish immediately. Authors can edit/delete their own published posts and stories. Admin can review reports, remove content and manage events with append-only audit records.
6. Exactly one admin is provisioned through trusted operations. Visitor is not a database role.
7. Launch auth is email/password via Supabase Auth. Use Supabase-managed email delivery for email confirmation and password-reset flows; Google/Apple OAuth is out of scope for launch.

## Tables

### Sport category contract

No active category lookup table is used. Both content domains enforce the fixed stored values `football`, `basketball`, `baseball` and `track` with DTO validation and database CHECK constraints. `general` is query-only. Frontend presentation groups map `ZOID SPORTS` to `football`/`baseball`, `ZOID TRACK` to `track`, and `ZOID COURT` to `basketball`; these labels are never persisted.

#### Retained legacy table: `public.sport_categories`

`public.sport_categories` is a deprecated legacy artifact retained in the migration chain for initial-rollout and migration compatibility. It is not part of the application data model, is not a source of category values, and must not be queried or referenced by application code.

The historical migration `20261217030000_phase_4_review_fixes.sql` introduced the catalogue and temporarily connected the content tables to it. The subsequent migration `20261217050000_phase_4_recovery_hardening.sql` deliberately removed those foreign-key dependencies, removed the catalogue's public-read policy, and revoked all privileges from `public`, `anon`, `authenticated` and `service_role`. The table is therefore retained but inaccessible to application roles; it is not an active or supported API surface.

The fixed category contract is enforced independently by CHECK constraints on `public.posts.category` and `public.archive_stories.category`, and by NestJS DTO validation on create/update inputs. The legacy catalogue does not enforce or supply those values.

Do not restore grants, RLS policies, foreign-key dependencies, endpoints or other application dependencies on `public.sport_categories`. Do not drop or destructively alter the retained table as part of routine rollout work. Any future removal requires a separate, explicitly reviewed migration and rollout decision.

### Identity and roles

| Table | Key columns | Constraints |
|---|---|---|
| `profiles` | `id`, `username`, `display_name`, `avatar_url`, `cover_url`, `bio`, `phone`, `location`, `specialty`, `favorite_sports`, `is_verified`, `role`, timestamps | `id` PK/FK to `auth.users(id)`; unique normalized username; role check `member/admin`; partial unique index permits at most one admin; role/verification not user-editable. `favorite_sports text[]` (Item 3) defaults to `'{}'` and holds canonical sport display names validated by the API; SELECT/UPDATE grants are `authenticated`-only (no anon grant), so public profile reads never expose another member's preferences. |

Visitors have no profile row. Signup always produces a member profile. Never accept role from signup/profile updates. Provision the sole admin using restricted trusted operations. Supabase Auth stores passwords and manages sessions; never store password hashes in application tables.

### Community domain

| Table | Key columns | Constraints |
|---|---|---|
| `posts` | `id`, `author_id`, `content`, `category`, `image_path`, `hashtags text[]`, `status`, `deleted_at`, timestamps | Author FK; category CHECK constraint limited to `football`, `basketball`, `baseball`, `track`; status defaults to `published`; owner/admin deletion uses a soft-delete status transition. |
| `post_comments` | `id`, `post_id`, `author_id`, `parent_comment_id`, `content`, `status`, timestamps | FKs to posts/profiles; nullable parent composite FK `(parent_comment_id, post_id)` ensures same-post replies; database trigger allows only one reply level and requires an active top-level parent. Existing rows remain top-level. |
| `post_comment_likes` | `comment_id`, `user_id`, `created_at` | Composite PK; likes Community comments/replies once per member. |
| `post_likes` | `post_id`, `user_id`, `created_at` | Composite PK. |
| `post_reposts` | `post_id`, `user_id`, `created_at` | Composite PK. |
| `post_bookmarks` | `post_id`, `user_id`, `created_at` | Composite PK. |
| `follows` | `follower_id`, `following_id`, `created_at` | Composite PK; no self-follow. |

### Archives domain

| Table | Key columns | Constraints |
|---|---|---|
| `archive_stories` | `id`, `author_id`, `title`, `location`, `story_year`, `category`, `kit`, `pull_quote`, `content`, `cover_image_path`, `status`, `deleted_at`, `featured`, timestamps | Author FK; category CHECK limited to `football`, `basketball`, `baseball` and `track`; `cover_image_path` is nullable; when present it must identify a non-empty object under the author's Storage namespace; status defaults to `published`; owner deletion and admin moderation use soft status transitions. |
| `archive_comments` | `id`, `story_id`, `author_id`, `parent_comment_id`, `content`, `status`, timestamps | FKs to stories/profiles; nullable parent composite FK `(parent_comment_id, story_id)` ensures same-story replies; database trigger allows only one reply level and requires an active top-level parent. Existing rows remain top-level. |
| `archive_comment_likes` | `comment_id`, `user_id`, `created_at` | Composite PK; likes Archive comments/replies once per member. |
| `archive_likes` | `story_id`, `user_id`, `created_at` | Composite PK. |
| `archive_bookmarks` | `story_id`, `user_id`, `created_at` | Composite PK. |
| `archive_reads` | `story_id`, `user_id`, `first_read_at`, `last_read_at` | Composite PK; upsert last-read time. |

Do not model Archive stories as Community posts or as a subtype of posts.

### Reports and administration

| Table | Key columns | Constraints |
|---|---|---|
| `content_reports` | `id`, nullable `reporter_id`, `target_type`, `target_id`, `reason`, `details`, `status`, `reviewed_by`, `reviewed_at`, `resolution_note`, timestamps | target type `post/archive_story/post_comment/archive_comment`; status `open/reviewed/dismissed/actioned`; validate target existence in service/trigger. |
| `admin_audit_logs` | `id`, `admin_id`, `action`, `target_type`, `target_id`, `reason`, `metadata jsonb`, `created_at` | Append-only record for content, comment and event moderation actions; comment actions include `comment_removed`/`comment_restored`; no public read. |

Authenticated members may select only the `id` of reports they submitted. This column-level grant plus an own-reporter RLS policy allows report creation to return the database-generated identifier without exposing report details or other members’ reports.

Moderation audit rows are append-only at the database level: browser roles have no access, and `service_role` has insert-only privileges; update/delete are additionally rejected by a trigger.

Owner deletion should use a soft-delete/status transition by default (for example `deleted_at` plus status) so moderation and audit context is not casually destroyed. Admin removal must preserve report/audit history. Hard deletion is a separate privacy/legal operation.

### Events, RSVPs and contact

| Table | Key columns | Constraints |
|---|---|---|
| `events` | `id`, `title`, `description`, `starts_at`, `ends_at`, `timezone`, `location`, `division`, `registration_required`, `capacity`, `registration_closes_at`, `image_path`, `status`, `created_by`, timestamps | `registration_required boolean NOT NULL DEFAULT true`; capacity non-negative when supplied; status `draft/published/cancelled`; admin-only writes. |
| `event_rsvps` | `event_id`, `user_id`, `status`, timestamps | Composite PK; status `confirmed/cancelled`; member writes only for self. |
| `contact_messages` | `id`, `name`, `email`, `topic`, `message`, `status`, `created_at` | Public intake through a server RPC only; admin-only read/status update. Status: `open/in_progress/resolved`; field limits: name 2–100, email valid and max 254, topic 2–120, message 10–5,000. |
| `contact_rate_limits` | `ip_hash`, `window_started_at`, `request_count` | SHA-256 digest of the effective client IP; no browser access. The API uses a valid Railway `X-Real-IP` only when `TRUST_RAILWAY_PROXY=true`, otherwise it uses the socket peer address. Atomic PostgreSQL limit of 5 submissions per IP per fixed one-hour window anchored on the first submission; stale rows are pruned during intake. |

`registration_required` is an event-level boolean and defaults to `true` so existing event behaviour is preserved. When true, capacity is the maximum confirmed RSVP count and the optional `registration_closes_at` deadline applies. Registration must run through a transaction/RPC that locks the parent event row to serialize registration, cancellation and capacity/mode updates. It rejects full/cancelled/unpublished/closed events and prevents overbooking. Without an explicit registration deadline, registration closes at the event start time. Cancelling a confirmed RSVP immediately releases the place for another member. No waitlist initially.

When `registration_required` is false, attendance does not require an RSVP. Do not create or count RSVP rows for that event; RSVP write operations must reject the request (for example, with a stable `REGISTRATION_NOT_REQUIRED` conflict). Capacity and `registration_closes_at` do not restrict attendance for a non-registration event. Keep the event publicly readable and expose the flag to clients. Admins may change the setting; when switching an event from required to not required, existing RSVP rows may be retained for audit/history but must no longer be presented as required attendance or used for capacity enforcement. If switched back to required, validate the existing confirmed RSVP count against capacity before reopening registration.

### Storage

The public `zoid-media` bucket accepts JPEG, PNG and WebP images. `posts`, `archives`, `events` and `covers` retain a 5 MiB per-bucket object limit; `avatars` are limited to 2 MiB by validating the stored object during profile update, because lowering the shared bucket limit would break the other upload purposes. Public downloads by known object path remain available. Anonymous clients cannot list bucket objects; authenticated users retain listing access through an authenticated-only `storage.objects` SELECT policy. Public bucket downloads bypass Storage RLS, so anonymous known-path downloads do not require a SELECT policy. Object paths are generated by the API as `<purpose>/<verified-user-id>/<uuid>.<extension>`, including `avatars/<verified-user-id>/<uuid>.<extension>`. The API uses the server-only service-role client to issue a signed upload URL bound to the generated path. For avatars, the API verifies object existence, actual byte length and JPEG/PNG/WebP file signature before saving `profiles.avatar_url`; invalid caller-owned uploads are deleted. After a successful replacement, only the caller's previous avatar object is eligible for deletion. Profile covers use the same verification under `covers/<user-id>/...` with a 5 MiB limit and are stored in `profiles.cover_url` (a gradient preset or a canonical public URL; `NULL` means no custom cover). Existing workaround avatar URLs remain usable when unchanged. Storage RLS defines no browser-role write policies; direct browser writes are denied. The signed token is the only client upload authorization.

## Feed and category semantics

- `GET /posts?category=general`: all visible Community posts across sport categories.
- `GET /posts?category=<category-slug>`: posts for one of the four fixed Community categories.
- `GET /archives?category=general`: all visible Archive stories across sport categories.
- `GET /archives?category=<category-slug>`: stories for one of the four fixed Archive categories.
- Stored category slugs are restricted to `football`, `basketball`, `baseball` and `track`; `general` is query-only.
- Never merge records across the two feeds. `general` is query-only and rejected in create/update payloads.

## Indexes

- `posts(status, created_at desc, id desc)`, `posts(category, status, created_at desc)`, `posts(author_id, created_at desc)`.
- `post_comments(post_id, status, created_at, id)` for top-level feeds; `post_comments(parent_comment_id, created_at, id)` for replies.
- `post_comment_likes(user_id, created_at)`.
- `archive_stories(status, created_at desc, id desc)`, `archive_stories(category, status, created_at desc)`, `archive_stories(author_id, created_at desc)`.
- `archive_stories(author_id, created_at desc, id desc) WHERE status = 'published' AND deleted_at IS NULL` (partial index for the public author-filtered Archive feed).
- `archive_comments(story_id, status, created_at, id)` for top-level feeds; `archive_comments(parent_comment_id, created_at, id)` for replies.
- `archive_comment_likes(user_id, created_at)`.
- `events(status, starts_at)`.
- `event_rsvps(event_id, status)`, `event_rsvps(user_id, status)`.
- `content_reports(status, created_at desc)`, `content_reports(target_type, target_id)`.
- `follows(following_id)`, `contact_messages(status, created_at desc)`.

## RLS and authorization

Enable RLS on all application tables.
- Public select only published/non-removed posts, stories, events and safe profile fields.
- Post/story insert requires authenticated profile and author ID = `auth.uid()`; server sets published status.
- Post/story edits are owner-scoped and column-restricted. Authors may read their own soft-deleted Community posts to confirm the caller-scoped update response; those rows remain hidden from other members and public readers. Owner soft deletion is a separate caller-scoped transition: `authenticated` receives only the required `status`, `deleted_at` and `updated_at` update privileges, and RLS requires the existing row to be the caller's published, non-deleted post and the resulting row to remain caller-owned with `status = 'deleted'` and non-null `deleted_at`. Administrator removal uses the server-only `moderate_content` function so the content transition and append-only audit insert are atomic.
- Comments publicly readable only under public parent content; authenticated inserts derive `author_id` from `auth.uid()`. `parent_comment_id` is nullable for top-level comments and database-enforced for one-level same-content replies. Comment likes are unique per member/comment and RLS restricts insert/delete to the caller. Owners can soft-delete only their own comments/replies. The service-only `get_comment_page` function batches pagination, reply counts and like state and returns redacted placeholders for deleted top-level comments that still have live replies; deleted comments without live replies are hidden. The service-only `moderate_comment` function applies admin removal/restoration and writes the audit row atomically.
- Interaction writes are scoped to `auth.uid()`; follows require follower = `auth.uid()`.
- Reports are inserted under approved policy; only admin reads/reviews/resolves.
- Audit logs have no public read/write; trusted admin server path only.
- Events are public-readable when published; only sole admin writes. Public event responses include `registration_required`.
- RSVP self-service uses guarded transactional RPC only when `registration_required = true`; do not permit direct writes that bypass capacity. Reject RSVP writes when registration is disabled. For `registration_required = false`, no RSVP is needed and capacity/deadline checks are bypassed.
- Contact messages permit validated public insert and admin-only read/update.

NestJS authorization and RLS are defence in depth. Public GET endpoints remain token-optional. Missing/invalid token on protected route returns 401; authenticated but unauthorized returns 403. Never expose service-role key to frontend.

## Seed and migration strategy

Potential seed arrays: `INITIAL_POSTS`, `INITIAL_STORIES`, `COMMUNITY_EVENTS`. Decide which editorial records to import. Do not fabricate Auth users. localStorage data requires an explicit authenticated import only if it represents real user content.

## Excluded

No products, carts, orders, inventory, delivery, checkout, sales metrics, storefront administration, Prisma or other ORM.
