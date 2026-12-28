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

## Proposed Upcoming Phases

- [ ] Phase 8: Backend finalization and API testing
- [ ] Phase 9: Frontend API and authentication integration
- [ ] Phase 10: Frontend feature integration
- [ ] Phase 11: Admin dashboard
- [ ] Phase 12: Security, performance and final testing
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

- Phase 7 is complete. Phase 8 awaits owner approval.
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
