# Backend readiness review

Step 8.4, based on `65e6de4` and verified on isolated local replica sets. [API contract](API.md) · [React mapping](../../docs/FRONTEND_INTEGRATION.md) · [Regression instructions](../tests/README.md)

## Phase 12.1 baseline at e4a1244

The original Step 8.4 results below are historical. Phase 11 added two
private administrator reads at /api/admin/videos and /api/admin/videos/:id
before the shared JSON parser. The API now documents 39 operations.
The root and server ignore rules cover .env and variants with exceptions
for .env.example. Only those two examples were tracked among environment files.

On an ephemeral loopback Express listener, guest GET requests for
/api/auth/me, /api/users/me/history and /api/admin/videos returned 401
with private, no-store. The listener closed without connecting to MongoDB.
OPTIONS for /api/auth/me returned 204 for both the local development origin
and a synthetic HTTPS origin. Both responses allowed only http://localhost:5173.
The synthetic origin did not match. No response headers were explicitly
exposed to browser scripts. Choose same-origin routing or define the exact
cross-origin allowlist and required quota headers before release.

The default Vite build referenced five JavaScript files and one stylesheet
directly in dist/index.html, including module preloads. Those files totaled
345,820 bytes raw and 107,931 bytes compressed individually with Node gzip.
All 26 JS and four CSS files combined totaled 436,501 bytes raw and 144,119
bytes gzipped, including lazy routes. These figures exclude images, HTML,
API traffic and runtime loading costs. Compare the same build configuration
and measure browser traffic separately before choosing optimizations.

## Step 12.2 browser access

Set NODE_ENV=production explicitly. With CORS_ORIGINS absent, production
serves same-origin clients without granting cross-origin reads. For separate
hosting, set CORS_ORIGINS to a comma-separated list of exact HTTPS frontend
origins, for example `https://app.example.invalid,https://admin.example.invalid:8443`.
Replace those synthetic examples with approved hosts. Restart after changes.
Use ASCII hostnames, without paths, trailing slashes, credentials, wildcards,
queries or fragments. An empty or malformed list stops startup before MongoDB.

In development, test or an unset NODE_ENV, the default is http://localhost:5173.
An explicit list replaces the default. HTTP is limited to localhost, 127.0.0.1
and [::1] in those modes. Other modes use the production policy.
An OPTIONS response can be 204 even for an unrelated origin. Check the
matching Access-Control-Allow-Origin header. CORS does not authorize requests.

## Step 12.3 account and data review

The [39 documented operations](API.md) divide into 28 requiring a session,
two optional-auth reads and nine public operations. Offline HTTP tests
confirmed private JSON 401 responses for guests across all 28 and for
invalid bearer credentials on both optional reads. The remaining checks
below combine source review with regression coverage. Step 12.5 repeated
database-backed verification after the dependency and index changes.

| Operations | Access, validation and output | Application quotas |
| --- | --- | --- |
| Root and health (2) | Public status and database availability without connection details. | None |
| Signup and login (2) | Public inputs, private responses. Signup assigns user role. Login checks active status and returns a token with selected user fields. | Per IP, 5 signups/hour and 10 failed logins/15 min |
| Current user, profile and password (3) | Active account only. Selected profile fields. Credential changes require the current password and invalidate prior token versions. | Email changes 5/account/15 min, password 5/IP/15 min. No dedicated quota for profile reads or ordinary edits. |
| Published catalog, featured, trending, detail and views (5) | Public scalar publication filter, bounded lists, projected metadata and limited view receipt. No explicit public cache policy. | Views 30/IP/min, reads unmetered |
| Admin list, detail, create, update and delete (5) | Current admin role. Private projected reads include drafts. Metadata writes validate allowed fields. Creation returns the document, update includes addedBy and deletion returns a receipt. Review any new schema fields before exposing them on creation. | Shared read quota. No dedicated admin write quota. |
| Video interactions (8) | Account and video scoped status, likes, favourites, Watch Later and history. Validate IDs and restrict additions to published videos. | Shared read/write quotas |
| Personal collections (6) | Four paginated published-only lists and two history removals scoped to the authenticated account. | Shared read/write quotas |
| Playlists (8) | Personal list and creation require login. Discovery and detail accept guests with visibility checks. Edits, deletion and membership changes require ownership, including for admins. Video fields are projected. | Shared read/write quotas |

Auth, admin, personal and playlist routes use private, no-store responses.
The shared read quota is 120/min per account, or per guest IP for optional
reads. The shared write quota is 60/min per account. Express uses the direct
peer address. The production proxy chain and replica count are unknown.
Before enabling proxy trust, document the trusted hops and verify that the
edge overwrites forwarded addresses. Test client separation through that
edge. Multiple processes need coordinated counters for a global quota.

The frontend keeps the bearer session in memory. Replacing it aborts prior
account requests and stale responses cannot clear the newer session.
Guest collection storage remains separate. The React error boundary now
logs a fixed message. The Express fallback log is regression tested against
an injected exception. Controllers generally log operation and error name.
Framework, proxy and hosting logs still need independent redaction checks.

### Step 12.3 lockfile audit before remediation

Ran npm audit with and without development dependencies in both projects.
Counts refer to flagged packages, including inherited findings. They do
not establish that an advisory is reachable in this application.

- Frontend full audit flagged one critical and two high packages. Runtime
  only retained the two high packages, react-router and react-router-dom
  7.18.4. This app uses BrowserRouter with createRoot. No SSR entry was
  identified. Review [SSR](https://github.com/advisories/GHSA-2rq8-3rm6-2w8f)
  and [deserialization](https://github.com/advisories/GHSA-qhgm-jj2j-75wj)
  fixes starting at 7.18.5.
- Prioritize the [Vite development server fix](https://github.com/advisories/GHSA-p4f5-76q4-ffq7)
  from 8.3.2 to a patched 8.3.x release at least 8.3.7. Keep development
  servers off untrusted networks. The static build does not run that server.
- Backend full audit flagged three moderate packages. Only
  [Mongoose](https://github.com/advisories/GHSA-5cx5-32j5-vrmm) 9.13.4
  remained in the runtime audit. Evaluate 9.13.5 or later in the same major.
  The development chain includes nodemon 3.1.14 and minimatch 10.2.6.

### Step 12.3A dependency verification

The updated frontend lockfile resolves Vite 8.3.7, Rolldown 1.2.19 and
React Router DOM and React Router 7.18.5. The backend resolves Mongoose
9.13.5 and Nodemon 3.1.15. Nodemon now uses minimatch 11.0.31, a transitive
development-only major change. Direct dependency ranges retain caret syntax.

Both projects passed npm ls --all. Full and production-only npm audits
reported zero known vulnerabilities at verification time. The 352 offline
tests and production build passed. Loopback Chrome exercised the admin
workflow against a mock API. Step 12.5 subsequently verified all 45
connected tests with the updated Mongoose version and Video index.

## Step 12.5 local acceptance

The seven connected suites passed on separate single-node replica sets.
Startup passed 2 tests, authentication 9, video 8, playlist integration 5,
playlist concurrency 8, interaction integration 7 and interaction concurrency
6. An eighth replica set supported the Phase 6 script and live browser
journeys. Only the fixed localhost target in the Phase 6 script was replaced
in memory with the harness's verified loopback origin. Both consistency
audits passed on populated fixtures before and after the browser run.
All eight MongoDB shutdown logs recorded exit code 0. No listeners remained
on the 18 connected test ports. Test directories and profiles were retained.

Local acceptance covers neither production hosting nor failover. Before
release verify HTTPS, browser origins, proxy trust, rate-limit coordination,
index build capacity, operational log redaction and shutdown behavior on
the intended infrastructure. Real external playback is still unverified.

## Step 12.4 isolated database measurements

A fresh single-node replica set held 5,000 synthetic videos (4,285 public,
715 drafts), 1,000 likes (857 public matches) and 100 public playlists.
One synthetic administrator owned all records. Every playlist referenced
the same six published videos. These fixtures exercise tied timestamps and
publication filtering with limited creator and playlist diversity.

Each GET had one warm-up and seven sequential timed samples. Medians include
loopback HTTP, route processing and JSON decoding. Each response returned
200 with the expected total, a full page and stable rows. Video results
also passed publication checks. The table reports executionStats for the
primary page query or aggregation cursor, excluding separate counts,
authentication and downstream lookups. Plans were collected after timing.

| GET under /api | Median ms | Keys examined | Documents examined | Blocking sort |
| --- | ---: | ---: | ---: | --- |
| videos | 40.65 | 4,285 | 4,285 | Yes |
| videos?page=100 | 31.53 | 4,285 | 4,285 | Yes |
| videos?category=Music | 17.75 | 857 | 857 | Yes |
| admin/videos?status=draft | 32.92 | 715 | 715 | Yes |
| users/me/likes | 107.52 | 1,000 | 1,000 | Yes |
| playlists/me | 18.59 | 100 | 100 | No |
| playlists/public | 48.31 | 100 | 100 | No |

The public catalog count equivalents used index keys alone. Both unfiltered
pages fetched all public videos for 12 results. Page 100 retained 1,200 sort
candidates before skipping 1,188. No measured sort spilled to disk. The
liked list also examined 1,002 documents in its video lookup. Publication
filtering before pagination preserves accurate totals. Playlist discovery
examined 102 documents in the creator lookup and issued additional thumbnail
and eligibility queries. Both playlist indexes supported their respective sorts.

The local step124.json artifact contains raw timing samples and 12 plans.

## Step 12.4A index comparison

On a fresh replica set with 5,000 videos and 1,000 likes, the same seven
GETs below ran before and after adding both candidates. Each cell uses one
warm-up and the median of 11 sequential HTTP requests including JSON parsing.
Full responses matched across both configurations. The last column reports
an independent run on a second replica set using the final schema.

| Query | Before ms | Both indexes ms | Page cursor documents before / both | Video index only ms |
| --- | ---: | ---: | ---: | ---: |
| Latest | 27.54 | 15.97 | 4,285 / 12 | 15.23 |
| Latest page 100 | 33.94 | 31.30 | 4,285 / 12 | 28.78 |
| Music | 15.33 | 15.26 | 857 / 60 | 14.95 |
| Oldest | 41.64 | 15.49 | 4,285 / 12 | 15.82 |
| Popular | 36.89 | 37.82 | 4,285 / 4,285 | 42.89 |
| Admin drafts | 28.24 | 23.50 | 715 / 715 | 22.79 |
| Liked videos | 90.57 | 87.51 | 1,000 / 1,000 | 89.43 |

Adopted the Video index on isPublished ascending, createdAt descending and
_id descending. It removed blocking sorts for latest, oldest, Music and
drafts. Page 100 still scanned 1,200 keys. Catalog count equivalents used
index keys alone. Popular retained its previous index and blocking sort.
The second run checked exact ID order against the fixtures for recency,
category and draft pages. No existing indexes were removed.

The additional Like index on user, descending createdAt and descending _id
removed a sort but still required all 1,000 records and the visibility join.
The small timing difference did not justify another index on writes.

After a checkpoint the added indexes occupied 80 KiB for Video and 28 KiB
for Like. Separate paired collections received identical 100-row inserts
in alternating order. After one warm-up, median times over 21 batches rose
from 6.10 to 6.59 ms for Video and 5.17 to 5.46 ms for Like. These are
raw insert costs, excluding HTTP and transaction overhead. Small local
samples do not establish production throughput. Review index build time,
storage and write load before deployment. The local step124a.json and
verified124a.json reports retain timings and 36 execution plans in total.

## Request and startup paths

The CLI loads dotenv, validates configuration, connects Mongoose, awaits initialization of all seven models, then binds HTTP. A failed bind or initialization stops startup. Importing server.js for tests does not load dotenv, connect or listen. The CommonJS Express application mounts Helmet and CORS, then playlist and auth routers with their own parsers, then the common JSON parser, video and user routers, root and health. Controllers validate inputs, apply role and ownership filters, and use Mongoose queries or transactions. Middleware also handles authentication, quotas, private headers and body validation.

At Step 8.4 the method/path count was 2 system + 5 auth + 16 video + 6 personal collection + 8 playlist = **37**. Implicit HEAD, preflight and error handlers are excluded.

## Security and response findings

| Severity | Finding and disposition |
| --- | --- |
| Medium, corrected offline | Express default error pages returned HTML and could include stack or input details in development. Encoded parameter failures now get a generic 400. Unexpected errors before headers are sent get a generic 500 and a fixed log line. Already-started responses are delegated to Express. Existing route-specific errors still take precedence. |
| Low, corrected offline | Unmatched API requests previously reached the HTML default. A terminal /api fallback returns private JSON 404. Non-API paths retain their ordinary fallback. OPTIONS remains handled by CORS. |
| Deployment prerequisite | Step 12.2 added a production origin policy. Actual hosting, proxy trust and cross-process quotas still require verification. |
| Integration safeguard | Keep numeric guest IDs separate from API ObjectIds and authenticated collections. |
| Residual timing limitation | Step 8.3 observed an in-flight 200 when deletion or unpublishing occurred after the final status read, followed by fresh 404. Playlist eligibility retries are also bounded. There is no delivery-time transaction. |
| Deferred | Current-password confirmation and version revocation protect email changes. Mailbox verification, old-address notices, server logout and refresh tokens are absent. Decide session persistence before implementing the client. |

Bearer verification checks HS256, expiration, user ID, account existence, activity and tokenVersion. The role comes from the current user. Signup chooses user, bcrypt saves use cost 12, and passwords are excluded from normal queries. Password updates condition the save on the authenticated version and activity. Normalized email changes compare the current hash and condition the update on account identity and version. Both revoke prior sessions. Admin privileges apply to video writes and do not bypass personal ownership. Public playlist detail and discovery validate optional tokens when supplied.

Auth returns selected user fields. Public video reads, playlist videos and personal collection joins use allowlists. Admin creation returns the created document, so review future schema additions before exposing them. Personal and admin errors use private cache protection. Ordinary public video responses have no explicit application cache policy. Existing JSON validation, field acceptance, parser order and 400/413/415 differences are documented per route. Unknown fields are rejected for profile, video and playlist metadata writes. Do not assume uniform validation across endpoints. Most errors use success and message, with special health fields and route-specific success envelopes. Validate inputs on the client for usability and keep server checks authoritative.

## Models, integrity and query cost

The schema inventory below excludes the default _id index. A minus sign denotes descending order. The connected startup suite confirmed all declared indexes on fresh test databases. No migration or new query-plan measurement was performed.

| Model | Declared indexes | Integrity and access |
| --- | --- | --- |
| User | Unique email | Normalized login. Auth reloads the account on every protected request. |
| Video | Sparse unique legacyId, (isPublished, -createdAt, -_id), (isPublished, category, -createdAt), (isPublished, -views) | Atomic public view increments. Likes update with relationship changes in a transaction and guard against decrement below zero. |
| Like | Unique (user, video), (user, -createdAt), video | Per-user membership. Video index supports cleanup. |
| Favorite | Unique (user, video), (user, -createdAt), video | Transactional add with reversible video guard. Owner-only stale removal permitted. |
| WatchLater | Unique (user, video), (user, -createdAt), video | Same publication guard and cleanup pattern as Favorite. |
| WatchHistory | Unique (user, video), (user, -lastWatchedAt, -_id), video | Guarded upsert with $inc and $max. Clear is a user-scoped deleteMany. |
| Playlist | (user, -updatedAt, -_id), (visibility, -updatedAt, -_id), videos.video | Optimistic versioning, capacity 100, duplicate checks and owner-scoped mutations. |

- References are maintained by application writes. Deletion removes all four interaction types and playlist references in one transaction. Unpublishing removes playlist references but preserves interactions. Playlist addition and non-like personal writes that create references lock and restore the video in-session. Concurrent video and playlist updates can trigger retries. Shared popular videos may increase contention.
- Catalog lists execute count and page queries concurrently. They can see slightly different states under mutation. Large skip offsets, literal case-insensitive regex across three fields and sort tie-breakers can be expensive. Public list routes have no explicit read quota. Revisit query limits and monitoring before load testing.
- Personal lists join eligible videos before counting and paging. This prevents misleading totals but can process an owner's whole collection. The first three recency indexes omit the _id tie-breaker. History includes it. Combined status makes two video checks around four parallel relationship reads. This is a fixed cost per status call. Avoid one request per card.
- Playlist discovery joins active creators and batches video IDs per page. Detail loads eligible videos for up to 100 valid slots before slicing in memory. Eligibility checks can repeat once. No per-row application query loop was found in normal list handlers. Legacy oversized arrays, high fan-out cleanup and very large history clears still deserve measurement.
- Offline maintenance code is separate from the HTTP service. The interaction audit aggregates orphan, duplicate and counter findings and streams history. Many findings can produce large result sets. The playlist audit reads raw rows in batches of 25 and checks owners, visibility, capacity, versions, dates and references. Seed and migration scripts are not startup operations.

**Prior runtime evidence from [ROADMAP.md](../../ROADMAP.md).** Step 8.2 measured seven indexed video queries on 110 synthetic videos. All had blocking sorts. The category query examined 37 keys and documents, the other six 109 each for 12 results. Step 7.10 recorded indexed playlist discovery without a blocking sort on its fixture. Step 8.3 observed 15 transaction reads across five concurrent like sessions and confirmed a MongoDB 9.0.4 joined-field optimization issue. Keep the $ifNull publication guard and both positive and exclusion assertions. These measurements do not predict production throughput. Recheck plans at representative sizes before proposing indexes.

## Deployment checklist

Run `npm start` from `server/` (executes `node server.js`). The package main field references index.js, so use the start script. Use Node 24 as tested locally. Installed package metadata requires at least Node 22 for Helmet and 20.19 for Mongoose and the MongoDB driver. The backend manifest does not pin a Node version.

| Server setting | Placeholder | Validation and use |
| --- | --- | --- |
| MONGO_URI | <private replica-set database URI> | Required nonblank. Use a dedicated database and credentials with the needed model/index and transaction permissions. |
| JWT_SECRET | <random signing material> | Required, at least 64 characters. Supply through a secret store. Coordinate rotation across instances. |
| JWT_EXPIRE | <positive integer followed by s, m, h or d> | Required. Use an explicit session lifetime. |
| PORT | <integer 1–65535> | Defaults to 5000. |
| NODE_ENV | production | Set explicitly for production browser policy. |
| CORS_ORIGINS | Optional HTTPS frontend origins | Omit for same-origin production. See Step 12.2 above. |

- Use a transaction-capable replica set or compatible sharded deployment. A standalone MongoDB instance is insufficient. For Atlas, provision private network access or narrowly scoped allowed addresses, TLS, DNS and a dedicated database user. Confirm connectivity and index permissions separately. No Atlas access was attempted.
- Serve over HTTPS. Confirm same-origin routing or the exact allowlist before release. Helmet is enabled. Check deployed headers, iframe policy on the frontend host, preflight and quota-header exposure.
- Express does not explicitly trust proxy addresses. Behind a proxy IP quotas may share one address. Establish the exact trusted hops and header overwrite behavior before enabling proxy trust. Per-process memory quotas reset at restart and do not coordinate replicas.
- Use GET / for liveness and GET /api/health for a database ping (200/503). Health is public and exposes uptime and a timestamp on success. Ensure probes have timeouts. Bind and startup errors are generic. Configure redacted operational logs and request correlation before deployment. No application SIGTERM/SIGINT draining and database shutdown sequence is implemented for a running service. Test controlled restarts separately.
- Both root and backend ignore local environment files except .env.example. Keep secrets outside the client and database dumps and coverage artifacts outside the repository. Review changes before staging.

## Local runtime acceptance passed — 2026-12-29

All 99 permanent tests and 44 connected repeats passed. The full listener verified private JSON fallbacks, CORS preflight and health recovery. A separate check substituted synthetic credentials and fixture IDs into the documented examples and compared status codes, response field shapes, message text where present and private cache headers across 37 operations. Examples describe independent states, so check unwatched status before posting history. Phase 6 and both clean audits passed. See the [roadmap](../../ROADMAP.md) for teardown and rollback evidence.

The backend is ready for local frontend integration. These single-node runs did not verify browser playback, production origin and proxy settings, Atlas connectivity, failover or production load.
