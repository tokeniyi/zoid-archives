# Backend implementation roadmap

Scope: ZOID Community, Archives, Events, Connect and Auth. Storefront/commerce is excluded. Stack: NestJS + Supabase Auth/PostgreSQL/Storage; no ORM.

## Approved product decisions

- Community and Archives are distinct domains with separate tables, controllers, feeds, comments and interaction records.
- Community and Archives use separate content tables and APIs and share the fixed stored category values `football`, `basketball`, `baseball` and `track`. `general` is an unfiltered feed view inside each section, not a stored category.
- Visitors can publicly browse published Community posts, Archive stories and Events.
- Members can publish Community posts and Archive stories, edit/delete their own published posts/stories, comment, like, repost, bookmark, follow and RSVP to events that require registration.
- Archive submissions publish immediately; no pre-publication moderation queue.
- Admin is one trusted-provisioned account with event management, report review and content-removal authority. Signup cannot select a role.
- Visitor is unauthenticated state, not a database role. Protected action without valid credentials returns 401; insufficient role/ownership returns 403.
- Launch auth is email/password via Supabase Auth, including Supabase-managed email confirmation and password-reset delivery. Google/Apple OAuth is deferred.
- Event registration is configurable per event with `registration_required` (default `true`): required-registration events use member RSVPs and capacity enforcement; non-registration events remain publicly browsable and can be attended without an RSVP.
- For registration-required events, registration closes at capacity or at the optional registration deadline. Cancelling a confirmed RSVP immediately releases the place. No waitlist initially.
- Admin moderation and owner deletion should preserve audit/context via soft-delete/status transitions by default.

## Phase 0 — Product contract freeze

Core decisions above are confirmed. Remaining details: guest reporting, public profile fields, optional event registration deadline, waitlist (excluded for now), comment edit/delete policy and localStorage data migration. The event registration mode itself is settled: admins choose whether registration is required per event.

## Phase 1 — Backend foundation

NestJS config, environment handling, `/api/v1`, CORS allowlist, DTO validation, error handling, liveness endpoint, Supabase server clients, test harness and CI. Supabase target selection is configuration-only: `SUPABASE_TARGET=local` loads `.env.local` (default), while `SUPABASE_TARGET=cloud` loads `.env.cloud`; production injects Cloud credentials through environment variables. Both targets use the same client factory and authorization model. The `GET /health` endpoint is liveness-only and remains independent of external services. `GET /health/ready` independently probes Supabase Auth and the Supabase Data API/database on the selected target with bounded timeouts, reports NestJS/Supabase/database status in JSON, and returns 503 if either dependency is unavailable. Verify that local and Cloud client requests use the selected project URL and key, user clients forward only the caller token with the anon key, and service-role credentials remain confined to the admin client. Verify healthy and dependency-failure responses, independent failure reporting and safe logging. The Supabase service exposes a clearly privileged service-role client only as `admin`, and creates per-request anon-key clients carrying the caller's access token so database requests remain subject to RLS. Verify clean build, liveness 200, validation and secret handling.

## Phase 2 — Supabase Auth, profiles and access control

Implement Supabase email/password signup/sign-in/sign-out/session refresh, email confirmation and password reset flows. Configure Supabase Auth email templates/delivery and redirect URLs. Verify access tokens in NestJS; add current-user context, profiles, member/admin guards, owner authorization, public-read policy and RLS. Provision exactly one admin through trusted operations.

Verification:
- Public GET succeeds without a token.
- Protected mutation returns 401 without a valid token.
- Member attempting admin operation receives 403.
- Signup cannot set admin; profile update cannot change role.
- User A cannot edit/delete User B's post/story.
- User can edit/delete their own post/story.
- Email confirmation and password reset work through configured Supabase Auth email delivery.

## Phase 3 — Community

Implement `posts`, `post_comments`, `post_likes`, `post_reposts`, `post_bookmarks`, `follows`; public feed/detail/comment reads; member create/edit/delete/interactions; category filters and General feed; cursor pagination.

Verify General returns every visible Community category and no Archive stories; sport filters work; public visitors read but cannot mutate; owner-only edits/deletes enforced.

## Phase 4 — Archives and moderation

Implement `archive_stories` with an optional cover image (validate member ownership whenever supplied), `archive_comments`, `archive_likes`, `archive_bookmarks`, `archive_reads`; public feeds/details; immediate member submission; owner edit/delete; reports and admin soft-removal/audit trail. Category values are restricted by DTO validation and database constraints to `football`, `basketball`, `baseball` and `track`.

Verify visitor reads but cannot submit/interact; member story appears publicly immediately; General returns all Archive sport categories only; sport filters work; authors cannot edit/delete others' stories; admin can review reports and remove/restore according to policy.

## Phase 5 — Events and RSVP capacity

Admin-only event CRUD, including the `registration_required` setting; public published event reads; member RSVP/cancel only for events where registration is required; atomic capacity check for those events.

Verify visitors can browse both event types but cannot RSVP; non-admin cannot manage events; admins can create/update either registration mode; the default is registration required; duplicate RSVP is idempotent; concurrent registrations never exceed capacity for required-registration events; full or deadline-closed events reject new registrations; cancellation immediately frees capacity for another member; non-registration events expose no RSVP action and reject RSVP writes with `409 REGISTRATION_NOT_REQUIRED`.

## Phase 6 — Contact and uploads

Public contact intake with validation and PostgreSQL-enforced rate limiting; admin-only enquiry listing/status management; public `zoid-media` downloads by known object path, denied object listing, and path-bound signed uploads.

Approved Contact rules:
- Required `name` (2–100 characters), `email` (valid email, max 254), `topic` (2–120) and `message` (10–5,000).
- Enquiry statuses: `open`, `in_progress`, `resolved`.
- Maximum 5 submissions per effective client IP per fixed one-hour window, anchored on the first submission. PostgreSQL enforces this atomically across API instances; only a SHA-256 digest is retained. The socket peer is the default; a valid `X-Real-IP` is used only when `TRUST_RAILWAY_PROXY=true`. Never use `X-Forwarded-For`. Because private-network traffic bypasses Railway's public edge and can forge `X-Real-IP`, enabling the setting requires trusting all callers that can reach the service.

Approved Upload rules:
- Bucket `zoid-media` is public for known-path downloads; anonymous listing is denied while authenticated listing is retained; 5 MiB maximum object size.
- MIME allowlist: JPEG, PNG and WebP.
- Purposes: `posts`, `archives`, `events`.
- API-generated path: `<purpose>/<verified-user-id>/<random-uuid>.<extension>`; clients cannot choose the path or identity.
- Signed upload URL/token is issued by the server. Browser-role direct writes are denied.

Verify DTO boundary validation, success and 429 contact responses, admin-only enquiry access/status changes, PostgreSQL rate-limit concurrency, upload MIME/size rejection, signed path ownership, public read behaviour, denied direct/cross-user writes and server-only service key.

## Phase 7 — Frontend integration and data transition

Replace localStorage as source of truth; integrate separate Community and Archives APIs and category filters; replace simulated auth with Supabase email/password; show login/signup prompt for protected actions; connect event registration mode, capacity/RSVP behaviour for registration-required events, Saved Drawer, Global Search and Connect. Decide whether browser-local content needs import.

Verify signed-out browsing, auth prompts, owner editing/deletion, independent feeds, persisted cross-device state and loading/error/empty states.

## Phase 8 — Security, regression and release

Review RLS, abuse controls, admin audit logs, safe logging, integration/e2e tests, backup/restore and deployment. Test visitor/member/admin matrix, owner boundaries, report moderation, RSVP concurrency, uploads and contact privacy.

## NestJS module boundaries

| Module | Responsibility |
|---|---|
| `auth` | Supabase token verification, email/password auth integration boundary, current-user context and role/ownership guards. |
| `profiles` | Profiles and member directory. |
| `posts` | Community posts, comments, likes, reposts, bookmarks and Community feed. |
| `archives` | Archive stories, comments, likes, bookmarks, reads and Archive feed. |
| `reports` | Content reports and admin review/removal. |
| `events` | Admin event management, public reads, RSVPs and capacity. |
| `contact` | Public contact intake and admin message handling. |
| `uploads` | Signed Supabase Storage uploads. |
| `supabase` | Shared Supabase connection configuration, target-independent client factory (public, caller-scoped and privileged), and selected-project health checks. |
| `health` | Liveness endpoint and dependency-aware readiness checks for Supabase Auth and the Data API/database. |
| `common` | Shared guards, decorators, filters and helpers. |

Keep domain tables within their feature modules; no module per join table.

## Definition of done

Each feature has migrations/constraints/indexes, RLS enabled and tested, validated DTOs, ownership/role checks, API docs, unit/e2e coverage and frontend integration. Public read paths tested unauthenticated; protected operations tested as visitor/member/admin. Owner edit/delete, both event registration modes, and RSVP capacity concurrency for registration-required events are explicit acceptance tests.
