# Proposed REST API contract

Base path: `/api/v1`. JSON bodies; timestamps are ISO-8601 UTC; UUIDs identify persisted records. This contract reflects confirmed product decisions; implementation follows the roadmap.

## Core access model

- **Public read:** no access token required for published Community posts, published Archive stories, published Events and approved public profile fields.
- **Authenticated member writes:** valid Supabase access token plus member role; create Community posts/Archive stories, interact, follow and RSVP.
- **Admin writes:** valid token plus admin role; manage events, review reports and remove content.
- Visitor is not a stored role. A visitor attempting a protected action receives 401; frontend should open login/signup. A valid member token without admin permission receives 403 on admin routes.
- NestJS verifies Supabase access tokens and derives actor ID from the verified identity. Never trust client-supplied actor IDs or role fields.
- Signup always creates a member. Admin assignment is provisioned out-of-band for exactly one account.

## Conventions

- Lists return `{ data, pagination }`; single resources return `{ data }`.
- Cursor pagination: `?limit=20&cursor=<opaque_cursor>`; default 20, max 50.
- Status codes: 400 validation, 401 missing/invalid token, 403 forbidden, 404 missing resource, 409 uniqueness/capacity conflict, 429 rate limit.
- Interaction writes are idempotent; deleting an absent interaction succeeds with 204.
- Feed category values: `general`, `football`, `basketball`, `baseball`, `track`. `general` means no sport filter and is query-only; content creation requires one of the four sport categories.

## Health and authentication

| Method | Path | Auth | Responsibility |
|---|---|---|---|
| GET | `/health` | Public | Process health. |
| GET | `/auth/me` | Required | Return verified identity and application profile/role. |

Supabase Auth owns signup, login, password reset and token refresh. Frontend may call Supabase Auth directly using the public anon key. Do not create a parallel password store or application JWT.

## Profiles and follows

| Method | Path | Auth | Responsibility |
|---|---|---|---|
| GET | `/profiles/:profileId` | Public | Safe public profile fields only. |
| GET | `/profiles` | Public | Search/list members; `q`, `limit`, `cursor`. |
| GET | `/profiles/:profileId/followers` | Public | List followers. |
| GET | `/profiles/:profileId/following` | Public | List followed profiles. |
| GET | `/profiles/me` | Required | Get own profile. |
| PATCH | `/profiles/me` | Required | Update allowed profile fields. |
| PUT | `/profiles/:profileId/follow` | Member | Follow (idempotent). |
| DELETE | `/profiles/:profileId/follow` | Member | Unfollow. |

Never expose email or phone in public profile responses. Role and verification are not editable through profile patch.

## Community domain — everyday posts

| Method | Path | Auth | Responsibility |
|---|---|---|---|
| GET | `/posts` | Public | Independent Community feed; optional `category`, `tag`, `authorId`, cursor. |
| GET | `/posts/:postId` | Public | Get visible post and counts. |
| GET | `/posts/:postId/comments` | Public | List visible comments. |
| POST | `/posts` | Member | Create everyday Community post. |
| DELETE | `/posts/:postId` | Member owner / Admin | Delete own post or admin removal. |
| POST | `/posts/:postId/comments` | Member | Add comment. |
| PUT/DELETE | `/posts/:postId/like` | Member | Like/unlike. |
| PUT/DELETE | `/posts/:postId/repost` | Member | Repost/remove repost. |
| PUT/DELETE | `/posts/:postId/bookmark` | Member | Bookmark/remove bookmark. |
| GET | `/bookmarks/posts` | Member | Current user's saved posts. |

Create post:

```json
{
  "content": "Community update #ZoidCommunity",
  "category": "football",
  "hashtags": ["#ZoidCommunity"],
  "imagePath": "posts/<user-id>/<object-name>.webp"
}
```

`GET /posts?category=general` returns all visible Community posts. A sport category filters only the Community table. It never includes Archive stories.

## Archives domain — long-form athlete stories

| Method | Path | Auth | Responsibility |
|---|---|---|---|
| GET | `/archives` | Public | Independent published-story feed; category/query/sort/cursor filters. |
| GET | `/archives/:storyId` | Public | Published story details. |
| GET | `/archives/:storyId/comments` | Public | List visible comments. |
| POST | `/archives/submissions` | Member | Submit a story; it is published immediately. |
| PATCH | `/archives/:storyId` | Member owner / Admin | Edit own story or admin action under policy. |
| DELETE | `/archives/:storyId` | Member owner / Admin | Delete own story or admin removal. |
| POST | `/archives/:storyId/comments` | Member | Add profile-linked comment. |
| PUT/DELETE | `/archives/:storyId/like` | Member | Like/unlike. |
| PUT/DELETE | `/archives/:storyId/bookmark` | Member | Bookmark/remove bookmark. |
| PUT | `/archives/:storyId/read` | Member | Record/update read history. |
| GET | `/bookmarks/archives` | Member | Current user's saved stories. |
| GET | `/archives/reading-history` | Member | Current user's reading history. |

Submission example:

```json
{
  "title": "My first community race",
  "location": "Lagos, Nigeria",
  "year": 2026,
  "category": "track",
  "kit": "Optional kit reference",
  "pullQuote": "Optional excerpt",
  "content": "Full story content...",
  "coverImagePath": "archives/<user-id>/<object-name>.webp"
}
```

The server sets author from the token and status to `published`; clients cannot submit as another user or choose a moderation state. A successful submission is immediately available to public readers. Admin can later remove it following a report/review. `GET /archives?category=general` returns all visible Archive stories, never Community posts.

## Reporting and admin moderation

| Method | Path | Auth | Responsibility |
|---|---|---|---|
| POST | `/reports` | Member initially; guest policy pending | Report a Community post or Archive story. |
| GET | `/admin/reports` | Admin | Review open/recent reports. |
| PATCH | `/admin/reports/:reportId` | Admin | Mark reviewed/dismissed/actioned and record resolution. |
| POST | `/admin/content/:contentType/:contentId/remove` | Admin | Soft-remove a post or story with reason and audit log. |
| POST | `/admin/content/:contentType/:contentId/restore` | Admin | Restore if policy permits; audit action. |

`contentType` is `post` or `archive_story`. Report target must exist and be visible at submission. Avoid hard deletion as the normal moderation action.

## Events and RSVPs

| Method | Path | Auth | Responsibility |
|---|---|---|---|
| GET | `/events` | Public | List published events and availability. |
| GET | `/events/:eventId` | Public | Get event details and availability. |
| POST | `/admin/events` | Admin | Create event and set capacity. |
| PATCH | `/admin/events/:eventId` | Admin | Edit event, capacity, registration close time or status. |
| DELETE | `/admin/events/:eventId` | Admin | Cancel/unpublish event (prefer status transition). |
| PUT | `/events/:eventId/rsvp` | Member | Register for event. |
| DELETE | `/events/:eventId/rsvp` | Member | Cancel own registration. |
| GET | `/events/:eventId/rsvp/me` | Member | Current user's RSVP. |

Capacity counts confirmed RSVPs. Registration closes automatically when capacity is reached. The RSVP operation must be transactional/concurrency-safe and return 409 when full, cancelled, unpublished or past optional `registration_closes_at`. Cancellation frees a place. No waitlist initially.

## Contact

| Method | Path | Auth | Responsibility |
|---|---|---|---|
| POST | `/contact/messages` | Public | Validate and persist enquiry with rate limiting. |
| GET | `/admin/contact/messages` | Admin | Read enquiries. |
| PATCH | `/admin/contact/messages/:messageId` | Admin | Update processing status. |

Public submissions receive only a non-sensitive acknowledgement/reference.

## Uploads

| Method | Path | Auth | Responsibility |
|---|---|---|---|
| POST | `/uploads/sign` | Member | Create short-lived signed upload target. |

Restrict MIME/size, generate object paths server-side and prevent cross-user writes. Use Supabase Storage, not base64 data URLs in PostgreSQL.

## Response examples

```json
{ "data": [], "pagination": { "nextCursor": null, "hasMore": false } }
```

```json
{ "data": { "id": "uuid", "content": "..." } }
```

## Implementation notes

Public GET routes must remain usable without a session; do not apply a global authentication guard to the whole API. Apply guards only to protected route groups/actions. Use a role guard for admin routes and owner checks for member-owned resources. RLS should independently enforce the same access boundaries.
