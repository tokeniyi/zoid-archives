# REST API contract

Base path: `/api/v1`. JSON bodies; timestamps ISO-8601 UTC; UUID resource IDs. This document defines the API contract and implementation requirements.

## Access and authentication

- Public reads: published Community posts, Archive stories, Events and safe public profile fields; no access token required.
- Community and Archive list/detail reads also accept an optional bearer token for viewer-specific engagement state. If supplied, the token must be valid; invalid or expired tokens return 401. Anonymous reads remain available.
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
- Stored Community and Archive category values are fixed to `football`, `basketball`, `baseball` and `track`. `general` is query-only and is never stored.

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

Never expose email/phone in public profiles. Role and verification are not user-editable. Profile responses expose `username`, `displayName`, `avatarUrl`, `coverUrl`, `bio`, `location`, `specialty`, `isVerified` and `createdAt` (the join date); `GET /profiles/me` and `PATCH /profiles/me` responses additionally include `email`, `phone`, `role`, `updatedAt` and `favoriteSports` (owner-only; also returned by `GET /auth/me`). `PATCH /profiles/me` accepts `username`, `displayName`, `avatarUrl`, `cover`, `bio`, `phone`, `location`, `specialty` and `favoriteSports`; at least one editable field is required and a duplicate username returns `409`. `cover` is either a frontend gradient preset, a canonical `zoid-media` public URL for a verified object in `covers/<verified-user-id>/...`, or an empty string to clear the cover (stored as SQL `NULL`).

`favoriteSports` (Item 3 — sports preferences) is a list of canonical display names from the supported sport list (`Football`, `Basketball`, `Tennis`, `Table Tennis`, `Athletics`, `Boxing`, `Cricket`, `Rugby`, `Volleyball`, `Golf`, `Swimming`, `Baseball`, `Formula 1`, `Cycling`, `Badminton`, `Hockey`, `Wrestling`, `Gymnastics`, `MMA`, `Handball`): at most 20 entries, each validated by `@IsIn(PROFILE_SPORTS, { each: true })`, stored normalized (trimmed, canonical casing, de-duplicated) in `profiles.favorite_sports`. An empty array clears the preferences; members who never picked any sports have an empty list. These preference labels are distinct from the stored content category slugs below; they personalize the frontend feed ordering today and will drive the personalized feed in the feed-filtering item.

## Sport categories

Both Community and Archives accept only these stored category slugs: `football`, `basketball`, `baseball` and `track`. `general` is a query-only feed filter. Frontend labels are presentation groups, not API values: `ZOID SPORTS` maps to `football` and `baseball`, `ZOID TRACK` maps to `track`, and `ZOID COURT` maps to `basketball`. Requests and persisted records must use the canonical backend slug.

## Community — everyday posts

| Method | Path | Auth | Purpose |
|---|---|---|---|
| GET | `/posts` | Public | Community-only feed; category/tag/author/cursor filters. |
| GET | `/posts/:postId` | Public | Visible post details. |
| GET | `/posts/:postId/comments` | Public + optional bearer | Paginated top-level comments with reply/like metadata; invalid supplied token returns 401. |
| POST | `/posts` | Member | Create post. |
| PATCH | `/posts/:postId` | Member owner | Edit own post. |
| DELETE | `/posts/:postId` | Member owner / Admin | Delete own post or admin-remove. |
| POST | `/posts/:postId/comments` | Member | Create a top-level comment or one-level reply with optional `parentId`. |
| GET | `/posts/:postId/comments/:commentId/replies` | Public + optional bearer | Paginated replies for one top-level comment. |
| DELETE | `/posts/:postId/comments/:commentId` | Comment owner | Soft-delete own comment or reply. |
| PUT/DELETE | `/posts/:postId/comments/:commentId/like` | Member | Like/unlike a comment or reply. |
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
| GET | `/archives` | Public + optional bearer | Published Archive-only feed; optional `authorId`, category/query/sort/cursor filters. Invalid supplied tokens return 401. |
| GET | `/archives/:storyId` | Public | Published story details. |
| GET | `/archives/:storyId/comments` | Public + optional bearer | Paginated top-level comments with reply/like metadata; invalid supplied token returns 401. |
| POST | `/archives/submissions` | Member | Submit and immediately publish a story. |
| PATCH | `/archives/:storyId` | Member owner | Edit own story. |
| DELETE | `/archives/:storyId` | Member owner / Admin | Soft-delete own story or admin-remove. |
| POST | `/archives/:storyId/comments` | Member | Create a top-level comment or one-level reply with optional `parentId`. |
| GET | `/archives/:storyId/comments/:commentId/replies` | Public + optional bearer | Paginated replies for one top-level comment. |
| DELETE | `/archives/:storyId/comments/:commentId` | Comment owner | Soft-delete own comment or reply. |
| PUT/DELETE | `/archives/:storyId/comments/:commentId/like` | Member | Like/unlike a comment or reply. |
| PUT/DELETE | `/archives/:storyId/like` | Member | Like/unlike. |
| PUT/DELETE | `/archives/:storyId/bookmark` | Member | Bookmark/remove bookmark. |
| PUT | `/archives/:storyId/read` | Member | Record reading history. |
| GET | `/bookmarks/archives` | Member | Own saved stories. |
| GET | `/archives/reading-history` | Member | Own reading history. |

Submission accepts `title`, `location`, `storyYear`, `category`, optional `kit`/`pullQuote`, `content` and an optional `coverImagePath`. The server derives author identity from the verified token; database defaults publish the story immediately. The client cannot set author, status or featured state. The current database status constraint permits `published`, `deleted` and `removed`; `draft`, `pending` and `rejected` are not valid Archive statuses in this schema. Public list reads explicitly require `status=published` and `deleted_at IS NULL`. When supplied, a cover image path must identify a non-empty object within `archives/<user-id>/...`; blank paths, directory-only paths, traversal paths and another member's namespace are rejected. Omitting the field stores SQL `NULL`. `category=general` returns all Archive sport categories and never Community posts. `authorId=<profile-uuid>` restricts the public feed to that author's published, non-deleted stories; an unknown valid UUID returns an empty page. The author filter composes with category, title search, sort and cursor pagination. The API validates path syntax and member namespace but does not verify that the Storage object exists. Clients obtain signed uploads through `POST /uploads/sign`. Sharing is client-side through the public story URL; there is no server-side share counter or share event endpoint.

## Community and Archive engagement metadata

The following public responses include `likeCount`, `commentCount` and `likedByMe` on each returned post or story:

- `GET /posts` and `GET /posts/:postId`
- `GET /archives` and `GET /archives/:storyId`

`likeCount` is the number of unique member likes. `commentCount` includes all published top-level comments and replies and excludes deleted Community comments and hidden Archive comments. `likedByMe` is calculated from the verified optional bearer token; it is `false` for anonymous visitors.

Comment list and reply responses expose `replyCount`, `likeCount` and `likedByMe` for each comment/reply. The list and reply routes accept an optional bearer token; an invalid or expired supplied token returns 401. Because these responses include viewer-specific state, they return `Cache-Control: private, no-store`.

Comment creation accepts `{ "content": "...", "parentId": "<top-level-comment-uuid>" }`; omit `parentId` for a top-level comment. Replies are limited to one level. The database rejects reply-to-reply, cross-post/cross-story, and deleted/hidden-parent attempts. Replies are fetched through the paginated `.../:commentId/replies` route using the same `limit` and opaque `cursor` convention as other lists.

Comment likes are idempotent and unique per `(comment_id, user_id)`. A member can only create or remove their own like. Owners soft-delete their own comments/replies; deleted Community comments become `deleted` and Archive comments become `hidden`. A deleted top-level comment with published replies remains as a placeholder with `content`, `authorId` and `author` set to `null`; its live replies remain accessible. A deleted comment with no published replies is omitted. Deleted placeholders expose zero comment-like count and `likedByMe: false`.

The API batches engagement aggregation for the returned page through a server-only database function. Browser roles cannot execute that function directly. Because the response contains viewer-specific state, these list/detail routes return `Cache-Control: private, no-store`.

## Reports and moderation

| Method | Path | Auth | Purpose |
|---|---|---|---|
| POST | `/reports` | Member | Report a published post, Archive story, Community comment/reply or Archive comment/reply. |
| GET | `/admin/reports` | Admin | Review reports. |
| PATCH | `/admin/reports/:reportId` | Admin | Resolve/dismiss/action report. |
| POST | `/admin/content/:contentType/:contentId/remove` | Admin | Soft-remove with reason and audit record. |
| POST | `/admin/content/:contentType/:contentId/restore` | Admin | Restore if policy allows; audit action. |

Content type is `post`, `archive_story`, `post_comment` or `archive_comment`. Normal moderation does not hard-delete evidence. Admin remove/restore and report-review transitions run through server-only database functions that write the corresponding audit record in the same transaction. Audit records are inaccessible to browser roles.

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

Event create/update fields:

| API field | Type | Rules |
|---|---|---|
| `title` | string | 3–160 characters |
| `description` | string | 1–5,000 characters |
| `startsAt`, `endsAt` | ISO-8601 timestamp | End must be later than start |
| `timezone` | IANA timezone string | Required, maximum 64 characters |
| `location` | string | Required, maximum 240 characters |
| `division` | `ZOID TRACK`, `ZOID SPORTS`, `ZOID COURT` | Required presentation grouping |
| `registrationRequired` | boolean | Defaults to `true` |
| `capacity` | integer or null | Non-negative; null means unlimited |
| `registrationClosesAt` | ISO-8601 timestamp or null | Optional; for registration-required events, cannot be later than event start |
| `imagePath` | string or null | Optional Storage object path; obtain uploads through `POST /uploads/sign` |
| `status` | `draft`, `published`, `cancelled` | Create accepts draft/published (default draft); PATCH supports all three |

Public event records expose the fields above plus `confirmedRsvps` and `spotsRemaining`. These counts contain no member identity data. A null `spotsRemaining` means no RSVP capacity applies (unlimited or registration not required). The `createdBy` identity is not exposed.

Admin event changes are performed by a privileged database function that verifies the supplied admin identity against the trusted profile role and writes the audit row in the same transaction. Event deletion is a cancellation status transition; it does not hard-delete the event or its RSVP history. PATCH can set status to `draft` to unpublish an event.

Every event exposes `registrationRequired` in its public representation. Admins choose this per event when creating or updating it. Existing events and newly created events default to `true` to preserve the current RSVP-required behaviour.

When `registrationRequired: true`, members must RSVP to register. Capacity counts confirmed RSVPs; registration closes at capacity or at the optional `registrationClosesAt` deadline. Registration must be atomic and return 409 if full, cancelled, unpublished or closed. If no explicit deadline is set, registration closes when the event starts. Duplicate registration requests are idempotent and return the existing confirmed RSVP. Cancelling a confirmed RSVP immediately releases the place. No waitlist initially.

Changing capacity to a value below the current confirmed RSVP count is rejected while registration is required. Switching registration back on also validates the retained confirmed RSVP count against capacity. When `registrationRequired: false`, members may attend without registering. The event remains publicly readable, but RSVP registration and cancellation are not available for it; RSVP write attempts return `409 REGISTRATION_NOT_REQUIRED`. RSVP capacity and registration-deadline checks do not apply to these events. The event response still includes `registrationRequired: false` so clients can hide RSVP controls and explain that registration is not needed.

## Contact and uploads

| Method | Path | Auth | Purpose |
|---|---|---|---|
| POST | `/contact/messages` | Public | Validate and persist enquiry with rate limiting. |
| GET | `/admin/contact/messages` | Admin | Read enquiries. |
| PATCH | `/admin/contact/messages/:messageId` | Admin | Update status. |
| POST | `/uploads/sign` | Member | Create signed Supabase Storage upload target. |

Contact submission fields and validation:

| Field | Type | Rules |
|---|---|---|
| `name` | string | Required, 2–100 characters |
| `email` | string | Required valid email, maximum 254 characters |
| `topic` | string | Required, 2–120 characters |
| `message` | string | Required, 10–5,000 characters |

Contact enquiries start with status `open`. Admin status updates accept only `open`, `in_progress` or `resolved`. The public intake is limited to 5 submissions per effective client IP in a fixed one-hour window anchored on the first submission; the limit is enforced atomically in PostgreSQL. Only a SHA-256 digest of the selected address is retained in the rate-limit table. By default, the API uses the socket peer address. When `TRUST_RAILWAY_PROXY=true`, it uses a single valid `X-Real-IP` value; `X-Forwarded-For` is never used. Railway overwrites `X-Real-IP` for public-edge requests, but private-network requests bypass that edge and can forge the header, so enabling this setting requires trusting every caller that can reach the service.

Uploads use the public `zoid-media` bucket. Accepted MIME types are `image/jpeg`, `image/png` and `image/webp`. Ordinary `posts`, `archives`, `events` and `covers` uploads remain limited to 5 MiB (5,242,880 bytes); the `avatars` purpose is limited to 2 MiB (2,097,152 bytes). The server generates each object path as `<purpose>/<verified-user-id>/<random-uuid>.<extension>`; clients cannot submit a path or user ID. The endpoint returns a signed upload URL/token bound to that path.

A new avatar is not accepted merely because the client declared an allowed MIME type or size. When `PATCH /profiles/me` receives a newly uploaded avatar URL, the API verifies that the referenced Storage object exists in `avatars/<verified-user-id>/`, is non-empty and no larger than 2 MiB, and its JPEG, PNG or WebP file signature matches the server-generated extension. Invalid caller-owned avatar objects are removed and the profile update is rejected. After a successful replacement, the previous object is removed only when it is in that caller's avatar folder. Existing workaround avatar URLs remain valid when the caller leaves the stored URL unchanged. Uploaded profile covers follow the same pattern under `covers/<verified-user-id>/`: the API verifies existence, non-empty size up to 5 MiB and a matching JPEG/PNG/WebP signature before saving `profiles.cover_url`, removes invalid caller-owned cover objects, and removes the previous uploaded cover only after a successful replacement or clear. Gradient preset covers are stored verbatim.

The bucket-wide Storage limit remains 5 MiB because the same bucket serves the other upload purposes; the stricter avatar size is checked against the stored object during profile update. Public downloads through known object URLs are intentional. Anonymous object listing is denied. Authenticated users retain the existing listing permission through an authenticated-only `storage.objects` SELECT policy. Public bucket downloads bypass Storage RLS, so anonymous known-path downloads do not require a SELECT policy. Browser-role direct writes are denied, and the server-role key is never returned.

Generate paths server-side, verify stored bytes rather than request metadata, prevent cross-user access and store object paths rather than base64 blobs.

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
