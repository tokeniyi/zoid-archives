# Backend implementation roadmap

The sequence follows the active community and archive routes. Storefront/admin features are excluded.

## Phase 0 — Product decisions and API freeze

**Work:** decide archive approval workflow, roles, public read policy, event management/capacity, archive comment identity, social login and local-data migration.  
**Why:** these choices shape schema, RLS and auth integration.  
**Prerequisites:** source audit.  
**Deliverables:** signed-off API contract, role matrix, visibility policy and seed-data decision.  
**Verify:** product owner resolves each blocking question in `CODEBASE_AUDIT.md`.

## Phase 1 — Backend foundation

**Work:** NestJS configuration, environment handling, versioned prefix, CORS allowlist, DTO validation, error handling, health endpoint, Supabase server client, test harness and CI build/test commands.  
**Why:** all feature work depends on a stable application foundation.  
**Prerequisites:** Phase 0; Supabase URL/keys for integration tests.  
**Deliverables:** runnable service, `.env.example`, health route, CI and setup docs.  
**Verify:** clean install/build; health returns 200; invalid DTO fields rejected; missing config fails clearly; secrets never logged/committed.

## Phase 2 — Supabase Auth, profiles and authorization

**Work:** access-token verification guard, current-user context, `profiles` table/creation flow, profile read/update, role handling and initial RLS.  
**Why:** every user-owned record needs trusted identity.  
**Prerequisites:** Phase 1 and role/public-access decisions.  
**Deliverables:** Supabase Auth frontend flow, `GET /auth/me`, profile endpoints, guard, migration and policy tests.  
**Verify:** valid token resolves correct user; missing/expired/forged token rejected; user A cannot modify user B's profile; role/verification cannot be self-assigned.

## Phase 3 — Community feed

**Work:** `posts`, `post_comments`, `post_likes`, `post_reposts`, `post_bookmarks`, `follows`; feed reads/create/delete, comments, interactions, member discovery and cursor pagination.  
**Why:** Community is a core route and all user-generated state is currently local.  
**Prerequisites:** Phase 2.  
**Deliverables:** SQL migrations, RLS, NestJS controllers/services/DTOs, API tests and feed/People frontend integration.  
**Verify:** data persists across browsers; interaction uniqueness; actor identity from token; owner-only delete; stable cursor pagination.

## Phase 4 — Archive stories and reading interactions

**Work:** `archive_stories`, `archive_comments`, `archive_likes`, `archive_bookmarks`, `archive_reads`; list/detail/search/filter/sort, submission, moderation, comments and saved/read state.  
**Why:** Archives is a primary route with a rich content model and local persistence.  
**Prerequisites:** Phase 2; moderation/comment identity decision from Phase 0.  
**Deliverables:** migrations, RLS, endpoints, moderation authorization, frontend integration and seed strategy.  
**Verify:** stories/comments persist; filters/sorts match UI; authors cannot approve their submissions; unpublished stories are private; interaction state is per user.

## Phase 5 — Events and RSVPs

**Work:** `events`, `event_rsvps`; event listing/detail, RSVP/cancel, availability and management authorization if approved.  
**Why:** event data is static and RSVPs are browser-local.  
**Prerequisites:** Phase 2; capacity/management decisions.  
**Deliverables:** migrations, approved seed records, API, transactional RSVP and frontend integration.  
**Verify:** RSVP persists; duplicate RSVP idempotent; capacity cannot be exceeded under concurrency; cancellation updates availability.

## Phase 6 — Contact and media uploads

**Work:** `contact_messages`, public contact endpoint, rate limiting, Storage bucket/policies, signed upload endpoint and file validation.  
**Why:** Connect currently discards enquiries after success toast; post images are browser data URLs.  
**Prerequisites:** Phase 1; Phase 2 for authenticated uploads; staff access decision.  
**Deliverables:** contact persistence, secure Storage upload flow, media paths and frontend integration.  
**Verify:** enquiries stored; invalid/oversized files rejected; cross-user paths blocked; service key never reaches frontend; media renders after refresh.

## Phase 7 — Frontend migration and data transition

**Work:** replace localStorage reads/writes with API calls; add loading/empty/error states; connect Saved Drawer and Global Search to server data; replace simulated auth; map frontend DTOs. Decide if local content needs explicit import.  
**Why:** persistence only works once all active UI flows use the backend.  
**Prerequisites:** Phases 2–6.  
**Deliverables:** API client, updated AuthContext, Community/Archives/Events/Connect integration, removal of local persistence for server-owned data and migration plan if required.  
**Verify:** data/interactions work across browsers; refresh retains state; failed requests recover; signed-out protected mutations are blocked.

## Phase 8 — Security, regression and release

**Work:** RLS review, abuse controls, safe logging, integration/e2e tests, backup/restore checks and deployment config.  
**Why:** public community content and user media need robust controls.  
**Prerequisites:** all feature phases.  
**Deliverables:** test report, security checklist, deployment runbook and environment documentation.  
**Verify:** test member/moderator/admin permissions; exercise RLS with user JWTs; verify rate limits, uploads, RSVP concurrency and contact privacy; CI build/e2e pass.

## NestJS module boundaries

| Module | Responsibility |
|---|---|
| `auth` | Supabase token verification and current-user context. |
| `profiles` | Profiles and member directory. |
| `posts` | Feed, comments and post interactions. |
| `archives` | Story submissions, publication, comments and archive interactions. |
| `events` | Event reads, RSVPs and capacity. |
| `contact` | Contact message intake. |
| `uploads` | Signed Supabase Storage uploads. |
| `supabase` | Shared server-side Supabase client. |
| `health` | Liveness/readiness endpoint. |
| `common` | Shared guards, decorators, filters and helpers when needed. |

Keep related tables together in feature modules; do not create one Nest module per join table.

## Definition of done

Every feature has migrations with constraints/indexes, RLS enabled and tested, validated DTOs, ownership checks, documented response shapes, unit and e2e coverage, and frontend integration that no longer treats localStorage as source of truth.
