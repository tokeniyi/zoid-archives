# ZOID frontend codebase audit

**Audited repository:** [eddy-mfon/Zoid](https://github.com/eddy-mfon/Zoid), `main`  
**Backend repository:** [tokeniyi/zoid-archives](https://github.com/tokeniyi/zoid-archives)  
**Scope:** current source routes for community, archives, events, connect and authentication.  
**Confirmed scope:** community and archives only; storefront and commerce administration are excluded.

## 1. Executive findings

The frontend is a React 19 + TypeScript single-page application built with Vite and Wouter. `client/src/App.tsx` exposes `/`, `/community`, `/archives`, `/events`, `/connect`, `/auth`, `/login` and `/signup`. The root and unknown routes resolve to Community.

The active community experience is client-state driven. Posts, likes, reposts, bookmarks, follows and event RSVPs are stored in browser localStorage. Archive stories, likes, bookmarks and reading history are also local. Seed content comes from TypeScript constants. The contact form only shows a success toast. Authentication is simulated in the browser: password arguments are not checked and the session is stored in localStorage. Google/Apple actions simulate signup; they are not OAuth integrations.

The repo contains legacy storefront/admin documentation and commerce source files. They are not evidence that commerce belongs in this backend. The project owner explicitly excluded that functionality.

## 2. Architecture and technology

### Source organization observed

- `client/src/App.tsx`: provider composition, route registration, global search, saved drawer, auth modal and error boundary.
- `client/src/pages/`: Community, Archives, Events, Connect and Auth pages.
- `client/src/contexts/AuthContext.tsx`: simulated user/session and auth modal state.
- `client/src/contexts/ThemeContext.tsx`: presentation theme.
- `client/src/contexts/ShopContext.tsx`: storefront cart state; out of scope.
- `client/src/lib/communityData.ts`: community post/member/event interfaces and seed data.
- `client/src/lib/archiveStories.ts`: archive story types, categories, cover presets and seed stories.
- `client/src/components/community/`: post composer and interaction card.
- `client/src/components/archives/`: spotlight and story reader modals.
- `client/src/components/SavedDrawer.tsx`: reads saved stories/posts from localStorage.
- `client/src/components/GlobalSearchModal.tsx`: searches imported seed arrays, not server data.
- `server/index.ts`: Express static-file server for frontend build; not a domain API.

### Dependencies observed

React 19, TypeScript, Vite 7, Wouter, Tailwind CSS 4, Radix UI, lucide-react, Framer Motion/GSAP, Axios, React Hook Form, Zod, Sonner and Recharts appear in the root package manifest. Package manager is pnpm. No NestJS app, Supabase client, API client layer or database migrations were found in the inspected source.

## 3. Active feature audit

### Community feed

Observed in `Community.tsx`, `communityData.ts`, `PostComposer.tsx` and `CommunityPostCard.tsx`.

- Feed begins with `INITIAL_POSTS`; users create text/hashtag posts with optional images.
- Post fields include author display data, category, content, hashtags, image, like/repost counts and nested comments.
- Users can like, repost, bookmark and delete their locally-created posts; comments are appended to the post object.
- Hashtag filtering and trending counts are calculated in the browser.
- People tab uses a fixed `TOP_MEMBERS` list. Follow state is a local member-ID list.
- Post records and each interaction list are persisted separately in localStorage.

**Backend:** persistent posts/comments; normalized likes, reposts, bookmarks and follows; profile/member reads; server-side feed filtering and pagination. Enforce ownership in API/database, not UI flags.

### Archives

Observed in `Archives.tsx`, `archiveStories.ts`, `SpotlightModal.tsx` and `StoryReaderModal.tsx`.

- Story fields: title, author, location, year, category, optional kit/pull quote, read time, content, image, likes, comments, featured and user-submitted flags.
- Seed stories are hard-coded in `INITIAL_STORIES`.
- Users filter by category, search title/content/author/year/kit, sort newest/liked/discussed/chronological, and filter saved stories.
- Users open a spotlight, read the full story, like, bookmark and comment.
- “Tell Your Story” collects title, author, category, cover image and content; current handler adds it locally and immediately displays it.
- Archive stories, likes, bookmarks and read history are localStorage-backed; legacy v1/v2 story keys are migrated into the current list.

**Backend:** story records, submissions, comments, likes, bookmarks and read history. Preserve current metadata and filtering. Publication/moderation state is not represented in the current UI and requires a decision.

### Events

Observed in `Events.tsx` and `communityData.ts`.

- Three event records are hard-coded with title, date, time, location, division, spots-left count, description and image.
- RSVP/cancel is a local ID-array operation using `zoid_community_rsvps_v1`.
- Remaining spots are derived from the static seed count and this browser's RSVP state.

**Backend:** event reads and unique user/event RSVPs. Capacity/availability must be server-computed and concurrency-safe. Event management permissions are not exposed by the active page.

### Connect / contact

Observed in `Connect.tsx`.

- Form fields: name, email, topic and message.
- Topics: Athlete Collaboration, Archive Kit Submission, Community Run / Event, General Inquiry.
- Required-field checks run before a success toast; no API call or persistence occurs.

**Backend:** public contact submission with validation, spam/rate limiting and restricted staff access to enquiries.

### Authentication and profiles

Observed in `Auth.tsx`, `AuthModal.tsx` and `AuthContext.tsx`.

- Login accepts email/password in the UI, but the context only checks non-empty email; it does not verify password.
- Signup creates a browser-side profile with name, email, phone and generated ID.
- User/session data is written to `zoid_user_session_v1`.
- Google/Apple buttons call local signup with fabricated identities; no OAuth callback/provider token flow exists.
- Simulated profile fields include id, name, email, phone, createdAt, orders and wishlist. Commerce-only orders/wishlist are excluded.
- Community mutations sometimes fall back to “ZOID Member”; auth gating is not consistent across pages.

**Backend:** Supabase Auth, verified access tokens, profile row keyed to `auth.users.id`, and authorization for every mutation. Enable social auth only when configured and wired as real OAuth.

## 4. Data and persistence inventory

| Data | Current source | Backend target |
|---|---|---|
| Posts | `INITIAL_POSTS`, `zoid_community_posts_v2` | `posts` |
| Post comments | Nested post object | `post_comments` |
| Post likes | `zoid_community_likes_v1` | `post_likes` |
| Reposts | `zoid_community_reposts_v1` | `post_reposts` |
| Post bookmarks | `zoid_community_bookmarks_v1` | `post_bookmarks` |
| Follows | `zoid_community_following_v1` | `follows` |
| RSVPs | `zoid_community_rsvps_v1` | `event_rsvps` |
| Archive stories | `INITIAL_STORIES`, `zoid_archive_stories_v4`, legacy v1/v2 | `archive_stories` |
| Archive comments | Nested story object | `archive_comments` |
| Archive likes | `zoid_archive_likes_v1` | `archive_likes` |
| Archive bookmarks | `zoid_archive_bookmarks_v1` | `archive_bookmarks` |
| Reading history | `zoid_archive_read_v1` | `archive_reads` |
| Contact enquiries | Not persisted | `contact_messages` |
| Auth identity/session | `zoid_user_session_v1` | Supabase Auth + `profiles` |
| Uploaded post image | FileReader data URL | Supabase Storage object path/URL |
| Preset covers | Static frontend assets | Keep static unless migration is required |

SavedDrawer reads local bookmark IDs and story/post arrays, then listens for a custom browser event. Replace it with API-backed queries/invalidation. Global search currently searches seed arrays only and must be connected to live data.

## 5. Required API capabilities

See [API_CONTRACT.md](./API_CONTRACT.md) for routes and payloads. Required capabilities: profile retrieval/update; public feed/story/event reads; authenticated post/story creation and comments; idempotent likes/reposts/bookmarks/follows; RSVP create/cancel with capacity enforcement; archive submission/moderation; contact submission; secure upload authorization.

Protected writes must derive actor identity from a verified Supabase access token. Never accept client-supplied `user_id` as proof of identity.

## 6. Security requirements

localStorage is not an authorization boundary. The backend must verify Supabase access tokens; use `auth.uid()`-aware RLS; enforce owner checks; prevent self-assignment of roles/verification; enforce unique interactions; validate image MIME/size/path; rate-limit public contact submissions; and keep the service-role secret server-only.

## 7. Unresolved product questions

1. Should archive submissions publish immediately or enter moderator review?
2. Which roles exist (member/moderator/admin), and who can verify members, moderate content or manage events?
3. Who manages events, how is capacity set, and should cancellation deadlines/waitlists exist?
4. Which profile fields are editable/required (username, avatar, bio, phone, location, specialty, verification)?
5. Can visitors read feed, stories and events without signing in? Current pages render without an auth gate.
6. Are Google/Apple providers required at launch, or is email/password sufficient?
7. Is browser-local user content real data that needs an explicit export/import, or only demo/local state?
8. Should archive comments require authenticated profiles? Current UI accepts a typed display name.
9. Who can read/respond to contact enquiries, and are email notifications required?

## 8. Audit limitations

This is a source-code audit, not live runtime QA. Repository source was read through GitHub APIs; no local install, browser session, Supabase project, production credentials or test environment was available. Therefore runtime behavior, deployed services and production data were not certified. The legacy `client/PROJECT_WORK_SUMMARY.md` describes storefront/admin functionality inconsistent with current active routes; the project owner explicitly excluded it.
