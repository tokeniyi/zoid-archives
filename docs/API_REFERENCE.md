# ZOID Backend API Reference

**Repository:** \`tokeniyi/zoid-archives\`  
**Base URL (local default):** \`http://localhost:3000/api/v1\`  
**API version prefix:** \`/api/v1\` (configurable through \`API_PREFIX\`)  
**Content type:** \`application/json\` for JSON request bodies  
**Identifier format:** UUID  
**Timestamp format:** ISO-8601 timestamps; database timestamps are UTC  
**Scope:** Implemented NestJS API for authentication context, profiles, Community, Archives, reports/moderation, Events/RSVPs, Contact, Uploads and health. Commerce is not implemented and is out of scope.

> This reference describes the inspected backend implementation in the repository, not merely the intended API contract. It is based on controllers, services, DTOs, guards, global bootstrap configuration and the migrations/RPCs called by the services. Where behaviour is incomplete or not enforced at the HTTP boundary, it is called out explicitly.

## 1. How to use this reference

### 1.1 Authentication

Protected routes require:

\`\`\`http
Authorization: Bearer <supabase_access_token>
\`\`\`

The \`SupabaseAuthGuard\` validates the token with Supabase Auth, loads the corresponding \`profiles\` row, and accepts only application roles \`member\` or \`admin\`. The authenticated actor ID, email, role and access token are taken from that verified identity; clients must not send an actor ID or role to impersonate a user.

- **Public:** no bearer token is required.
- **Member:** valid bearer token; both member and admin profiles pass the authentication guard unless the route has a stricter role requirement.
- **Admin:** valid bearer token plus the \`admin\` role, enforced by \`RolesGuard\`.
- A missing, malformed, invalid or expired bearer token on a protected route returns \`401\`.
- A valid authenticated user without the required role or ownership permission returns \`403\`.

Supabase Auth handles signup, email/password sign-in, sign-out, refresh, email confirmation and password-reset delivery in the frontend. **There are no backend HTTP endpoints for those Auth flows in this repository.** The backend exposes only \`GET /auth/me\` for the current verified identity/profile.

### 1.2 Global request validation

NestJS installs a global \`ValidationPipe\` with:

- \`transform: true\`: query/body DTO transformation is enabled (for example, numeric \`limit\` strings become numbers).
- \`whitelist: true\`: DTO fields without validation decorators are stripped.
- \`forbidNonWhitelisted: true\`: extra fields not declared by the DTO cause a validation error rather than being silently accepted.

Validation failures return HTTP \`400\`. Do not send server-managed fields such as \`authorId\`, \`userId\`, \`role\`, moderation status or timestamps unless a specific DTO explicitly allows them.

### 1.3 Common response and error formats

Successful single-resource operations generally return:

\`\`\`json
{ "data": { "id": "uuid", "..." : "..." } }
\`\`\`

Collection operations generally return:

\`\`\`json
{
  "data": [],
  "pagination": {
    "limit": 20,
    "nextCursor": "opaque-base64url-cursor-or-null"
  }
}
\`\`\`

A \`nextCursor\` of \`null\` means there is no next page. Pass a returned cursor unchanged to the next request. Do not construct or interpret cursors on the client.

Errors are normalized by the global exception filter:

\`\`\`json
{
  "statusCode": 400,
  "timestamp": "2026-12-17T12:00:00.000Z",
  "path": "/api/v1/posts",
  "message": "A useful error message"
}
\`\`\`

For class-validator failures, \`message\` may be an array of strings. Unhandled exceptions return \`500\` with the generic message \`Internal server error\`; internal exception details are not returned.

Common statuses:

| Status | Meaning in this API |
|---|---|
| \`200\` | Successful read/update/action |
| \`201\` | Resource created (NestJS POST default unless overridden) |
| \`400\` | DTO validation failure, malformed cursor, invalid input or handled backend operation failure |
| \`401\` | Missing/invalid token, or verified account has no usable profile |
| \`403\` | Authenticated user lacks role/ownership permission |
| \`404\` | Resource does not exist or is not publicly visible |
| \`409\` | Conflict, such as self-follow or event registration state/capacity |
| \`429\` | Contact intake rate limit exceeded |
| \`500\` | Unexpected or explicitly mapped internal service failure |
| \`503\` | Readiness check reports a dependency unavailable |

The exact error message depends on the endpoint and the failure branch documented below. The API does not currently define a single machine-readable error-code field; some event conflicts use stable strings in \`message\`.

### 1.4 Pagination

Most list endpoints use cursor pagination. Defaults and maximums vary by DTO but are generally \`limit=20\`, maximum \`50\`. The cursor is an opaque Base64URL-encoded value containing the sort key and UUID. Invalid cursors return \`400\`.

| List | Default limit | Ordering |
|---|---:|---|
| Public profiles | 20 | \`created_at DESC, id DESC\` |
| Posts and post comments | 20 | Posts newest first; comments oldest first |
| Followers/following | 20 | Relationship creation newest first |
| Archives, comments, bookmarks, reading history | 20 | Stories newest first by default; comments oldest first |
| Events | 20 | Event start time ascending |

Admin report and contact inbox endpoints are capped at 100 records and do not expose cursor pagination.

---

## 2. Health

### GET \`/health\`

- **Purpose:** Liveness probe for the NestJS process.
- **Authentication:** Public.
- **How it works:** Returns immediately from the NestJS handler. It does not call Supabase or the database, so it can remain healthy while a dependency is unavailable.
- **Parameters/body:** None.
- **Success:** \`200 OK\`.

Example response:

\`\`\`json
{
  "status": "ok",
  "check": "liveness",
  "service": "zoid-archives-api",
  "timestamp": "2026-12-17T12:00:00.000Z"
}
\`\`\`

- **Errors:** No application-specific error branch is implemented.

### GET \`/health/ready\`

- **Purpose:** Dependency-aware readiness probe.
- **Authentication:** Public.
- **How it works:** Runs two independent checks concurrently: Supabase Auth at \`/auth/v1/health\` and the Supabase Data API/database schema endpoint at \`/rest/v1/\`. Each upstream request has a five-second timeout. NestJS is marked \`ok\` if this handler can respond. Failed checks are logged server-side; raw upstream bodies and credentials are not returned.
- **Parameters/body:** None.
- **Success:** \`200 OK\` when all three checks are \`ok\`.
- **Dependency failure:** \`503 Service Unavailable\`; overall status is \`error\`, and only failed dependencies are marked \`error\`.

Example success response:

\`\`\`json
{
  "status": "ok",
  "checks": {
    "nestjs": { "status": "ok" },
    "supabase": { "status": "ok" },
    "database": { "status": "ok" }
  },
  "timestamp": "2026-12-17T12:00:00.000Z"
}
\`\`\`

Example dependency failure response:

\`\`\`json
{
  "status": "error",
  "checks": {
    "nestjs": { "status": "ok" },
    "supabase": {
      "status": "error",
      "message": "Supabase Auth API is unavailable"
    },
    "database": { "status": "ok" }
  },
  "timestamp": "2026-12-17T12:00:00.000Z"
}
\`\`\`

---

## 3. Authentication context

### GET \`/auth/me\`

- **Purpose:** Return the authenticated user's current application identity and profile.
- **Authentication:** Required; member or admin.
- **How it works:** The guard verifies the Supabase bearer token and resolves the user's profile/role. The service then reads the profile using a caller-scoped Supabase client.
- **Parameters/body:** None.
- **Success:** \`200 OK\`, response fields:

| Field | Type |
|---|---|
| \`id\` | UUID string |
| \`email\` | string or null |
| \`role\` | \`member\` or \`admin\` |
| \`username\` | string |
| \`displayName\` | string |
| \`avatarUrl\` | string or null |
| \`bio\` | string or null |
| \`phone\` | string or null |
| \`location\` | string or null |
| \`specialty\` | string or null |
| \`isVerified\` | boolean |
| \`createdAt\`, \`updatedAt\` | ISO timestamp |

Example:

\`\`\`json
{
  "data": {
    "id": "8d7c7a9e-6b9e-4e3a-8b4c-1b2c3d4e5f60",
    "email": "member@example.com",
    "role": "member",
    "username": "member_12345678",
    "displayName": "Member",
    "avatarUrl": null,
    "bio": null,
    "phone": null,
    "location": null,
    "specialty": null,
    "isVerified": false,
    "createdAt": "2026-12-17T10:00:00.000Z",
    "updatedAt": "2026-12-17T10:00:00.000Z"
  }
}
\`\`\`

- **Errors:** \`401\` for missing/invalid/expired token or unavailable profile; \`400\` is not normally emitted by this service.
- **Validation/business rules:** The caller identity comes from the verified token. No request body is accepted. Signup and credential lifecycle are Supabase frontend SDK operations, not API routes.

---

## 4. Profiles and member relationships

### GET \`/profiles\`

- **Purpose:** Public member directory with optional search.
- **Authentication:** Public.
- **How it works:** Queries public profile columns, newest profiles first, and attaches a cursor when another page exists. Search checks username and display name with case-insensitive matching after sanitizing unsupported characters.
- **Query parameters:**

| Parameter | Type | Rules |
|---|---|---|
| \`q\` | string | Optional; maximum 80 characters |
| \`limit\` | integer | Optional; default 20; range 1–50 |
| \`cursor\` | string | Optional; maximum 256 characters; opaque cursor from prior response |

- **Success:** \`200\`; \`data\` is an array of public profile objects containing \`id\`, \`username\`, \`displayName\`, \`avatarUrl\`, \`bio\`, \`location\`, \`specialty\`, \`isVerified\`, \`createdAt\`.
- **Example request:** \`GET /api/v1/profiles?q=runner&limit=20\`
- **Example response:**

\`\`\`json
{
  "data": [
    {
      "id": "8d7c7a9e-6b9e-4e3a-8b4c-1b2c3d4e5f60",
      "username": "runner_1",
      "displayName": "Runner One",
      "avatarUrl": null,
      "bio": "Track athlete",
      "location": "Lagos",
      "specialty": "Sprints",
      "isVerified": false,
      "createdAt": "2026-12-17T10:00:00.000Z"
    }
  ],
  "pagination": { "limit": 20, "nextCursor": null }
}
\`\`\`

- **Errors:** \`400\` for invalid query values/cursor or a database read failure.
- **Validation/business rules:** Public projection excludes email, phone and role. \`q\` is sanitized before building the search expression; an empty sanitized term results in an unfiltered list.

### GET \`/profiles/:profileId\`

- **Purpose:** Retrieve one public member profile.
- **Authentication:** Public.
- **How it works:** Reads only the public profile projection by UUID.
- **Path parameters:** \`profileId\` — UUID.
- **Success:** \`200\`, \`{ "data": <public-profile> }\`; same fields as the directory result.
- **Errors:** \`400\` for malformed UUID or database read failure; \`404\` when no profile exists.

### GET \`/profiles/me\`

- **Purpose:** Retrieve the caller's own profile, including private fields.
- **Authentication:** Required; member or admin.
- **How it works:** Uses the verified caller ID and caller-scoped Supabase client. The response adds token-derived \`email\`, profile \`phone\`, \`role\` and \`updatedAt\` to the public profile fields.
- **Parameters/body:** None.
- **Success:** \`200\`, same profile structure as \`GET /auth/me\`.
- **Errors:** \`401\` if authentication fails; \`404\` if the profile row cannot be found.

### PATCH \`/profiles/me\`

- **Purpose:** Update editable fields on the caller's profile.
- **Authentication:** Required; member or admin.
- **How it works:** Maps the supplied camelCase fields to profile columns, lowercases username, and updates only the verified user's row through their token-scoped client.
- **Request body:** At least one field is required. All fields are optional individually.

| Field | Type | Validation |
|---|---|---|
| \`username\` | string | 3–30 chars; letters, numbers, underscore only |
| \`displayName\` | string | 1–80 chars |
| \`avatarUrl\` | string | HTTP/HTTPS URL; max 2,048 chars |
| \`bio\` | string | max 500 chars |
| \`phone\` | string | max 30 chars |
| \`location\` | string | max 120 chars |
| \`specialty\` | string | max 120 chars |

Example:

\`\`\`json
{
  "username": "runner_1",
  "displayName": "Runner One",
  "bio": "Track athlete",
  "location": "Lagos",
  "specialty": "Sprints"
}
\`\`\`

- **Success:** \`200\`, \`{ "data": <updated-own-profile> }\`. The response includes editable fields plus \`role\`, \`phone\`, \`createdAt\` and \`updatedAt\`; email is not included by this route.
- **Errors:** \`400\` for invalid fields, empty body, or update failure; \`401\` unauthenticated; \`409\` when username is already in use.
- **Validation/business rules:** \`role\` and \`isVerified\` are not DTO fields and cannot be changed here. Unknown fields cause \`400\`. A uniqueness collision is mapped from PostgreSQL code \`23505\` to \`409\`.

### PUT \`/profiles/:profileId/follow\`

- **Purpose:** Follow another member.
- **Authentication:** Required; member or admin.
- **How it works:** Checks the target profile exists, then upserts a relationship using the verified caller as \`follower_id\`. Duplicate requests are idempotent.
- **Path parameters:** \`profileId\` — UUID of the member to follow.
- **Body/query:** None.
- **Success:** \`200\`, \`{ "data": { "profileId": "uuid", "following": true } }\`.
- **Errors:** \`400\` invalid UUID or database failure; \`401\` unauthenticated; \`404\` target profile missing; \`409\` attempting to follow yourself.
- **Validation/business rules:** Caller identity is never accepted from the request.

### DELETE \`/profiles/:profileId/follow\`

- **Purpose:** Unfollow a member.
- **Authentication:** Required; member or admin.
- **How it works:** Deletes only the relationship where the verified caller is the follower and the path ID is the followed profile. Removing a nonexistent relationship is effectively idempotent.
- **Path parameters:** \`profileId\` — UUID.
- **Success:** \`200\`, \`{ "data": { "profileId": "uuid", "following": false } }\`.
- **Errors:** \`400\` invalid UUID/database failure; \`401\` unauthenticated.

### GET \`/profiles/:profileId/followers\`

- **Purpose:** List profiles following the specified member.
- **Authentication:** Public.
- **How it works:** Reads follower relationships newest first, then resolves the public profile projection for each follower.
- **Path/query parameters:** \`profileId\` UUID; optional \`limit\` (1–50, default 20) and \`cursor\` (max 256 chars). The shared query DTO also accepts \`q\`, \`category\`, \`tag\`, and \`authorId\`, but these filters are not applied by this handler.
- **Success:** \`200\`, paginated \`data\` entries containing relationship IDs/timestamps and a \`profile\` object (public fields).
- **Errors:** \`400\` invalid UUID/cursor/database failure.
- **Validation/business rules:** The profile's email/phone are not included.

### GET \`/profiles/:profileId/following\`

- **Purpose:** List profiles followed by the specified member.
- **Authentication:** Public.
- **How it works:** Reads following relationships newest first, then resolves the public profile projection for each followed member.
- **Path/query parameters:** Same as followers.
- **Success:** \`200\`, paginated relationship entries with a public \`profile\` object.
- **Errors:** \`400\` invalid UUID/cursor/database failure.

---

## 5. Community posts

Community is a separate everyday-post feed backed by \`posts\`, \`post_comments\`, \`post_likes\`, \`post_reposts\` and \`post_bookmarks\`. It is not merged with Archive stories.

Stored categories are exactly \`football\`, \`basketball\`, \`baseball\`, and \`track\`. \`general\` is accepted only as a feed filter and means all visible Community categories.

### GET \`/posts\`

- **Purpose:** List published Community posts.
- **Authentication:** Public.
- **How it works:** Selects published, non-deleted posts newest first; applies optional category, author and hashtag filters; attaches each author's public profile; returns cursor pagination.
- **Query parameters:**

| Parameter | Type | Rules |
|---|---|---|
| \`category\` | string | \`general\`, \`football\`, \`basketball\`, \`baseball\`, or \`track\` |
| \`tag\` | string | Optional; max 40 chars; matched as a hashtag (a leading \`#\` is optional) |
| \`authorId\` | UUID string | Optional author filter |
| \`limit\` | integer | 1–50; default 20 |
| \`cursor\` | string | Opaque; max 256 chars |

- **Success:** \`200\`, paginated posts. Each post contains \`id\`, \`authorId\`, \`author\`, \`content\`, \`category\`, \`hashtags\`, \`imagePath\`, \`status\`, \`createdAt\`, \`updatedAt\`.
- **Example request:** \`GET /api/v1/posts?category=football&tag=ZOID&limit=20\`
- **Example response:**

\`\`\`json
{
  "data": [
    {
      "id": "8d7c7a9e-6b9e-4e3a-8b4c-1b2c3d4e5f60",
      "authorId": "1d7c7a9e-6b9e-4e3a-8b4c-1b2c3d4e5f60",
      "author": {
        "id": "1d7c7a9e-6b9e-4e3a-8b4c-1b2c3d4e5f60",
        "username": "member_1",
        "display_name": "Member One",
        "avatar_url": null,
        "is_verified": false
      },
      "content": "Community update",
      "category": "football",
      "hashtags": ["#ZOID"],
      "imagePath": null,
      "status": "published",
      "createdAt": "2026-12-17T10:00:00.000Z",
      "updatedAt": "2026-12-17T10:00:00.000Z"
    }
  ],
  "pagination": { "limit": 20, "nextCursor": null }
}
\`\`\`

- **Errors:** \`400\` invalid query/cursor or database failure.
- **Validation/business rules:** The route returns Community records only. \`category=general\` does not represent a stored category.

### GET \`/posts/:postId\`

- **Purpose:** Retrieve one visible Community post.
- **Authentication:** Public.
- **How it works:** Selects by UUID only if status is \`published\` and \`deleted_at\` is null; attaches author's public profile.
- **Path parameters:** \`postId\` — UUID.
- **Success:** \`200\`, \`{ "data": <post> }\`.
- **Errors:** \`400\` malformed UUID/database failure; \`404\` missing, deleted or non-published post.

### GET \`/posts/:postId/comments\`

- **Purpose:** List published comments for a visible post.
- **Authentication:** Public.
- **How it works:** First confirms the parent post is publicly visible; then lists published comments oldest first and attaches public author profiles.
- **Path/query parameters:** \`postId\` UUID; \`limit\` 1–50 default 20; \`cursor\` opaque max 256 chars. The shared DTO also accepts \`category\`, \`tag\` and \`authorId\`, but those fields are ignored by this handler.
- **Success:** \`200\`, paginated comments containing \`id\`, \`postId\`, \`authorId\`, \`author\`, \`content\`, \`createdAt\`, \`updatedAt\`.
- **Errors:** \`400\` invalid UUID/cursor/database failure; \`404\` parent post not visible.

### POST \`/posts\`

- **Purpose:** Create a Community post.
- **Authentication:** Required; member or admin.
- **How it works:** Validates optional image namespace, trims content, sets author from verified identity, defaults hashtags to an empty array and image path to null, then inserts through caller-scoped Supabase client. The database default supplies published status.
- **Request body:**

| Field | Type | Rules |
|---|---|---|
| \`content\` | string | 1–5,000 chars; must contain non-whitespace |
| \`category\` | string | Required; one of the four stored categories |
| \`hashtags\` | string[] | Optional; max 10 items; each string max 40 chars |
| \`imagePath\` | string | Optional; max 500 chars; must start with \`posts/<verified-user-id>/\` |

Example:

\`\`\`json
{
  "content": "Community update",
  "category": "football",
  "hashtags": ["#ZOIDCommunity"],
  "imagePath": "posts/8d7c7a9e-6b9e-4e3a-8b4c-1b2c3d4e5f60/2a7f1d.webp"
}
\`\`\`

- **Success:** \`201\`, \`{ "data": <created-post> }\`.
- **Errors:** \`400\` DTO validation or insert failure; \`401\` unauthenticated; \`403\` image path outside caller namespace.
- **Validation/business rules:** Client cannot set author ID, status or moderation fields. Path prefix is checked by the API; object existence is not checked here.

### PATCH \`/posts/:postId\`

- **Purpose:** Edit an existing Community post.
- **Authentication:** Required; post owner only (admin is not granted an edit bypass).
- **How it works:** Checks that at least one DTO field was supplied, validates image namespace if supplied, confirms the post is currently published/non-deleted and owned by caller, then updates only editable columns.
- **Path parameters:** \`postId\` UUID.
- **Request body:** Any non-empty subset of:
  - \`content\`: string, 1–5,000 chars, non-whitespace.
  - \`category\`: one of \`football\`, \`basketball\`, \`baseball\`, \`track\`.
  - \`hashtags\`: string array, max 10 items, each max 40 chars.
  - \`imagePath\`: string max 500 chars, must be under \`posts/<verified-user-id>/\`.
- **Example:**

\`\`\`json
{ "content": "Updated community update", "hashtags": ["#ZOID"] }
\`\`\`

- **Success:** \`200\`, \`{ "data": <updated-post> }\`.
- **Errors:** \`400\` invalid body, empty body, or database update failure; \`401\` unauthenticated; \`403\` caller is not owner or image path belongs to another namespace; \`404\` post not available for mutation.

### DELETE \`/posts/:postId\`

- **Purpose:** Soft-delete a Community post.
- **Authentication:** Required; owner or admin.
- **How it works:** Loads the post (using the privileged client for admins), checks ownership unless caller is admin, then updates status to \`deleted\`, sets \`deleted_at\` and updates timestamp. It does not physically delete the row.
- **Path parameters:** \`postId\` UUID.
- **Body/query:** None.
- **Success:** \`200\`, \`{ "data": { "id": "uuid", "deleted": true } }\`.
- **Errors:** \`400\` database failure; \`401\` unauthenticated; \`403\` non-owner member; \`404\` post missing, deleted or not published.

### POST \`/posts/:postId/comments\`

- **Purpose:** Add a comment to a visible Community post.
- **Authentication:** Required; member or admin.
- **How it works:** Confirms parent post visibility, inserts a comment with author from verified identity, trims content and attaches public author profile.
- **Path parameters:** \`postId\` UUID.
- **Request body:** \`content\` string, 1–2,000 chars, must contain non-whitespace.
- **Example:** \`{ "content": "Well done!" }\`
- **Success:** \`201\`, \`{ "data": <comment> }\`.
- **Errors:** \`400\` invalid body/database failure; \`401\` unauthenticated; \`404\` parent post not visible.

### PUT and DELETE interaction endpoints

The following six routes share the same behaviour pattern:

| Method | Route | Effect |
|---|---|---|
| PUT | \`/posts/:postId/like\` | Like post |
| DELETE | \`/posts/:postId/like\` | Remove own like |
| PUT | \`/posts/:postId/repost\` | Repost |
| DELETE | \`/posts/:postId/repost\` | Remove own repost |
| PUT | \`/posts/:postId/bookmark\` | Bookmark post |
| DELETE | \`/posts/:postId/bookmark\` | Remove own bookmark |

- **Authentication:** Required; member or admin.
- **Path parameters:** \`postId\` UUID.
- **Body/query:** None.
- **How it works:** Confirms the post is visible. PUT uses an upsert with duplicate-ignore semantics; DELETE removes only the caller's row.
- **Success:** \`200\`, \`{ "data": { "postId": "uuid", "active": true } }\` for PUT; \`active: false\` for DELETE.
- **Errors:** \`400\` malformed UUID/database failure; \`401\` unauthenticated; \`404\` post not visible.
- **Validation/business rules:** Writes are idempotent. These routes do not return aggregate like/repost counts.

### GET \`/bookmarks/posts\`

- **Purpose:** List the caller's saved Community posts.
- **Authentication:** Required; member or admin.
- **How it works:** Queries the caller's bookmark rows, joins only published/non-deleted posts, attaches public author profiles and paginates by bookmark creation time.
- **Query parameters:** \`limit\` 1–50 default 20; \`cursor\` opaque max 256 chars. Shared DTO also accepts \`category\`, \`tag\`, \`authorId\`, but this service does not apply them.
- **Success:** \`200\`, paginated \`data\` entries containing \`post_id\`, \`created_at\` and nested \`post\`.
- **Errors:** \`400\` invalid cursor/database failure; \`401\` unauthenticated.
- **Validation/business rules:** Only the caller's bookmarks are selected; hidden/deleted posts are omitted.

---

## 6. Archives

Archives is a separate long-form story domain. Stored categories match Community's four slugs, but Archive records, comments and interactions are stored independently. \`general\` is a query-only filter.

### GET \`/archives\`

- **Purpose:** List published Archive stories.
- **Authentication:** Public.
- **How it works:** Selects published/non-deleted stories, optionally filters by category and title query, sorts by creation date, attaches public author profiles and returns a cursor.
- **Query parameters:**

| Parameter | Type | Rules |
|---|---|---|
| \`category\` | string | Optional: \`general\`, \`football\`, \`basketball\`, \`baseball\`, \`track\` |
| \`q\` | string | Optional; max 100 chars; title search |
| \`sort\` | string | \`newest\` (default) or \`oldest\` |
| \`limit\` | integer | 1–50; default 20 |
| \`cursor\` | string | Opaque; max 256 chars |

- **Success:** \`200\`, paginated Archive story objects: \`id\`, \`authorId\`, \`author\`, \`title\`, \`location\`, \`storyYear\`, \`category\`, \`kit\`, \`pullQuote\`, \`content\`, \`coverImagePath\`, \`status\`, \`featured\`, \`createdAt\`, \`updatedAt\`.
- **Example request:** \`GET /api/v1/archives?category=general&sort=newest&limit=20\`
- **Errors:** \`400\` invalid query/cursor/database failure.
- **Validation/business rules:** Returns Archive stories only, never Community posts.

### GET \`/archives/:id\`

- **Purpose:** Retrieve one published Archive story.
- **Authentication:** Public.
- **How it works:** Selects by UUID only when published and not soft-deleted, then attaches author public profile.
- **Path parameters:** \`id\` UUID.
- **Success:** \`200\`, \`{ "data": <archive-story> }\`.
- **Errors:** \`400\` malformed UUID/database failure; \`404\` story missing or not publicly visible.

### GET \`/archives/:id/comments\`

- **Purpose:** List published comments on a visible Archive story.
- **Authentication:** Public.
- **How it works:** Checks parent story visibility, selects published comments oldest first and attaches author public profiles.
- **Path/query parameters:** \`id\` UUID; \`limit\` 1–50 default 20; \`cursor\` opaque max 256 chars. Shared Archive query DTO also accepts category, q and sort, but they are ignored here.
- **Success:** \`200\`, paginated comments with \`id\`, \`storyId\`, \`authorId\`, \`author\`, \`content\`, \`createdAt\`, \`updatedAt\`.
- **Errors:** \`400\` invalid UUID/cursor/database failure; \`404\` parent story not visible.

### POST \`/archives/submissions\`

- **Purpose:** Submit and immediately publish an Archive story.
- **Authentication:** Required; member or admin.
- **How it works:** Derives author from verified identity; trims text fields; validates optional cover path; inserts through caller-scoped client. Database default status is \`published\`; there is no pre-publication review queue.
- **Request body:**

| Field | Type | Rules |
|---|---|---|
| \`title\` | string | 3–160 chars; non-whitespace |
| \`location\` | string | 1–120 chars; non-whitespace |
| \`storyYear\` | integer | 1800–2200 |
| \`category\` | string | One of four stored category slugs |
| \`kit\` | string | Optional; max 120 chars |
| \`pullQuote\` | string | Optional; max 500 chars |
| \`content\` | string | 20–30,000 chars; non-whitespace |
| \`coverImagePath\` | string | Optional; 1–500 chars; must identify a path under \`archives/<verified-user-id>/\` |

Example:

\`\`\`json
{
  "title": "A Season to Remember",
  "location": "Lagos, Nigeria",
  "storyYear": 2024,
  "category": "track",
  "kit": "Club colours",
  "pullQuote": "A defining season",
  "content": "The full athlete story goes here...",
  "coverImagePath": "archives/8d7c7a9e-6b9e-4e3a-8b4c-1b2c3d4e5f60/cover.webp"
}
\`\`\`

- **Success:** \`201\`, \`{ "data": <archive-story> }\`.
- **Errors:** \`400\` DTO/path syntax/database failure; \`401\` unauthenticated; \`403\` path not in caller's namespace.
- **Validation/business rules:** Cover path is optional; omission stores null. API validates namespace and path syntax but does not check that the Storage object exists. The API cannot set author, status or featured state.

### PATCH \`/archives/:id\`

- **Purpose:** Edit an existing Archive story.
- **Authentication:** Required; story owner only (admin does not bypass edit ownership).
- **How it works:** Requires at least one editable field, validates supplied cover path, verifies current published/non-deleted story ownership, then updates supplied columns only.
- **Path parameters:** \`id\` UUID.
- **Request body:** Any non-empty subset of the submission fields. Rules remain the same as create. \`kit\` and \`pullQuote\` additionally accept \`null\` to clear those optional fields. \`coverImagePath\` is an optional string when supplied; this DTO does not allow null to clear the image explicitly.
- **Example:** \`{ "title": "Revised story title", "pullQuote": null }\`
- **Success:** \`200\`, \`{ "data": <updated-archive-story> }\`.
- **Errors:** \`400\` invalid/empty body, invalid path or update failure; \`401\` unauthenticated; \`403\` non-owner or cross-user image path; \`404\` story unavailable.

### DELETE \`/archives/:id\`

- **Purpose:** Soft-delete an Archive story.
- **Authentication:** Required; owner or admin.
- **How it works:** Owner deletion updates story status to \`deleted\` and sets \`deleted_at\`. Admin deletion calls the audited \`moderate_content\` database function, which removes the story and writes an audit row atomically.
- **Path parameters:** \`id\` UUID.
- **Success:** \`200\`, \`{ "data": { "id": "uuid", "deleted": true } }\`.
- **Errors:** \`400\` database/RPC failure; \`401\` unauthenticated; \`403\` non-owner member; \`404\` story missing/not published/not restorable.

### POST \`/archives/:id/comments\`

- **Purpose:** Add a comment to a visible Archive story.
- **Authentication:** Required; member or admin.
- **How it works:** Verifies story visibility, inserts a comment using verified author ID and returns comment with public author profile.
- **Path parameters:** \`id\` UUID.
- **Request body:** \`content\` string, 1–2,000 chars, non-whitespace.
- **Example:** \`{ "content": "Thank you for sharing this story." }\`
- **Success:** \`201\`, \`{ "data": <archive-comment> }\`.
- **Errors:** \`400\` invalid body/database failure; \`401\` unauthenticated; \`404\` parent story not visible.

### PUT and DELETE Archive interaction endpoints

| Method | Route | Effect |
|---|---|---|
| PUT | \`/archives/:id/like\` | Like story |
| DELETE | \`/archives/:id/like\` | Remove own like |
| PUT | \`/archives/:id/bookmark\` | Bookmark story |
| DELETE | \`/archives/:id/bookmark\` | Remove own bookmark |

- **Authentication:** Required; member or admin.
- **Path parameters:** \`id\` UUID.
- **Body/query:** None.
- **How it works:** Confirms story is publicly visible; PUT upserts the caller's interaction idempotently; DELETE removes only the caller's row.
- **Success:** \`200\`, \`{ "data": { "storyId": "uuid", "active": true|false } }\`.
- **Errors:** \`400\` malformed UUID/database failure; \`401\` unauthenticated; \`404\` story not visible.
- **Validation/business rules:** No aggregate counts are returned.

### PUT \`/archives/:id/read\`

- **Purpose:** Record that the authenticated member read a story.
- **Authentication:** Required; member or admin.
- **How it works:** Verifies story visibility and upserts \`archive_reads\` for the caller. Database retains first-read time and updates last-read time.
- **Path parameters:** \`id\` UUID.
- **Body/query:** None.
- **Success:** \`200\`, \`{ "data": { "storyId": "uuid", "recorded": true, "lastReadAt": "ISO timestamp" } }\`.
- **Errors:** \`400\` malformed UUID/database failure; \`401\` unauthenticated; \`404\` story not visible.

### GET \`/bookmarks/archives\`

- **Purpose:** List the caller's saved Archive stories.
- **Authentication:** Required; member or admin.
- **How it works:** Reads caller's \`archive_bookmarks\`, joins published/non-deleted stories, attaches public author profiles and paginates newest bookmark first.
- **Query parameters:** \`limit\` 1–50 default 20; \`cursor\` opaque max 256 chars. The shared Archive query DTO accepts category, q and sort too, but they are not applied by this service.
- **Success:** \`200\`, paginated entries containing nested \`story\` and \`created_at\`.
- **Errors:** \`400\` invalid cursor/database failure; \`401\` unauthenticated.

### GET \`/archives/reading-history\`

- **Purpose:** List the caller's Archive reading history.
- **Authentication:** Required; member or admin.
- **How it works:** Reads caller's \`archive_reads\`, joins published/non-deleted stories, attaches public author profiles and sorts by \`last_read_at\` descending.
- **Query parameters:** \`limit\` 1–50 default 20; \`cursor\` opaque max 256 chars. Shared Archive query DTO accepts category, q and sort too, but they are not applied.
- **Success:** \`200\`, paginated entries containing nested \`story\` and \`last_read_at\`.
- **Errors:** \`400\` invalid cursor/database failure; \`401\` unauthenticated.

---

## 7. Reports and content moderation

All routes in this controller have a class-level authentication guard. Reporting is member-authenticated; review and moderation routes additionally require admin role.

### POST \`/reports\`

- **Purpose:** Report a published Community post or Archive story.
- **Authentication:** Required; member or admin.
- **How it works:** Resolves the target table from \`targetType\`, verifies the target is published/non-deleted, inserts a report with reporter ID from verified identity, and returns the database-generated report ID.
- **Request body:**

| Field | Type | Rules |
|---|---|---|
| \`targetType\` | string | \`post\` or \`archive_story\` |
| \`targetId\` | UUID string | Required |
| \`reason\` | string | Required; non-whitespace; max 64 chars |
| \`details\` | string | Optional; max 2,000 chars |

Example:

\`\`\`json
{
  "targetType": "post",
  "targetId": "8d7c7a9e-6b9e-4e3a-8b4c-1b2c3d4e5f60",
  "reason": "Harassment",
  "details": "Additional context for moderators."
}
\`\`\`

- **Success:** \`201\`, \`{ "data": { "id": "uuid", "targetType": "post", "targetId": "uuid", "status": "open" } }\`.
- **Errors:** \`400\` invalid body/database insert failure; \`401\` unauthenticated; \`404\` target not found or not publicly visible.
- **Validation/business rules:** The API accepts reports only for \`post\` and \`archive_story\`; reporter identity is server-derived. This is not a public/anonymous reporting endpoint.

### GET \`/admin/reports\`

- **Purpose:** Retrieve the admin moderation queue.
- **Authentication:** Admin only.
- **How it works:** Uses the privileged client to select report fields ordered newest first, limited to 100 rows.
- **Parameters/body:** None.
- **Success:** \`200\`, \`{ "data": [report, ...] }\`. Report fields: \`id\`, \`reporter_id\`, \`target_type\`, \`target_id\`, \`reason\`, \`details\`, \`status\`, \`reviewed_by\`, \`reviewed_at\`, \`resolution_note\`, \`created_at\`.
- **Errors:** \`401\` unauthenticated; \`403\` non-admin; \`400\` database read failure.

### PATCH \`/admin/reports/:id\`

- **Purpose:** Review, dismiss or action a report.
- **Authentication:** Admin only.
- **How it works:** Calls the privileged \`review_content_report\` database function with verified admin ID. The function validates the admin, updates report review fields and writes an audit record in the same transaction.
- **Path parameters:** \`id\` report UUID.
- **Request body:**
  - \`status\`: required; \`reviewed\`, \`dismissed\` or \`actioned\`.
  - \`resolutionNote\`: optional string, max 1,000 chars.
- **Example:** \`{ "status": "dismissed", "resolutionNote": "No policy violation found." }\`
- **Success:** \`200\`, \`{ "data": { "id": "uuid", "status": "dismissed", "reviewedAt": "ISO timestamp" } }\`.
- **Errors:** \`400\` invalid body/RPC failure; \`401\` unauthenticated; \`403\` non-admin; \`404\` report not found.

### POST \`/admin/content/:type/:id/remove\`

- **Purpose:** Admin soft-removal of Community or Archive content.
- **Authentication:** Admin only.
- **Path parameters:** \`type\` is \`post\` or \`archive_story\`; \`id\` UUID.
- **Request body:** \`reason\` string, 3–500 chars, non-whitespace.
- **How it works:** Calls privileged \`moderate_content\`; the database function validates the admin and target, updates status/deleted timestamp and writes an audit row atomically.
- **Success:** \`200\`, \`{ "data": { "id": "uuid", "targetType": "post", "action": "remove" } }\`.
- **Errors:** \`400\` unsupported type/invalid body/RPC failure; \`401\` unauthenticated; \`403\` non-admin; \`404\` target not found.
- **Validation/business rules:** Posts become \`deleted\`; Archive stories become \`removed\`. Evidence is retained; this is not a hard delete.

### POST \`/admin/content/:type/:id/restore\`

- **Purpose:** Restore eligible soft-removed content.
- **Authentication:** Admin only.
- **Path parameters/body:** Same as remove.
- **How it works:** Calls \`moderate_content\` with action \`restore\`; only rows in a restorable removed/deleted state are updated to \`published\`, and an audit record is inserted atomically.
- **Success:** \`200\`, \`{ "data": { "id": "uuid", "targetType": "archive_story", "action": "restore" } }\`.
- **Errors:** \`400\` unsupported type/invalid body/RPC failure; \`401\` unauthenticated; \`403\` non-admin; \`404\` content missing or not restorable.

---

## 8. Events and RSVPs

Public event reads expose only published events. Admin management is routed through privileged database functions that verify the supplied admin identity against the trusted profile role and write audit records. RSVP writes are transactional and serialized against the event row.

### GET \`/events\`

- **Purpose:** List published events.
- **Authentication:** Public.
- **How it works:** Selects published events ordered by \`starts_at\` ascending, then calls \`get_event_availability\` to attach RSVP counts.
- **Query parameters:** \`limit\` integer 1–50, default 20; \`cursor\` opaque max 256 chars.
- **Success:** \`200\`, paginated event objects with:
  - \`id\`, \`title\`, \`description\`, \`startsAt\`, \`endsAt\`, \`timezone\`, \`location\`, \`division\`
  - \`registrationRequired\`, \`capacity\`, \`registrationClosesAt\`, \`imagePath\`, \`status\`, \`createdAt\`, \`updatedAt\`
  - \`confirmedRsvps\` integer and \`spotsRemaining\` integer or null.
- **Example request:** \`GET /api/v1/events?limit=20\`
- **Errors:** \`400\` invalid cursor/database/availability lookup failure.
- **Validation/business rules:** Only \`published\` events are returned. For non-registration events, \`confirmedRsvps\` is zero and \`spotsRemaining\` is null. For required-registration events with unlimited capacity, \`spotsRemaining\` is null.

### GET \`/events/:eventId\`

- **Purpose:** Retrieve one published event and availability.
- **Authentication:** Public.
- **How it works:** Loads published event by UUID and enriches it with availability.
- **Path parameters:** \`eventId\` UUID.
- **Success:** \`200\`, \`{ "data": <event-with-availability> }\`.
- **Errors:** \`400\` malformed UUID/database failure; \`404\` event not found or not published.

### POST \`/admin/events\`

- **Purpose:** Create an event.
- **Authentication:** Admin only.
- **How it works:** Validates event fields and schedule, maps camelCase input to database columns, then calls privileged \`manage_event\`. The database function checks the admin role and creates an audit record.
- **Request body:**

| Field | Type | Rules |
|---|---|---|
| \`title\` | string | 3–160 chars, non-whitespace |
| \`description\` | string | 1–5,000 chars, non-whitespace |
| \`startsAt\` | ISO timestamp string | Strict ISO-8601 and must end in \`Z\` |
| \`endsAt\` | ISO timestamp string | Strict ISO-8601 and must end in \`Z\`; later than start |
| \`timezone\` | string | Valid IANA timezone; 1–64 chars |
| \`location\` | string | 1–240 chars, non-whitespace |
| \`division\` | string | \`ZOID TRACK\`, \`ZOID SPORTS\`, \`ZOID COURT\` |
| \`registrationRequired\` | boolean | Optional; defaults to true |
| \`capacity\` | integer or null | Optional; non-negative; null means unlimited |
| \`registrationClosesAt\` | ISO timestamp or null | Optional; must end in \`Z\`; for required registration cannot be later than start |
| \`imagePath\` | string or null | Optional; 1–500 chars, non-whitespace |
| \`status\` | string | Optional; \`draft\` or \`published\`; defaults to \`draft\` |

Example:

\`\`\`json
{
  "title": "ZOID Track Meet",
  "description": "A community track event.",
  "startsAt": "2027-02-10T09:00:00Z",
  "endsAt": "2027-02-10T16:00:00Z",
  "timezone": "Africa/Lagos",
  "location": "Lagos, Nigeria",
  "division": "ZOID TRACK",
  "registrationRequired": true,
  "capacity": 100,
  "registrationClosesAt": "2027-02-09T23:59:00Z",
  "imagePath": "events/<user-id>/<object-name>.webp",
  "status": "draft"
}
\`\`\`

- **Success:** \`201\`, \`{ "data": <event> }\`. The create/update result maps event fields but does not include availability counts; use public GET to obtain them.
- **Errors:** \`400\` DTO/schedule/database constraint failure; \`401\` unauthenticated; \`403\` non-admin; \`404\` not applicable for create.
- **Validation/business rules:** \`createdBy\` is the verified admin ID. The HTTP service does not validate that \`imagePath\` belongs to a particular user's namespace. Use \`POST /uploads/sign\` to obtain an API-generated path.

### PATCH \`/admin/events/:eventId\`

- **Purpose:** Partially update an event and its registration settings.
- **Authentication:** Admin only.
- **How it works:** Requires at least one supplied field, maps supplied fields to database columns and calls \`manage_event\`; database transaction validates admin, updates the event, checks confirmed RSVP count against capacity when registration is required, and writes audit record.
- **Path parameters:** \`eventId\` UUID.
- **Request body:** Any non-empty subset of the create fields. \`status\` may be \`draft\`, \`published\` or \`cancelled\`. \`capacity\` and \`registrationClosesAt\` accept null. For schedule validation, the service checks start/end ordering itself when both are supplied; database constraints validate the resulting stored schedule and registration deadline.
- **Example:** \`{ "capacity": 120, "registrationClosesAt": null }\`
- **Success:** \`200\`, \`{ "data": <updated-event> }\`.
- **Errors:** \`400\` invalid/empty body or database constraint failure; \`401\` unauthenticated; \`403\` non-admin; \`404\` event missing; \`409\` capacity below confirmed RSVP count (message \`CAPACITY_BELOW_CONFIRMED_RSVPS\`).
- **Validation/business rules:** Switching registration on validates existing confirmed RSVPs against capacity. Switching it off disables RSVP operations and capacity/deadline enforcement for attendance. Admin changes are audited.

### DELETE \`/admin/events/:eventId\`

- **Purpose:** Cancel an event (not physically delete it).
- **Authentication:** Admin only.
- **How it works:** Calls \`manage_event\` with action \`cancel\`; the event status changes to \`cancelled\` and an audit row is written.
- **Path parameters:** \`eventId\` UUID.
- **Body/query:** None.
- **Success:** \`200\`, \`{ "data": <cancelled-event> }\`.
- **Errors:** \`400\` database/RPC failure; \`401\` unauthenticated; \`403\` non-admin; \`404\` event not found.
- **Validation/business rules:** RSVP history is retained. Cancelled events no longer appear in public event GET routes. RSVP registration attempts are rejected as unavailable.

### PUT \`/events/:eventId/rsvp\`

- **Purpose:** Register the current member for an event that requires registration.
- **Authentication:** Required; member or admin.
- **How it works:** Calls \`manage_event_rsvp\` using verified user ID. The database function locks the event row, verifies it is published and registration is required, handles an existing confirmed RSVP idempotently, checks deadline and capacity, then inserts/reactivates a confirmed RSVP.
- **Path parameters:** \`eventId\` UUID.
- **Body/query:** None.
- **Success:** \`200\`, RPC data:
  - \`eventId\`: UUID
  - \`status\`: \`confirmed\`
  - \`alreadyRegistered\`: boolean
- **Errors:** \`400\` invalid UUID or unclassified database failure; \`401\` unauthenticated; \`403\` database permission failure; \`404\` event not found; \`409\` one of:
  - \`REGISTRATION_NOT_REQUIRED\`
  - \`EVENT_FULL\`
  - \`REGISTRATION_CLOSED\`
  - \`EVENT_NOT_AVAILABLE\`
- **Validation/business rules:** Registration closes at \`registrationClosesAt\`, or at \`startsAt\` when no explicit deadline exists. Capacity counts confirmed RSVPs. Duplicate confirmed registration returns success with \`alreadyRegistered: true\`. Row locking prevents concurrent overbooking.

### DELETE \`/events/:eventId/rsvp\`

- **Purpose:** Cancel the caller's confirmed RSVP.
- **Authentication:** Required; member or admin.
- **How it works:** Calls \`manage_event_rsvp\` with action \`cancel\`; the database updates only the caller's confirmed RSVP to cancelled. It serializes against event changes and immediately frees capacity.
- **Path parameters:** \`eventId\` UUID.
- **Body/query:** None.
- **Success:** \`200\`, RPC data: \`{ "eventId": "uuid", "status": "cancelled", "changed": true|false }\`.
- **Errors:** \`400\` invalid UUID/unclassified database failure; \`401\` unauthenticated; \`403\` database permission failure; \`404\` event not found; \`409\` \`REGISTRATION_NOT_REQUIRED\` for events where RSVP is disabled.
- **Validation/business rules:** Cancelling when no confirmed RSVP exists is idempotent and returns \`changed: false\`.

### GET \`/events/:eventId/rsvp/me\`

- **Purpose:** Retrieve the caller's RSVP for a published event.
- **Authentication:** Required; member or admin.
- **How it works:** First loads the public event. If registration is not required, returns \`data: null\`; otherwise selects the caller's RSVP row.
- **Path parameters:** \`eventId\` UUID.
- **Body/query:** None.
- **Success:** \`200\`, either \`{ "data": null }\` or an RSVP object with \`eventId\`, \`userId\`, \`status\`, \`createdAt\`, \`updatedAt\`.
- **Errors:** \`400\` invalid UUID/database failure; \`401\` unauthenticated; \`404\` event not found or not published.
- **Validation/business rules:** Only the caller's RSVP is returned. No RSVP row is expected for non-registration events.

---

## 9. Contact enquiries

### POST \`/contact/messages\`

- **Purpose:** Public contact form submission.
- **Authentication:** Public.
- **How it works:** Uses the TCP connection peer address (\`request.socket.remoteAddress\`), not caller-supplied forwarding headers. The service hashes that address with SHA-256 and calls the privileged \`submit_contact_message\` database function. PostgreSQL atomically increments the fixed-window counter and inserts the message if the limit permits.
- **Request body:**

| Field | Type | Rules |
|---|---|---|
| \`name\` | string | Required; trimmed; 2–100 chars; non-whitespace |
| \`email\` | string | Required valid email; max 254 chars; trimmed/lowercased before storage |
| \`topic\` | string | Required; trimmed; 2–120 chars; non-whitespace |
| \`message\` | string | Required; trimmed; 10–5,000 chars; non-whitespace |

Example:

\`\`\`json
{
  "name": "Ada Lovelace",
  "email": "ada@example.com",
  "topic": "Community enquiry",
  "message": "Please contact me about joining the community."
}
\`\`\`

- **Success:** \`201\`, \`{ "data": { "id": "uuid", "status": "open", "createdAt": "ISO timestamp" } }\`.
- **Errors:** \`400\` DTO validation failure; \`429\` when the connection IP exceeds five submissions in the active window; \`500\` database/RPC failure or invalid RPC result.
- **Validation/business rules:** Maximum five submissions per connection IP in a fixed one-hour window anchored on the first request. The sixth and subsequent requests in that window are rate-limited. The database stores only the SHA-256 digest in the rate-limit table. The API does not trust \`X-Forwarded-For\` for this limiter. There is no \`Retry-After\` header implemented in the service.

### GET \`/admin/contact/messages\`

- **Purpose:** Retrieve the contact enquiry inbox.
- **Authentication:** Admin only.
- **How it works:** Uses the privileged client to return the latest 100 messages.
- **Parameters/body:** None.
- **Success:** \`200\`, \`{ "data": [ { "id", "name", "email", "topic", "message", "status", "created_at" }, ... ] }\`.
- **Errors:** \`401\` unauthenticated; \`403\` non-admin; \`500\` database read failure.
- **Validation/business rules:** Contact message contents and email are private admin data; there is no public read route.

### PATCH \`/admin/contact/messages/:messageId\`

- **Purpose:** Change an enquiry's workflow status.
- **Authentication:** Admin only.
- **How it works:** Calls privileged \`update_contact_message_status\` with verified admin ID. The database function rechecks the admin role and updates the status.
- **Path parameters:** \`messageId\` UUID.
- **Request body:** \`status\` required; one of \`open\`, \`in_progress\`, \`resolved\`.
- **Example:** \`{ "status": "resolved" }\`
- **Success:** \`200\`, \`{ "data": <updated-contact-message-row> }\` (database function returns the updated row as JSON).
- **Errors:** \`400\` invalid status/body or database failure; \`401\` unauthenticated; \`403\` non-admin/database permission denied; \`404\` message not found; \`500\` unexpected RPC failure.
- **Validation/business rules:** No other contact fields are editable through this route.

---

## 10. Signed media uploads

### POST \`/uploads/sign\`

- **Purpose:** Create a server-generated, path-bound Supabase Storage upload target.
- **Authentication:** Required; member or admin.
- **How it works:** Validates the requested purpose and MIME type, generates a random UUID filename with the corresponding extension, and asks the privileged Storage client for a signed upload URL with \`upsert: false\`.
- **Request body:**

| Field | Type | Allowed values |
|---|---|---|
| \`purpose\` | string | \`posts\`, \`archives\`, \`events\` |
| \`contentType\` | string | \`image/jpeg\`, \`image/png\`, \`image/webp\` |

Example:

\`\`\`json
{ "purpose": "posts", "contentType": "image/webp" }
\`\`\`

- **Success:** \`201\`, \`{ "data": { "bucket", "path", "contentType", "maxFileSizeBytes", "signedUrl", "token" } }\`.
  - \`bucket\` is \`zoid-media\`.
  - \`path\` is \`<purpose>/<verified-user-id>/<random-uuid>.<jpg|png|webp>\`.
  - \`maxFileSizeBytes\` is \`5242880\` (5 MiB).
  - \`signedUrl\` and \`token\` are Storage upload credentials for this exact path.
- **Errors:** \`400\` invalid purpose or MIME type; \`401\` unauthenticated; \`500\` Storage signing failure.
- **Validation/business rules:** Client cannot choose the path, filename or user ID. The bucket is public-read, allows only JPEG/PNG/WebP and has a 5 MiB object-size limit. Browser-role direct writes are denied; the signed URL/token is the intended upload authorization. The endpoint does not accept file bytes and does not inspect the actual file; upload the file to the returned signed Storage target using the Supabase Storage upload flow. Store the returned object path in the relevant content record. The service-role key is never returned.

---

## 11. Important implementation boundaries and frontend notes

1. **Auth lifecycle is client-side Supabase Auth.** Do not look for backend signup, sign-in, sign-out, refresh, confirmation or password-reset routes; none are implemented here.
2. **Public and private profile projections differ.** Public routes never return email, phone or role. \`/auth/me\` and \`/profiles/me\` are private.
3. **Community and Archives are independent.** Use separate feeds and detail/comment endpoints. Do not merge the two domains in API requests.
4. **Category values:** send only \`football\`, \`basketball\`, \`baseball\`, or \`track\` in content writes. \`general\` is a list filter only. Event \`division\` is a separate presentation value: \`ZOID TRACK\`, \`ZOID SPORTS\`, or \`ZOID COURT\`.
5. **Uploads precede content writes.** Request a signed path from \`POST /uploads/sign\`, upload the file to Storage, then submit that path in post/story/event data as applicable.
6. **Post and Archive ownership differ for deletion vs editing.** Only owners edit. Owner or admin can delete; admin removal/restoration is audited. A normal member cannot edit another member's content.
7. **Event registration is per-event.** Hide RSVP controls when \`registrationRequired=false\`. The backend rejects RSVP writes with \`409 REGISTRATION_NOT_REQUIRED\`.
8. **Event create/update results do not include availability counts.** Public event GET routes add \`confirmedRsvps\` and \`spotsRemaining\`.
9. **Contact intake is public, inbox is admin-only.** Rate-limit handling is a \`429\`; do not assume a \`Retry-After\` header.
10. **No share endpoint or share counter exists.** Sharing an Archive story is a frontend action using its public URL.
11. **No comment edit/delete routes are implemented.** The API exposes comment list and create only.
12. **No global auth guard is enabled.** Public GET routes and contact intake remain public; only route/controller-level guards protect the operations described above.
13. **No commerce routes are implemented.** Products, cart, checkout, orders, payments, inventory and storefront administration are outside this API.

## 12. Discrepancies and implementation caveats identified during inspection

These are deliberately documented rather than silently filled in with intended behaviour:

- **Profile relationship query DTO reuse:** followers/following routes use \`ListPostsQueryDto\`, but only \`limit\` and \`cursor\` are actually applied. Other accepted query fields are ignored.
- **Comment/bookmark query DTO reuse:** post comments and saved-post routes accept some extra shared DTO query fields which are not used for filtering. Archive comments, bookmarks and reading history similarly accept Archive list fields that are not applied.
- **Upload file size:** the signing DTO contains only \`purpose\` and \`contentType\`; actual file size is not submitted to or checked by the NestJS endpoint. The 5 MiB limit is configured on the Storage bucket. The frontend must handle Storage upload errors.
- **Image object existence:** post and Archive content services validate the member path prefix (Archive also validates path syntax) but do not verify that the Storage object exists. Archive cover path is optional. Event \`imagePath\` is accepted as a string/null but this service does not validate its namespace or existence.
- **Post edit authorization:** PATCH checks the owner; admin role does not grant an edit bypass. DELETE permits owner or admin.
- **Archive edit authorization:** PATCH checks the owner; admin role does not grant an edit bypass. DELETE permits owner or admin and uses the audited moderation RPC for admins.
- **Event update schedule checks:** the service explicitly validates start/end ordering when both timestamps are included in the same PATCH. Database constraints remain responsible for validating the resulting persisted schedule/deadline when only one related field is changed.
- **Report reason semantics:** \`reason\` is a free-text non-empty string up to 64 chars, not a fixed enum.
- **Readiness dependency probes:** readiness probes Supabase Auth and the Data API separately; liveness does not test dependencies.

## 13. Source map used for this reference

Primary implementation files:

- \`src/main.ts\`, \`src/app.module.ts\`
- \`src/common/filters/http-exception.filter.ts\`
- \`src/health/health.controller.ts\`
- \`src/modules/auth/auth.controller.ts\`, \`auth.service.ts\`, guards and current-user decorator
- \`src/modules/profiles/profiles.controller.ts\`, \`profiles.service.ts\`, profile DTOs
- \`src/modules/posts/posts.controller.ts\`, \`posts.service.ts\`, post DTOs
- \`src/modules/archives/archives.controller.ts\`, \`archives.service.ts\`, \`archives.dto.ts\`
- \`src/modules/reports/reports.controller.ts\`, \`reports.service.ts\`, \`reports.dto.ts\`
- \`src/modules/events/events.controller.ts\`, \`events.service.ts\`, \`events.dto.ts\`
- \`src/modules/contact/contact.controller.ts\`, \`contact.service.ts\`, \`contact.dto.ts\`
- \`src/modules/uploads/uploads.controller.ts\`, \`uploads.service.ts\`, \`uploads.dto.ts\`
- Supabase migrations for Auth/profiles, Community, Archives/moderation, Events/RSVPs and Contact/Uploads.

Related project documentation:

- \`docs/API_CONTRACT.md\` — approved product/API contract (not a substitute for this implementation reference).
- \`docs/IMPLEMENTATION_ROADMAP.md\` — phase scope and acceptance criteria.
- \`docs/DATABASE_DESIGN.md\` — intended data model and RLS design.
- \`docs/PHASE_2_AUTH_SETUP.md\` — Supabase Auth integration and environment setup.

**Review boundary:** This is a static source review of the repository implementation. No commands, tests, builds, live Supabase requests or deployed-environment checks were run as part of writing this document.
