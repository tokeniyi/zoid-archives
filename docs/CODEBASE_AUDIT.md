# ZOID frontend codebase audit

**Audited repository:** [eddy-mfon/Zoid](https://github.com/eddy-mfon/Zoid), `main`  
**Backend repository:** [tokeniyi/zoid-archives](https://github.com/tokeniyi/zoid-archives)  
**Scope:** current source routes for Community, Archives, Events, Connect and authentication.  
**Confirmed scope:** community and archives only; storefront and commerce administration are excluded.

## 1. Executive findings

The frontend is a React 19 + TypeScript single-page application built with Vite and Wouter. `client/src/App.tsx` exposes Community, Archives, Events, Connect and Auth routes. Current content and interactions are primarily browser-state driven, with seed content in TypeScript constants and localStorage persistence. Authentication is simulated: password verification and social OAuth are not implemented. The contact form only displays a success toast.

The backend will replace browser storage as the source of truth. The product requirements now define two distinct publishing spaces:
- **Community:** everyday social posts and conversations.
- **Archives:** longer-form athlete stories and experiences.

They must have independent records, APIs, comments/interactions and feeds. They share a controlled sport-category vocabulary, not a generic content table.

## 2. Architecture and source organization observed

- `client/src/App.tsx`: providers and route registration.
- `client/src/pages/`: Community, Archives, Events, Connect and Auth pages.
- `client/src/contexts/AuthContext.tsx`: simulated user/session and auth modal state.
- `client/src/lib/communityData.ts`: community post/member/event interfaces and seed data.
- `client/src/lib/archiveStories.ts`: archive story types, categories, cover presets and seed stories.
- `client/src/components/community/`: post composer and interaction card.
- `client/src/components/archives/`: spotlight and story reader.
- `client/src/components/SavedDrawer.tsx`: local saved-content reads.
- `client/src/components/GlobalSearchModal.tsx`: searches imported seed arrays.
- `server/index.ts`: Express static-file server, not a domain API.

Observed dependencies include React, TypeScript, Vite, Wouter, Tailwind, Radix UI, Axios, React Hook Form, Zod and Sonner. No NestJS API, Supabase integration or database migrations were found in the inspected frontend source.

## 3. Active feature audit

### Community

Observed in `Community.tsx`, `communityData.ts`, `PostComposer.tsx` and `CommunityPostCard.tsx`.

- Seed posts are loaded from `INITIAL_POSTS`.
- Members can create everyday text/hashtag posts with optional images.
- Post interactions include likes, reposts, bookmarks and comments.
- People/follow state and post/interactions are localStorage-backed.
- Hashtag filtering and trending counts are calculated client-side.

**Backend direction:** dedicated `posts` and `post_comments` tables, plus likes, reposts, bookmarks and follows. Public visitors can read published Community posts and comments. Only authenticated members can create content or interact. Feed category filtering is independent from Archives.

### Archives

Observed in `Archives.tsx`, `archiveStories.ts`, `SpotlightModal.tsx` and `StoryReaderModal.tsx`.

- Stories contain title, author, location, year, category, optional kit/pull quote, read time, content, image, counts and featured metadata.
- Seed stories are hard-coded in `INITIAL_STORIES`.
- UI supports category filtering, search, sorting, bookmarks, reading history, story likes and comments.
- “Tell Your Story” currently adds a submitted story locally and immediately displays it.
- Story state is stored in localStorage, including legacy-key migration.

**Confirmed policy:** only authenticated community members can submit an Archive story. A submission is published immediately. Visitors can browse and read published stories. The single admin can review reports and remove inappropriate content; there is no pre-publication moderator queue. Archive stories remain a separate content model from Community posts.

### Events

Observed in `Events.tsx` and `communityData.ts`.

- Event data is static and includes title, date/time, location, division, spots-left, description and image.
- RSVP/cancel uses a local ID array.
- Remaining capacity is not backed by a server-side transaction.

**Confirmed policy:** visitors can browse published event details; members must authenticate to register. The sole admin creates, edits, publishes, cancels and manages events, including capacity. Registration must close automatically when confirmed RSVPs reach capacity. The server/database, not the browser, determines availability.

### Connect / contact

The form collects name, email, topic and message, validates required fields client-side and displays a success toast. It does not persist enquiries.

**Backend direction:** public contact submission, validation, rate limiting and private admin access to messages.

### Authentication and profiles

Observed in `Auth.tsx`, `AuthModal.tsx` and `AuthContext.tsx`.

- Login accepts email/password but the current context only checks for a non-empty email.
- Signup creates a browser-side profile.
- Session data is stored in localStorage.
- Google/Apple buttons simulate signup and are not real OAuth.
- UI auth gating is inconsistent.

**Backend direction:** Supabase Auth, verified access tokens and a profile linked to `auth.users.id`. Visitors are an unauthenticated access state, not a persisted role. Authenticated accounts have either `member` or `admin` role. There is exactly one admin account. The admin role must be assigned through trusted provisioning, never through public signup or profile updates.

## 4. Shared category vocabulary and independent feeds

Both spaces use the same category values:
- `general`
- `football`
- `basketball`
- `baseball`
- `track`

Each space has its own General feed. General means **all content in that space regardless of its sport category**; it is not a stored sport category. Sport filters return only records tagged with that sport. New Community posts and Archive stories require one sport category (or an explicitly agreed default) at creation.

The database should store only the four sport values on content rows. The API accepts `category=general` as the unfiltered feed view and accepts a sport value to filter. Community and Archive endpoints query separate tables and never merge their records.

## 5. Data and persistence inventory

| Data | Current source | Backend target |
|---|---|---|
| Community posts | `INITIAL_POSTS`, localStorage | `posts` |
| Post comments | Nested post object | `post_comments` |
| Post likes/reposts/bookmarks | localStorage | `post_likes`, `post_reposts`, `post_bookmarks` |
| Follows | localStorage | `follows` |
| Archive stories | `INITIAL_STORIES`, localStorage | `archive_stories` |
| Archive comments | Nested story object | `archive_comments` |
| Archive likes/bookmarks/reads | localStorage | `archive_likes`, `archive_bookmarks`, `archive_reads` |
| Content reports | Not observed | `content_reports` |
| Events | Static constants | `events` |
| RSVPs | localStorage | `event_rsvps` |
| Contact enquiries | Not persisted | `contact_messages` |
| Identity/session | Simulated localStorage | Supabase Auth + `profiles` |
| Uploaded images | Browser data URLs | Supabase Storage object paths |

## 6. Access-control model

| Capability | Visitor | Member | Sole admin |
|---|---:|---:|---:|
| Read public Community feed/posts | Yes | Yes | Yes |
| Read public Archive stories | Yes | Yes | Yes |
| Read published Events | Yes | Yes | Yes |
| Create Community post | No | Yes | Yes |
| Submit Archive story (publish immediately) | No | Yes | Yes |
| Like/comment/repost/bookmark/follow | No | Yes | Yes |
| RSVP for an event | No | Yes | Yes |
| Report content | No account action; public reporting policy to be decided | Yes | Yes |
| Create/edit/manage events and capacity | No | No | Yes |
| Review reports and remove content | No | No | Yes |
| Administer accounts/content | No | No | Yes |

A visitor can fetch public resources without a token. Protected mutations require a valid Supabase access token and a member/admin account. Authentication and authorization are separate checks: a valid token proves identity; role/ownership/policy checks determine permission. UI prompts visitors to log in or sign up when they attempt a protected action, while API returns 401 for no/invalid token and 403 for authenticated but unauthorized callers.

## 7. Additional backend requirements

- Public reads must expose only published/visible records and safe profile fields.
- Add report records for both `post` and `archive_story` targets, with reason, optional details, reporter and status. Admin-only report review.
- Admin removal should use soft removal/status and preserve an audit trail; avoid hard-deleting evidence by default.
- Enforce the one-admin invariant operationally: provision one trusted admin identity, do not offer role selection at signup, and restrict role changes to controlled server/database administration.
- RSVP capacity enforcement must be atomic under concurrent requests.
- Feed reads need stable cursor pagination and category indexes.
- Public contact submission needs abuse controls.
- Keep Supabase service-role credentials server-side only.

## 8. Remaining decisions / recommendations

The major policy questions are resolved. Recommended items still needing product confirmation:
1. Should public visitors be able to submit content reports, or should reporting require an account? A public report endpoint can reduce friction but needs stronger rate limiting/abuse controls.
2. Should admin-removed content be soft-hidden with a reason and audit history? Recommended: yes.
3. Should event registrations close only at capacity, or also at a configured registration deadline? Recommended: support an optional `registration_closes_at`.
4. What should happen when a member cancels an RSVP? Recommended: immediately free the place; no waitlist unless requested.
5. Should content authors be able to edit or delete their own published posts/stories? Recommended: allow owner edits/deletes with audit metadata, while admin retains removal authority.
6. Which profile fields are public/editable? Never expose email/phone in public profile responses by default.
7. Are Google/Apple OAuth providers required at launch, or is email/password sufficient?
8. Does existing browser-local content need a one-time authenticated import, or is it demo state?

## 9. Audit limitations

This is a source audit, not runtime QA. Repository files were inspected through GitHub; no local install, browser session, Supabase project or production credentials were available. Runtime behavior and deployed services are not certified. Legacy storefront/admin documentation is excluded by the project owner's scope decision.
