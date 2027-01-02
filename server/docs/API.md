# VidTube HTTP API

39 explicit operations at the backend origin (default development origin `http://localhost:5000`). Examples are independent synthetic snapshots. Replace angle-bracket placeholders locally. The example embed ID illustrates syntax only. See [frontend integration](../../docs/FRONTEND_INTEGRATION.md), [deployment notes](READINESS.md) and [test instructions](../tests/README.md).

## Reading the examples

For cross-origin browser requests, consult the [origin policy](READINESS.md#step-122-browser-access).
Allowed clients can send Authorization and Content-Type and read RateLimit,
RateLimit-Policy and Retry-After when present. Cookie credentials are disabled.

Each HTTP block gives the method, path, relevant headers and body. Use the origin above as Host and accept JSON. Omitted bodies are empty. No query parameters or pagination apply unless listed. Every path parameter named `:id` or `:videoId` is a 24-character hexadecimal MongoDB ObjectId. On video routes `:id` is the video. On playlist routes it is the playlist. A malformed ID returns 400 after any required authentication.

| Access | Headers and role | Cache and errors |
| --- | --- | --- |
| Public | No token or role required | No explicit application cache directive. Do not assume a freshness lifetime. |
| Account | `Authorization: Bearer <access-token>` for an active user or admin | Private. Missing, invalid, stale, expired or missing-account credentials return 401. Inactive accounts return 403. |
| Owner | Account that owns this playlist, including admins only for their own playlists | Account rules plus 404 for another owner's resource. |
| Admin | Account with role admin | Account rules plus 403 for an ordinary user. |
| Optional | Guests omit Authorization. If supplied, full account validation applies. | Private even for guests. Invalid credentials do not fall back to guest access. |

Private means `Cache-Control: private, no-store`. All auth routes including signup and login are private. The public view operation does not use a supplied token to record personal history.

### Common failures and limits

- All endpoints can return 500 for unexpected failures. Normal errors use `{"success":false,"message":"Invalid request"}` with a contextual message. Inspect status rather than matching prose. Health also supplies database state on 503. Unmatched API methods and paths return 404 with message `API route not found`. A path that matches an ID route can instead fail ID validation. Malformed path encoding returns 400. CORS preflight is handled separately.
- Send JSON objects with `Content-Type: application/json`. JSON parsers limit input to 100 KiB. Malformed JSON returns 400, oversized JSON 413 and unsupported parser encodings or charsets 415. Playlist create and edit enforce JSON on supplied bodies after authentication and quota checks. Elsewhere unsupported media types can leave the body undefined and cause 400 for missing fields. These parsers run before most route checks. Omit bodies on bodyless operations. Playlist delete and membership routes do not parse payloads. Personal interaction mutations reject supplied fields, arrays and unparsed nonempty bodies. An empty object is accepted.
- Every listed quota can return 429. The **read** bucket allows 120/minute and **write** allows 60/minute across playlists and interactions combined. Keys are authenticated account IDs, or guest IP for optional reads. Admin video reads share the read bucket. Other quotas are independent. Counters are in memory per process. Respect Retry-After when supplied. A dash means no dedicated endpoint limiter.
- **Page** accepts optional `page` (1 to 10000, default 1) and `limit` (1–50, default 12 unless overridden). Use one positive decimal integer per parameter without leading zeros. Invalid or duplicated pagination values return 400. Playlist reads reject unknown query keys. Catalog and collection reads ignore unknown keys. Missing and ineligible rows are excluded from collection totals. Empty and out-of-range pages return 200 with count 0. An empty dataset has totalPages 0 and both navigation flags false. A page beyond a nonempty dataset can still have hasPrevPage true. Count is the current page length.
- **Account input** uses trimmed names of 2–50 characters and trimmed lowercase email addresses with a local part, @ and dotted domain. New passwords require at least eight characters, nonblank, at most 72 UTF-8 bytes. Confirmations are nonblank and capped at 72 bytes. Never put credentials in URLs. Signup, login and password change only use their documented fields. Signup cannot assign admin. JWTs use HS256, expiry and an account version checked on each authenticated request.
- **Video input** requires title (trimmed 3–150), description (1–5000), creator (1–100), category, duration, thumbnail and videoUrl as nonblank strings on create. Write categories are Education, Music, Comedy, Sports or Travel. Duration accepts minutes and two-digit seconds, or hours, minutes and seconds with one or two hour digits (0–59), two-digit minutes and seconds (00–59). URLs must use HTTPS without embedded credentials and fit 2048 characters. The player URL needs host www.youtube.com or www.youtube-nocookie.com, no non-default port and path `/embed/` followed by 11 letters, digits, underscores or hyphens. Optional uploaded is a parseable date string or null. Optional featured, trending and isPublished are Booleans defaulting to false. Unknown keys, counters, legacyId and ownership fields reject the whole write. Only scalar true publication is public. Public video examples omit optional legacyId when absent.
- **Playlist input** permits only name (trimmed 2–100), description (up to 500 characters before trimming on POST, after trimming on PATCH) and visibility (private or public). Default description is empty and visibility private. Membership is capped at 100 slots. Read conflicts may return 409 after a bounded retry. Refresh before retrying writes.

## System and health (2)

### GET /

Check that the HTTP service responds.

Public · No dedicated quota · No explicit cache directive

No inputs. This does not ping MongoDB.

No additional route-specific errors.

```http
GET / HTTP/1.1
Host: localhost:5000
```

**200**

```json
{
  "success": true,
  "message": "Vidtube API is running!"
}
```

### GET /api/health

Check database reachability.

Public · No dedicated quota · No explicit cache directive

No inputs. Uptime is measured in seconds.

503 on failed ping with success false, message "Database unavailable" and database "Disconnected or unreachable".

```http
GET /api/health HTTP/1.1
Host: localhost:5000
```

**200**

```json
{
  "success": true,
  "message": "Vidtube API is healthy",
  "database": "Connected",
  "uptime": 82.4,
  "timestamp": "2026-12-29T10:00:00.000Z"
}
```

## Authentication (5)

### POST /api/auth/signup

Register an ordinary user.

Public · Quota 5/hour per IP · Private

Require name, email and password under Account input. Sign in separately.

400 invalid registration, 409 email already registered.

```http
POST /api/auth/signup HTTP/1.1
Host: localhost:5000
Content-Type: application/json

{
  "name": "Alex",
  "email": "alex@example.invalid",
  "password": "<new-password>"
}
```

**201**

```json
{
  "success": true,
  "message": "Account created successfully",
  "user": {
    "id": "100000000000000000000001",
    "name": "Alex",
    "email": "alex@example.invalid",
    "avatar": "",
    "role": "user",
    "createdAt": "2026-12-29T10:00:00.000Z"
  }
}
```

### POST /api/auth/login

Obtain a bearer token.

Public · Quota 10 failed attempts/15 minutes per IP · Private

Require email and password. Successful attempts are removed from the quota.

400 missing fields, 401 incorrect credentials or oversized password, 403 inactive account.

```http
POST /api/auth/login HTTP/1.1
Host: localhost:5000
Content-Type: application/json

{
  "email": "alex@example.invalid",
  "password": "<password>"
}
```

**200**

```json
{
  "success": true,
  "message": "Login successful",
  "token": "<access-token>",
  "user": {
    "id": "100000000000000000000001",
    "name": "Alex",
    "email": "alex@example.invalid",
    "avatar": "",
    "role": "user"
  }
}
```

### GET /api/auth/me

Restore or validate the current session.

Account · No dedicated quota · Private

No inputs beyond authentication.

No additional route-specific errors.

```http
GET /api/auth/me HTTP/1.1
Host: localhost:5000
Authorization: Bearer <access-token>
```

**200**

```json
{
  "success": true,
  "user": {
    "id": "100000000000000000000001",
    "name": "Alex",
    "email": "alex@example.invalid",
    "avatar": "",
    "role": "user",
    "isActive": true,
    "createdAt": "2026-12-29T10:00:00.000Z",
    "updatedAt": "2026-12-29T10:00:00.000Z"
  }
}
```

### PUT /api/auth/profile

Update profile fields or change the login address.

Account · Quota 5 email change attempts/15 minutes per account · Private

Send at least one of name, avatar or email. Avatar is empty to clear or HTTPS up to 2048 characters. Include currentPassword only alongside email. A changed normalized address requires confirmation, revokes existing sessions and returns requiresLogin. Ordinary edits and unchanged addresses omit that flag and retain sessions.

400 invalid input, unknown fields or incorrect confirmation, 409 duplicate address or stale update.

```http
PUT /api/auth/profile HTTP/1.1
Host: localhost:5000
Authorization: Bearer <access-token>
Content-Type: application/json

{
  "email": "new@example.invalid",
  "currentPassword": "<current-password>"
}
```

**200**

```json
{
  "success": true,
  "message": "Email updated. Sign in again.",
  "requiresLogin": true,
  "user": {
    "id": "100000000000000000000001",
    "name": "Alex",
    "email": "new@example.invalid",
    "avatar": "",
    "role": "user",
    "updatedAt": "2026-12-29T10:00:00.000Z"
  }
}
```

### PUT /api/auth/change-password

Rotate the password and revoke all existing sessions.

Account · Quota 5/15 minutes per IP · Private

Require currentPassword and a different newPassword under Account input. Sign in again even though the response has no requiresLogin field.

400 validation, incorrect confirmation or reuse, 404 account removed after authentication, 409 concurrent change.

```http
PUT /api/auth/change-password HTTP/1.1
Host: localhost:5000
Authorization: Bearer <access-token>
Content-Type: application/json

{
  "currentPassword": "<current-password>",
  "newPassword": "<new-password>"
}
```

**200**

```json
{
  "success": true,
  "message": "Password changed successfully"
}
```

## Private administrator video reads (2)

Both GET routes require an active administrator and use the shared read quota.
The server reloads the role for each request. All responses are private, including
401 and 403 errors. Send no body. These routes never increment views.

### GET /api/admin/videos

Accepts page (1 to 10000, default 1), limit (1 to 50,
  default 12) and status (all, published or draft, default all). Results sort by
  createdAt then _id, both descending. The response uses the public catalog
  envelope with success, count, videos and pagination. Totals reflect the filter.

### GET /api/admin/videos/:id

Accepts no query parameters. A successful response
  contains success and video. Missing videos return 404.

Invalid, repeated or unknown parameters return 400. Both routes use the public
video field allowlist and include scalar isPublished values only. A draft has
isPublished false. Malformed publication flags are excluded and return 404 on
detail. Public video routes still hide drafts from administrators.

## Video catalog, views and administration (8)

### GET /api/videos

List published videos.

Public · No dedicated quota · No explicit cache directive

Page plus optional search (trimmed literal substring, up to 100 characters, case-insensitive title, description or creator), category (case-insensitive, All or blank disables it) and sort (latest by default, oldest or popular). Blank search and sort use defaults. Latest and oldest sort by creation time then ID in the same direction. Popular orders by views, creation time and ID descending.

400 invalid or repeated supported parameters.

```http
GET /api/videos?search=walk&category=Travel&sort=latest&page=1&limit=12 HTTP/1.1
Host: localhost:5000
```

**200**

```json
{
  "success": true,
  "count": 1,
  "pagination": {
    "currentPage": 1,
    "limit": 12,
    "totalVideos": 1,
    "totalPages": 1,
    "hasNextPage": false,
    "hasPrevPage": false
  },
  "videos": [
    {
      "_id": "200000000000000000000002",
      "title": "Evening walk",
      "description": "A riverside walk.",
      "category": "Travel",
      "creator": "Alex",
      "duration": "3:12",
      "thumbnail": "https://example.invalid/walk.jpg",
      "videoUrl": "https://www.youtube.com/embed/Abc123_XyZ0",
      "views": 0,
      "likes": 0,
      "uploaded": null,
      "featured": true,
      "trending": true,
      "isPublished": true,
      "createdAt": "2026-12-29T10:00:00.000Z",
      "updatedAt": "2026-12-29T10:00:00.000Z"
    }
  ]
}
```

### GET /api/videos/trending

List published videos flagged trending.

Public · No dedicated quota · No explicit cache directive

Page, popular order. No search filter.

400 for invalid parameters.

```http
GET /api/videos/trending?page=1 HTTP/1.1
Host: localhost:5000
```

**200**

```json
{
  "success": true,
  "count": 1,
  "pagination": {
    "currentPage": 1,
    "limit": 12,
    "totalVideos": 1,
    "totalPages": 1,
    "hasNextPage": false,
    "hasPrevPage": false
  },
  "videos": [
    {
      "_id": "200000000000000000000002",
      "title": "Evening walk",
      "description": "A riverside walk.",
      "category": "Travel",
      "creator": "Alex",
      "duration": "3:12",
      "thumbnail": "https://example.invalid/walk.jpg",
      "videoUrl": "https://www.youtube.com/embed/Abc123_XyZ0",
      "views": 0,
      "likes": 0,
      "uploaded": null,
      "featured": true,
      "trending": true,
      "isPublished": true,
      "createdAt": "2026-12-29T10:00:00.000Z",
      "updatedAt": "2026-12-29T10:00:00.000Z"
    }
  ]
}
```

### GET /api/videos/featured

List published videos flagged featured.

Public · No dedicated quota · No explicit cache directive

Page, latest order.

400 for invalid parameters.

```http
GET /api/videos/featured?page=1 HTTP/1.1
Host: localhost:5000
```

**200**

```json
{
  "success": true,
  "count": 1,
  "pagination": {
    "currentPage": 1,
    "limit": 12,
    "totalVideos": 1,
    "totalPages": 1,
    "hasNextPage": false,
    "hasPrevPage": false
  },
  "videos": [
    {
      "_id": "200000000000000000000002",
      "title": "Evening walk",
      "description": "A riverside walk.",
      "category": "Travel",
      "creator": "Alex",
      "duration": "3:12",
      "thumbnail": "https://example.invalid/walk.jpg",
      "videoUrl": "https://www.youtube.com/embed/Abc123_XyZ0",
      "views": 0,
      "likes": 0,
      "uploaded": null,
      "featured": true,
      "trending": true,
      "isPublished": true,
      "createdAt": "2026-12-29T10:00:00.000Z",
      "updatedAt": "2026-12-29T10:00:00.000Z"
    }
  ]
}
```

### GET /api/videos/:id

Fetch one published video.

Public · No dedicated quota · No explicit cache directive

Even admins receive only published records here.

400 for an invalid ID and 404 for an unavailable video.

```http
GET /api/videos/200000000000000000000002 HTTP/1.1
Host: localhost:5000
```

**200**

```json
{
  "success": true,
  "video": {
    "_id": "200000000000000000000002",
    "title": "Evening walk",
    "description": "A riverside walk.",
    "category": "Travel",
    "creator": "Alex",
    "duration": "3:12",
    "thumbnail": "https://example.invalid/walk.jpg",
    "videoUrl": "https://www.youtube.com/embed/Abc123_XyZ0",
    "views": 0,
    "likes": 0,
    "uploaded": null,
    "featured": true,
    "trending": true,
    "isPublished": true,
    "createdAt": "2026-12-29T10:00:00.000Z",
    "updatedAt": "2026-12-29T10:00:00.000Z"
  }
}
```

### POST /api/videos/:id/view

Increment the public view counter.

Public · Quota 30/minute per IP · No explicit cache directive

No body required. Each success increments once without writing history. Invalid and unavailable requests also consume quota.

400 for an invalid ID and 404 for an unavailable video.

```http
POST /api/videos/200000000000000000000002/view HTTP/1.1
Host: localhost:5000
```

**200**

```json
{
  "success": true,
  "message": "Video view recorded successfully",
  "video": {
    "_id": "200000000000000000000002",
    "title": "Evening walk",
    "views": 1
  }
}
```

### POST /api/videos

Create a video.

Admin · No dedicated quota · Private

Use Video input. Omit isPublished for a draft. The creation document includes server fields.

400 invalid metadata or protected keys, 409 duplicate record.

```http
POST /api/videos HTTP/1.1
Host: localhost:5000
Authorization: Bearer <access-token>
Content-Type: application/json

{
  "title": "Evening walk",
  "description": "A riverside walk.",
  "category": "Travel",
  "creator": "Alex",
  "duration": "3:12",
  "thumbnail": "https://example.invalid/walk.jpg",
  "videoUrl": "https://www.youtube.com/embed/Abc123_XyZ0",
  "featured": true,
  "trending": true,
  "isPublished": true
}
```

**201**

```json
{
  "success": true,
  "message": "Video created successfully",
  "video": {
    "_id": "200000000000000000000002",
    "title": "Evening walk",
    "description": "A riverside walk.",
    "category": "Travel",
    "creator": "Alex",
    "duration": "3:12",
    "thumbnail": "https://example.invalid/walk.jpg",
    "videoUrl": "https://www.youtube.com/embed/Abc123_XyZ0",
    "views": 0,
    "likes": 0,
    "uploaded": null,
    "featured": true,
    "trending": true,
    "isPublished": true,
    "createdAt": "2026-12-29T10:00:00.000Z",
    "updatedAt": "2026-12-29T10:00:00.000Z",
    "addedBy": "400000000000000000000004",
    "__v": 0
  }
}
```

### PUT /api/videos/:id

Partially edit, publish or unpublish a video.

Admin · No dedicated quota · Private

Send at least one Video input field. Unpublishing removes playlist entries transactionally and preserves interactions. Republishing does not restore those playlist entries.

400 invalid ID or fields, 404 missing video, 409 duplicate record.

```http
PUT /api/videos/200000000000000000000002 HTTP/1.1
Host: localhost:5000
Authorization: Bearer <access-token>
Content-Type: application/json

{
  "isPublished": false
}
```

**200**

```json
{
  "success": true,
  "message": "Video updated successfully",
  "video": {
    "_id": "200000000000000000000002",
    "title": "Evening walk",
    "description": "A riverside walk.",
    "category": "Travel",
    "creator": "Alex",
    "duration": "3:12",
    "thumbnail": "https://example.invalid/walk.jpg",
    "videoUrl": "https://www.youtube.com/embed/Abc123_XyZ0",
    "views": 0,
    "likes": 0,
    "uploaded": null,
    "featured": true,
    "trending": true,
    "isPublished": false,
    "createdAt": "2026-12-29T10:00:00.000Z",
    "updatedAt": "2026-12-29T10:00:00.000Z",
    "addedBy": "400000000000000000000004"
  }
}
```

### DELETE /api/videos/:id

Delete a video and its relationships.

Admin · No dedicated quota · Private

No body. Playlist cleanup and all four interaction deletions commit together.

400 invalid ID, 404 missing video.

```http
DELETE /api/videos/200000000000000000000002 HTTP/1.1
Host: localhost:5000
Authorization: Bearer <access-token>
```

**200**

```json
{
  "success": true,
  "message": "Video deleted successfully",
  "video": {
    "_id": "200000000000000000000002",
    "title": "Evening walk"
  },
  "deletedInteractions": {
    "likes": 0,
    "favorites": 1,
    "watchLater": 0,
    "history": 1
  }
}
```

## Personal actions on videos (8)

### POST /api/videos/:id/like

Like a published video.

Account · Quota write · Private

No body. First creation returns 201, duplicate 200. likes is the public total.

400 for an invalid ID and 404 for an unavailable video. A concurrent insert may return 409. Refresh status.

```http
POST /api/videos/200000000000000000000002/like HTTP/1.1
Host: localhost:5000
Authorization: Bearer <access-token>
```

**201**

```json
{
  "success": true,
  "message": "Video liked successfully",
  "liked": true,
  "likes": 1
}
```

### DELETE /api/videos/:id/like

Remove the current user’s like.

Account · Quota write · Private

No body. Already absent returns 200 with liked false. A counter inconsistency aborts the transaction.

400 for an invalid ID and 404 for an unavailable video.

```http
DELETE /api/videos/200000000000000000000002/like HTTP/1.1
Host: localhost:5000
Authorization: Bearer <access-token>
```

**200**

```json
{
  "success": true,
  "message": "Video unliked successfully",
  "liked": false,
  "likes": 0
}
```

### POST /api/videos/:id/favorite

Save a published video to favorites.

Account · Quota write · Private

No body. Repeated additions return 200 with the same true flag.

400 for an invalid ID and 404 for an unavailable video.

```http
POST /api/videos/200000000000000000000002/favorite HTTP/1.1
Host: localhost:5000
Authorization: Bearer <access-token>
```

**201**

```json
{
  "success": true,
  "message": "Video added to favorites",
  "isFavorite": true
}
```

### DELETE /api/videos/:id/favorite

Remove the caller’s entry from favorites.

Account · Quota write · Private

No body. Can remove stale references. Already absent returns 200 with the same false flag.

400 invalid video ID.

```http
DELETE /api/videos/200000000000000000000002/favorite HTTP/1.1
Host: localhost:5000
Authorization: Bearer <access-token>
```

**200**

```json
{
  "success": true,
  "message": "Video removed from favorites",
  "isFavorite": false
}
```

### POST /api/videos/:id/watch-later

Save a published video to Watch Later.

Account · Quota write · Private

No body. Repeated additions return 200 with the same true flag.

400 for an invalid ID and 404 for an unavailable video.

```http
POST /api/videos/200000000000000000000002/watch-later HTTP/1.1
Host: localhost:5000
Authorization: Bearer <access-token>
```

**201**

```json
{
  "success": true,
  "message": "Video added to Watch Later",
  "isWatchLater": true
}
```

### DELETE /api/videos/:id/watch-later

Remove the caller’s entry from Watch Later.

Account · Quota write · Private

No body. Can remove stale references. Already absent returns 200 with the same false flag.

400 invalid video ID.

```http
DELETE /api/videos/200000000000000000000002/watch-later HTTP/1.1
Host: localhost:5000
Authorization: Bearer <access-token>
```

**200**

```json
{
  "success": true,
  "message": "Video removed from Watch Later",
  "isWatchLater": false
}
```

### POST /api/videos/:id/history

Record one personal watch of a published video.

Account · Quota write · Private

No body. Increments watchCount and retains the latest watch timestamp. Does not increment public views. Avoid automatic retries.

400 for an invalid ID and 404 for an unavailable video. A competing history change can return 409.

```http
POST /api/videos/200000000000000000000002/history HTTP/1.1
Host: localhost:5000
Authorization: Bearer <access-token>
```

**200**

```json
{
  "success": true,
  "message": "Watch history recorded successfully",
  "history": {
    "video": "200000000000000000000002",
    "watchCount": 1,
    "lastWatchedAt": "2026-12-29T10:00:00.000Z"
  }
}
```

### GET /api/videos/:id/interactions

Read all four personal states for a published video.

Account · Quota read · Private

Unwatched means false, zero and null. No mutation. Publication is checked again after the four reads.

400 for an invalid ID and 404 for an unavailable video.

```http
GET /api/videos/200000000000000000000002/interactions HTTP/1.1
Host: localhost:5000
Authorization: Bearer <access-token>
```

**200**

```json
{
  "success": true,
  "interactions": {
    "isLiked": false,
    "isFavorite": false,
    "isWatchLater": false,
    "hasWatched": false,
    "watchCount": 0,
    "lastWatchedAt": null
  }
}
```

## Personal collections (6)

### GET /api/users/me/likes

List the caller’s liked videos.

Account · Quota read · Private

Page, descending likedAt then descending relationship ID. Each entry wraps its video. Unpublished and missing videos are excluded before counting.

400 for invalid parameters.

```http
GET /api/users/me/likes?page=1&limit=12 HTTP/1.1
Host: localhost:5000
Authorization: Bearer <access-token>
```

**200**

```json
{
  "success": true,
  "count": 1,
  "pagination": {
    "currentPage": 1,
    "limit": 12,
    "totalVideos": 1,
    "totalPages": 1,
    "hasNextPage": false,
    "hasPrevPage": false
  },
  "videos": [
    {
      "likedAt": "2026-12-29T10:00:00.000Z",
      "video": {
        "_id": "200000000000000000000002",
        "title": "Evening walk",
        "description": "A riverside walk.",
        "category": "Travel",
        "creator": "Alex",
        "duration": "3:12",
        "thumbnail": "https://example.invalid/walk.jpg",
        "videoUrl": "https://www.youtube.com/embed/Abc123_XyZ0",
        "views": 0,
        "likes": 1,
        "uploaded": null,
        "featured": true,
        "trending": true,
        "isPublished": true,
        "createdAt": "2026-12-29T10:00:00.000Z",
        "updatedAt": "2026-12-29T10:00:00.000Z"
      }
    }
  ]
}
```

### GET /api/users/me/favorites

List the caller’s favorites.

Account · Quota read · Private

Page, descending favoritedAt then descending relationship ID. Each entry wraps its video. Unpublished and missing videos are excluded before counting.

400 for invalid parameters.

```http
GET /api/users/me/favorites?page=1&limit=12 HTTP/1.1
Host: localhost:5000
Authorization: Bearer <access-token>
```

**200**

```json
{
  "success": true,
  "count": 1,
  "pagination": {
    "currentPage": 1,
    "limit": 12,
    "totalVideos": 1,
    "totalPages": 1,
    "hasNextPage": false,
    "hasPrevPage": false
  },
  "videos": [
    {
      "favoritedAt": "2026-12-29T10:00:00.000Z",
      "video": {
        "_id": "200000000000000000000002",
        "title": "Evening walk",
        "description": "A riverside walk.",
        "category": "Travel",
        "creator": "Alex",
        "duration": "3:12",
        "thumbnail": "https://example.invalid/walk.jpg",
        "videoUrl": "https://www.youtube.com/embed/Abc123_XyZ0",
        "views": 0,
        "likes": 0,
        "uploaded": null,
        "featured": true,
        "trending": true,
        "isPublished": true,
        "createdAt": "2026-12-29T10:00:00.000Z",
        "updatedAt": "2026-12-29T10:00:00.000Z"
      }
    }
  ]
}
```

### GET /api/users/me/watch-later

List the caller’s Watch Later videos.

Account · Quota read · Private

Page, descending savedAt then descending relationship ID. Each entry wraps its video. Unpublished and missing videos are excluded before counting.

400 for invalid parameters.

```http
GET /api/users/me/watch-later?page=1&limit=12 HTTP/1.1
Host: localhost:5000
Authorization: Bearer <access-token>
```

**200**

```json
{
  "success": true,
  "count": 1,
  "pagination": {
    "currentPage": 1,
    "limit": 12,
    "totalVideos": 1,
    "totalPages": 1,
    "hasNextPage": false,
    "hasPrevPage": false
  },
  "videos": [
    {
      "savedAt": "2026-12-29T10:00:00.000Z",
      "video": {
        "_id": "200000000000000000000002",
        "title": "Evening walk",
        "description": "A riverside walk.",
        "category": "Travel",
        "creator": "Alex",
        "duration": "3:12",
        "thumbnail": "https://example.invalid/walk.jpg",
        "videoUrl": "https://www.youtube.com/embed/Abc123_XyZ0",
        "views": 0,
        "likes": 0,
        "uploaded": null,
        "featured": true,
        "trending": true,
        "isPublished": true,
        "createdAt": "2026-12-29T10:00:00.000Z",
        "updatedAt": "2026-12-29T10:00:00.000Z"
      }
    }
  ]
}
```

### GET /api/users/me/history

List the caller’s recent watches.

Account · Quota read · Private

Page, descending lastWatchedAt then descending relationship ID. Each entry wraps its video. Unpublished and missing videos are excluded before counting.

400 for invalid parameters.

```http
GET /api/users/me/history?page=1&limit=12 HTTP/1.1
Host: localhost:5000
Authorization: Bearer <access-token>
```

**200**

```json
{
  "success": true,
  "count": 1,
  "pagination": {
    "currentPage": 1,
    "limit": 12,
    "totalVideos": 1,
    "totalPages": 1,
    "hasNextPage": false,
    "hasPrevPage": false
  },
  "videos": [
    {
      "lastWatchedAt": "2026-12-29T10:00:00.000Z",
      "watchCount": 1,
      "video": {
        "_id": "200000000000000000000002",
        "title": "Evening walk",
        "description": "A riverside walk.",
        "category": "Travel",
        "creator": "Alex",
        "duration": "3:12",
        "thumbnail": "https://example.invalid/walk.jpg",
        "videoUrl": "https://www.youtube.com/embed/Abc123_XyZ0",
        "views": 0,
        "likes": 0,
        "uploaded": null,
        "featured": true,
        "trending": true,
        "isPublished": true,
        "createdAt": "2026-12-29T10:00:00.000Z",
        "updatedAt": "2026-12-29T10:00:00.000Z"
      }
    }
  ]
}
```

### DELETE /api/users/me/history/:videoId

Remove one personal history record by video ID.

Account · Quota write · Private

No body. Unavailable references can be removed. Repeating returns 200 with removed false.

400 invalid video ID.

```http
DELETE /api/users/me/history/200000000000000000000002 HTTP/1.1
Host: localhost:5000
Authorization: Bearer <access-token>
```

**200**

```json
{
  "success": true,
  "message": "Video removed from watch history",
  "removed": true
}
```

### DELETE /api/users/me/history

Clear the caller’s entire watch history.

Account · Quota write · Private

No body. Includes unavailable videos. Repeating can return deletedCount 0.

No additional route-specific errors.

```http
DELETE /api/users/me/history HTTP/1.1
Host: localhost:5000
Authorization: Bearer <access-token>
```

**200**

```json
{
  "success": true,
  "message": "Watch history cleared successfully",
  "deletedCount": 1
}
```

## Playlists (8)

### POST /api/playlists

Create a personal playlist.

Account · Quota write · Private

Playlist input with name required. New playlists start empty.

400 invalid fields or malformed JSON, 415 non-JSON body.

```http
POST /api/playlists HTTP/1.1
Host: localhost:5000
Authorization: Bearer <access-token>
Content-Type: application/json

{
  "name": "Walks"
}
```

**201**

```json
{
  "success": true,
  "message": "Playlist created successfully",
  "playlist": {
    "_id": "300000000000000000000003",
    "name": "Walks",
    "description": "",
    "visibility": "private",
    "videos": []
  }
}
```

### GET /api/playlists/me

List your private and public playlists.

Account · Quota read · Private

Page with default limit 10. Newest updatedAt then highest ID. videoCount counts stored slots. No membership IDs.

400 for invalid parameters.

```http
GET /api/playlists/me?page=1 HTTP/1.1
Host: localhost:5000
Authorization: Bearer <access-token>
```

**200**

```json
{
  "success": true,
  "count": 1,
  "pagination": {
    "currentPage": 1,
    "limit": 10,
    "totalPlaylists": 1,
    "totalPages": 1,
    "hasNextPage": false,
    "hasPrevPage": false
  },
  "playlists": [
    {
      "_id": "300000000000000000000003",
      "name": "Walks",
      "description": "",
      "visibility": "private",
      "createdAt": "2026-12-29T10:00:00.000Z",
      "updatedAt": "2026-12-29T10:00:00.000Z",
      "videoCount": 1
    }
  ]
}
```

### GET /api/playlists/public

Discover public playlists with active creators.

Optional · Quota read · Private

Page, newest updatedAt then highest ID. Only visible videos contribute to videoCount. thumbnail is the first visible thumbnail or null.

400 for invalid parameters. 409 on repeated changes.

```http
GET /api/playlists/public?page=1 HTTP/1.1
Host: localhost:5000
```

**200**

```json
{
  "success": true,
  "count": 1,
  "pagination": {
    "currentPage": 1,
    "limit": 12,
    "totalPlaylists": 1,
    "totalPages": 1,
    "hasNextPage": false,
    "hasPrevPage": false
  },
  "playlists": [
    {
      "_id": "300000000000000000000003",
      "name": "Walks",
      "description": "",
      "visibility": "public",
      "createdAt": "2026-12-29T10:00:00.000Z",
      "updatedAt": "2026-12-29T10:00:00.000Z",
      "creator": "Alex",
      "videoCount": 1,
      "thumbnail": "https://example.invalid/walk.jpg"
    }
  ]
}
```

### GET /api/playlists/:id

Read a public playlist or your own private playlist.

Optional · Quota read · Private

Page with default limit 20 and maximum 100. Visible videos preserve playlist order. Send a bearer token for private access or accurate isOwner.

400 invalid ID or query, 404 missing, inaccessible or inactive creator, 409 repeated changes.

```http
GET /api/playlists/300000000000000000000003?page=1&limit=20 HTTP/1.1
Host: localhost:5000
```

**200**

```json
{
  "success": true,
  "count": 1,
  "pagination": {
    "currentPage": 1,
    "limit": 20,
    "totalVideos": 1,
    "totalPages": 1,
    "hasNextPage": false,
    "hasPrevPage": false
  },
  "playlist": {
    "_id": "300000000000000000000003",
    "name": "Walks",
    "description": "",
    "visibility": "public",
    "createdAt": "2026-12-29T10:00:00.000Z",
    "updatedAt": "2026-12-29T10:00:00.000Z",
    "isOwner": false,
    "videoCount": 1,
    "videos": [
      {
        "_id": "200000000000000000000002",
        "title": "Evening walk",
        "description": "A riverside walk.",
        "category": "Travel",
        "creator": "Alex",
        "duration": "3:12",
        "thumbnail": "https://example.invalid/walk.jpg",
        "videoUrl": "https://www.youtube.com/embed/Abc123_XyZ0",
        "views": 0,
        "likes": 0,
        "uploaded": null,
        "featured": true,
        "trending": true,
        "isPublished": true,
        "createdAt": "2026-12-29T10:00:00.000Z",
        "updatedAt": "2026-12-29T10:00:00.000Z"
      }
    ]
  }
}
```

### PATCH /api/playlists/:id

Edit your playlist metadata.

Owner · Quota write · Private

Send at least one Playlist input field. Membership is edited separately.

400 invalid fields or ID, 404 missing, 409 stale update, 415 non-JSON body.

```http
PATCH /api/playlists/300000000000000000000003 HTTP/1.1
Host: localhost:5000
Authorization: Bearer <access-token>
Content-Type: application/json

{
  "visibility": "public"
}
```

**200**

```json
{
  "success": true,
  "message": "Playlist updated successfully",
  "playlist": {
    "_id": "300000000000000000000003",
    "name": "Walks",
    "description": "",
    "visibility": "public",
    "createdAt": "2026-12-29T10:00:00.000Z",
    "updatedAt": "2026-12-29T10:00:00.000Z"
  }
}
```

### DELETE /api/playlists/:id

Delete your playlist.

Owner · Quota write · Private

No body. Video documents remain.

400 invalid ID, 404 missing playlist.

```http
DELETE /api/playlists/300000000000000000000003 HTTP/1.1
Host: localhost:5000
Authorization: Bearer <access-token>
```

**200**

```json
{
  "success": true,
  "message": "Playlist deleted successfully"
}
```

### POST /api/playlists/:id/videos/:videoId

Append a published video to your playlist.

Owner · Quota write · Private

No body. At capacity only unavailable slots may be reclaimed.

400 invalid IDs, 404 missing playlist or unavailable video, 409 duplicate, full, malformed or conflicting update.

```http
POST /api/playlists/300000000000000000000003/videos/200000000000000000000002 HTTP/1.1
Host: localhost:5000
Authorization: Bearer <access-token>
```

**201**

```json
{
  "success": true,
  "message": "Video added to playlist"
}
```

### DELETE /api/playlists/:id/videos/:videoId

Remove a video from your playlist.

Owner · Quota write · Private

No body. The stored reference can be removed even if the video is no longer available.

400 invalid IDs, 404 missing playlist or absent membership.

```http
DELETE /api/playlists/300000000000000000000003/videos/200000000000000000000002 HTTP/1.1
Host: localhost:5000
Authorization: Bearer <access-token>
```

**200**

```json
{
  "success": true,
  "message": "Video removed from playlist"
}
```
