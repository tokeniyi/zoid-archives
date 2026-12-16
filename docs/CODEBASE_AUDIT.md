# ZOID frontend codebase audit

**Audited repository:** [eddy-mfon/Zoid](https://github.com/eddy-mfon/Zoid), `main`  
**Backend repository:** [tokeniyi/zoid-archives](https://github.com/tokeniyi/zoid-archives)  
**Scope:** Community, Archives, Events, Connect and authentication. Storefront/commerce is excluded.

## Executive findings

The frontend is a React + TypeScript SPA built with Vite and Wouter. Routes cover Community, Archives, Events, Connect and Auth. Content and interactions are currently driven largely by TypeScript seed data and localStorage. Authentication is simulated; the contact form does not persist enquiries. No existing NestJS API, Supabase integration or migrations were found in inspected source.

The backend will replace browser storage as source of truth. Community and Archives are separate publishing spaces:
- **Community:** everyday posts, updates and conversations.
- **Archives:** longer-form athlete stories and experiences.

They require independent records, APIs, feeds, comments and interactions. They share the same sport category vocabulary only.

## Source organization observed

- `client/src/App.tsx`: providers and routes.
- `client/src/pages/`: Community, Archives, Events, Connect and Auth.
- `client/src/contexts/AuthContext.tsx`: simulated session/auth modal state.
- `client/src/lib/communityData.ts`: community post/member/event interfaces and seed data.
- `client/src/lib/archiveStories.ts`: Archive story types and seed data.
- `client/src/components/community/`: post composer and interaction card.
- `client/src/components/archives/`: story reader and spotlight.
- `client/src/components/SavedDrawer.tsx`: locally saved content.
- `client/src/components/GlobalSearchModal.tsx`: searches imported seed arrays.
- `server/index.ts`: Express static-file server, not a domain API.

Observed dependencies include React, TypeScript, Vite, Wouter, Tailwind, Radix UI, Axios, React Hook Form, Zod and Sonner.

## Feature findings and backend direction

### Community
Seed posts load from `INITIAL_POSTS`. Members create everyday text/hashtag posts with optional images. Likes, reposts, bookmarks, comments and follows are localStorage-backed. Backend: `posts`, `post_comments`, `post_likes`, `post_reposts`, `post_bookmarks`, `follows`. Public reads; authenticated member writes. Authors may edit/delete their own posts; admin retains moderation authority.

### Archives
Stories contain title, author, location, year, category, optional kit/pull quote, content, image and featured metadata. Seed stories load from `INITIAL_STORIES`. UI supports category filtering, search, sorting, bookmarks, reading history, likes and comments. “Tell Your Story” currently adds a story locally and displays it immediately.

Confirmed policy: only signed-in members can submit; successful submissions publish immediately. Visitors can read published stories. Authors may edit/delete their own stories. Admin can review reports and remove inappropriate content; no pre-publication approval queue. Archive stories are not Community posts.

### Events
Event data is static; RSVP/cancel is stored locally and capacity is not transactionally enforced. Visitors can browse published event details. Registration mode must be configurable per event by the sole admin through `registration_required` (default `true`). For required-registration events, signed-in members RSVP, capacity closes registration, and cancelling a confirmed RSVP immediately releases the place; capacity enforcement must be atomic on the server. For events with `registration_required = false`, members may attend without an RSVP and RSVP controls/operations are unavailable.

### Connect
Contact form validates client-side and displays a success toast but does not persist. Backend direction: public contact submission with validation/rate limiting and private admin access.

### Authentication and profiles
Current login only checks non-empty email; signup/session are browser-side; Google/Apple buttons are simulations. Launch authentication is **email/password through Supabase Auth**. Use Supabase-managed email delivery for confirmation and password-reset messages; social OAuth is not in the launch scope. Supabase Auth owns credentials/sessions; `profiles.id` links to `auth.users.id`.

## Independent category feeds

Both sections use sport categories:
- `football`
- `basketball`
- `baseball`
- `track`

Each section has its own General feed. General means all categories within that section and is not stored on content records. Sport filters return only the selected sport within that section. API endpoints query separate tables and never merge Community and Archive content.

## Data inventory

| Data | Current source | Backend target |
|---|---|---|
| Community posts/comments/interactions | Seed data and localStorage | `posts`, `post_comments`, `post_likes`, `post_reposts`, `post_bookmarks` |
| Follows | localStorage | `follows` |
| Archive stories/comments/interactions | Seed data and localStorage | `archive_stories`, `archive_comments`, `archive_likes`, `archive_bookmarks`, `archive_reads` |
| Reports/admin actions | Not observed | `content_reports`, `admin_audit_logs` |
| Events/RSVPs | Static data/localStorage | `events` (`registration_required` per event), `event_rsvps` only for required-registration events |
| Contact enquiries | Not persisted | `contact_messages` |
| Identity/session | Simulated localStorage | Supabase Auth + `profiles` |
| Images | Browser data URLs | Supabase Storage paths |

## Access-control matrix

| Capability | Visitor | Member | Sole admin |
|---|---:|---:|---:|
| Read published Community, Archives, Events | Yes | Yes | Yes |
| Create Community post / Archive story | No | Yes | Yes |
| Edit/delete own post or story | No | Yes | Yes |
| Like/comment/repost/bookmark/follow | No | Yes | Yes |
| RSVP/cancel own RSVP | No | Yes, only when event registration is required | Yes, only when event registration is required |
| Create/edit/manage events and capacity | No | No | Yes |
| Review reports/remove content | No | No | Yes |

Visitor is an unauthenticated state, not a persisted role. Signed-in roles are `member` and `admin`. Public GET routes do not require a token. Protected actions require a valid Supabase access token and role/ownership authorization. UI prompts visitors to log in/sign up; API returns 401 for missing/invalid credentials and 403 for authenticated but unauthorized callers. Exactly one admin is provisioned through trusted operations; signup cannot choose a role.

## Additional requirements

- Public responses expose only published/visible content and safe profile fields; never expose email/phone publicly by default.
- Reports target Community posts or Archive stories. Admin-only review; soft removal and audit history are recommended.
- RSVP capacity must be concurrency-safe for events requiring registration; cancellation frees a confirmed place immediately. Events with registration disabled do not require or accept RSVPs.
- Public contact intake needs abuse controls.
- Supabase service-role key remains server-side.
- Owner edits/deletes apply to their own Community posts and Archive stories; enforce ownership in NestJS and RLS. Prefer soft deletion/status transition to preserve moderation/audit context.

## Remaining product decisions

1. Should visitors be allowed to report content, or should reporting require an account? Public reporting reduces friction but needs stronger abuse controls.
2. Which profile fields are public/editable? Email and phone should remain private by default.
3. Should events support an optional registration closing date in addition to capacity? Recommended; this remains separate from the confirmed per-event choice to require or not require registration.
4. Is a waitlist needed? Excluded initially.
5. Does existing browser-local content need a one-time authenticated import, or is it demo state?
6. Should comment authors also be able to edit/delete their own comments? This is distinct from the confirmed post/story ownership policy.

## Audit limitations

This is a source audit, not runtime QA. No local install, browser session, Supabase project or production credentials were available. Runtime/deployed behaviour is not certified. Legacy storefront/admin documentation is excluded by the project owner's scope decision.
