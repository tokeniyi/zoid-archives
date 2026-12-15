# Backend implementation roadmap

The sequence follows the active Community, Archives, Events, Connect and Auth routes. Storefront/commerce functionality is excluded. Architecture is NestJS + Supabase Auth/PostgreSQL/Storage without an ORM.

## Product architecture decisions (approved)

- Community and Archives are two distinct publishing domains with separate schemas/tables, controllers, feeds and interaction records.
- Both use sport categories `football`, `basketball`, `baseball`, `track`. `general` is a query/feed filter meaning all sports within that one section; it is not stored on content rows.
- Public visitors can browse/read published Community posts, Archive stories and published Events without signing in.
- Members are authenticated accounts. Only members can create Community posts, submit Archive stories, comment, like, repost, bookmark, follow or RSVP.
- Archive stories publish immediately on submission. There is no pre-publication moderator queue.
- Exactly one admin has platform-wide administrative control, including event management, report review and content removal. Admin is provisioned out-of-band; signup cannot select a role.
- Visitors are not a persisted role. Missing/invalid credentials on protected actions produce 401; insufficient role/ownership produces 403.
- Admin moderation uses report review and soft removal/audit history rather than routine hard deletion.
- Event capacity is enforced server-side in an atomic RSVP operation; full events automatically stop accepting registrations.

## Phase 0 — Product decisions and contract freeze

**Work:** finalize remaining details: guest reporting, edit/delete ownership policy, profile public fields, optional registration close time, waitlist (currently excluded), social auth and localStorage migration.  
**Deliverables:** approved role/access matrix, separate content models, category semantics, report/moderation policy and API contract.  
**Verify:** owner signs off remaining recommendations. Core visibility, publishing, roles and event-manager policies are already confirmed.

## Phase 1 — Backend foundation

**Work:** NestJS config, environment handling, `/api/v1` prefix, CORS allowlist, DTO validation, error handling, health endpoint, Supabase server client, test harness and CI commands.  
**Deliverables:** runnable service, env example, health route, setup docs.  
**Verify:** clean install/build; health 200; invalid DTO rejected; missing config fails clearly; secrets never logged/committed.

## Phase 2 — Supabase Auth, profiles and access control

**Work:** token verification guard, current-user context, profiles migration/creation, profile endpoints, member/admin role guard, owner authorization, public-read route policy and RLS. Provision exactly one admin through a trusted operational step.  
**Deliverables:** Supabase Auth integration, `GET /auth/me`, profile APIs, public profile projection, role/ownership guards and RLS tests.  
**Verify:** public GET works without token; protected mutation returns 401 without valid token; member attempting admin action gets 403; user A cannot mutate user B's profile; signup cannot assign admin; role cannot be self-edited.

## Phase 3 — Community domain

**Work:** independent `posts`, `post_comments`, `post_likes`, `post_reposts`, `post_bookmarks`, `follows`; public feed/detail/comment reads; member creation/interactions; sport-category filters and General feed; pagination.  
**Deliverables:** migrations, constraints/indexes, RLS, NestJS module endpoints/DTOs, tests and frontend integration.  
**Verify:** Community General returns all Community categories only; each sport filter works; Archives never appear in Community results; visitors can read but cannot mutate; member interactions persist and are unique.

## Phase 4 — Archives domain and moderation

**Work:** independent `archive_stories`, `archive_comments`, `archive_likes`, `archive_bookmarks`, `archive_reads`; public story feeds/details; member submissions that publish immediately; member interactions; report workflow and admin soft-removal/audit trail.  
**Deliverables:** separate migrations/API/controllers, category filters, report/admin endpoints, RLS and frontend integration.  
**Verify:** visitor can read published stories; visitor cannot submit/interact; member submission is immediately public; General returns all Archive sports only; sport filter is correct; admin can review reports/remove and restore according to policy; removed content is hidden publicly.

## Phase 5 — Events and RSVP capacity

**Work:** events CRUD restricted to admin; public published event list/detail; member RSVP/cancel; atomic capacity check; registration close time if adopted.  
**Deliverables:** migrations, admin endpoints, transactional RPC/service operation, RLS and frontend integration.  
**Verify:** visitor can browse but cannot RSVP; member can RSVP; non-admin cannot manage events; duplicate RSVP is idempotent; concurrent registrations cannot exceed capacity; full event automatically rejects new registrations; cancellation frees capacity.

## Phase 6 — Contact and uploads

**Work:** public contact intake with rate limiting; admin-only enquiry management; Storage bucket/policies; signed uploads for post/story images.  
**Deliverables:** contact persistence, upload endpoint and frontend integration.  
**Verify:** contact messages private; abuse limits active; invalid/oversized files rejected; cross-user upload paths blocked; service key never reaches frontend.

## Phase 7 — Frontend migration and data transition

**Work:** replace localStorage as source of truth; integrate independent Community and Archives APIs/feeds; implement General and sport category controls in both sections; replace simulated auth; show login/signup prompt on protected interactions; connect event capacity/RSVP state; connect Saved Drawer and Global Search to live data. Decide whether local content requires authenticated import.  
**Deliverables:** typed API client, auth context, Community/Archives/Events/Connect integrations, loading/empty/error states and migration decision.  
**Verify:** independent feeds/categories remain separate; public browsing works signed out; protected actions prompt auth; data persists across devices; refresh retains state.

## Phase 8 — Security, regression and release

**Work:** RLS review, report abuse controls, admin audit review, safe logging, integration/e2e tests, backup/restore and deployment config.  
**Deliverables:** test report, security checklist and deployment runbook.  
**Verify:** test visitor/member/admin matrix; exercise RLS using user JWTs; test moderation, capacity concurrency, upload isolation and contact privacy; CI build/e2e pass.

## NestJS module boundaries

| Module | Responsibility |
|---|---|
| `auth` | Supabase token verification, current-user context and role/ownership guards. |
| `profiles` | Profiles and member directory. |
| `posts` | Community posts, comments, likes, reposts, bookmarks and Community feed. |
| `archives` | Archive stories, comments, likes, bookmarks, reads and Archive feed. |
| `reports` | Content reporting and admin review/removal workflow. |
| `events` | Admin event management, public event reads, RSVPs and capacity. |
| `contact` | Public contact intake and admin message handling. |
| `uploads` | Signed Supabase Storage uploads. |
| `supabase` | Shared server-side Supabase client. |
| `health` | Liveness/readiness endpoint. |
| `common` | Shared guards, decorators, filters and helpers as needed. |

Keep domain tables together in their feature modules; do not create one Nest module per join table.

## Definition of done

Every feature has migrations with constraints/indexes, RLS enabled and tested, validated DTOs, ownership/role checks, documented response shapes, unit and e2e coverage, and frontend integration. Public read paths must be tested unauthenticated; protected actions must be tested as visitor, member and admin. RSVP capacity must be verified under concurrency.
