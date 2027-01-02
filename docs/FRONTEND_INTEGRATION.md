# VidTube frontend integration plan

Phases 9 through 12 are complete. The earlier feature map records the starting
point. See [Phase 10 final verification](#phase-10-final-verification) for
the current integration and limits.

Step 9.1 rechecked the Phase 8 map at `5273e53` on 2026-12-29. No React files changed. Use the [HTTP reference](../server/docs/API.md) for examples, validation, error statuses and quotas. Paths are relative to `/api`. Account means a current bearer session. For optional auth, guests omit the header entirely.

## Step 12.5 acceptance

The production build passed static Chrome checks for Home, Explore, empty
search and Back, guest profile redirection, Tab from login email to password
and signup rendering. Home, Explore, login and signup fit at 320, 375, 768,
1024 and 1440 CSS pixels without horizontal overflow. External HTTPS assets
were blocked. In a separate API-configured build, mocked Explore requests
progressed from network failure through 429 and 503 to a successful empty
page on manual retries. No extra requests or local catalog fallback appeared.
The first mock run did not install the Fetch stub. Enabling the Chrome Page
domain before injection corrected the harness and the rerun passed.

Live Chrome used Vite on localhost:5173 and a separate loopback Express
origin with synthetic accounts. Signup, rejection of an incorrect password,
login recovery, profile editing, logout and ordinary-user denial at /admin
passed. The administrator created a draft, cancelled deletion with Escape,
published, unpublished and deleted it. Focus returned to the Delete button.
Public detail returned 404, 200 and 404 across the visibility transitions.
A numeric guest favourite survived account changes. Reload returned the
protected route to login. Home, profile editing, the dashboard, draft form
and confirmation dialog fit at the five widths above. Vite reported the
existing /public/favicon.svg path warning during development.

These checks cover headless Chrome on one machine. Physical devices, screen
readers, other browser engines, real external playback, production traffic,
hosting configuration and database failover remain unverified.

## Step 12.4 frontend performance

Home now loads with the application. Its Continue Watching section already
imports Library, so the History, Likes, Favourites and Watch Later routes
can reuse that code without a separate lazy import. Other pages remain lazy.
The change affects loading only. No collection data is prefetched or cached.

The default production build measured 359,564 bytes of directly referenced
JS and CSS (111,469 gzip) versus 345,820 (107,931 gzip) in Step 12.1.
All JS and CSS combined measured 433,318 bytes (140,349 gzip) versus
436,501 (144,119 gzip) in Step 12.1. Dependency updates intervened.
With identical Step 12.3A dependencies and static in-memory builds, the
route change alone increased initial gzip size from 108,176 to 111,454
bytes and reduced total gzip size from 144,587 to 140,338 bytes.

Headless Chrome loaded production output on loopback with cache disabled.
Each route had one warm-up and five measured direct navigations. Times are
medians in milliseconds from navigation start to the first matching DOM
element (hero, first card, email input or collection heading). Guest storage
was empty. API mode used immediate synthetic Fetch responses. The comparison
used the committed App.jsx and the updated App.jsx with the same toolchain.

| Route | Static before / after | Mock API before / after | JS + CSS requests before / after | API calls each run in mock mode |
| --- | --- | --- | --- | --- |
| Home | 331.0 / 28.2 | 329.7 / 28.4 | 11 / 4 | 3 |
| Explore | 329.4 / 328.6 | 332.7 / 334.1 | 9 / 5 | 1 |
| Trending | 327.9 / 328.3 | 330.4 / 332.5 | 9 / 5 | 1 |
| Login | 325.0 / 326.9 | 326.8 / 327.6 | 10 / 7 | 0 |
| History | 324.9 / 23.9 | 328.3 / 23.0 | 10 / 4 | 0 |
| Favourites | 323.9 / 24.3 | 334.4 / 23.0 | 11 / 4 | 0 |
| Watch Later | 325.2 / 23.1 | 335.2 / 22.5 | 11 / 4 | 0 |

API counts were unchanged. Home requested featured, trending and latest.
Static mode issued no API reads. External HTTPS resources were blocked.
The measurements exclude image completion, real network latency and player
startup. They do not measure paint times or production service latency.

## Phase 11 dashboard

The /admin page checks the current administrator through auth/me. Published
and Drafts use private paginated reads. Featured, Trending and search remain
public and published-only. The editor loads the private detail by ObjectId.
New videos always start as drafts. Editing sends only changed metadata and
changes to published videos are immediately public. The server checks each
operation. Publication and deletion use separate confirmation dialogs.
Unpublishing removes account playlist entries but keeps likes, favourites,
Watch Later and history. Republishing does not restore playlist entries.
Deletion permanently removes the video and those relationships.

Each confirmation triggers a private detail read. Changed metadata or
publication state stops the operation. This check cannot prevent concurrent
changes between that read and the write. The dashboard reloads the catalog
after success or failure without replaying the mutation. After an uncertain
outcome, verify the current video state before confirming another change.

Form values stay in memory until the editor closes. Rejected saves preserve
input. If the result is uncertain, copy the text and check the refreshed
library before submitting again. There is no automatic retry or server
idempotency key. Concurrent edits to the same field can overwrite each other.

### Step 11.5 verification

All 288 frontend and 101 backend tests passed. The 45 connected tests
used seven isolated local replica sets. On an eighth, headless Chrome
used a loopback Vite proxy to Express with synthetic administrator and
ordinary accounts. A draft stayed hidden until publication. Unpublishing
removed a playlist entry and retained all four interaction types.
Republishing left the playlist empty. After adding the entry again,
deletion removed it and the interactions. Both consistency audits passed
with populated records and after deletion.

Chrome checked editor and confirmation layouts at 320, 375, 768, 1024
and 1440 px. Escape initially lost focus. Closing the dialog before DOM
removal restored focus to the trigger in mocked and live checks. Mocked
failures covered rejected and uncertain writes. All 21 observed ports
were released. Database directories and Chrome profiles were retained.
These checks do not cover physical devices, other browsers, screen readers,
external playback, production CORS or deployment.

## Step 9.1 historical structure

`src/main.jsx` mounts StrictMode, ErrorBoundary and VideoProvider. `src/App.jsx` lazy-loads pages under React Router and handles sidebar state. Components include Navbar, Sidebar, VideoCard, VideoCardSkeleton and EmptyState. Pages import static records from `src/data/videos.js`. VideoContext and `hooks/useLocalStorage.js` hold browser-local collections. A separate `utils/storage.js` also reads and writes JSON. No API client, session provider or login route was found. The UI uses Streamly branding in places. Keep the current presentation while replacing data sources.

## Feature map

Use optional page and limit on lists. Read count and pagination from the response envelope. All IDs in API calls are strings. V denotes a video ID and P a playlist ID in the table.

| Page or feature and current source | Request and access | Response and integration work |
| --- | --- | --- |
| Home `/` static category grid and recommendations | Public GET /videos with category and page | Use videos, totalVideos and navigation flags. Omit All. Non-trending recommendations currently filter the full local array. Filtering a single page may underfill a row. There is no recommendations endpoint. |
| Home hero and trending strip, Trending `/trending` static flags | Public GET /videos/featured?limit=1 and GET /videos/trending | Use videos[0] only when present. Hide an empty hero. Preserve server order, latest for featured and popular for trending. |
| Navbar search, Explore `/explore` local URL search, category and sort | Public GET /videos?search=walk&category=Travel&sort=latest&page=1 | Encode the text once. Search includes description and creator in addition to title. Debounce, cancel stale fetches and reset pagination on filter changes. Map newest to latest and mostViewed to popular. titleAZ and titleZA have no global server equivalent. Do not sort a partial page as the whole catalog. |
| Category `/category/:category` lowercased route | Public GET /videos?category=Music | The five names match Education, Music, Comedy, Sports, Travel. Reads normalize case. Invalid categories return 400. Keep All as a UI option. |
| VideoCard, player `/video/:id`, static lookup and iframe | Public GET /videos/V | Read video. Render title, description, thumbnail, creator, duration, videoUrl and formatted counters and dates. Handle missing or unpublished content with 404. Keep image fallback and player loading/error states separate from API loading. |
| Share and related videos from window location and local catalog | Public GET /videos with optional category | Exclude V from recommendations. Share the canonical video route. Remove private playlist context from links shared outside an account. |
| Public views currently static | Public POST /videos/V/view, no body | Update from video.views. One accepted request adds one view. No personal history is created. |
| Player flags from local arrays | Account GET /videos/V/interactions | Read interactions.isLiked, isFavorite, isWatchLater, hasWatched, watchCount and lastWatchedAt. Fetch once for the active video. Clear on identity change. Guests can still view published videos. |
| Like button and local liked IDs | Account POST or DELETE /videos/V/like, GET /users/me/likes | Apply liked and numeric likes, map videos[].video and likedAt. No separate liked page exists. Refetch on a conflicting insert. |
| Favourites `/favourites` and heart toggle | Account GET /users/me/favorites, POST or DELETE /videos/V/favorite | Use videos[].video and favoritedAt. The API uses American spelling and isFavorite. Preserve the existing browser path. |
| Watch Later `/watch-later` and bookmark toggle | Account GET /users/me/watch-later, POST or DELETE /videos/V/watch-later | Use videos[].video, savedAt and isWatchLater. Preserve server recency order instead of filtering in catalog order. |
| Home recent six and player history, currently on video selection | Account GET /users/me/history?limit=6 and POST /videos/V/history | History rows wrap video, lastWatchedAt and watchCount. The mutation returns history.video as an ID. Personal watchCount never replaces video.views. |
| Local recent-list clearing and future single removal | Account DELETE /users/me/history or /users/me/history/V | Confirm full clear because it removes all pages, including unavailable references. Use deletedCount or removed, then refresh the page and player status. |
| Playlists `/playlists` from locally created objects | Account GET /playlists/me and POST /playlists with name, optional description and visibility | Read playlists and pagination.totalPlaylists. Require trimmed names 2–100, description up to 500. Reset form on success only. Save playlist._id, never generate a server ID with Date.now(). |
| Playlist deletion and future metadata editor | Owner DELETE /playlists/P or PATCH /playlists/P with changed fields | Delete returns a message. Patch returns playlist metadata. Invalidate list and detail after either operation. |
| PlaylistDetails `/playlists/:id`, Play All, previous/next via ?playlist= | Optional GET /playlists/P?limit=100 | Read playlist.videos directly in order, playlist.isOwner and pagination.totalVideos. The limit covers current capacity. Handle zero visible videos, missing current membership and a disappearing playlist. A private non-owner receives 404. |
| Player playlist chooser currently uses videoIds.includes | Owner POST or DELETE /playlists/P/videos/V, no body | List summaries lack videoIds. Read detail on selection to determine visible membership. Avoid fetching every detail for a menu. Add returns 201, duplicate or full returns 409, absent removal 404. Refresh on conflicts. |
| Public discovery and visibility controls currently absent | Optional GET /playlists/public, owner PATCH /playlists/P with visibility | Public cards include creator name, thumbnail or null and visible videoCount. Owner list counts stored slots. Default private. Public visibility confers no edit rights. |
| Signup at /signup and sign-in at /login | Public POST /auth/signup with name, email, password and POST /auth/login with email, password | Signup returns user only. Login returns token and user. Never use an email address as an ownership key. |
| Navbar account name and local sign-out, future profile editor | Account GET /auth/me and PUT /auth/profile with name, avatar or email plus currentPassword for an address change | Use user.id, name, avatar, email and role. A changed email returns requiresLogin. Clear token and personal data, then request login. Local sign-out has no backend logout endpoint. |
| Password editor currently absent | Account PUT /auth/change-password with currentPassword and newPassword | On success always clear the session. There is no automatic refresh token. |
| Notification menu, sidebar, NotFound and layout controls | Local UI only | No notification service or matching write endpoint exists. Browser route fallback and API 404 are separate. |
| Future video administration | Admin POST /videos, PUT or DELETE /videos/V | No current admin screen. Use the API metadata rules. Public detail cannot load drafts. No admin catalog of drafts exists. Keep admin UI in its own approved phase. |

## Data and session decisions

1. **IDs.** Normalize video and playlist `_id` to a string `id` at the client boundary. Auth already returns `user.id`. Remove Number conversions and numeric subtraction in routing, toggles, filters and playlist selection. A seeded video may expose numeric legacyId. The API has no legacy-ID lookup. Do not infer a mapping by page position or silently assign local collections to the next signed-in person.
2. **Presentation.** Replace abbreviated views strings and parseViews with numeric values plus display formatting. uploaded is an ISO date or null. Use an explicit unknown-date label or label createdAt separately. Creator is a display string, not a user object. Keep thumbnail and duration. Use the provided HTTPS YouTube embed URL directly after checking its allowed host and embed path. The iframe is a third-party player. A loaded frame does not prove playback.
3. **Persistence.** Existing keys are `streamly-favourites`, `streamly-watch-later`, `streamly-liked-videos`, `streamly-recently-watched` and `streamly-playlists`. These keys have no account boundary. Keep guest data separate pending an explicit migration decision. Do not store credentials there. Start with in-memory bearer state and sign-in after reload unless a persistence policy is approved. If a session is restored, validate through /auth/me before showing personal data. Cancel pending account requests and clear private caches on logout, identity change or revoked credentials.
4. **Player and storage.** Step 9.1A separated the loaded player from route lookup and corrected persistence. Keep future loading and missing states outside the keyed player. Treat malformed storage as untrusted.
5. **Playback and retries.** Decide the event that counts a watch before connecting mutations. StrictMode, rerenders and refreshed video objects can repeat the current effect. Use a stable playback event and one dispatch per intended watch. Avoid replaying non-idempotent POSTs after ambiguous timeouts. Refetch status when membership is uncertain.
6. **Transport.** Use the [Step 9.2 configuration](#step-92-api-configuration). Add bearer headers only to the trusted API origin. Never ship database or signing configuration. Use JSON bodies only where required. Distinguish a 401 during login from an expired session. A 403 can indicate role denial or deactivation. Handle 404, 409, 413, 415, 429 and 5xx explicitly. Respect Retry-After if accessible or supplied by a same-origin proxy. Cross-origin browser access to quota headers needs explicit exposure.
7. **UI states.** Replace Home's 700 ms placeholder timer with request lifetimes. Keep existing skeletons and empty states. Render failures with retry actions separately from empty pages. ErrorBoundary does not handle asynchronous fetch failures. Prevent late results from replacing a newer search or another account's data. Disable conflicting writes while pending.

## Step 9.1 inventory and priorities

The [roadmap](../ROADMAP.md) prioritizes authentication and profile rows in Phase 9.
Phase 10 should connect public catalog and playback first, then account interactions,
then playlists. Phase 11 covers administration. Layout stays local. Notifications,
personalized recommendations and global alphabetical sorting lack matching APIs.

```text
index.html   package.json   vite.config.js   public/favicon.svg
src/
  main.jsx   App.jsx   index.css
  assets/       Desktop and Mobile JPEGs for Home, Explore, Trending and Videoplayer
  components/   Navbar.jsx Sidebar.jsx VideoCard.jsx VideoCardSkeleton.jsx
                EmptyState.jsx ErrorBoundary.jsx
  context/      VideoContext.jsx
  data/         videos.js
  hooks/        useLocalStorage.js
  pages/        Home.jsx Explore.jsx Trending.jsx Category.jsx Video.jsx
                Favourites.jsx WatchLater.jsx Playlists.jsx PlaylistDetails.jsx NotFound.jsx
  utils/        storage.js
```

| Area | Current ownership and behavior |
| --- | --- |
| App and navigation | BrowserRouter, ten lazy routes including fallback, Suspense loader. App owns mobile drawer and overlay. Sidebar shows category links and context counts. |
| Navbar and Explore | Local query, menus and filters. Navbar submits encoded URL parameters. Explore copies parameters into state and writes back. Prefer URL ownership to avoid stale back navigation or repeated searches. Profile and sign-out are placeholders. Three notifications are static. |
| Home, Category and Trending | Ten static records, local category filtering, first of two featured records, five trending records, grid, ranked cards and local recommendations. Home simulates loading with eight skeletons. |
| Cards and Video | Memoized thumbnail links with image fallback. Local iframe state, sharing, menu, nine other records as related items and playlist navigation. Context supplies collection actions. |
| Personal lists | Context and browser storage drive likes, favourites, Watch Later, recent history and playlist creation, deletion, membership and ordered playback. No complete history page, authenticated state or API requests. |
| Feedback | EmptyState handles empty results, NotFound handles unmatched routes and ErrorBoundary offers reload after render failures. |

The first four storage keys above hold numeric ID arrays. Recent history is capped
at six. Playlist objects hold a timestamp ID, name, description, videoIds and ISO
createdAt. No persisted account, theme or layout preferences were found.
Step 9.1A connected the storage helper to the hook for guarded reads and writes.
A fresh provider value can rerender unrelated consumers.
Keep React Context, separate session from collections and memoize stable actions
and values where useful. Keep page filters, menus and pending states local.

Retain guest keys untouched when signing in. Never merge automatically. For a
future opt-in import, preview verified legacyId matches, duplicates and unresolved
items before confirmation. Leave unmatched items local. A numeric link needs an
explicit mapping or unavailable state. All ten embeds are YouTube. The backend
accepts HTTPS www.youtube.com or www.youtube-nocookie.com embed paths with an
11-character ID. Vimeo would need separate backend and player approval.

## Proposed session and request boundaries

AuthProvider wraps the router and starts as guest. If future policy permits
restoration, add a checking state first. Validate any restored
session with GET /auth/me. Keep temporary network failures retryable and private
data hidden. Signup creates no session. Login supplies the token and user.
Replace profile state from the returned user. End the session on email change
requiring login or successful password change. Logout discards the local token
without revoking other copies. No refresh or logout API exists.

Scope private results to user.id and a session generation. On logout or account
change advance the generation, abort requests, clear private state including
badges and ignore late results. Keep public browsing open. Gate account screens
after checking, retain only safe internal return paths and avoid redirecting from
login to itself. Preserve guest collections separately. Use role for display
only. The server enforces admin access and ownership.

| Option | Compatibility and trade-off |
| --- | --- |
| Memory, recommended initially | Works with bearer auth. Reload requires login. Limits persistence, though active malicious scripts can still act as the user. |
| sessionStorage | Bearer compatible across tab reloads. JavaScript can read the token. |
| localStorage | Bearer compatible across restarts and shared across same-origin tabs. Greater exposure on shared machines and to malicious scripts. Avoid for tokens. |
| Secure HttpOnly cookie | Prevents JavaScript reading the cookie. Requires server issuance, validation and expiry, logout, SameSite and CSRF controls, credentialed requests and compatible CORS. |

See [OWASP browser storage guidance](https://cheatsheetseries.owasp.org/cheatsheets/HTML5_Security_Cheat_Sheet.html)
and [OWASP session guidance](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html).

Vite loads the React plugin without an API proxy. Step 9.2 validated URL
construction offline. No secrets belong in Vite.
Axios interceptors could centralize requests but Axios is absent. Native Fetch
supports AbortController and JSON without another dependency. Step 9.3 added
the shared wrapper. Future consumers should cancel outstanding calls on navigation.

| Result | UI behavior |
| --- | --- |
| 400, 413, 415 | Show safe validation, size or format feedback. |
| 401 | Keep login errors inline. For expired or invalidated current credentials, end that session once. Ignore stale failures. |
| 403 | Deny forbidden actions. Clear the session for confirmed deactivation only. |
| 404, 409 | Show unavailable content or a conflict and refresh stale state. |
| 429 | Pause retries and show available cooldown information. |
| 500, network or cancellation | Offer safe read retries for failures. Suppress intentional aborts and never expose raw server traces. |

## Visual baseline

Keep VidTube branding, Arial/Helvetica, dark surfaces #0f0f0f, #181818, #222222
and #292929, white and #aaa text, Lucide icons, 16:9 media, skeletons and spinners.
Retain the 70 px navbar and 240 px sidebar. At 768 px and below keep the 65 px
bar and sliding drawer with overlay. The logo hides at 580 px. Preserve CSS
breakpoints at 1200, 900, 768, 650, 600, 580, 550 and 450 px. The main grid
steps from four columns to three, two and one at 1200, 900 and 600 px.
Use narrow account forms within the existing shell with visible labels, keyboard
focus, inline errors and pending buttons. Reuse the profile menu for account
actions. Keep legacy Streamly storage names independent of brand copy.

## Historical Step 9.1 baseline before stabilization

Node 24.18.0. Installed React and React DOM 19.3.0, React Router DOM 7.18.4,
Lucide React 1.52.0, both React type packages 19.3.0, Vite 8.3.2, React plugin
6.1.1 and Oxlint 1.86.0. No dependency warnings observed.

- `npm run lint` failed with two errors and 11 warnings. High severity for
  Video.jsx lines 145 and 150 where hooks follow an early return. In Chrome,
  switching from video 1 to a missing video within the app triggered React
  error #300 and the reload fallback. Fix hook order before asynchronous playback.
- High severity for guest data integrity. After favouriting video 1 the isolated
  profile held literal `undefined` for favourites and recent history. Do not
  overwrite existing data when recovering malformed values.
- Medium risk for Explore URL synchronization and stale context writes.
  The invalid primary color in index.css line 3 left the logo icon background
  transparent. Confirm the intended accent before correcting it.
- Lint warnings cover VideoContext unused imports, effect/callback dependencies
  and mixed exports, Video callback ordering and dependencies, Explore's unused
  import, App's nested loader and an unused server error parameter.
- `npm run build` passed in 880 ms, 1,923 modules, ignored dist/index.html,
  dist/favicon.svg and dist/assets/. Raw/gzip kB were 279.52/88.79 for entry JS,
  30.54/5.75 for CSS, 3.53/1.35 for static data and 0.47/0.30 for HTML.
  Lazy pages ranged from 0.19/0.16 to 6.82/2.42. Preserve splitting and measure
  initial JS cost and provider rerenders as data grows.
- Isolated Chrome served the build on loopback. Home showed ten cards, four
  columns at 1440 px and one at 390 px. Mobile drawer and overlay worked.
  React search returned one result and Music two. Checked Trending, empty
  collections, playlists, missing playlist, unknown route and player shell.
  No other console errors observed. External media was intercepted. Live playback,
  remote images, API calls and authenticated flows were outside this baseline.

## Step 9.1A stabilization and verification

The route now renders a player keyed by video ID only for a matching record.
This fixes the conditional hook crash and resets loading, error and menu state.
The storage hook formerly serialized updater functions as `undefined`. It now
writes the committed array in an effect, skipping initial reads and unchanged
state. Valid numeric IDs retain order. Reads filter duplicates and invalid
entries in memory. Mounting alone does not rewrite malformed data. A subsequent
collection change saves the new array. Unavailable storage leaves changes in
memory only. Previously lost values cannot be reconstructed.

Functional setters prevent stale snapshots in likes, Watch Later and playlist
changes. Consecutive playlist creations use increasing IDs within the provider.
Repeating the newest video keeps the existing history reference.

- `node --test tests/storage.test.js` passed 4/4. Lint passed with two warnings.
  The provider and hook still share exports to preserve consumer imports.
  The unused backend catch parameter is outside frontend scope.
- Vite development mode with isolated Chrome verified cards, related navigation,
  missing IDs, back and forward, menu reset, rapid visits, six unique recent IDs,
  refresh and clear. StrictMode wrote once on first visit and zero times on
  same-video reload. No individual removal control exists.
- Favourites and Watch Later survived refresh and toggled off. Mixed and malformed
  fixtures recovered on changes. Blocked storage allowed in-memory favourites.
  Playlist creation and membership changes, search and category results, 1440 px
  and 390 px grids and mobile drawer passed. No browser console errors observed.
  External media was stubbed. Vite warned about the /public/favicon.svg path.
- Build passed with 1,924 modules. Entry JS was 280.13/88.97 kB raw/gzip,
  Video 6.87/2.43 and CSS unchanged. Explore URL synchronization and the primary
  color declaration remain open. No API or authentication work was performed.

## Step 9.2 API configuration

The trackable root `.env.example` documents the public development setting.
Use the same line in the ignored root `.env.development.local` for local work.
Preserve existing values when setting up another checkout.

```dotenv
VITE_API_BASE_URL=http://localhost:5000/api
```

[Vite environment variables](https://vite.dev/guide/env-and-mode) are loaded
at startup. Restart the dev server after changes. Mode-specific files override
generic files and existing process variables take precedence. Treat all
`VITE_*` values as public build inputs. Keep database URLs, signing keys,
credentials and tokens exclusively on the server.

For [Netlify](https://docs.netlify.com/build/environment-variables/get-started/),
set `VITE_API_BASE_URL` in the site's environment variables for the appropriate
build context once the actual HTTPS backend origin is known. Append `/api`.
Rebuild after changes. No production URL has been assigned. Without it the
static frontend still builds and runs. Calling `getApiConfig()` throws a
configuration error before URL construction. Handle this at request time.
There is no localhost fallback. Review the configured host before release.

In `src/config/api.js`, use `getApiConfig().apiUrl(endpoints.auth.me)` for
an API URL and `getApiConfig().rootUrl` only for GET /. Health uses
`endpoints.system.health`. Paths are relative and shared across methods.
The six groups cover system health, auth, videos, interactions, collections
and playlists. Use `endpoints.playlists.member(playlistId, videoId)` for
membership. Dynamic IDs must be 24 hexadecimal characters. Query parameters
belong in URLSearchParams after construction. No request code is present.

The base must be an origin plus exactly /api. Trailing slashes are removed.
Only development allows HTTP on localhost, 127.0.0.1 or [::1]. Credentials,
queries and fragments are rejected. Endpoint segments permit letters, digits
and hyphens. Absolute URLs, duplicate prefixes, encoded paths and traversal
are rejected. Future request code must also handle redirects safely.

### Browser access (Step 12.2)

Use `npm run dev -- --port 5173 --strictPort` and http://localhost:5173
for the default development origin. In production use an HTTPS API address
ending in /api. For same-origin hosting, route /api to Express and leave
CORS_ORIGINS unset. For separate hosting set the server's CORS_ORIGINS to
the exact frontend origins. See [server settings](../server/docs/READINESS.md#step-122-browser-access).

The client omits credentials and sends Authorization for bearer sessions.
Express permits Authorization and Content-Type on approved preflights.
In loopback Chrome, localhost:5173 read a private 401 and all three quota
headers on a 429. The browser blocked access from 127.0.0.1:5173.
Earlier observations of hidden quota headers predate this change.

### Offline checks on 2026-12-30

- `node --test tests/apiConfig.test.js` passed 15/15 including comparison with
  the distinct paths used by all 37 documented operations.
- `node --test tests/storage.test.js` passed 4/4.
- `npm run lint` passed with the two 9.1A warnings. `npm run build` passed.
- Vite development module loading resolved the expected health URL. An in-memory
  production build of the module confirmed missing configuration fails on use.
  The application bundle contained no detected backend secrets or local API URL.
  No API requests or live CORS checks were made.

## Step 9.3 Fetch client

`src/api/client.js` exports a default public request function named `request`
and a factory named `createApiClient`. The UI does not call either yet.
These examples show future use from a module under src/api.

```js
import { request, createApiClient } from "./client.js";
import { endpoints } from "../config/api.js";

const controller = new AbortController();
const videos = request(endpoints.videos.list, {
    query: new URLSearchParams({ category: "Music", page: "1" }),
    signal: controller.signal,
    timeoutMs: 8000,
});
// Call controller.abort() when leaving the page.

const send = createApiClient({ getSession, onUnauthorized });
const profile = send(endpoints.auth.me, { auth: "required" });
const discovery = send(endpoints.playlists.public, { auth: "optional" });
const update = send(endpoints.auth.profile, {
    method: "PUT", auth: "required", body: { name: "Example User" },
});
```

GET is the default and rejects bodies. POST, PUT, PATCH and DELETE accept
optional JSON bodies including false, zero and null. Only supplied bodies set
Content-Type. Use endpoint builders and pass query separately. Configuration
is resolved on use. Trusted factory dependencies getConfig and fetchImpl allow
offline tests. Never pass untrusted input as factory dependencies.

Public mode skips session lookup. Optional mode accepts a guest when getSession
returns null. Required mode rejects a guest before Fetch. Both authenticated modes
require a syntactically safe bearer value when a session is present. Token
validity is decided by the server. Request options are limited to method, auth,
query, body, signal and timeoutMs. Cookies are omitted and caching is disabled.
Manual redirect handling rejects redirects, including browser opaque redirects.
No automatic retries, refresh, guest downgrade or navigation occur.

Step 9.4 shares one client per provider. The synchronous getSession callback
must return the same immutable object containing token throughout one session
and a fresh object for every replacement. On authenticated 401, the client
checks identity and invokes onUnauthorized(snapshot) at most once per current
session. Login, public calls and ordinary 403 responses do not trigger it. Clear state
synchronously or recheck identity before changing it after any await. The
observer cannot replace the original error. Never log the snapshot.

Successful JSON passes through with all metadata. Empty successes and 204
return null. ApiError in src/api/ApiError.js exposes kind, status (nullable),
code and message. HTTP errors use stable client codes because the current
backend has no consistent application code field. Only reviewed validation
messages pass through. Other text, HTML, payloads and transport exceptions
are discarded. Use the HTTP behavior table above. Other kinds are configuration,
request, auth, redirect, response, network, offline, cancelled and timeout.
Offline is a browser hint. The timeout defaults to 15 seconds, includes body
reading and can be disabled with zero. Caller aborts are distinct from timeout.
Cleanup removes the abort listener and timer on completion.

On 429 inspect error.rate for retryAfter and reset in seconds, limit and
remaining. Hidden headers produce null values. Retry-After supports seconds
and HTTP dates. Do not replay a mutation after an ambiguous failure.

### Offline verification on 2026-12-30

- `node --test tests/apiClient.test.js` passed 39/39 using injected Fetch
  doubles with global network access through Fetch disabled.
- `node --test tests/apiConfig.test.js` passed 15/15.
- `node --test tests/storage.test.js` passed 4/4.
- `npm run lint` retained two baseline warnings. `npm run build` passed.
  An independent Vite production bundle of the client rejected missing
  configuration before Fetch. The UI bundle still excludes the unused client.
- Live API traffic, CORS preflight, browser redirect behavior, quota visibility
  and real session invalidation require separate authorized verification.

## Step 9.4 authentication foundation

The application mounts AuthProvider inside ErrorBoundary above VideoProvider
and App. It needs no router access. The provider subscribes to a per-mount
store with useSyncExternalStore. Context, provider and hook live in separate
modules. No consumer receives the private session snapshot.

| useAuth() member | Contract |
| --- | --- |
| status | guest, loading or authenticated |
| user | Frozen display fields id, name, email, avatar and role, or null |
| isLoading | An authentication attempt or current-user refresh is pending |
| isAuthenticated | An established user exists, including during a refresh |
| establishSession(load) | Register a callback before starting work. It receives an AbortSignal and must resolve to a successful login response. Returns the validated display user. |
| refreshUser(signal) | Share an in-flight required GET /api/auth/me. The first caller controls cancellation. Update only the same account. |
| request(path, options) | Session-aware Step 9.3 client with optional or required calls tied to session lifetime |
| logout() | Abort pending work and discard private in-memory state without navigation |

The service checks the success flag, user fields, ID and token shape. Current
user responses also require an active account. Signup returns no token and
cannot establish a session. The backend alone verifies signatures and authorizes
roles. Never use the display role as evidence of permission.

The same pending loader function shares one promise. A different loader
supersedes the older attempt. Every successful establishment creates a fresh
immutable credential object, even for the same account. Refreshing display
fields keeps identity stable. Replacement, logout and provider cleanup abort
session work. Identity checks prevent late results from updating a newer user.
An authenticated 401 or the exact backend 403 deactivation response ends the
current session once. Public login errors, ordinary permission denials,
malformed profiles, cancellation and temporary failures preserve the user.

Reload always starts as guest without a request. No cookies or browser
storage hold credentials. Local logout cannot revoke a copied server token.
There is no refresh-token or logout endpoint. Step 9.7 retains memory-only sessions.
VideoContext remains guest-only. Its local collections are never uploaded,
copied into auth state or erased on logout. Future account collections need
their own account-scoped state.

### Verification on 2026-12-30

- Node tests exercised the store, service and injected client independently of
  React. Run `node --test tests/authSession.test.js` (24), `node --test tests/storage.test.js`
  (4), `node --test tests/apiConfig.test.js` (15) and `node --test tests/apiClient.test.js`
  (39). All 82 passed.
- An in-memory Vite test probe used the mounted StrictMode provider in isolated
  Chrome. Guest startup and reload issued zero Fetch calls. Synthetic sign-in,
  two refreshes sharing one mocked GET, updated name, logout, guest favourite
  preservation, ten home cards and player navigation passed without console errors.
- Lint retained the two baseline warnings. Production build passed without an
  API address. Live JWT verification, actual account transitions, CORS and
  external media playback were not tested. Signup and login screens were pending at 9.4.

## Step 9.5 signup

Guests can open Create account from the navbar account menu or visit
`/signup` directly. The lazy Signup page uses the existing layout and a
page-specific stylesheet. Each input has a label, autocomplete hint and linked
feedback. Submission focuses the first invalid input. Both password inputs
have independent visibility controls.

`validateSignup` in src/utils/signup.js mirrors the controller and User model.
Trim the name to 2–50 JavaScript string units. Trim and lowercase the email
and require a local part, one @ and a dotted domain without whitespace.
Passwords must be nonblank, at least eight JavaScript string units and at most
72 UTF-8 bytes. Preserve spaces and compare confirmation exactly.

`signup(request, values, signal)` in src/api/authService.js uses the Context
request function and public POST /api/auth/signup. Send only name, email and
password. Confirmation stays in the form. The backend assigns the user role
and allows five attempts per IP per hour. The expected 201 JSON contains
success true, message and user with id, name, email, avatar, role and createdAt.
Validate identity and creation data and reject unexpected session tokens.
Success resets the form and offers Continue browsing without login, credential
storage or session replacement. Guests can choose Sign in after registration.

A synchronous pending-request guard and disabled controls prevent duplicate
submissions. Unmount aborts handling. Failures keep the form available for
correction. Display safe feedback for 400, 409, 413, 415, 429, server failures,
configuration, connection and response errors. Use visible Retry-After seconds
when supplied. Never retry automatically. A timeout or cancellation cannot
establish whether the server created the account.

### Mocked checks on 2026-12-30

- `node --test tests/signup.test.js` passed 18/18. All 82 previous tests
  passed. Lint retained two baseline warnings. Production build passed.
- Isolated Chrome with synthetic Fetch responses verified account-menu entry,
  direct navigation, back/forward, mobile drawer, keyboard focus, validation,
  visibility, progress, duplicate suppression, 409/500/429 feedback, success,
  unchanged guest favourite and cancellation after navigating away. No console
  errors or horizontal overflow at 320, 375, 768, 1024 and 1440 px.
- Production preview without a configured API rendered the guest homepage and
  signup page. Submitting showed configuration feedback with zero Fetch calls.

### Isolated live registration on 2026-12-30

Chrome used native Fetch from http://localhost:5173 to http://localhost:5000/api
with the real Express app and a fresh loopback replica set. Only external images
were stubbed. The helper verified process and database ownership. All seven
models were empty with their declared indexes and health returned 200.
OPTIONS returned 204 with the exact frontend origin, POST and Content-Type.
Registration omitted authorization and cookies. Manual redirects were enabled
and no redirect occurred.

Empty input, malformed email, invalid name, short password, mismatched confirmation
and excessive bytes produced no requests. Three rapid submissions produced one
POST and a disabled button. The 201 response contained only success, message
and the expected user fields. The form reset, guest browsing continued and
favourites, Watch Later, history and playlists remained unchanged. The stored
user had normalized fields, ordinary role, active status, tokenVersion zero,
valid timestamps and only expected fields. Bcrypt cost 12 matched the exact
multibyte password with surrounding spaces and rejected its trimmed variant.

The live limiter counted six attempts from one IP without resets. In order,
these were success (201), browser duplicate (409), normalized direct duplicate
(409), protected-field submission (201 with safe defaults), an abandoned
registration that still committed, and a blocked attempt (429). The browser
left the pending form safely. Cancellation did not undo the write. Three users
existed at the end. No automatic retry occurred. The server supplied Retry-After
on 429 and RateLimit on responses, but CORS hid them from JavaScript. The page
correctly displayed generic cooldown guidance.

The signup form fit 320, 375, 768, 1024 and 1440 px. No JavaScript errors were
observed. All 100 frontend and 55 backend offline tests passed. Nine backend
authentication integration tests passed on a second fresh replica set, including
invalid input and concurrent claims producing one 201, one 409 and one record.
Lint retained two warnings. Production build passed without a configured API.
Both database processes exited with code zero and all five ports were released.
This verifies local signup only. Hosted origins remain unverified.

## Step 9.6 login

The guest account menu, signup form and registration success screen link to
`/login`. Login and signup share AuthField and the existing card styles.
The public login service sends only trimmed lowercase email and the original
password. The form checks email format and rejects blank passwords or more
than 72 UTF-8 bytes. Login imposes no signup minimum. The server limits failed
attempts to ten per IP per 15 minutes.

`login(auth, values, signal)` registers the attempt through establishSession.
It checks the returned email against the submission and uses the existing
session validator for the token and user. A successful attempt clears the
form, replaces the login history entry with home and displays the user name
in the account menu. Reload returns to guest. No credentials are persisted.
Existing collections remain browser-local. Leaving the form cancels pending
work. Duplicate submits are ignored. Failed attempts do not retry or clear
an established session. See Step 9.7 for logout and session lifetime.

On 2026-12-30 `node --test tests/*.test.js` passed 111/111 including 11 login
tests. Lint retained two baseline warnings and the production build passed.
Isolated Chrome with mocked Fetch verified signup success to login, guest
navigation, five widths (320 through 1440 px), validation, password visibility,
cancellation, double submits, 401/403/429/500 feedback, successful navigation,
account display, favourite preservation and guest reload without JS errors.

### Isolated live login

On 2026-12-30 isolated Chrome used native Fetch from http://localhost:5173
to http://localhost:5000/api. Only external images were stubbed. Express
initialized seven empty models and their indexes on a fresh loopback replica
set. Health returned 200. An in-memory Vite probe observed the mounted
provider and invoked refreshUser without adding a route or changing source.

Two synthetic browser registrations led to login as guests. Each successful
login produced one POST despite three rapid submits. Both returned 200, cleared
the form and showed the correct account on home. Login sent no authorization
or cookies. OPTIONS returned 204 for JSON POST and bearer GET with the exact
frontend origin. GET /auth/me returned 200 for each account. The signed HS256
claims matched the database IDs, initial token versions and 900-second test
lifetime. Reload returned to guest without an auth request. The second login
used the other account. Incrementing that fixture's tokenVersion caused the
next refresh to return 401 and clear the session.

Wrong and unknown credentials returned the same 401 feedback. An inactive
fixture returned 403. Those three failures plus seven invalid direct requests
reached the ten-failure quota. The two successful logins did not consume it.
The next browser attempt received 429 without retry. Retry-After was present
on the server but hidden by CORS, so the UI used generic guidance.

Guest favourites, Watch Later, history and playlists stayed intact. No extra
web storage entries, visible cookies or JavaScript errors were observed.
Login fit 320, 375, 768, 1024 and 1440 px. All 111 frontend tests, 55 backend
offline tests and nine authentication integration tests passed. The latter
used a separate fresh replica set. Build passed with the two existing lint
warnings unchanged. Both databases exited cleanly and all five ports were
released. This run did not test hosted origins or persistent sign-in.

## Step 9.7 session lifetime and logout

Keep credentials in private memory only. Reload starts as guest with no
restoration request. There is no remember-me option, browser token storage,
authentication cookie or token refresh. Review persistence before production.
Secure HttpOnly cookies remain a possible future option requiring backend
support, appropriate CSRF controls and an approved cross-origin policy.

The account menu's Sign out button calls the existing useAuth logout action.
It closes the dropdown, returns focus to the account button and replaces
the current history entry with home. Guest actions are Sign in and Create
account. Escape, outside interaction and browser history changes dismiss
the menu. Explore skips redundant query writes that discarded Forward on
return from signup.

Logout drops the private session and user, aborts account requests and pending
login attempts, and invalidates late completions. Repeating logout as a guest
does nothing. Public browsing remains available. Guest collections and layout
settings stay local and separate. No server logout request is sent. A copy of
an issued JWT can remain valid until expiry or server-side invalidation.

The client does not decode expiration or schedule timers. An idle tab may
display a stale account name until the next authenticated request or reload.
An authenticated 401 or the exact deactivation response clears the matching
session. Ordinary 403, network and server failures preserve it.

### Mocked verification on 2026-12-30

All 119 frontend tests passed, including eight new lifecycle cases. Lint
retained two baseline warnings and production build passed. Isolated Chrome
verified keyboard and touch logout, visible focus, dismissal, Back/Forward,
account switching without reload, guest storage and reload without requests.
Controls fit at 320, 375, 768, 1024 and 1440 px. Mocked expiration, revocation
and deactivation returned to guest. Ordinary 403, 500 and network failures
retained the account. No browser JavaScript errors were observed.

### Isolated live session lifecycle

On 2026-12-30 Chrome at http://localhost:5173 used native Fetch with Express
at http://localhost:5000/api. Fresh loopback replica sets isolated the main
lifecycle run, six-second JWT run and backend authentication suite. The two
browser runs verified empty collections, seven models, declared indexes,
health 200 and authenticated CORS preflight 204 before completing the checks.

Two distinct accounts registered through the main browser run. Desktop sign-out
returned focus to the account button, closed the menu and restored guest links
on home. A required request then failed locally without reaching Express.
The second account signed in without a reload, displayed its own name and
returned its own identity from GET /auth/me. Touch sign-out passed. The menu
fit 320, 375, 768, 1024 and 1440 px with 44 px minimum action height.
Back and Forward preserved guest state and the Explore history fix held.

An in-memory probe delayed delivery of actual server responses after Fetch
received them. It did not fabricate statuses or credentials. The provider's
logout action cancelled a pending login. Menu logout cancelled a current-user
read while an independent public catalog request could still finish. A delayed
401 for the first account left the second session intact. A held 200 could
not restore a revoked session. These checks cover client handling of late
responses, not cancellation of work already completed on the server.

A synthetic token retained in process memory still worked after local logout.
Incrementing that fixture's tokenVersion invalidated the copy. A matching 401
cleared the current account and a fresh login worked. An ordinary admin-route
403 preserved the session, while confirmed deactivation cleared it. In the
short-lifetime run, the token worked initially. After seven idle seconds the
name remained until the next authenticated read returned 401. The retained
copy also expired. No automatic login or refresh occurred.

All five guest collections and a layout fixture survived. No extra web storage
entries, visible cookies or JavaScript errors were observed. Reload returned
to guest. The 119 frontend, 55 backend offline and nine connected authentication
tests passed. Production build passed and lint retained two known warnings.
All three database processes exited with code zero and six ports were released.
Hosted environments and persistent authentication remain outside this check.

## Step 9.8 protected routes and guest browsing

| Access | React Router paths | Behavior |
| --- | --- | --- |
| Public discovery | `/`, `/explore`, `/category/:category`, `/trending` | Home includes featured content and local history. Explore supports search. |
| Public player | `/video/:id` | Related video links and local history remain available. |
| Public collections | `/favourites`, `/watch-later`, `/playlists`, `/playlists/:id` | Existing browser collections stay local and separate from server accounts. |
| Public fallback | `*` | Unmatched paths show the existing 404. |
| Guest only | `/login`, `/signup` | Signed-in visitors skip both forms. |
| Authenticated | `/profile` | My profile in the account menu opens the validated name and email read-only. |
| Administrator | None | Future admin pages should check the validated role and show access denied while retaining ordinary sessions. |

The backend remains responsible for authorization on every protected operation.
Public routes sit outside ProtectedRoute. Its two modes use useAuth and a
nested Outlet. The account branch shows PageLoader during unresolved loading,
retains an established user during refresh and renders no account content
for guests. The guest branch keeps a pending login mounted. A successful
session triggers one replacement navigation. Navigation never requests /me.

Guest profile visits replace the current entry with login. Router state carries
only `/profile` or `/profile#account` through links between the forms. Profile
has no supported query parameters. The guard discards queries and unknown
anchors before saving the destination and checks the exact allowlist again
before returning. Missing, malformed, external, encoded, protocol-relative
and authentication-page destinations fall back to home. No redirect target
or credential is written to localStorage or sessionStorage.

Sign out clears the session and replaces the page with home. The guard skips
a stale profile redirect if the browser has already navigated away. Expiry,
revocation and confirmed deactivation redirect to login when the session
receives the corresponding failure. Ordinary 403, network and server failures
preserve the account. Reload loses the memory-only session.

### Mocked verification on 2026-12-30

`node --test tests/*.test.js` passed 132 tests including 13 new route tests.
`npm run lint` retained the two known warnings with zero errors. `npm run build`
and `git diff --check` passed. Production preview without VITE_API_BASE_URL
rendered guest home and redirected profile to login without API requests.

Isolated Chrome with synthetic Fetch responses verified the form round trip,
profile return, invalid destination fallback, account switching, guest-only
redirects, logout, Back, Forward, refresh failures, invalidation and reload.
Profile fit 320, 375, 768, 1024 and 1440 px. Checks covered discovery, search,
category, trending, local collections, mobile sidebar, 404, player iframe,
related navigation and history. Five guest collections and a layout fixture
survived authentication changes. External media was stubbed.

### Isolated live route verification on 2026-12-30

Chrome used local Vite and Express with a fresh loopback MongoDB process.
Two synthetic registrations and five logins succeeded. Direct profile entry
returned through login to /profile#account. Sign out returned home. Back and
Forward stayed signed out. Invalid destinations fell back to home. Account
switching, guest-only redirects and reload passed at the expected routes.
The profile fit all five widths from the mocked run.

An in-memory browser probe invoked the existing AuthProvider actions. Two
current-user reads succeeded. Incrementing the fixture token version and
letting a five-second token expire each produced 401 on the next read.
The idle profile remained visible until that read. Deactivation produced
403 and cleared the profile. All three invalidations redirected to login.
An ordinary user's denied video creation returned 403 and preserved access
to the profile. No video was created.

No extra API calls occurred during navigation or reload. The five local
collections and layout fixture survived session changes without extra web
storage entries or visible cookies. Public browsing, related navigation and
history passed with external media stubbed. Chrome reported no script errors.
All 132 frontend and 55 backend offline tests passed. Build passed and lint
retained two known warnings. MongoDB exited with code zero and all three
loopback ports were released.

## Step 9.9 profile display and editing

The protected profile now refreshes once on entry through GET /auth/me.
It keeps the last validated details visible during refresh and provides a
manual refresh button. Other routes still have no automatic account read.
Editing supports a trimmed 2–50 character name and a public HTTPS avatar
URL of up to 2048 characters. Clear the URL to remove it. The URL is shown
as text to avoid external image requests. Email remains read-only.

PUT /auth/profile receives only changed name and avatar fields. The returned
identity and submitted changes must match before the session and navbar
update. Concurrent reads share the pending operation. Writes are blocked
while another profile operation runs. Logout cancels session work and a new
account gets a fresh editor. Failed saves retain the draft. If the outcome
is uncertain, cancel and refresh before retrying.

All 141 frontend tests passed with `node --test tests/*.test.js`, including
nine profile tests. Lint retained two existing warnings and build passed.
Isolated Chrome with mocked Fetch verified automatic and manual refresh,
validation, conflict recovery, save, menu synchronization, avatar removal,
cancel and guest storage preservation.

### Isolated live profile verification

The first browser check ran before login settled. The rerun waited for the
authenticated profile and used a new local MongoDB process. Chrome and
Express completed two registrations, six logins and seven current-user reads.
Three profile saves updated the first account's name and avatar, changed
the second account's name and cleared the first avatar. Database checks
and subsequent logins confirmed persistence and isolation.

Invalid name and HTTP avatar requests returned 400 without changing the
stored profile. Revocation during editing returned 401 on save. Deactivation
returned 403. Both rejected saves left the name unchanged and returned the
browser to login. Guest collections and layout survived. No browser script
errors occurred on the completed run. Both databases exited with code zero
and the test ports were released. All 141 frontend and 55 offline backend
tests passed. Build passed and lint retained the two known warnings.

## Step 9.10 email and password changes

The protected profile has separate AccountSecurity forms outside name and
avatar editing. Each reuses AuthField, AuthProvider and the centralized
authenticated client. Passwords stay in uncontrolled inputs until submission.
They are never trimmed for transmission or copied to storage or router state.
Unmounting removes the inputs. A successful change resets the submitted form.

| Authenticated PUT | Request and validation | Confirmed HTTP 200 result | Limit |
| --- | --- | --- | --- |
| `/api/auth/profile` | Only email and currentPassword. Trim and lowercase the address, require a local part and dotted domain without whitespace, and reject the current normalized address. | success true, matching user ID and new email, requiresLogin true and the email update message | 5 changed-address attempts per account per 15 minutes |
| `/api/auth/change-password` | Only currentPassword and newPassword. Require a different nonblank new password of at least 8 JavaScript string units and exact local confirmation. | success true and “Password changed successfully” without requiresLogin | 5 per IP per 15 minutes |

Both require a nonblank current password. Each password is limited to 72
UTF-8 bytes. The backend checks password reuse with bcrypt and increments
tokenVersion on either successful change. Ordinary profile edits stay independent.
The session locks out competing edits and reads during submission. Only the
matching session can clear its user and token, abort pending authenticated
requests and publish a one-time change type. AccountBoundary replaces the
route with /login. Login consumes the notice and requests the new credentials.
There is no automatic sign-in or credential retry.

Incorrect current passwords return 400 and keep the session. Other validation
errors also use 400. A bearer 401 or confirmed deactivation 403 clears the
session. Ordinary 403 retains it. A missing account during password change
can return 404. A 409 distinguishes an already registered address from
concurrent changes. A 429 uses Retry-After when available. Network, offline,
timeout, cancellation, server and unexpected success responses leave the
outcome uncertain. Refresh profile manually to check session validity before
retrying. A refresh cannot prove that an in-flight write was rolled back.

Mocked Chrome checked both forms at 320, 375, 768, 1024 and 1440 px,
including labels, visibility controls, focus, duplicate submission, errors,
login replacement, history and guest storage.

`node --test tests/*.test.js` passed all 165 tests, including 24 new account
security cases. `npm run lint` retained two known warnings and zero errors.
`npm run build` and `git diff --check` passed. This first check used mocked responses.

### Isolated live credential verification

Chrome, Vite and Express used a fresh loopback MongoDB process and two
synthetic accounts. Incorrect confirmations returned 400, duplicate email
returned 409 and password reuse returned 400. Each successful form submission
replaced the profile with login. Back and Forward kept the account signed
out. The old email and later the old password failed with 401. Fresh login
worked after each change. Previously issued tokens returned 401 on /me.
The first account's tokenVersion advanced from 0 to 1 to 2. The second
account and its active session remained unchanged during those edits.

Two concurrent password updates on the second account returned 200 and 409.
The version advanced once and only the winning new password worked. Both
credential quotas returned 429 with Retry-After on attempt six. Current
sessions still worked after throttling. Direct API checks supplemented the
browser for token replay, password reuse, concurrency and rate limits.

Five guest collections and the layout fixture survived. Chrome reported no
script errors. All 165 frontend and 55 offline backend tests passed. Build
passed and lint retained two known warnings. MongoDB exited with code zero,
Chrome closed and all three test ports were released.

## Step 9.11 responsive authentication regression

Chrome measured login, signup, profile editing and both account security
forms at 320, 375, 768, 1024 and 1440 CSS pixels. The original mobile
sidebar allowed Tab to reach an offscreen link. Closed mobile links are
now hidden from keyboard navigation. Opening the menu focuses its first
link and Escape returns focus to the toggle. The toggle exposes its state,
search has an explicit label and navbar controls have visible keyboard focus.
The smallest measured navigation button was 20 by 25 pixels before the fix.
Final navbar and account controls measured at least 44 by 44 pixels across
the five widths, with no horizontal overflow. Keyboard, password visibility,
validation and disabled-state checks passed. These were Chrome viewport
checks. Physical devices and screen readers remain unverified.

Live browser checks used synthetic accounts, Express, Vite and a fresh
single-node local replica set. Registration, protected return, guest-only
pages, profile editing, email and password changes, required fresh login,
old credential rejection, logout, switching, Back, Forward, reload, expiry,
revocation and deactivation passed. External media was stubbed. Discovery,
search, category, trending, collections, player navigation and history remained
available to guests. The five local collections and a layout sentinel survived
account transitions. Web storage contained no extra account data and no
visible cookies were set. Reload required login again.

Controlled Fetch failures covered ordinary denials, 404, throttling, 500,
malformed success, network loss, offline mode, cancellation and timeout.
Duplicate form submission sent one request. Uncertain writes were not
retried. Refresh recovered after a temporary failure and a delayed old
account read did not overwrite the replacement session. Four new permanent
tests cover 404, manual verification after an uncertain write with either
200 or 401, and a delayed rejected write during a newer account's change.

The frontend Node suite passed 169 tests. Backend offline suites passed 55.
In server/, npm run test:startup:integration passed two and
npm run test:auth:integration passed nine. Lint retained two existing
warnings. Production build and Git whitespace checks passed. Two earlier
browser harness attempts stopped before completing the scenario. The final
run waited for replica election before checking collections and counted
signup separately from login and profile retrieval. All five temporary
MongoDB processes exited with code zero. Test ports were released and
temporary databases and screenshots retained outside the project.

## Step 9.12 final verification

The checkpoint covers the centralized client, memory-only authentication,
protected profile, guest-only forms, account updates, mandatory sign-in after
credential changes, navigation accessibility and local collection safeguards.
The Step 9.11 live browser evidence applies to the same application files.
Step 9.12 added root Git exclusions for Vite environment files while keeping
the public loopback example trackable.

| Suite | Passed |
| --- | ---: |
| Frontend Node tests | 169 |
| Backend offline | 55 |
| Startup and authentication integration | 2 + 9 |
| Video integration | 7 |
| Interaction integration and concurrency | 7 + 6 |
| Playlist integration and concurrency | 5 + 8 |
| Total permanent tests | 268 |

The separate Phase 6 concurrency script passed all six checks using a
temporary loopback HTTP address substituted in memory. The first audit
setup stopped on a missing synthetic owner before the checks ran. A new
replica set with both test accounts passed the concurrency script and both
consistency audits. The playlist audit inspected one populated playlist.
Neither audit reported findings or changed any of seven collection snapshots.
All nine temporary MongoDB processes exited with code zero. All 18 allocated
service ports could be rebound. Data directories and logs were retained.

JavaScript syntax, production build and Git whitespace checks passed.
Lint retained the unused catch parameter in server/server.js and the Fast
Refresh export warning in src/context/VideoContext.jsx.

### Deployment considerations

- Reload and local logout discard the in-memory session. Logout does not
  revoke an already copied token. Expiry is detected on an authenticated
  request. Uncertain mutations require manual verification before retrying.
- Set the public VITE_API_BASE_URL at build time to an HTTPS origin ending
  in /api. Without it guest browsing works but account operations cannot
  connect. Keep signing keys and database credentials server-side.
- The default development origin is http://localhost:5173. Before hosting,
  use a suitable same-origin proxy or configure the approved production
  origin. Verify HTTPS, SPA route fallback, proxy rate limits, private
  response caching and the target replica set before release.
- Chrome viewport checks did not cover other browser engines, physical
  devices or screen readers. External media was stubbed. Real streaming,
  production load, database failover and deployment remain unverified.

## Phase 10 final verification

The configured catalog uses the centralized Fetch client. An absent API base
selects static guest browsing. A failed API request never substitutes local
records. Numeric links and guest collections remain local. Guest playlists can
also reference public API videos. Signing in does not upload guest data.
Account collections and playlist membership use session-scoped requests.
Public visibility gives a reader access to visible items. Only owners can edit.

The first YouTube PLAYING event per API navigation triggers a public view
and, for a signed-in viewer, a separate history write. Guest history remains
in browser storage. Playback does not retry an uncertain increment. Playlist
membership conflicts refresh the selected list. Metadata preflight checks
cannot close the interval between reading and writing without server support
for a client version.

### Step 10.10 results

- All 270 frontend tests and all 99 backend tests passed. The backend total
  includes 55 offline and 44 connected tests across seven fresh replica sets.
  Startup passed 2 connected tests, authentication 9, video 7, interactions
  13 and playlists 13. Run connected files separately as described in
  [the backend test guide](../server/tests/README.md).
- A separate replica set with synthetic records passed the standalone
  Phase 6 concurrency script. The interaction audit reported zero findings.
  The playlist audit inspected one populated playlist with zero violations
  or warnings. These checks are additional to the 369 permanent tests.
- Live Chrome verified login through a protected route, return to profile,
  guest restoration, account isolation, interactions, history, private
  playlist access and logout. A simulated player produced one view and one
  personal watch despite repeated PLAYING callbacks.
- Mocked Chrome checked 16 page states at 320, 375, 768, 1024 and 1440 CSS
  pixels. No horizontal overflow was detected. Checks covered offline
  recovery, HTTP failures, a lost mutation response, account replacement,
  keyboard focus and Escape. Two guest playlist fields received accessible
  names. The repeated control check found no remaining unnamed controls in
  the sample. The smallest sampled mobile control dimension was 42 CSS pixels.
- All eight MongoDB processes exited successfully. No listeners remained
  on the 18 allocated ports. Temporary databases and evidence were retained.
- Syntax checks covered 103 JavaScript files. The production build and
  Git whitespace checks passed. Lint retained the unused catch parameter
  in server/server.js and the Fast Refresh warning in VideoContext.jsx.

### Release limits

Static and synthetic HTTPS production builds passed without contacting a
production API. Configure VITE_API_BASE_URL and the deployment origin as
described above. The development CORS origin remains localhost on port 5173.
Authentication remains memory-only. Reload requires a new login. Browser
tests used headless Chrome and simulated external media. Real YouTube playback,
physical devices, assistive technology, other engines, production load,
failover and deployment have not been verified.
