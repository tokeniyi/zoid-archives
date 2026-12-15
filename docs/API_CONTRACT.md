# Proposed REST API contract

Base path: `/api/v1`. JSON bodies; timestamps are ISO-8601 UTC; UUIDs identify persisted records. This is a proposed contract for frontend integration; confirm unresolved policies in the audit before implementation.

## Conventions

- Protected endpoints require `Authorization: Bearer <supabase_access_token>`.
- NestJS verifies the token with Supabase Auth and derives actor ID from the verified user. Never trust a client-supplied actor ID.
- Lists return `{ data, pagination }`; single resources return `{ data }`.
- Cursor pagination: `?limit=20&cursor=<opaque_cursor>`; default 20, max 50.
- Status codes: 400 validation, 401 missing/invalid token, 403 forbidden, 404 missing resource, 409 uniqueness/capacity conflict, 429 rate limit.
- Interaction writes are idempotent; deleting an absent interaction succeeds with 204.

## Health

| Method | Path | Auth | Responsibility |
|---|---|---|---|
| GET | `/health` | Public | Process health. |

## Authentication

Supabase Auth owns signup, login, password reset and token refresh. The frontend can call Supabase Auth directly with the public anon key, or NestJS can proxy required operations if one API surface is preferred. Backend verifies access tokens for protected routes.

| Method | Path | Auth | Responsibility |
|---|---|---|---|
| GET | `/auth/me` | Required | Return verified identity and application profile. |

Do not create a parallel password store or issue a separate application JWT.

## Profiles

| Method | Path | Auth | Responsibility |
|---|---|---|---|
| GET | `/profiles/me` | Required | Get current profile. |
| PATCH | `/profiles/me` | Required | Update allowed profile fields. |
| GET | `/profiles/:profileId` | Public* | Read public profile. |
| GET | `/profiles` | Public* | Search/list members; `q`, `limit`, `cursor`. |
| GET | `/profiles/:profileId/followers` | Public* | List followers. |
| GET | `/profiles/:profileId/following` | Public* | List followed profiles. |
| PUT | `/profiles/:profileId/follow` | Required | Follow (idempotent). |
| DELETE | `/profiles/:profileId/follow` | Required | Unfollow. |

*Public profile visibility requires confirmation. Never expose email/phone in public profile responses.

Profile patch example:

```json
{
  "displayName": "Amina Bello",
  "username": "amina_bello",
  "bio": "Track athlete and archive contributor",
  "location": "Lagos, Nigeria",
  "specialty": "200m / Relays"
}
```

## Community posts and interactions

| Method | Path | Auth | Responsibility |
|---|---|---|---|
| GET | `/posts` | Public* | Feed; optional `tag`, `authorId`, `category`, cursor. |
| POST | `/posts` | Required | Create post. |
| GET | `/posts/:postId` | Public* | Get post and counts. |
| DELETE | `/posts/:postId` | Required | Delete own post; moderator override only after role policy. |
| GET | `/posts/:postId/comments` | Public* | List comments. |
| POST | `/posts/:postId/comments` | Required | Add comment. |
| PUT/DELETE | `/posts/:postId/like` | Required | Like/unlike. |
| PUT/DELETE | `/posts/:postId/repost` | Required | Repost/remove repost. |
| PUT/DELETE | `/posts/:postId/bookmark` | Required | Bookmark/remove bookmark. |
| GET | `/bookmarks/posts` | Required | Current user's saved posts. |

Create post:

```json
{
  "content": "Community update #ZoidCommunity",
  "category": "Home",
  "hashtags": ["#ZoidCommunity"],
  "imagePath": "posts/<user-id>/<object-name>.webp"
}
```

Comment: `{ "content": "Great update." }`.

## Archives

| Method | Path | Auth | Responsibility |
|---|---|---|---|
| GET | `/archives` | Public* | Published stories; category/query/sort/cursor filters. |
| GET | `/archives/:storyId` | Public* | Story details. |
| POST | `/archives/submissions` | Required | Submit story for review/publication. |
| PATCH | `/archives/:storyId` | Required | Update own draft/pending story. |
| DELETE | `/archives/:storyId` | Required | Delete own draft/pending story. |
| POST | `/archives/:storyId/comments` | Required** | Add comment. |
| PUT/DELETE | `/archives/:storyId/like` | Required | Like/unlike. |
| PUT/DELETE | `/archives/:storyId/bookmark` | Required | Bookmark/remove bookmark. |
| PUT | `/archives/:storyId/read` | Required | Record/update read history. |
| GET | `/bookmarks/archives` | Required | Current user's saved stories. |
| GET | `/archives/reading-history` | Required | Current user's reading history. |

Submission example:

```json
{
  "title": "My first community race",
  "location": "Lagos, Nigeria",
  "year": 2026,
  "category": "ZOID TRACK",
  "kit": "Optional kit reference",
  "pullQuote": "Optional excerpt",
  "content": "Full story content...",
  "coverImagePath": "archives/<user-id>/<object-name>.webp"
}
```

Response includes `status` such as `pending` or `published`; initial state requires product decision. Authors cannot approve their own stories.

**Archive comment identity is unresolved:** current UI accepts a typed display name. Secure default is authenticated comments linked to profiles.

## Events and RSVPs

| Method | Path | Auth | Responsibility |
|---|---|---|---|
| GET | `/events` | Public | List published upcoming events. |
| GET | `/events/:eventId` | Public | Get event and availability. |
| PUT | `/events/:eventId/rsvp` | Required | Create/confirm RSVP. |
| DELETE | `/events/:eventId/rsvp` | Required | Cancel RSVP. |
| GET | `/events/:eventId/rsvp/me` | Required | Current user's RSVP. |

RSVP writes must be atomic and capacity-safe. Return 409 if full or closed. Do not calculate remaining capacity from browser-local state.

## Contact

| Method | Path | Auth | Responsibility |
|---|---|---|---|
| POST | `/contact/messages` | Public | Validate and persist enquiry. |

```json
{
  "name": "Tunde O.",
  "email": "tunde@example.com",
  "topic": "Athlete Collaboration",
  "message": "I would like to discuss a feature."
}
```

Return 201 with a non-sensitive acknowledgement/reference. No public message-list endpoint.

## Uploads

| Method | Path | Auth | Responsibility |
|---|---|---|---|
| POST | `/uploads/sign` | Required | Create short-lived signed upload target. |

Request:

```json
{
  "fileName": "training-session.webp",
  "contentType": "image/webp",
  "sizeBytes": 245760,
  "purpose": "post"
}
```

Response includes bucket, generated object path, signed upload URL/token and public URL if bucket is public. Restrict MIME/size, generate paths server-side and prevent cross-user writes. Use Supabase Storage, not base64 data URLs in PostgreSQL.

## Response examples

```json
{ "data": [], "pagination": { "nextCursor": null, "hasMore": false } }
```

```json
{ "data": { "id": "uuid", "content": "..." } }
```

## Decisions before implementation

Confirm public-read policy, archive moderation, post editing/reporting/soft delete, archive comment authentication, event manager permissions/capacity rules and whether Supabase Auth calls are direct from frontend or proxied through NestJS.
