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

## Frontend cross-cutting states and categories (implemented on `feat/empty-loading-categories`)

These items are implemented in the frontend now, ahead of the posts/archives backend integration (Phases 3, 4 and 7), so the UI contract is settled before the APIs land.

### Empty states

A single reusable `EmptyState` component (`frontend/client/src/components/prototype/EmptyState.tsx`) renders the centered icon, serif heading, muted message and one optional action button, with a compact variant for inline/filtered contexts. It is used for: landing Archives and Community sections with no content, the Communities feed (all posts and per-category), the Archives feed (all stories and per-category), the Events placeholder, and the Profile Notes/Archives tabs for a user with nothing yet. Filtered empty states offer a "View all" action that clears the filter; signed-out landing empty states route to sign-up instead of dead-ending. Rule for future screens: any list, feed, tab or search that can legitimately return zero items must render `EmptyState`, never a blank area.

### Loading states

A reusable loading system lives in `frontend/client/src/components/prototype/LoadingState.tsx` and is applied at every place work is actually in flight:

- `LoadingBlock` (spinner plus label) covers the initial page load in `App.tsx` while the session restore settles, so a signed-in reload never flashes the signed-out landing page.
- `Spinner` is used inline in buttons that start async work: profile save, sign-in, Google redirect, password reset, password update, account creation, and the "Load more" buttons.
- `SkeletonCard`, `SkeletonGrid` and `SkeletonList` are content-shaped shimmer placeholders ready for data fetching. They are intentionally not shown against today's local demo data, because auth restore is not a content fetch; the posts/archives integration items (Phases 3, 4, 7) must show skeletons while their real requests are pending, driven by the context `loadingContent` / `withLoading` helper, and clear them on success or error.
- Buttons that are waiting are disabled (`.btn[disabled]`) so an action cannot be fired twice.

Rule for future work: any fetch, submit or upload must expose a loading state through these components; page loads use `LoadingBlock`, list loads use skeletons, and actions use a disabled button with an inline spinner.

### Community categories and dropdown-only selection

Communities now has categories on par with Archives. Each section owns an independent filter (`communityCat` for Communities, `archiveCat` for Archives and the landing Archives section; the landing Community section follows the community filter). The category pills list "All" plus every category in use, and selecting a pill filters only its own section.

Category selection is dropdown-only everywhere content is created: the community composer and the archive story form both use a `<select>` of sport categories. Users never type a category name. The option list is the built-in sport list plus any additional categories present in existing content, deduplicated case-insensitively (`SPORT_CATEGORIES`, `normalizeCategory` and `categoriesInUse` in `frontend/client/src/lib/zoidData.ts`), so a category the backend later creates appears in the dropdowns and pills automatically, with no duplicate "football" / "Football" / " football " variants. New posts and stories store the normalized dropdown selection.

Known backend gap to close when the posts/archives frontend integration lands: the backend DTOs currently restrict `category` to the fixed values `football`, `basketball`, `baseball`, `track` (plus `general` as a query filter) in `backend/src/modules/posts/dto/create-post.dto.ts`, `update-post.dto.ts`, `list-posts-query.dto.ts` and `backend/src/modules/archives/archives.dto.ts`. Those enums must be relaxed to accept the full sport-category list (and any server-created categories) before the dropdown values can be sent to the API; `general` stays a filter-only value, never a stored category.

### Sports preferences (Item 3 — `feat/sports-preferences-backend`)

The sports a member selects at signup and follows are now persisted on the profile (`profiles.favorite_sports text[]`, default `'{}'`), validated against the canonical 20-name sport list (`PROFILE_SPORTS` in `backend/src/modules/profiles/dto/update-profile.dto.ts`, mirroring `SPORTS` in `frontend/client/src/lib/zoidData.ts`), and exposed only on owner responses (`GET/PATCH /profiles/me` and `GET /auth/me` as `favoriteSports`). The frontend saves the onboarding picks immediately after signup (or stashes them locally keyed by email when email confirmation delays the session, flushing on first sign-in), restores them on sign-in/reload/OAuth/recovery, and lets members change them from the Edit Profile panel; the existing local `rank()` personalization consumes the restored list unchanged.

Not yet functional, by design: the stored preferences do not filter or personalize any backend response yet. They become load-bearing in the feed filtering/pagination item (personalized feeds) and must be mapped there from display names to the stored content category slugs (`football`, `basketball`, `baseball`, `track`, plus any relaxed categories) — sports outside that slug set (e.g. `Rugby`, `Golf`) will simply match no stored content until the category contract is relaxed. Deploy order: apply migration `20261225120000_profile_favorite_sports.sql` to the Supabase project before/with the backend deploy; an older backend tolerates the extra column, and the frontend treats a missing `favoriteSports` field as "unknown" (keeps local picks) rather than clearing them.

## Future feature branch: automatic content categorization

This is a separate future branch, not part of the work above. The idea: when a member publishes a community post or an archive story, the backend automatically categorizes the content and, where needed, registers a new category so the content appears under the right filter with its pill/dropdown entry created automatically.

Recommended cost-effective design, in phases:

1. **Deterministic rules first (no AI cost).** On publish, a server-side categorizer scores the title, body and hashtags against a sport keyword dictionary (team names, player names, common terms per sport). The highest-scoring category above a confidence threshold wins; ties and low scores fall back to the category the creator picked in the dropdown, so the creator's choice always remains a valid override. This covers the large majority of posts at zero marginal cost and with predictable behaviour.
2. **Categories table, created lazily.** Add a `categories` table (`id`, `slug` unique and normalized lowercase, `display_name`, `source` of `seed` / `manual` / `auto`, `created_at`). Posts and archive stories reference it by `category_id` (keeping the slug denormalized or joined for reads). The categorizer upserts the winning category by slug, so a genuinely new category is created exactly once and immediately appears in the frontend dropdowns and pills, which already derive their options from content plus the built-in list. Do not build a separate taxonomy/admin UI until there is real volume to manage; the table plus upsert is enough. Seeding the initial sport rows keeps slugs stable from day one.
3. **Optional intelligence later, only where rules are unsure.** If low-confidence posts become common, add an LLM or embedding classifier invoked only for those posts (never for every publish), with the same fallback to the creator's dropdown choice. Cache results by content hash so re-saves and edits do not re-pay. Log the chosen category, confidence and source (`rules`, `model`, `creator`) on the content row for audit and later tuning.
4. **Safety rails.** Auto-created categories start visible (publishing is immediate per the approved decisions) but every auto-categorization is reversible: owners can re-categorize from the same dropdown, and admins can merge or remove a category later, which re-points its content by slug. Rate-limit and length-limit the text the categorizer reads, and never let categorization block or fail publishing — on any categorizer error, store the creator's chosen category and continue.

Sequencing: this branch should land after the posts/archives backend integration (Phases 3, 4, 7) and after the DTO category enums are relaxed as noted above, since it builds directly on the stored `category_id` and the dropdown contract. Until then, the creator's dropdown selection is the stored category, which keeps the feature a drop-in enhancement rather than a migration.
