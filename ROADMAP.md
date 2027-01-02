# VidTube Development Roadmap

## Completed Work

- Phases 1–6 completed according to the project owner.
- Phase 6 baseline commit: a309704.
- Authentication and authorization implemented.
- Video management APIs implemented.
- Video search and discovery implemented.
- Likes, favourites, Watch Later and history implemented.
- Interaction security and consistency safeguards implemented.
- Previous runtime verification was reported successful by the project owner.

## Completed Phase 7

Phase 7 — Playlist Management

- [x] 7.1 Review and validate existing Playlist model
- [x] 7.2 Model startup initialization and indexes
- [x] 7.3 Create playlist API
- [x] 7.4 Get personal playlists API
- [x] 7.5 Get individual playlist and visibility controls
- [x] 7.6 Update playlist API
- [x] 7.7 Delete playlist API
- [x] 7.8 Add and remove playlist videos
- [x] 7.9 Public playlist retrieval
- [x] 7.10 Concurrency and database consistency safeguards
- [x] 7.11 Security and API regression testing
- [x] 7.12 Final verification and Git checkpoint

The Phase 7 checkpoint includes the previously untracked server/models/Playlist.js.

### Step 7.1 verification and follow-up

Syntax and 26 offline Mongoose checks passed. Database behavior remains untested.
For later playlist writes, derive ownership from authentication and check video
existence and publication. Atomically check ownership, available capacity and
video ID absence when adding a video. Coordinate query writes with the version
key and handle stale saves. Test concurrent additions and video deletion races.

## Phase 8 — Backend finalization and API testing

Phase 7 checkpoint `753d593` was pushed to GitHub and verified against
`refs/heads/main`. Phase 8 is complete following isolated local verification.

### Initial API coverage review

Offline inspection counted 37 distinct method and route combinations across
the four Express routers and two direct server routes. The original 15
offline playlist and safety tests passed. No connected tests ran in this review.

| Area | Routes | Existing evidence and remaining work |
| --- | ---: | --- |
| Startup and health | 2 | Step 8.1 verified both routes, including simulated ping failure and recovery. |
| Authentication | 5 | Step 8.1 verified all five routes, profile changes and password-driven session invalidation. |
| Videos | 16 | Existing tests cover selected interactions and admin lifecycle changes. Extend coverage to creation, discovery, filtering, views and negative cases. |
| Personal collections | 6 | Add isolated tests for owner separation, pagination, history removal and clearing. |
| Playlists | 8 | Keep the verified Phase 7 suites as regression checks. |

- [x] 8.1 Backend startup and authentication regression testing
- [x] 8.1A Email change security hardening
- [x] 8.2 Video management API regression testing — verified on isolated local replica sets
- [x] 8.3 User interactions and personal collections regression testing — verified on isolated local replica sets
- [x] 8.4 Backend final verification and API readiness — verified on fresh isolated local replica sets

The standalone Phase 6 script targets localhost port 5000 and writes interactions, so verify
the target before executing it or adapt it to the isolated harness.

### Step 8.1 implementation and offline verification

- High potential impact. Database and startup errors could print raw driver or
  initialization messages. Startup now reports generic failures, handles bind
  errors and disconnects on CLI startup failure. No actual credential leak was
  observed. Importing server.js no longer reads dotenv or starts the server.
- Medium. Authentication responses lacked explicit cache protection. The auth
  router sets private, no-store before JSON parsing and returns generic parser
  errors. JWT HS256, token versions, activity checks, bcrypt cost 12 and the
  existing quotas remain in place.
- Medium functional gap. Profile changes previously ignored email. Authenticated
  users can now update their normalized email, name or HTTPS avatar. Duplicate
  email returns 409. Unknown fields, including mixed role or password requests,
  now return 400. Signup continues to assign the ordinary user role.
- Offline results were 6/6 startup, 6/6 authentication and 15/15 playlist tests.
  Both connected commands refused disabled configuration before setup. Syntax
  passed for 45 backend JavaScript files. See server/tests/README.md.

### Step 8.1 authorized runtime verification

On 2026-12-28 the complete run passed 48/48 with zero failures, skips or
cancellations. Startup passed 6 offline and 2 connected groups. Authentication
passed 6 offline and 6 connected groups. Playlists passed 15 offline, 5 API
and 8 concurrency groups. Additional connected runs passed 21/21. No application
fixes were required during verification. Extended assertions check declared
indexes, email races and login identity, malformed JSON, unsupported text input
and all seven collection snapshots. Both malformed and text/plain signup
requests returned private HTTP 400 responses without writes.

All seven models initialized with their declared indexes, including unique
email. Health returned 200, then 503 on a simulated ping failure, then 200.
Password rotation incremented the session version and revoked two tokens.
Quota checks, guard cleanup and injected rollback checks passed. Phase 6 ran
with the loopback URL redirected in memory. Both audits reported zero issues
on separate clean fixtures and left snapshots unchanged. Nine local replica
sets exited cleanly. All 18 connected-test ports were released. Temporary data
was retained on E and no production target was used.

**Historical Step 8.1 email policy before 8.1A (medium).** Concurrent
claims for the same normalized email returned one 200 and one 409. The losing
account was unchanged, including its name. New email login worked and the old
email failed. A valid bearer session alone can change the login address and
remains valid afterward. Someone holding a stolen session could redirect the
login identity. Recommend current-password confirmation or recent
reauthentication, verification of the new address, notification to the previous
address and a decision on revoking other sessions. No policy change was made.
An independent rerun of the completed Step 8.1 suites passed all 48 tests
and all 21 connected repeats, including the expanded email and index checks
on both runs. Phase 6 passed in 245 ms. Playlist and interaction audits took
873 ms and 923 ms with zero findings and unchanged snapshots. All nine fresh
replica sets exited with code 0 and all 18 connected ports were released.
No application or test changes were needed for that rerun.

### Step 8.1A email change security hardening

The approved change supersedes the session continuity behavior above.
Authenticated PUT /api/auth/profile compares trimmed, lowercase addresses.
A different address requires currentPassword verified with bcrypt. Name,
avatar and unchanged address edits keep their sessions. A successful change
returns 200 with requiresLogin set to true. The conditional write changes
email and increments tokenVersion together, revoking prior JWTs on their next
use. Password saves also check the authenticated version to prevent stale writes.

Invalid input or confirmation returns 400, unauthorized or revoked sessions
401, deactivated accounts 403 and duplicate or conflicting writes 409.
A dedicated per-account quota returns 429 after five attempts in 15 minutes.
See [testing documentation](server/tests/README.md) for the complete contract.
New mailbox ownership verification and notification of the previous address
remain future enhancements. No email service is connected.

Offline verification passed 9 authentication, 6 startup and 15 playlist tests.
All 46 backend JavaScript files passed syntax checks. No connected suite ran.
### Step 8.1A isolated runtime verification — 2026-12-29

All 54 permanent tests and all 24 connected repeats passed without failures,
skips or cancellations. No implementation or assertion changes were needed.
The unique email race and same-account race each returned one 200 and one 409.
The successful change preserved the password hash, incremented tokenVersion
once, revoked both old sessions and moved login to the normalized new address.
Unchanged addresses preserved sessions. Five attempts per account were allowed
in 900 seconds, followed by 429. Ordinary edits remained available.

An additional temporary harness paused seven writes at the MongoDB driver.
Email and password changes in both orders rejected the stale write. Email
revocation blocked a paused profile write. An independent name edit survived
an email-only update, while a stale combined update conflicted. Deactivation
and another email change each blocked the earlier request. Rejected writes
preserved snapshots. No monitored plaintext passwords, JWTs or signing secret
were detected in the inspected records or captured logs.

Phase 6 concurrency and both clean audits passed. All seven collection snapshots
matched across each audit. Playlist rollback and guard checks passed twice.
Ten fresh E-drive replica sets exited cleanly and all 20 connected ports were
released. Mailbox ownership and previous-address notifications remain future
work.

### Step 8.2 video management — offline verification, 2026-12-29

Added 10 offline and seven isolated integration tests for the five public
and three administrator operations. The eight interaction operations remain
separate, with interaction records included in lifecycle verification.
Public reads and views now require scalar publication. Reads use explicit
fields. Mixed writes with unknown or protected keys return 400. Admin
responses and video JSON parser failures use private cache controls.

All 40 offline tests passed after corrections. All five connected commands
refused disabled isolation before setup. Syntax checks passed for 50 backend
JavaScript files. The permanent inventory is 71 tests. None of the 31
connected tests ran in this pass. Await separate approval for isolated HTTP,
database, quota, concurrency, cleanup, rollback and regression verification
before checking off 8.2.

### Step 8.2 isolated runtime verification — 2026-12-29

All 71 permanent tests passed, then all 31 connected tests passed again on
fresh replica sets. No skips. The final run included five intentional HTTP
500 rollback checks per connected round. Seven-collection snapshots matched.
Phase 6 interaction concurrency and both clean read-only audits passed twice.

The first video run exposed a fixture setup race. Seeding now waits for
verified startup. A synchronized deletion reproduced orphaned favorites,
Watch Later and history writes. These writes now share the playlist video
guard inside a transaction. A redundant favorite insert introduced during
the fix was removed. Tests require 201 on first creation and 200 on repeats.
All four delayed interaction requests returned 404 with zero orphans.
View request 31 returned 429 without changing counters. No guard remained.

On 110 synthetic videos, all seven list queries used indexes and blocking
sorts. Category examined 37 keys and documents. The other six examined 109
each to return 12. Reassess sort coverage and literal search at realistic
scale before changing indexes. No production performance claim is implied.

All 26 isolated database processes exited cleanly. All 52 connected ports
were released. The temporary E-drive directories were retained.

<details>
<summary>Individual Step 8.2 results by test name</summary>

| Permanent test | Final run | Connected repeat |
| --- | --- | --- |
| configuration accepts valid settings and rejects missing or invalid values | Pass | Offline |
| failed database connection never listens or returns driver details | Pass | Offline |
| model initialization failure stops startup before binding | Pass | Offline |
| an occupied loopback port rejects startup | Pass | Offline |
| real startup waits for all seven models and closes its loopback listener | Pass | Offline |
| connected commands reject missing opt-in and supplied database targets before setup | Pass | Offline |
| signup, login and password validation reject bad inputs before persistence | Pass | Offline |
| partial profile updates and unchanged addresses need no password or version bump | Pass | Offline |
| email changes verify bcrypt before one conditional update and never store confirmation | Pass | Offline |
| email quota is per account, skips ordinary edits and refuses the sixth attempt | Pass | Offline |
| a password save cannot overwrite a concurrent session revocation | Pass | Offline |
| duplicate and unexpected database errors have safe responses | Pass | Offline |
| signed session lifetime, algorithm, account state and version checks | Pass | Offline |
| admin role middleware denies unauthenticated and ordinary accounts | Pass | Offline |
| auth parser and middleware errors are private and omit request contents | Pass | Offline |
| addition propagates one session and ends it on success and write conflict | Pass | Offline |
| playlist schema, pagination and private defaults | Pass | Offline |
| route precedence, shared quotas, optional and required authentication | Pass | Offline |
| discovery discards a stale page and recomputes totals and first visible thumbnail | Pass | Offline |
| detail denies lost eligibility, retries version changes and preserves owner access | Pass | Offline |
| repeated discovery changes stop after two attempts without returning data | Pass | Offline |
| authenticated requests reject inactive and stale accounts | Pass | Offline |
| full playlists reclaim only unavailable slots in the append session | Pass | Offline |
| add retries use one session per attempt, one response and reversible guard writes | Pass | Offline |
| admin deletion and unpublish propagate cleanup failure out of the transaction | Pass | Offline |
| admin lifecycle casts targeted cleanup with a version and timestamp in-session | Pass | Offline |
| audit classifies raw legacy values with bounded read-only queries | Pass | Offline |
| only explicit isolated mode with no application secrets or database targets passes | Pass | Offline |
| ownership requires the live child PID, exact data directory and loopback binding | Pass | Offline |
| both connected entry points refuse missing configuration before setup | Pass | Offline |
| static feeds precede IDs, views are limited and admin writes require an admin | Pass | Offline |
| creation requires all metadata and initializes server-owned fields | Pass | Offline |
| mixed admin payloads cannot silently apply edits alongside protected or unknown fields | Pass | Offline |
| schema and controller validation reject invalid metadata before driver writes | Pass | Offline |
| all public reads explicitly select safe fields and require a scalar publication flag | Pass | Offline |
| search is literal, category normalized and stable sort and pagination reach the driver | Pass | Offline |
| invalid queries and IDs fail without database access | Pass | Offline |
| view update increments one published counter without touching timestamps | Pass | Offline |
| admin responses and JSON parser failures are private and structured | Pass | Offline |
| connected video suite refuses unconfigured and externally supplied targets | Pass | Offline |
| startup initializes all collections and the unique email index before serving | Pass | Pass |
| health follows database ping availability and recovers | Pass | Pass |
| registration normalizes fields, ignores privilege claims and stores a bcrypt hash | Pass | Pass |
| simultaneous registrations with the same normalized address create one account | Pass | Pass |
| login returns signed identity, rejects inactive and incorrect credentials and throttles failures | Pass | Pass |
| current profile is private, read-only and specific to the authenticated account | Pass | Pass |
| confirmed email change revokes both sessions and preserves other profile fields | Pass | Pass |
| email confirmation failures preserve all records and cannot throttle ordinary edits | Pass | Pass |
| two accounts competing for a normalized email preserve the entire losing account | Pass | Pass |
| two verified writes from the same session change identity exactly once | Pass | Pass |
| password rotation revokes both distinct sessions and preserves rejected requests | Pass | Pass |
| owner CRUD, video ordering, timestamps, version and personal pagination | Pass | Pass |
| private resources, optional authentication and role boundaries | Pass | Pass |
| validation and parser errors preserve every collection | Pass | Pass |
| public projections, owner eligibility, visible counts and stable tie ordering | Pass | Pass |
| shared read and write limits isolate guests and distinct users | Pass | Pass |
| duplicate adds, final slot and duplicate removals are atomic | Pass | Pass |
| legacy recovery preserves ordered slots and rejects malformed arrays | Pass | Pass |
| stale PATCH loses to a committed PATCH or deletion | Pass | Pass |
| bounded popular video contention preserves exact video BSON and playlist versions | Pass | Pass |
| discovery and detail revalidate before video loading | Pass | Pass |
| discovery and detail revalidate after video loading | Pass | Pass |
| admin lifecycle removes matching references and defeats an in-flight addition | Pass | Pass |
| injected post-write failures roll back all seven collections | Pass | Pass |
| catalog, literal search, filters, deterministic feeds and pagination stay public and read-only | Pass | Pass |
| public detail hides unpublished, malformed and missing rows even for administrators | Pass | Pass |
| every admin operation enforces authentication, role and private error responses | Pass | Pass |
| invalid and mixed admin writes preserve the seven collection snapshots | Pass | Pass |
| draft creation, publication and concurrent disjoint admin edits preserve server fields | Pass | Pass |
| unpublish removes playlist slots only, deletion removes all interaction types atomically | Pass | Pass |
| published views increment atomically and enforce the actual 30 per minute quota | Pass | Pass |

</details>

### Step 8.3 offline implementation — 2026-12-29

Added 11 offline, seven integration and five concurrency tests covering the
eight video interaction routes and six personal collection routes. Retained
the standalone Phase 6 script and the 71 existing permanent tests. The new
inventory is 94 permanent tests, including 51 offline and 43 connected.

All 51 offline tests passed after correcting two session mocks. Both new
connected commands refused disabled isolation before setup. No connected
tests ran in this step. Collection queries now project explicit public video
fields and require scalar publication, consistent with status and likes.
Interaction errors receive private cache headers. Unsupported mutation
fields and malformed personal collection JSON return structured errors.

Await separate approval to verify the real indexes, owner isolation, session
revocation, quotas, counters, history, concurrent mutations, lifecycle cleanup
and rollback on fresh isolated replica sets. Preserve separate clean fixtures
for the read-only audits.

#### Step 8.3 follow-up review

An offline regression reproduced a 200 when publication changed during the
status lookup. The controller now checks publication again after reading the
four relationships. A connected test schedules both deletion and unpublishing
after the initial read. Integration assertions also cover response counters,
membership flags, repeated removal and cleanup of unavailable references.

All 52 offline tests passed (6 startup, 9 auth, 15 playlist, 10 video and
12 interaction). Both new npm commands refused disabled isolation before setup.
The 96 permanent tests include 44 connected tests awaiting a full rerun,
including seven interaction integration and six interaction concurrency tests.
Step 8.3 remains unchecked pending separate runtime approval and verification.

### Step 8.3 isolated runtime verification — 2026-12-29

The first run passed 94/96. Two interaction integration tests found empty
pages where three published videos and one visible history entry were expected.
This was a shared collection query defect with high functional impact.
MongoDB 9.0.4 explain output showed the optimizer moved the comparison into
`$lookup` while keeping the outer `$video.isPublished` path inside `$expr`.
The foreign document has `isPublished` at its root. Using `$ifNull` with
false kept the comparison after the join and still excluded arrays, nulls,
missing flags and drafts. The one-row reproduction returned one eligible row
after the correction. The focused rerun passed 7/7.

The final run passed 96/96 and the fresh connected repeat passed 44/44.
No skips or cancellations. Each round included ten expected HTTP 500 rollback
cases across playlists, videos and interactions with matching snapshots.
All four unique user-video indexes were present. Five concurrent users
produced five likes and a counter of five with 15 transaction reads across
five sessions. Phase 6 passed using an in-memory loopback URL substitution.
Both clean audits reported zero findings and preserved all seven snapshots.

Deletion and unpublishing after the initial read or just before the last
publication check returned private 404 responses without personal data.
Fresh rejected reads skipped all four relationship queries. A separate probe
committed each change after the final database read and observed an in-flight
200 followed by a fresh 404. Response delivery retains this timing window.
Tests also covered republishing, concurrent metadata edits and independent
view and history counts. A second loopback IP could record a view after
the first IP reached 429. Production limits remained enabled.

All temporary services stopped. All 60 distinct recorded ports could be
rebound. Of 30 retained directories, 29 logged exit 0. Output truncation
interrupted one optional explain probe before shutdown was logged. Its
process was absent and ports released. A fresh complete probe passed.
These single-node tests do not measure failover or production throughput.

<details>
<summary>Individual Step 8.3 results for all 96 permanent tests</summary>

| Test | Initial | Final | Connected repeat |
| --- | --- | --- | --- |
| registration normalizes fields, ignores privilege claims and stores a bcrypt hash | Pass | Pass | Pass |
| simultaneous registrations with the same normalized address create one account | Pass | Pass | Pass |
| login returns signed identity, rejects inactive and incorrect credentials and throttles failures | Pass | Pass | Pass |
| current profile is private, read-only and specific to the authenticated account | Pass | Pass | Pass |
| confirmed email change revokes both sessions and preserves other profile fields | Pass | Pass | Pass |
| email confirmation failures preserve all records and cannot throttle ordinary edits | Pass | Pass | Pass |
| two accounts competing for a normalized email preserve the entire losing account | Pass | Pass | Pass |
| two verified writes from the same session change identity exactly once | Pass | Pass | Pass |
| password rotation revokes both distinct sessions and preserves rejected requests | Pass | Pass | Pass |
| signup, login and password validation reject bad inputs before persistence | Pass | Pass | Offline |
| partial profile updates and unchanged addresses need no password or version bump | Pass | Pass | Offline |
| email changes verify bcrypt before one conditional update and never store confirmation | Pass | Pass | Offline |
| email quota is per account, skips ordinary edits and refuses the sixth attempt | Pass | Pass | Offline |
| a password save cannot overwrite a concurrent session revocation | Pass | Pass | Offline |
| duplicate and unexpected database errors have safe responses | Pass | Pass | Offline |
| signed session lifetime, algorithm, account state and version checks | Pass | Pass | Offline |
| admin role middleware denies unauthenticated and ordinary accounts | Pass | Pass | Offline |
| auth parser and middleware errors are private and omit request contents | Pass | Pass | Offline |
| duplicate adds and removals preserve unique relationships and independent counters | Pass | Pass | Pass |
| overlapping add and removal preserve serial outcomes and unrelated users | Pass | Pass | Pass |
| clear overlapping history recording yields one fresh watch and preserves other accounts | Pass | Pass | Pass |
| unpublish defeats delayed writes and retains existing relationships until deletion | Pass | Pass | Pass |
| status rejects deletion and unpublishing after the first publication read | Pass | Pass | Pass |
| post-write faults and an inconsistent zero counter roll back all seven collections | Pass | Pass | Pass |
| all 14 operations reject missing, invalid, expired, stale, inactive and missing accounts | Pass | Pass | Pass |
| real password and email changes invalidate interaction reads and writes | Pass | Pass | Pass |
| unique indexes, status transitions, duplicate writes and owner-only removals | Pass | Pass | Pass |
| collections filter before counting, paginate tied dates and expose only public video fields | Fail | Pass | Pass |
| clear history removes only the caller's records including unavailable videos | Fail | Pass | Pass |
| invalid IDs, duplicate parameters and unsupported payloads cannot modify records | Pass | Pass | Pass |
| read and mutation quotas are shared across routes and isolated by account | Pass | Pass | Pass |
| 14 routes authenticate before the correct shared quota and reject mutation fields | Pass | Pass | Offline |
| real HTTP authentication and JSON parser errors are private and structured | Pass | Pass | Offline |
| bodyless mutations accept an empty object and reject supplied fields | Pass | Pass | Offline |
| all interaction models declare unique pairs, owner ordering and video cleanup indexes | Pass | Pass | Offline |
| invalid video IDs and pagination fail before any query | Pass | Pass | Offline |
| collection pipelines scope owners, sort ties and filter scalar publication before paging | Pass | Pass | Offline |
| status returns only the signed-in user's flags and watch metadata | Pass | Pass | Offline |
| status withholds personal data if publication changes during relationship reads | Pass | Pass | Offline |
| individual removal and clear history never use a supplied account ID | Pass | Pass | Offline |
| like and unlike share the counter session and enforce the decrement floor | Pass | Pass | Offline |
| history increments only personal watches with monotonic time and reversible guard | Pass | Pass | Offline |
| both connected commands reject missing opt-in and supplied database targets before setup | Pass | Pass | Offline |
| duplicate adds, final slot and duplicate removals are atomic | Pass | Pass | Pass |
| legacy recovery preserves ordered slots and rejects malformed arrays | Pass | Pass | Pass |
| stale PATCH loses to a committed PATCH or deletion | Pass | Pass | Pass |
| bounded popular video contention preserves exact video BSON and playlist versions | Pass | Pass | Pass |
| discovery and detail revalidate before video loading | Pass | Pass | Pass |
| discovery and detail revalidate after video loading | Pass | Pass | Pass |
| admin lifecycle removes matching references and defeats an in-flight addition | Pass | Pass | Pass |
| injected post-write failures roll back all seven collections | Pass | Pass | Pass |
| owner CRUD, video ordering, timestamps, version and personal pagination | Pass | Pass | Pass |
| private resources, optional authentication and role boundaries | Pass | Pass | Pass |
| validation and parser errors preserve every collection | Pass | Pass | Pass |
| public projections, owner eligibility, visible counts and stable tie ordering | Pass | Pass | Pass |
| shared read and write limits isolate guests and distinct users | Pass | Pass | Pass |
| addition propagates one session and ends it on success and write conflict | Pass | Pass | Offline |
| playlist schema, pagination and private defaults | Pass | Pass | Offline |
| route precedence, shared quotas, optional and required authentication | Pass | Pass | Offline |
| discovery discards a stale page and recomputes totals and first visible thumbnail | Pass | Pass | Offline |
| detail denies lost eligibility, retries version changes and preserves owner access | Pass | Pass | Offline |
| repeated discovery changes stop after two attempts without returning data | Pass | Pass | Offline |
| authenticated requests reject inactive and stale accounts | Pass | Pass | Offline |
| full playlists reclaim only unavailable slots in the append session | Pass | Pass | Offline |
| add retries use one session per attempt, one response and reversible guard writes | Pass | Pass | Offline |
| admin deletion and unpublish propagate cleanup failure out of the transaction | Pass | Pass | Offline |
| admin lifecycle casts targeted cleanup with a version and timestamp in-session | Pass | Pass | Offline |
| audit classifies raw legacy values with bounded read-only queries | Pass | Pass | Offline |
| only explicit isolated mode with no application secrets or database targets passes | Pass | Pass | Offline |
| ownership requires the live child PID, exact data directory and loopback binding | Pass | Pass | Offline |
| both connected entry points refuse missing configuration before setup | Pass | Pass | Offline |
| startup initializes all collections and the unique email index before serving | Pass | Pass | Pass |
| health follows database ping availability and recovers | Pass | Pass | Pass |
| configuration accepts valid settings and rejects missing or invalid values | Pass | Pass | Offline |
| failed database connection never listens or returns driver details | Pass | Pass | Offline |
| model initialization failure stops startup before binding | Pass | Pass | Offline |
| an occupied loopback port rejects startup | Pass | Pass | Offline |
| real startup waits for all seven models and closes its loopback listener | Pass | Pass | Offline |
| connected commands reject missing opt-in and supplied database targets before setup | Pass | Pass | Offline |
| catalog, literal search, filters, deterministic feeds and pagination stay public and read-only | Pass | Pass | Pass |
| public detail hides unpublished, malformed and missing rows even for administrators | Pass | Pass | Pass |
| every admin operation enforces authentication, role and private error responses | Pass | Pass | Pass |
| invalid and mixed admin writes preserve the seven collection snapshots | Pass | Pass | Pass |
| draft creation, publication and concurrent disjoint admin edits preserve server fields | Pass | Pass | Pass |
| unpublish removes playlist slots only, deletion removes all interaction types atomically | Pass | Pass | Pass |
| published views increment atomically and enforce the actual 30 per minute quota | Pass | Pass | Pass |
| static feeds precede IDs, views are limited and admin writes require an admin | Pass | Pass | Offline |
| creation requires all metadata and initializes server-owned fields | Pass | Pass | Offline |
| mixed admin payloads cannot silently apply edits alongside protected or unknown fields | Pass | Pass | Offline |
| schema and controller validation reject invalid metadata before driver writes | Pass | Pass | Offline |
| all public reads explicitly select safe fields and require a scalar publication flag | Pass | Pass | Offline |
| search is literal, category normalized and stable sort and pagination reach the driver | Pass | Pass | Offline |
| invalid queries and IDs fail without database access | Pass | Pass | Offline |
| view update increments one published counter without touching timestamps | Pass | Pass | Offline |
| admin responses and JSON parser failures are private and structured | Pass | Pass | Offline |
| connected video suite refuses unconfigured and externally supplied targets | Pass | Pass | Offline |

</details>

### Step 8.4 offline verification

Started from clean checkpoint `65e6de4`. Registered operations match the
[API reference](server/docs/API.md) with 2 system, 5 auth, 16 video,
6 personal collection and 8 playlist operations. The seven-model
[readiness review](server/docs/READINESS.md) separates historical query
plans from static findings. No database operations or index changes ran.

Three new tests reproduced Express HTML fallbacks. Unknown API requests
now return private JSON 404, invalid parameter encoding 400 and unexpected
errors before response headers 500 without internal details. All 55 offline
tests passed. Seven connected commands refused disabled isolation before
setup. Inventory is 99 permanent tests including 44 connected.

The [frontend plan](docs/FRONTEND_INTEGRATION.md) proposes transport and
adapters, session management, public catalog and player, personal actions,
playlists and browser acceptance in that order. Resolve hook order, storage
updaters, numeric IDs and account isolation during integration. Deployment
still needs origin and proxy configuration, quota and shutdown planning.

### Step 8.4 isolated runtime verification — 2026-12-29

Phase 8 passed all 99 permanent tests and all 44 connected repeats on
fresh replica sets. No failures, skips or cancellations in either round.

| Area | Offline | Integration | Concurrency | Connected repeat |
| --- | ---: | ---: | ---: | ---: |
| Startup and health | 9 | 2 | 0 | 2 |
| Authentication | 9 | 9 | 0 | 9 |
| Playlists | 15 | 5 | 8 | 13 |
| Videos | 10 | 7 | 0 | 7 |
| Interactions | 12 | 7 | 6 | 13 |
| Total | 55 | 30 | 14 | 44 |

All seven models had their declared indexes. Each round passed ten
intentional rollback checks with unchanged snapshots. The complete listener
returned private JSON for an unknown route and unsupported method (404),
invalid parameter encoding (400) and an injected error (500). Preflight
returned 204 with the expected origin and nosniff header. Health returned
200 afterwards. These probes left all seven collections unchanged.

Phase 6 passed with the loopback URL redirected in memory. Five concurrent
likes produced five records and a counter of five across five sessions and
15 transaction reads. Both audits reported zero findings on separate clean
fixtures and preserved all seven collection snapshots.

An additional example check initially compared an unwatched status example
against an already watched video. Running that check before recording history
on a fresh fixture verified all 37 operations. No application or permanent
test change was needed during the runtime pass.

All 19 MongoDB processes logged exit 0. All 39 recorded ports could be
rebound. The 19 new temporary directories were retained on E (4,019,092,588
logical bytes), with a local inventory named `vt84-retained-directories.csv`.
This verifies local backend readiness. Production rollout and browser
integration remain separate work.

## Phase 9 — Frontend API and authentication integration (complete)

Preserve VidTube navigation, styling, responsive layouts and local guest data.
See the [integration review](docs/FRONTEND_INTEGRATION.md) for the feature map,
session options and baseline defects. Each subsequent step needs owner approval.

- [x] 9.1 Review architecture and record the baseline at `5273e53` on 2026-12-29.
  Build passed. Lint failed with two errors and 11 warnings. Local browser checks
  reproduced a player crash and invalid storage writes. See 9.1A for repairs.
- [x] 9.1A Stabilize the player and browser collections. A keyed player keeps
  hook order consistent. Committed arrays now persist after functional updates.
  Four storage tests passed. Isolated Chrome verified navigation, history,
  favourites and responsive layouts. Build passed and lint reported zero errors
  and two warnings. Live media playback remains unverified.
- [x] 9.2 Configure the public API base and endpoint builders. On 2026-12-30,
  15 configuration and four storage tests passed. Vite resolved the development
  base and rejected missing production settings on use. Build passed and lint
  retained two warnings. CORS review was offline. Live preflight and connectivity
  still require approval. See [setup instructions](docs/FRONTEND_INTEGRATION.md#step-92-api-configuration).
- [x] 9.3 Implement the [Fetch client](docs/FRONTEND_INTEGRATION.md#step-93-fetch-client)
  with guarded credentials, session notifications, errors and cancellation.
  On 2026-12-30 all 39 mocked client tests, 15 configuration tests and four
  storage tests passed. Build passed with no production API address. Lint
  retained two warnings. Live connectivity and browser CORS remain unverified.
- [x] 9.4 Mount AuthProvider with memory-only sessions, guarded current-user
  refresh and local logout. On 2026-12-30 all 82 frontend tests passed,
  including 24 session tests. Isolated Chrome exercised the mounted provider
  with synthetic sessions and mocked Fetch. Build passed without an API URL.
  Lint retained two warnings. Live authentication remains unverified.
- [x] 9.5 Signup UI and API integration. Implementation and mocked verification
  passed on 2026-12-30. All 100 frontend tests passed, including 18 signup
  tests. Browser checks covered five widths, failures, duplicate submission,
  guest preservation and production without configuration. Lint retained two
  warnings and build passed. Success offers continued browsing until login exists.
  Isolated Chrome → Express → MongoDB registration passed on 2026-12-30,
  including preflight, persisted account checks, duplicate handling and real
  throttling. All 55 backend offline and nine separate authentication integration
  tests passed. Both replica sets exited cleanly.
  See [signup details](docs/FRONTEND_INTEGRATION.md#step-95-signup).
- [x] 9.6 Login UI and in-memory account establishment. On 2026-12-30 isolated
  Chrome verified live signup, login, authenticated current-user reads,
  revocation, guest reload and rate limits with Express and MongoDB. All 111
  frontend, 55 backend offline and nine authentication integration tests passed.
  See [live login results](docs/FRONTEND_INTEGRATION.md#isolated-live-login).
- [x] 9.7 Memory-only sessions and local logout verified on 2026-12-30.
  Desktop and touch logout, account switching, delayed responses, expiry,
  revocation and deactivation passed in isolated Chrome with Express and MongoDB.
  All 119 frontend, 55 backend offline and nine authentication integration
  tests passed. See [session lifecycle results](docs/FRONTEND_INTEGRATION.md#isolated-live-session-lifecycle).
- [x] 9.8 Gate personal routes after session resolution and verify guest browsing.
  Implemented the read-only profile, guest-only forms and safe login return.
  Mocked and isolated live Chrome checks passed with 132 frontend and 55
  offline backend tests. See the [route matrix and results](docs/FRONTEND_INTEGRATION.md#step-98-protected-routes-and-guest-browsing).
- [x] 9.9 Connect current profile display and updates.
  Profile refresh, name and avatar editing passed mocked and isolated live
  checks. All 141 frontend and 55 offline backend tests passed.
- [x] 9.10 Connect password and email changes with mandatory reauthentication.
  Mocked and isolated live checks passed for fresh login, revoked sessions,
  competing password changes and both quotas. All 165 frontend and 55
  backend offline tests passed.
- [x] 9.11 Test responsive authentication flows, account switches and failures.
  Isolated Chrome and loopback replica-set checks passed. Fixed mobile
  sidebar focus and navbar accessibility. All 169 frontend, 55 backend
  offline, two startup and nine auth integration tests passed.
  See [Step 9.11 results](docs/FRONTEND_INTEGRATION.md#step-911-responsive-authentication-regression).
- [x] 9.12 Final verification and approved Git checkpoint. All 169 frontend
  and 99 backend tests passed. Phase 6 concurrency and both consistency
  audits passed. See [final results and limitations](docs/FRONTEND_INTEGRATION.md#step-912-final-verification).

## Phase 10 — Frontend feature integration (complete)

- [x] 10.1 Architecture and API readiness review at `0a7d096`. Clean main
  baseline. All 169 frontend and 55 backend offline tests passed. Build and
  whitespace checks passed. Lint retained the two known warnings in
  server/server.js and src/context/VideoContext.jsx. No connected tests ran.
  Only project instructions and this roadmap changed.

Integration proceeded from catalog and playback to interactions, history
and playlists. The initial assessment below describes the Phase 9 baseline.
Use the [API contract](server/docs/API.md), [readiness findings](server/docs/READINESS.md)
and [feature map](docs/FRONTEND_INTEGRATION.md#feature-map) alongside this plan.

### Initial architecture assessment

Eight pages import the ten records in src/data/videos.js. Home derives a
hero, trending strip, recommendations and category grid locally. It assumes
a featured record and uses a 700 ms timer. Explore mirrors initial URL
parameters in component state, searches titles and sorts abbreviated view
strings or numeric IDs. Trending renders its own cards. Video looks up a
numeric route, mounts a keyed iframe player, records local history on mount
and shares the full URL. PlaylistDetails resolves local IDs in stored order.

VideoContext manages device collections through useLocalStorage. Numeric
coercion in its actions and numeric filtering in storage would corrupt or
discard ObjectIds. Sidebar counts currently use array lengths. Account
collections need server totals. Authentication is already integrated and
must remain memory-only. No replacement client or separate login state is needed.

| Surface | Contract relative to /api | Integration rule |
| --- | --- | --- |
| Home, Explore, category, related | Public GET /videos with search, category, sort, page and limit | Read videos and pagination. Omit All. Exclude the current video from related results. No personalized recommendations endpoint exists. |
| Hero and Trending | Public GET /videos/featured?limit=1 and /videos/trending | Latest featured and popular trending. Hide an empty hero and isolate failures by section. |
| Player and views | Public GET /videos/V and bodyless POST /videos/V/view | Detail returns video. A successful view returns a partial video with _id, title and views. Update only the counter. |
| Account player state | GET /videos/V/interactions | Read isLiked, isFavorite, isWatchLater, hasWatched, watchCount and lastWatchedAt under interactions. |
| Toggles | Bodyless POST or DELETE /videos/V/like, /favorite or /watch-later under the same video | Use liked and likes, isFavorite or isWatchLater. Do not infer membership from a single page. |
| Personal lists | GET /users/me/likes, /users/me/favorites, /users/me/watch-later, /users/me/history | Unwrap videos[].video and preserve likedAt, favoritedAt, savedAt or lastWatchedAt with watchCount. Preserve recency order and the /favourites UI spelling. |
| History | POST /videos/V/history, DELETE /users/me/history/V or /users/me/history | Read history.video as an ID, watchCount and lastWatchedAt. Removal returns removed. Clear returns deletedCount across all pages. |
| Playlist lists | Required GET /playlists/me and optional GET /playlists/public | Read playlists and totalPlaylists. Owner videoCount counts stored slots. Public counts visible entries and thumbnail may be null. Neither summary supplies membership IDs. |
| Playlist detail | Optional GET /playlists/P | Ordered playlist.videos, isOwner and totalVideos. Inaccessible private records return 404. |
| Playlist writes | Account POST /playlists, owner PATCH or DELETE /playlists/P, owner POST or DELETE /playlists/P/videos/V | Create and edit return playlist. Delete and membership writes return messages. Refresh affected lists and detail. |

V and P represent validated 24-hex IDs. Optional reads use the current
session when present. Invalid credentials must never trigger a silent guest
retry. All personal operations require authentication. Admin video writes
remain in Phase 11. There is no notification API or dedicated liked page.

### Proposed implementation and acceptance checkpoints

- [x] **10.2 Catalog contract and identity adapters** (offline).
  src/api/videoService.js accepts the existing request function for public
  list, featured, trending, detail and view operations. Pass normalized API
  sort names and a plain query object. The view response yields only id and
  views. Nothing dispatches a view automatically. src/utils/video.js keeps
  static numeric IDs and display labels separate from normalized API string
  IDs, optional legacyId, numeric counters and UTC dates. It validates
  publication, HTTPS thumbnails and supported YouTube embeds.
  All ten static records and five documented response examples passed.
  All 199 frontend tests (30 new) and 55 backend offline tests passed.
  Syntax, build and whitespace checks passed. Lint retained two known
  warnings. No UI, guest storage or live backend integration in this step.
- [x] **10.3 Guest compatibility and request lifecycle** (offline).
  The five streamly-* keys retain numeric IDs and local playlist metadata.
  Separate vidtube-guest-v1: keys record API IDs and positions, grouped by
  local playlist ID for membership. IDs are classified before conversion.
  Keep the six most recent per source to avoid evicting legacy history
  when API activity begins. Present six overall. Static pages skip unresolved
  IDs without deleting them. Storage writes remain best effort.
  useApiQuery accepts stable read services, flat filters or a string ID,
  and public, optional or required access. Null disables the query. Explicit
  retry is read-only. Session changes cancel private and optional work,
  including same-account replacement. Late responses cannot publish.
  All 217 frontend tests (18 new) and 55 backend offline tests passed.
  Syntax, build and whitespace passed. Lint retained two known warnings.
  Isolated Chrome with synthetic sessions verified mixed references, reload,
  legacy playback routes, playlist order, stale reads and switching without
  network API calls. Live catalog rendering remains pending.
- [x] **10.4 Public catalog and navigation** (static, mocked and isolated live verification).
  Home loads featured, trending and latest independently. Recommendations
  prefer non-trending items from the first page. Explore, Category and
  Trending use URL pagination. Explore debounces search for 300 ms and
  resets page on filter changes. Newest maps to latest and mostViewed to
  popular. Oldest is supported. Existing title options sort only complete
  result sets. Partial pages prompt a narrower search or another sort.
  Confirm the preferred long-term title controls with the owner.
  Missing configuration selects static browsing. A configured API error
  or empty feed never substitutes local records. The player still handles
  static IDs only until 10.5. No view or history writes were connected.
  Chrome verified both modes, five widths, search history, paging, missing
  hero, section retry, empty and stale results. All 227 frontend tests
  (10 new) and 55 backend offline tests passed. Build and whitespace passed.
  Lint retained two known warnings. A fresh local MongoDB replica set
  and Express served an empty catalog, then 26 published videos and one
  hidden fixture. Public lists excluded the hidden video and its detail
  returned 404. Chrome checked featured and trending results, category
  paging, Back/Forward, search, popular sorting and out-of-range recovery.
  Home, Explore, Category and Trending had no horizontal overflow at
  320, 375, 768, 1024 and 1440 px. All 34 API requests were credential-free
  GETs. Collection contents stayed unchanged after seeding. Temporary
  services stopped and ports were released. Playback remains unverified.
- [x] **10.5 Playback and public views** (after 10.4).
  Public detail, related cards, numeric playback, guest
  controls and clean share links passed mocked Chrome checks. Long
  descriptions now wrap. Checked five widths, stale reads, 400/404,
  429 and retry. The real limiter rejected request 31 on a local stub.
  235 frontend and 55 backend offline tests passed. The approved trigger
  is the first YouTube PLAYING event per API video navigation. Chrome
  with simulated SDK callbacks and API responses verified one POST across
  pause, resume and player retry, plus confirmed count display. A blocked
  SDK leaves the iframe available without inferring a view.
  Chrome with simulated YouTube events, real Express and a fresh local
  replica set confirmed three successful view writes across three watches.
  Only two counters changed (0 to 2 and 200 to 201). Player retry, stale
  callbacks and static playback added no views. Invalid IDs returned 400,
  unpublished content returned 404 and POST 31 returned 429. All ports
  were released. External YouTube playback remains unverified.
  Keep loading and missing states outside the keyed player. Preserve image
  fallback, related links and guest controls. Strip private playlist context
  from shared links. Never retry an uncertain public view.
  Frame load alone cannot prove playback. Test one view dispatch per intended
  watch under StrictMode, remounts, rapid navigation and timeouts. Verify
  400, 404 and the 30/minute per-IP view quota. Check isolated catalog and
  playback behavior before connecting account writes.
- [x] **10.6 Account interactions** (after 10.5).
  Implemented for signed-in viewers on API video pages. Numeric videos
  retain local controls. Confirmed Like, Favourite and Watch Later requests
  use the authenticated client. A status read reconciles uncertain writes.
  Mocked Chrome checks passed for guest restoration, two accounts, delayed
  logout, concurrent buttons, duplicate clicks, lost responses, 401, 404,
  409, 429 and recovery. All 242 frontend and 55 offline backend tests
  passed. Build passed and lint retained two known warnings.
  Isolated Chrome, Express and MongoDB verification passed with two
  synthetic accounts. Five database snapshots confirmed unique membership
  and correct like totals through concurrent adds, duplicates and removals.
  A delayed Watch Later response crossed logout without affecting the next
  account. Guest storage was restored unchanged. All three additions on
  an unpublished video returned 404. History and playlists stayed empty.
  Load current video status only for signed-in viewers. Route guest actions
  to the local store. Lock each pending action by session, video and operation.
  Prefer confirmed writes. If toggles are optimistic, keep a prior snapshot
  and roll back a definitive rejection only for the same active operation.
  Test double clicks, two accounts, stale responses, publication changes,
  conflicts and logout while pending. Reconcile ambiguous results by reading.
- [x] **10.7 Personal collections and history** (after 10.6).
  Implemented account and guest library pages, including /likes and
  /history, scoped sidebar totals and six recent items on Home. Account
  history and public views use separate requests on first PLAYING.
  Account history writes run in order within a session. Clear prompts
  specify account or browser scope. Mocked Chrome checks passed for
  repeat watches, pagination, last-row removal, guest restoration,
  account switching, scoped clears, empty lists and 429 recovery.
  251 frontend and 55 offline backend tests passed. Isolated Chrome,
  Express and MongoDB verification passed with two synthetic accounts.
  Simulated PLAYING events produced four public views and three personal
  watches. Six database snapshots confirmed correct counters, unique
  membership and scoped clearing. Removing the final page-two item in
  each list returned to page one. Home showed six recent videos. Clearing
  one account included an unpublished entry and preserved the other
  account and guest data. All temporary ports were released.
  Connect Favourites, Watch Later, liked state, sidebar totals and Home's
  recent six. Separate public views from account watch counts. Link history
  to the agreed playback event. Confirm destructive clears with their scope.
  Test last-row removal, paging, repeat watches, empty results and guest
  restoration. Verify interaction consistency in isolation when approved.
- [x] **10.8 Playlist management** (after 10.7).
  Implemented authenticated pagination, creation, optional-auth detail,
  owner-only metadata edits and confirmed deletion. New account playlists
  default to private. Guest playlists remain local. Chrome with mocked
  responses verified draft retention, duplicate submission prevention,
  stale edits, private 404s, public read-only access, account switching,
  guest restoration and layout at five widths. All 260 frontend and 55
  offline backend tests passed. Build passed with two existing lint warnings.
  Preflight reads detect changed metadata before edits and deletes. The
  API does not accept a client version, so a competing change between
  that read and the server's write check is still possible.
  Isolated Chrome, Express and MongoDB verification passed with two
  synthetic accounts. Double submission created one private playlist.
  Pagination, guest restoration, public read-only access, private 404s,
  owner-only writes and deletion confirmation passed. Concurrent PATCH
  requests produced one success and one 409. The stale draft was retained.
  All 11 seeded playlists and 27 video records remained unchanged.
  Temporary services stopped and their ports were released.
  Connect account list, creation, detail, metadata and deletion with owner
  controls. Default to private. Validate trimmed names of 2–100 characters,
  descriptions up to 500 and supported visibility. Retain creation input on
  failure. Test ownership, optional auth, 404 privacy and simultaneous edits.
- [x] **10.9 Playlist membership and playback** (after 10.8).
  Implemented on-demand playlist selection, owner-only membership changes,
  public discovery, Play All and ordered previous/next navigation. Guest
  playlists retain numeric and API references locally. Membership conflicts
  refresh the selected detail without retrying a write. Offline checks passed
  with 270 frontend and 55 backend tests, build and whitespace checks.
  Lint retained two known warnings. Isolated Chrome, Express and MongoDB
  checks verified private access, non-owner denial, empty and missing
  entries, duplicate and absent memberships, full capacity and reclamation
  of one unpublished slot. The final audit of five playlists found no
  violations or warnings. All 103 synthetic videos were unchanged. Player
  navigation used a simulated YouTube SDK. External playback remains untested.
- [x] **10.10 Final integration verification** (after 10.9).
  All 270 frontend and 99 backend tests passed, along with Phase 6
  concurrency and both consistency audits. Chrome covered guest and
  authenticated journeys, session isolation, read recovery, ambiguous
  mutations, keyboard focus and five widths. Added accessible names to
  both guest playlist fields and repeated the checks. Production builds,
  JavaScript syntax and whitespace passed. Lint retains two warnings.
  All eight replica sets stopped and all 18 ports were released.
  See [verification and deployment limits](docs/FRONTEND_INTEGRATION.md#phase-10-final-verification).

### Shared implementation checks

Use src/config/api.js and auth.request from useAuth for public, optional and
required operations. Keep public data separate from session-specific state.
Key reads by endpoint, normalized query and relevant session generation.
Abort superseded work and reject stale completions even on same-user login.
Reset private state synchronously on logout, replacement or invalidation.
Never persist account collections or bearer data in guest storage.

Use VideoCardSkeleton for initial loading, EmptyState for successful empty
results and explicit retry for failed reads. Keep page errors separate from
iframe errors. Distinguish a missing API configuration from a network failure.
Keep static guest browsing available when unconfigured. Never replay a
mutation on timeout or cancellation. Respect 429 and Retry-After when
readable. Interaction and playlist quotas share 120 reads and 60 writes per
minute. Avoid per-card status fan-out.

Validate count as page length. Read currentPage, limit, totalVideos or
totalPlaylists, totalPages, hasNextPage and hasPrevPage from pagination.
Pages run from 1 to 10000. Normal limits are 1–50 with default 12, owner
playlist lists default to 10 and playlist detail defaults to 20 with maximum
100. Handle empty datasets and out-of-range pages independently.

Extend the existing Node tests with mocked Fetch per step. Preserve the
169-test frontend baseline covering configuration, transport, sessions,
routes, registration, login, profile, credentials and guest storage.
Run frontend tests, lint, build and whitespace checks after each change.
For UI steps check mounted routes, keyboard focus, touch targets, navigation
and layout at 320, 375, 768, 1024 and 1440 px. Use synthetic fixtures and
fresh local replica sets only after explicit approval for connected work.
Document external playback separately from iframe rendering.

## Phase 11 — Admin dashboard (complete)

- [x] **11.1 Access and published video overview.** Started from clean main
  at 84d4e28. The account menu links administrators to /admin. The page
  checks the current role through GET /api/auth/me before mounting catalog
  reads. Guests sign in first. Other accounts see an access message.
  Published, featured and trending totals come from server pagination.
  Search covers all published videos. The feed counts may overlap.
  Chrome with mocked responses verified access, role changes, logout,
  pagination, search, empty results, retry and five viewport widths.
  All 276 frontend and 55 backend offline tests passed. Lint retained
  two existing warnings. Build and whitespace checks passed.

### Proposed next steps

- [x] **11.2 Admin video reads.** Implemented GET /api/admin/videos and
  GET /api/admin/videos/:id with current-role checks, private no-store
  responses, bounded pagination and explicit field projections. All 276
  frontend, 56 offline backend and 8 isolated video tests passed. Direct
  requests confirmed draft access for administrators and denial for guests,
  ordinary accounts and demoted administrators using the same token.
  Public reads remained published-only. Both test ports were released.
- [x] **11.3 Draft management.** Integrated private catalog and detail reads,
  draft-only creation and partial metadata edits. All 283 frontend tests
  passed. Mocked Chrome covered draft creation, editing, rejected and
  uncertain saves, duplicate prevention and editor widths from 320 to 1440 px.
  Live lifecycle verification remains scheduled for Step 11.5.
- [x] **11.4 Publication and deletion.** Added confirmation dialogs with
  playlist and interaction consequences, private snapshot checks and
  refreshed reads after each outcome. All 288 frontend tests passed.
  Mocked Chrome covered publish, unpublish, delete, Escape, duplicate
  clicks, an uncertain 500 response and dialog layout at five widths.
  Live database verification remains part of Step 11.5.
- [x] **11.5 Final verification.** Passed 288 frontend and 101 backend
  tests (56 offline, 45 connected). Verified role enforcement, responsive
  layouts and keyboard focus. Fixed focus restoration after Escape.
  Live Chrome verified creation, editing, publication, unpublication,
  republication and deletion. Both consistency audits passed before
  unpublishing and after deletion. All eight local replica sets shut
  down cleanly. See docs/FRONTEND_INTEGRATION.md for verification limits.

## Phase 12 — Security, performance and final testing (complete)

- [x] **12.1 Readiness baseline.** Started from clean main at e4a1244,
  matching live origin/main. Node 24.18.0 passed 288 frontend and 56
  backend offline tests. Build passed. Lint retained the unused catch
  parameter and Fast Refresh warnings. See server/docs/READINESS.md for
  loopback checks, bundle measurements and release decisions.
- [x] **12.2 Browser and API configuration.** Production defaults to
  same-origin access with optional exact HTTPS origins in CORS_ORIGINS.
  Preserved localhost development. All 288 frontend and 62 offline backend
  tests passed, including six new origin and header checks. Loopback Chrome
  verified private 401 access, 429 quota headers and unrelated-origin blocking.
  Production hosting and connected tests were outside this step.
- [x] **12.3 Account and data safeguards.** Reviewed all 39 operations,
  memory-only sessions, ownership, logging and quota assumptions. Removed
  raw React error logging. All 288 frontend and 64 backend offline tests
  passed. Full lockfile audits flagged three packages per project, including
  a critical Vite development advisory. See server/docs/READINESS.md for
  findings, remediation and limits.
- [x] **12.3A Dependency remediation.** Updated Vite, React Router DOM,
  Mongoose and Nodemon with their transitive dependencies. Both full and
  production-only audits returned zero known vulnerabilities in each project.
  All 288 frontend and 64 offline backend tests passed, along with build
  and mocked Chrome checks. Step 12.5 verified the updated Mongoose version.
- [x] **12.4 Performance measurements.** Compared the Step 12.1 asset
  baseline and seven guest routes before and after loading Home and the
  shared collection UI with the app. All 288 frontend and 64 backend offline
  tests passed. See docs/FRONTEND_INTEGRATION.md for timings, request counts
  and the initial transfer tradeoff. Seven isolated endpoint measurements
  passed with 5,000 videos, 1,000 likes and 100 playlists. Catalog, draft
  and liked video queries used blocking sorts. Playlist queries used ordered
  indexes. See server/docs/READINESS.md for measurements and follow-up.
  No schema or index changes. Both loopback ports were released.
- [x] **12.4A Targeted index optimization.** Compared two additive indexes
  with identical synthetic records. Added only the Video publication and
  recency index. A second fresh replica set verified startup, pagination
  and ordering. All 288 frontend and 65 backend offline tests passed.
  Both replica sets shut down and all four ports were released. See
  server/docs/READINESS.md for costs and remaining limitations.
- [x] **12.5 Final acceptance.** All 288 frontend and 65 backend offline
  tests passed. Lint retained two warnings. Production build, syntax,
  whitespace, dependency trees, full and runtime audits passed. Static and
  mocked Chrome checks passed. See docs/FRONTEND_INTEGRATION.md.
  All 45 connected tests passed, bringing the total to 398. Phase 6
  concurrency and live Chrome guest, user and admin workflows passed.
  Playlist and interaction audits passed before and after browser testing.
  All eight isolated replica sets exited cleanly and all 18 connected
  test ports were released. See server/docs/READINESS.md for release risks.

## Proposed Upcoming Phases

- [ ] Phase 13: Production deployment
- [ ] Phase 14: Documentation and project completion

Upcoming phases are provisional and require owner approval.

## Progress Tracking Rules

1. Read AGENTS.md before starting development.
2. Read ROADMAP.md before starting each task.
3. Work only on the approved development step.
4. Update progress only after successful verification.
5. Record failed, blocked or unrun tests honestly.
6. Never mark incomplete features as completed.
7. Never skip required security checks.
8. Wait for approval before advancing to another step.
9. Preserve existing completed functionality.

## Current Checkpoint

Phase 11 was committed and synchronized at e4a1244. Phase 12 passed local
acceptance. Git publication and Phase 13 await separate approval.
No deployment was performed.

- Phase 7 is complete. Phase 8 began with the API coverage review above.
- Step 7.2 passed twice against an isolated local MongoDB database. Both runs
  initialized all seven models, returned HTTP 200 from /api/health and confirmed
  all three Playlist indexes. Atlas was not tested.
- Step 7.3 passed offline and on an isolated local MongoDB replica set.
  The final run created six playlists across two users and verified ownership,
  defaults, timestamps, duplicate names, rejected writes, cache headers, JSON
  limits, rate limiting, existing endpoints and Phase 6 concurrency checks.
- Step 7.4 passed 148 GET checks on an isolated local replica set. All seven
  collection snapshots matched. The default query used the owner index without
  a blocking sort. Playlist creation and Phase 6 concurrency checks passed.
- Step 7.5 passed on an isolated local replica set. Visibility, ordered published
  videos, pagination, response fields, authentication and read quotas passed.
  All seven collection snapshots matched. Phase 6 concurrency checks passed.
- Step 7.6 passed on an isolated local replica set. Two synchronized PATCH
  requests read version 6. One succeeded and one returned 409, leaving version 7.
  Integrity, shared write limits and Phase 6 concurrency checks passed.
- Step 7.7 passed on an isolated local replica set. Five simultaneous deletes
  returned one 200 and four 404s. Both PATCH and DELETE orderings passed.
  BSON comparisons confirmed only target playlists were removed. Shared write
  limits and Phase 6 concurrency checks passed.
- Step 7.8 passed on two fresh local replica sets after correcting the video
  deletion and unpublishing races. Both operation orderings left no stale
  references. Forced cleanup failures rolled back on the final run. Duplicate,
  capacity, removal, PATCH, playlist deletion and Phase 6 races passed.
- Deletion and unpublishing remove references transactionally. Republishing
  does not restore them. A full playlist reclaims legacy unavailable entries
  during a successful addition. No existing database was migrated.
- Step 7.10 follow-up: Assess contention on popular videos and transaction
  limits when a video belongs to many playlists. Review legacy references
  in partially filled playlists and any writes outside these controllers.
- Step 7.9 passed on a fresh local replica set. Discovery returned 27 eligible
  playlists from 41 fixtures. All seven BSON snapshots matched. The visibility
  index supplied the order without a blocking sort. Video retrieval used one
  batch per populated page. Step 7.8 and Phase 6 regressions passed.
- Step 7.10 follow-up: Review visibility guarantees for in-flight discovery.
  After aggregation, a switch to private, playlist deletion or owner deactivation
  left earlier public metadata and a thumbnail in the paused response. Fresh
  requests excluded these playlists. Video deletion or unpublishing before
  the video query removed the thumbnail and count but could leave earlier
  playlist metadata. Assess whether stronger read consistency is needed.
- Step 7.10 passed authorized local replica-set verification after the legacy
  projection fix below. Step 7.11 passed isolated runtime verification.

### Step 7.10 findings and implementation

- High priority. Step 7.9 demonstrated stale metadata during overlapping
  restrictions. The working tree already included a final eligibility check
  and an audit when this review began. Discovery and detail now explicitly
  read from the primary. Both check the current playlist, scalar visibility,
  active owner and version after loading published videos. Discovery also
  compares the creator name. The response never includes internal check fields.
- High impact on malformed data. MongoDB equality can match an element of an
  array. Added scalar owner checks to personal listing and owner writes, strict
  active-owner checks to the join and strict publication checks to playlist
  video reads, capacity recovery and the guard. No corrupt records were observed
  or inferred from a live database.
- Medium priority. Oversized arrays could trigger a large cleanup on append.
  Above 100 entries, addition now returns 409 and preserves the array for review.
  Invalid video IDs also block append. Missing or unpublished references below
  capacity remain until space is needed. At exactly 100, remove only unavailable
  references in the successful append transaction. Preserve surviving order,
  addition dates and existing duplicates. Duplicate slots still count. Invalid
  dates, duplicates and invalid versions require review, with no bulk repair.
  Personal list counts describe stored slots. Discovery and detail count only
  published references in stored order, including legacy duplicates.

#### Read guarantees

Under normal primary operation, new requests after a committed restriction
should exclude the playlist or restricted video. Only an authenticated active
owner can retrieve private detail. A disappeared or inactive owner makes detail
unavailable (404 after authentication). Discovery filters before counting and
sorting the page, with one batched video query and one final page check per
populated attempt. The first published entry supplies the thumbnail. A detected
page change restarts selection and totals once. Detail returns 404 on lost
access and retries a changed version once. Repeated changes return 409.

This approach keeps video lookup bounded by page data for valid playlists and
checks eligibility later than a single initial snapshot. It is not an atomic
snapshot across queries. Off-page changes can affect totals after the facet.
A change after the last check can still overlap delivery. Video restrictions
after the video query rely on coordinated playlist cleanup and version changes.
Direct writes, failover rollback and changes outside these controllers do not
have the same guarantee. Authentication is checked at request time.

#### Write and transaction review

Creation initializes the model version. PATCH compares and increments the
version, removal increments on a match and owner deletion removes the document.
Addition checks ownership, duplicate and slot conditions, then increments once.
The temporary video guard is set and unset by raw writes in the same session,
without Mongoose timestamp changes or counter updates. Failure to restore it
throws. Video deletion and unpublishing pull references and increment each
affected playlist once with automatic timestamps. Deletion also removes the
four interaction types. All transaction operations are sequential and responses
follow transaction completion. Mongoose delegates transient retries and commit
handling to the driver and ends the session. A thrown error aborts the attempt.
Exhausted add write conflicts can return 409. Unexpected failures return 500.

Popular videos serialize competing guard writes, potentially increasing retries
and latency. Indexed cleanup still touches every matching playlist in a single
transaction and can hit resource or time limits. No new background sweep was
added. Video seeding inserts outside this lifecycle. Direct database edits,
future scripts and uncoordinated model writes can bypass cleanup and versioning.
View and like writes can contend on the same video.

#### Audit and offline results

From server/, npm run audit:playlists uses a dedicated driver client with
read-only queries and closes it in finally. It reports aggregate counts only.
It reads 25 playlists per batch and at most 500 IDs per lookup. Missing owners
and videos, invalid status flags, duplicates, excess capacity, invalid visibility,
arrays, entries, dates or versions are violations. Deactivated owners and
unpublished references are warnings. Exit 0 means no violations, 1 means
violations and 2 means execution failed. Concurrent writes can change results
between batches.

The initial offline playlist suite passed 10 tests. On repeat review, from
server/, node --test tests/playlistOffline.test.js passed 12 tests covering schema,
pagination, routes, limiter wiring, mocked authentication, stale discovery,
detail eligibility, retry limits, capacity, guard failure, admin failure and
audit fixtures, including malformed Boolean flags. The extended tests exercise
Mongoose above mocked collection calls. They check session identity and cleanup
on addition success and simulated write conflict, plus timestamp and version
updates during addition, unpublishing and deletion. They verify that all four
interaction deletions share the session. The initial session fixture failed
because Mongoose cloned a plain object. A class instance corrected the fixture.
The offline suite alone could not establish driver retries, rollback or latency.
Syntax checks passed on nine changed or untracked JS files.
Query casting, untracked JS whitespace and git diff --check passed. Git warned
about future LF to CRLF conversion in server/package.json.

#### Step 7.10 runtime results (2026-12-28)

Owner-approved testing used fresh loopback-only single-node replica sets,
temporary fixtures and the actual Express application. The transient Node
harness ran from server/ and redirected the Phase 6 test's fixed localhost
URL in memory. An initial fixture lookup needed an ObjectId instead of an
HTTP string ID. All temporary servers stopped and test directories remain.

Confirmed defect (medium). MongoDB projected [null] as an empty list when
selecting videos.video. A malformed playlist accepted an append (201).
Addition now projects complete entries with a 101-slot slice. Null, scalar
and oversized fixtures returned 409 without modification. The controller
syntax checks and 12 offline tests passed, including a projection assertion.

Final fresh run passed health, authentication, owner isolation, CRUD, Phase 6
interaction concurrency and targeted Step 7.8/7.9 regressions. Mixed routes
returned 429 after 120 reads and 60 writes for separate test accounts.
Discovery counted 24 public rows among 30 tied fixtures, used the visibility
index without a blocking sort, two aggregations and one video query. Pagination,
thumbnail order, private cache headers and unchanged seven-collection snapshots
passed. Both endpoints passed 24 paused reads plus fresh reads across two pause
points and six restrictions (privacy, deletion, inactive or missing owner,
unpublishing and video deletion). The post-check delivery window still exists.

Two rounds per group. All 52 requests returned 201, each with one version
increment, unchanged video BSON and no residual guard. Times are milliseconds.

| Video | Users | Attempts | Write conflicts | Median | p95 | Max |
|---|---:|---:|---:|---:|---:|---:|
| Distinct | 1 | 2 | 0 | 18 | 19 | 19 |
| Distinct | 4 | 8 | 0 | 18 | 30 | 30 |
| Distinct | 8 | 16 | 0 | 37 | 45 | 45 |
| Shared | 1 | 2 | 0 | 12 | 24 | 24 |
| Shared | 4 | 20 | 12 | 53 | 73 | 73 |
| Shared | 8 | 63 | 47 | 75 | 255 | 255 |

Small samples use nearest-rank percentiles. Retries absorbed contention here.
Production latency, failover and larger workloads remain unmeasured.
Duplicate, capacity, removal, PATCH, deletion and legacy recovery races passed.
Admin cleanup passed both orderings at 1, 10 and 100 references and additional
overlap while the guard was held. Four intentionally injected errors returned
500 with identical before/after snapshots of all seven collections (guard set,
deletion cleanup, unpublish cleanup and history removal).

Both audits exited 0 on clean data and 1 on deliberately inconsistent data
with unchanged snapshots. The playlist audit inspected 549 rows, counted 31
missing videos, two malformed entries, three bad dates and one each of missing
owner, duplicate, excess capacity, invalid visibility and invalid version.
Warnings covered one inactive owner and 31 unpublished references. Interaction
audit detected the one injected orphan. No production data was accessed.

#### Runtime verification plan used for Step 7.10

1. Use a fresh isolated local replica set with temporary data. Confirm the target
   before writes, capture all seven collection baselines and record query counts.
   Preserve previous test directories. Never use Atlas for this plan.
2. Seed 30 playlists across three owners with tied timestamps, private rows,
   mixed publication and missing references. Pause after page selection and
   after video fetch. Independently privatize, delete, deactivate or remove an
   owner, delete or unpublish a video, then resume and issue fresh requests.
   Check owner, guest and other-user detail, exact stable totals, order, thumbnail,
   cache headers, 404/409 behavior, index plans and constant queries per attempt.
3. Run two rounds each at 1, 4 and 8 distinct owners adding the same video to
   separate playlists. Compare with distinct videos. Record attempts, transient
   conflicts, response counts, status codes and median, p95 and maximum latency.
   Check one version increment per success, exact video BSON and absent guards.
4. Race duplicate adds, two adds at 99 slots, removal, PATCH and playlist deletion.
   Exercise 99, 100 and 101 entries with unavailable IDs, malformed entries,
   duplicates and bad dates. Check rejected writes leave snapshots unchanged
   and successful recovery preserves surviving timestamps and order.
5. Race addition against admin deletion and unpublishing in both orders with
   1, 10 and 100 playlist references. Inject failures after guard set, cleanup
   and interaction removal. Verify rollback, session cleanup, one HTTP reply,
   timestamps, versions and unrelated records. Stop on unexpected integrity loss.
6. Run both read-only audits on clean and deliberately inconsistent isolated
   fixtures, compare snapshots and exit codes. Repeat Steps 7.8–7.9 and Phase 6
   regressions, authentication, shared quotas and health checks. Record failures
   and unrun cases before considering completion. Do not advance to Step 7.11.

### Step 7.11 permanent security and API regression suites

The original 12 offline tests passed unchanged. The combined offline command
passed 15 tests including configuration, process ownership and refused startup.
Both connected npm commands exited 1 as expected with disabled configuration
before creating a test server. Syntax and whitespace passed for 14 changed or
untracked JavaScript files. Git warned about future package.json line endings.

See [playlist test documentation](server/tests/README.md) for the commands and
local-only safeguards. Five HTTP tests cover all eight endpoints. Eight
concurrency tests cover conflicting writes, capacity, visibility pauses, admin
cleanup and rollback. No production application code changed for this step.

#### Authorized runtime verification, 2026-12-28

All 28 permanent tests passed twice without failures or skips. Node reported
offline 15/15 in 1.972 and 1.876 seconds, API 5/5 in 6.438 and 6.365 seconds
and concurrency 8/8 in 4.166 and 4.122 seconds. Both API runs exercised all
eight endpoints. Each concurrency run logged four expected errors from injected
failures. All rollback snapshots matched. No assertion changes were needed.

Added an explicit Mongoose host, port and database check before fixture creation.
Each connected suite used a fresh loopback replica set and unique E-drive
directory. A fifth clean replica set ran server.js with dotenv disabled and
HTTP listening restricted to loopback in memory. Seven models initialized.
Health, Helmet, CORS, signup, login, authenticated profile, playlist routes,
video listing, personal history and the Phase 6 concurrency test passed.
The Phase 6 test used the temporary HTTP port in memory. Both npm audits
returned zero findings and all seven collection snapshots were unchanged.
All five MongoDB logs showed clean exit 0 and all ten ports could be rebound.
No Atlas target was used by these tests. Local single-node results do not
cover failover or production load.

### Step 7.12 final verification and local Git checkpoint

On 2026-12-28 all 28 permanent tests passed again with no skips. The offline,
integration and concurrency suites took 1.529, 6.012 and 3.647 seconds.
Four intentional errors exercised rollback. A separate server.js smoke run
verified seven models, health, middleware, authentication, all eight playlist
operations, video listing, personal history and Phase 6 concurrency. Both
audits found zero issues and left the seven collection snapshots unchanged.
All three local replica sets exited cleanly and all six ports were released.
Syntax passed for 41 backend JavaScript files. The local checkpoint includes
the Phase 7 backend, tests, audit and project documentation. Frontend API
integration remains pending. No deployment or remote push was performed.
