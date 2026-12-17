# REST API contract

Base path: `/api/v1`. JSON bodies; timestamps ISO-8601 UTC; UUID resource IDs. This document defines the API contract and implementation requirements.

## Access and authentication

- Public reads: published Community posts, Archive stories, Events and safe public profile fields; no access token required.
- Member actions: valid Supabase access token and member role.
- Admin actions: valid token and admin role.
- Visitor is not a stored role. Protected action without a valid token returns 401; insufficient role/ownership returns 403. Frontend should prompt login/signup on 401.
- NestJS verifies Supabase access tokens; actor ID comes from verified identity, never request body.
- Launch sign-in is email/password through Supabase Auth. Supabase handles credential storage, sessions, email confirmation and password-reset email delivery. Social OAuth (Google/Apple) is not included at launch.
- Signup always creates a member. The sole admin is provisioned out-of-band; users cannot self-assign roles.

## Conventions

- Lists: `{ data, pagination }`; single resource: `{ data }`.
- Cursor pagination `?limit=20&cursor=<opaque_cursor>`; default 20, maximum 50.
- Status codes: 400 validation, 401 unauthenticated, 403 forbidden, 404 not found, 409 conflict/capacity, 429 rate limited.
- Interaction writes are idempotent.
- Feed category values: `general`, `football`, `basketball`, `baseball`, `track`. General is query-only; content requires one sport category.

## Health and auth

| Method | Path | Auth | Purpose |
|---|---|---|---|
| GET | `/health` | Public | Liveness check for the NestJS process only. Returns `200` while the process responds. |
| GET | `/health/ready` | Public | Readiness check for NestJS, Supabase Auth API and the Supabase Data API/database. Returns `200` only when all checks pass; otherwise `503`. |
| GET | `/auth/me` | Required | Verified identity and application profile/role. |

`GET /health` is deliberately a liveness probe and remains independent of external services. `GET /health/ready` independently checks Supabase Auth (`/auth/v1/health`) and the Supabase Data API (`/rest/v1/`, which requires database schema introspection). It reports each result separately alongside the NestJS process status. The response never includes credentials, raw upstream response bodies or internal exception details. Failed checks are logged server-side; the response contains a stable, non-sensitive message. Each dependency probe has a five-second timeout.

Supabase client handles email/password signup, sign-in, sign-out, refresh, email confirmation and password reset. Frontend uses public anon key; backend verifies access tokens. No custom password store or parallel application JWT.

## Profiles and follows

| Method | Path | Auth | Purpose |
|---|---|---|---|
| GET | `/profiles/:profileId` | Public | Safe public fields only. |
| GET | `/profiles` | Public | Search/list members. |
| GET | `/profiles/:profileId/followers` | Public | Followers. |
| GET | `/profiles/:profileId/following` | Public | Following. |
| GET | `/profiles/me` | Required | Own profile. |
| PATCH | `/profiles/me` | Required | Update allowed fields. |
| PUT/DELETE | `/profiles/:profileId/follow` | Member | Follow/unfollow. |

Never expose email/phone in public profiles. Role and verification are not user-editable.

## Community — everyday posts

| Method | Path | Auth | Purpose |
|---|---|---|---|
| GET | `/posts` | Public | Community-only feed; category/tag/author/cursor filters. |
| GET | `/posts/:postId` | Public | Visible post details. |
| GET | `/posts/:postId/comments` | Public | Visible comments. |
| POST | `/posts` | Member | Create post. |
| PATCH | `/posts/:postId` | Member owner | Edit own post. |
| DELETE | `/posts/:postId` | Member owner / Admin | Delete own post or admin-remove. |
| POST | `/posts/:postId/comments` | Member | Comment. |
| PUT/DELETE | `/posts/:postId/like` | Member | Like/unlike. |
| PUT/DELETE | `/posts/:postId/repost` | Member | Repost/remove repost. |
| PUT/DELETE | `/posts/:postId/bookmark` | Member | Bookmark/remove bookmark. |
| GET | `/bookmarks/posts` | Member | Own saved posts. |

Example create/update fields:

```json
{
  "content": "Community update",
  "category": "football",
  "hashtags": ["#ZoidCommunity"],
  "imagePath": "posts/<user-id>/<object-name>.webp"
}
```

Owner checks apply to edits/deletes; author ID and moderation status cannot be spoofed. Deletion should default to a soft-delete transition. `GET /posts?category=general` returns all visible Community posts only.

## Archives — long-form athlete stories

| Method | Path | Auth | Purpose |
|---|---|---|---|
| GET | `/archives` | Public | Archive-only published feed; category/query/sort/cursor filters. |
| GET | `/archives/:storyId` | Public | Published story. |
| GET | `/archives/:storyId/comments` | Public | Visible comments. |
| POST | `/archives/submissions` | Member | Submit story; immediately published. |
| PATCH | `/archives/:storyId` | Member owner | Edit own story. |
| DELETE | `/archives/:storyId` | Member owner / Admin | Delete own story or admin-remove. |
| POST | `/archives/:storyId/comments` | Member | Comment. |
| PUT/DELETE | `/archives/:storyId/like` | Member | Like/unlike. |
| PUT/DELETE | `/archives/:storyId/bookmark` | Member | Bookmark/remove bookmark. |
| PUT | `/archives/:storyId/read` | Member | Record reading history. |
| GET | `/bookmarks/archives` | Member | Own saved stories. |
| GET | `/archives/reading-history` | Member | Own reading history. |

Submission fields include title, location, year, category, optional kit/pull quote, content and cover image path. Server derives author from token and sets status to published. Client cannot choose another author or moderation state. Owner may later edit/delete; public reads immediately reflect a successful submission. `GET /archives?category=general` returns all visible Archive stories only.

## Archives — long-form athlete stories

| Method | Path | Auth | Purpose |
|---|---|---|---|
| GET | `/archives` | Public | Published Archive-only feed; category/query/sort/cursor filters. |
| GET | `/archives/:storyId` | Public | Published story details. |
| GET | `/archives/:storyId/comments` | Public | Visible comments. |
| POST | `/archives/submissions` | Member | Submit and immediately publish a story. |
| PATCH | `/archives/:storyId` | Member owner | Edit own story. |
| DELETE | `/archives/:storyId` | Member owner / Admin | Soft-delete own story or admin-remove. |
| POST | `/archives/:storyId/comments` | Member | Comment. |
| PUT/DELETE | `/archives/:storyId/like` | Member | Like/unlike. |
| PUT/DELETE | `/archives/:storyId/bookmark` | Member | Bookmark/remove bookmark. |
| PUT | `/archives/:storyId/read` | Member | Record reading history. |
| GET | `/bookmarks/archives` | Member | Own saved stories. |
| GET | `/archives/reading-history` | Member | Own reading history. |

Submission accepts `title`, `location`, `storyYear`, `category`, optional `kit`/`pullQuote`, `content` and `coverImagePath`. The server derives author identity from the verified token; database defaults publish the story immediately. The client cannot set author, status or featured state. Cover image paths must be within `archives/<user-id>/...`. `category=general` returns all Archive sport categories and never Community posts.

## Reports and moderation

| Method | Path | Auth | Purpose |
|---|---|---|---|
| POST | `/reports` | Member | Report a published Community post or Archive story. |
| GET | `/admin/reports` | Admin | Review reports. |
| PATCH | `/admin/reports/:reportId` | Admin | Resolve/dismiss/action report. |
| POST | `/admin/content/:contentType/:contentId/remove` | Admin | Soft-remove with reason and audit record. |
| POST | `/admin/content/:contentType/:contentId/restore` | Admin | Restore if policy allows; audit action. |

Content type is `post` or `archive_story`. Normal moderation does not hard-delete evidence. Admin remove/restore and report-review transitions run through server-only database functions that write the corresponding audit record in the same transaction. Audit records are inaccessible to browser roles.

## Events and RSVPs

| Method | Path | Auth | Purpose |
|---|---|---|---|
| GET | `/events` | Public | Published events and availability. |
| GET | `/events/:eventId` | Public | Event details. |
| POST | `/admin/events` | Admin | Create event, registration mode and registration settings. |
| PATCH | `/admin/events/:eventId` | Admin | Edit event, registration mode/capacity/deadline/status. |
| DELETE | `/admin/events/:eventId` | Admin | Cancel/unpublish (prefer status transition). |
| PUT | `/events/:eventId/rsvp` | Member | Register. |
| DELETE | `/events/:eventId/rsvp` | Member | Cancel own RSVP. |
| GET | `/events/:eventId/rsvp/me` | Member | Own RSVP. |

Every event exposes `registrationRequired` in its public representation. Admins choose this per event when creating or updating it. Existing events and newly created events default to `true` to preserve the current RSVP-required behaviour.

When `registrationRequired: true`, members must RSVP to register. Capacity counts confirmed RSVPs; registration closes at capacity or at the optional `registrationClosesAt` deadline. Registration must be atomic and return 409 if full, cancelled, unpublished or past the registration deadline. Cancelling a confirmed RSVP immediately releases the place. No waitlist initially.

When `registrationRequired: false`, members may attend without registering. The event remains publicly readable, but RSVP registration and cancellation are not available for it; RSVP write attempts return `409 REGISTRATION_NOT_REQUIRED`. RSVP capacity and registration-deadline checks do not apply to these events. The event response still includes `registrationRequired: false` so clients can hide RSVP controls and explain that registration is not needed.

## Contact and uploads

| Method | Path | Auth | Purpose |
|---|---|---|---|
| POST | `/contact/messages` | Public | Validate and persist enquiry with rate limiting. |
| GET | `/admin/contact/messages` | Admin | Read enquiries. |
| PATCH | `/admin/contact/messages/:messageId` | Admin | Update status. |
| POST | `/uploads/sign` | Member | Create signed Supabase Storage upload target. |

Validate MIME/size, generate paths server-side and prevent cross-user writes. Store object paths, not base64 blobs.

## Implementation notes

Do not use a global auth guard on the whole API. Public GET routes remain token-optional; protect only mutations and private resources. Enforce role and ownership in NestJS and RLS. Public profile projections must exclude email/phone.


Readiness response example (all checks pass):

```json
{
  "status": "ok",
  "checks": {
    "nestjs": { "status": "ok" },
    "supabase": { "status": "ok" },
    "database": { "status": "ok" }
  },
  "timestamp": "2026-12-16T10:00:00.000Z"
}
```

When either dependency check fails, the endpoint returns `503 Service Unavailable`, sets the overall status to `error`, and marks only the failed component(s) as `error`. The NestJS check remains `ok` whenever the handler is able to respond.

The `supabase` check represents the Supabase Auth API; the `database` check represents the Data API's ability to introspect the configured database schema. These are independent probes.
