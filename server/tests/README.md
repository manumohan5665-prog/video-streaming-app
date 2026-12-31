# Backend regression tests

Run from `server/` with the installed dependencies and Node.js 24.

| Command | Scope | Expected result |
| --- | --- | --- |
| `npm run test:startup` | Offline configuration, mocked connection and model failures, bind errors, startup order, refusal checks, private JSON fallbacks and CORS preflight | 9 tests |
| `npm run test:auth:offline` | Validation, bcrypt confirmation, conditional writes, email quota, JWT, roles and parser privacy | 9 tests |
| `npm run test:startup:integration` | Real startup, collections, email index, root and health including a simulated ping failure | 2 connected tests |
| `npm run test:auth:integration` | All five auth routes, concurrent signup and email changes, quotas, isolation and session revocation | 9 connected tests |
| `npm run test:playlists:offline` | Schema, controllers, middleware, audit fixtures and environment checks | 15 tests pass without MongoDB |
| `npm run test:playlists:integration` | All eight playlist endpoints, privacy, authentication, validation and quotas | 5 HTTP tests pass |
| `npm run test:playlists:concurrency` | Races, capacity, visibility, lifecycle cleanup and rollback | 8 tests pass |
| `npm run test:videos:offline` | Routing, admin validation, projections, publication filters, sorting, pagination, views, parser privacy and refusal checks | 11 tests without MongoDB |
| `npm run test:videos:integration` | Full application, catalog, detail, roles, rejected writes, concurrent edits, lifecycle and view quota | 8 connected tests |
| `npm run test:interactions:offline` | Routes, parser privacy, validation, indexes, aggregation, ownership, publication changes, transaction sessions and isolation guards | 12 tests without MongoDB |
| `npm run test:interactions:integration` | All 14 interaction and collection routes, account restrictions, actual indexes, history and quotas | 7 connected tests |
| `npm run test:interactions:concurrency` | Duplicate writes, conflicting mutations, history clearing, publication and status races and rollback | 6 connected tests |

Step 11.2 adds two video tests for 101 total (56 offline and 45 connected). The fallback tests cover unmatched API
requests, malformed URL parameters and an injected response error. Expect
one generic unhandled request log from the injection. See the [API](../docs/API.md)
and [runtime acceptance plan](../docs/READINESS.md).

The offline commands need no database or application credentials. Some open
short-lived loopback HTTP listeners with database operations mocked or bypassed.
Startup logs during offline tests do not indicate a live database connection.

## Email change contract

Send an authenticated `PUT /api/auth/profile` with JSON fields `email` and
`currentPassword`. Include `name` or `avatar` only when editing them too.
Email comparison trims whitespace and lowercases both values. Name and avatar
updates and an unchanged normalized email require no confirmation. An unchanged
email alone is a no-op. Send confirmation only with an email field.

| Status | Meaning |
| --- | --- |
| 200 | A changed address returns `requiresLogin: true` and a safe profile. Discard old credentials and log in with the new email and existing password. Ordinary edits keep the session. |
| 400 | Missing, incorrect or invalid confirmation, invalid profile values or disallowed fields. Confirmation cannot exceed 72 UTF-8 bytes. |
| 401 | Missing, invalid, expired or revoked session. |
| 403 | Account deactivated before authentication. |
| 409 | Duplicate address or a concurrent change invalidated the write. No partial update. |
| 429 | More than five attempted email changes per authenticated account in 15 minutes. |

The dedicated limiter counts successful and unsuccessful attempts, including
malformed email values. It skips ordinary edits and unchanged addresses.
Counters are in memory per server process. The password is used only for bcrypt
comparison. The conditional update increments tokenVersion in the same write
as the new address and any submitted profile edits. Previously issued tokens
fail on subsequent authentication. No replacement token is returned.

Connected tests compare snapshots after rejections, synchronize two writes
after confirmation, and check two accounts competing for one unique address.
Proving ownership of the new mailbox and notifying the old mailbox remain
future enhancements. These tests do not send email.

## Video management

The offline suite inspects Mongoose queries at the mocked driver boundary.
The connected suite uses the isolated setup below with real application startup
and synthetic accounts. It seeds tied dates, drafts and a malformed publication
flag. Only scalar true is public. Search is literal. Unknown query keys cannot
override publication. Invalid supported parameters return 400. Hidden and
missing videos return 404. Empty pages return 200.

Private admin list and detail tests cover current roles, demotion with the same
token, draft visibility, pagination, projection and private cache headers.

Admin POST returns 201. PUT and DELETE return 200. Missing or invalid sessions
return 401 and inactive or non-admin accounts receive 403. Admin responses
use private, no-store. Unknown and server-controlled body keys reject the
entire write with 400. JSON parser errors return structured 400, 413 or 415.

Expect one intentional 500 during deletion. The suite compares seven collection
snapshots after rollback, then retries deletion and verifies playlist and
interaction cleanup. Unpublishing removes playlist entries but keeps interactions.
The fixture callback runs only after the harness verifies the child process,
replica, database and loopback listener. Concurrent edits exercise distinct
fields and same-field write order. One-shot driver barriers let deletion
commit while an edit or interaction is in flight. Delayed interaction adds
must return 404 and leave no orphan. First likes, favorites and Watch Later
adds return 201, repeats return 200. History returns 200.

The view test sends four invalid or unavailable requests, two more that
lose races to unpublishing and deletion, and 24 successful increments within
one minute. Request 31 must return 429 without another increment. The
production limiter stays enabled. No separate video concurrency command is needed.

## User interactions and personal collections

| Path | Methods | Regression expectations |
| --- | --- | --- |
| `/api/videos/:id/like` | POST, DELETE | Unique pair and synchronized nonnegative counter |
| `/api/videos/:id/favorite` | POST, DELETE | Idempotent personal membership |
| `/api/videos/:id/watch-later` | POST, DELETE | Idempotent personal membership |
| `/api/videos/:id/history` | POST | Atomic personal increment and monotonic watch time |
| `/api/videos/:id/interactions` | GET | Private flags and history metadata, read-only snapshots |
| `/api/users/me/likes` | GET | Published liked videos |
| `/api/users/me/favorites` | GET | Published favorites |
| `/api/users/me/watch-later` | GET | Published saved videos |
| `/api/users/me/history` | GET, DELETE | Recent watches or clear only this account |
| `/api/users/me/history/:videoId` | DELETE | Repeated removal reports removed=false |

The status controller checks publication before and after reading relationships.
The concurrency test pauses after the first read and separately before the
final read. Deletion or unpublishing at either point must produce a private
404 without relationship data. A fresh request must skip all four relationship
queries. A change after the last database read can still race response delivery.

The lifecycle test also republishes a draft while an add is pending, then
edits metadata during a new add. The draft snapshot must reject the add.
The new request must preserve the edit and create exactly one relationship.
An authenticated public view increments views without creating history.

All 14 routes require authentication and send private, no-store. Reads share
120 requests per account per minute. Mutations share 60. The quota test
expects 429 at requests 121 and 61 and checks a second account independently.
Missing, invalid, expired and revoked sessions return 401. Inactive accounts
return 403. Admins can access only their own personal collections.

Use no body or an empty JSON object for POST and DELETE. Unsupported fields,
malformed JSON and invalid IDs return 400. Unknown query keys cannot override
the authenticated account. List pages default to 12 items, with page 1–10000
and limit 1–50. Duplicate pagination values return 400. Only explicitly
published videos contribute to counts and pages. Collections sort newest first
with descending ID as the tie-breaker. History uses the most recent watch time.
The tied-date fixture includes missing, null and array publication flags.
Keep the positive page assertions as well as the exclusions. On MongoDB 9.0.4
a bare joined-field equality inside `$expr` could move into `$lookup` and
discard every published row. The shared filter defaults missing or null flags
to false and requires scalar true.

First like, favorite and Watch Later writes return 201. Repeats and removals
return 200. A conflicting like insert can return 409. History writes return
200 and increment the personal watch count independently of public views.
Unavailable videos return 404 for adds, status and unlike. Favorite, Watch
Later and history removal can clean up the caller's own stale references.

Use the connected setup below only after separate approval. Both new suites
start the real application and seed after target verification. The integration
suite deliberately includes missing and malformed references. The concurrency
suite deliberately injects four post-write failures and a zero-counter
inconsistency. Expect five HTTP 500 responses there with identical snapshots
across seven collections. Use separate clean fixtures for consistency audits.
Keep the video suite for deletion races and the playlist suite for lifecycle
cleanup. The standalone Phase 6 script remains separate.

## Connected tests

Obtain explicit approval before running connected commands. Use a fresh PowerShell
session without application credentials or database URI settings. Make sure
`mongod` is available on PATH. No running database or application is required.
Set these two switches only for the test session.

```powershell
$env:NODE_ENV = 'test'
$env:VIDTUBE_PLAYLIST_TEST = 'local-replica'
npm run test:startup:integration
npm run test:auth:integration
npm run test:playlists:integration
npm run test:playlists:concurrency
npm run test:videos:integration
npm run test:interactions:integration
npm run test:interactions:concurrency
```

For the E-drive setup used in Step 7.11, set both `$env:TEMP = 'E:\'` and
`$env:TMP = 'E:\'` in that shell before running the connected commands.
Check free space first. Each run retains its own data directory. The harness
prints the generated database name and both loopback ports after verifying
the Mongoose connection target.

Close that shell when finished. No environment file is needed. Missing opt-in,
a supplied application signing secret or a recognized database URI variable
causes a nonzero exit before setup. The harness accepts no database address.
The shared helper retains the original playlist opt-in name for compatibility.
It generates a temporary signing key and skips dotenv. Playlist suites mount
selected routers. Startup, auth, video and interaction suites invoke the real server.js startup
function on loopback with a generated database address. Auth tests use synthetic
accounts, reset only the test listener's IP quotas between groups and check
rejected requests against all seven collection snapshots. Run each file in its own
Node test process. The test email domain does not receive mail.

Each file owns a separate single-node replica set, database, local port and
temporary data directory. The harness checks the child PID, loopback binding
and database directory before initiating the replica set. It checks the elected
primary and unique replica name before creating fixtures. The tests use only
fixture IDs for targeted deletions. Teardown closes HTTP and database clients
and stops the owned process. Data directories and logs stay in the printed
temporary location. No database drop or directory deletion runs.

## Interpreting results

Exit 0 means the selected tests passed. A nonzero exit requires inspection.
Intentional rollback tests cause application error logs and assert HTTP 500
plus unchanged snapshots. A refused startup does not count as a connected pass.
Use the named scripts because general test discovery also finds guarded files.

- For refused configuration, start a clean shell and check the two switches.
- For startup or election failures, check PATH, local ports, temporary directory
  permissions and the temporary mongo.log. Retry with a new isolated run.
- Quota checks assume each burst finishes within the normal one-minute window.
  The concurrency suite uses serial tests and temporary method hooks. Keep file
  isolation enabled and run each complete suite.
- If binding fails, check local port availability. For auth quota failures,
  check the loopback address and the actual limiter settings. Never supply real
  credentials to troubleshoot these tests.
- These tests do not measure production throughput, multi-node failover or
  deployment settings. The standalone Phase 6 test and audit
  commands have separate configuration and are not launched by these scripts.
