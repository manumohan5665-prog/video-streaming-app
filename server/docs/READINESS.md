# Backend readiness review

Step 8.4, based on `65e6de4` and verified on isolated local replica sets. [API contract](API.md) · [React mapping](../../docs/FRONTEND_INTEGRATION.md) · [Regression instructions](../tests/README.md)

## Request and startup paths

The CLI loads dotenv, validates configuration, connects Mongoose, awaits initialization of all seven models, then binds HTTP. A failed bind or initialization stops startup. Importing server.js for tests does not load dotenv, connect or listen. The CommonJS Express application mounts Helmet and CORS, then playlist and auth routers with their own parsers, then the common JSON parser, video and user routers, root and health. Controllers validate inputs, apply role and ownership filters, and use Mongoose queries or transactions. Middleware also handles authentication, quotas, private headers and body validation.

Counting registered method/path pairs gives 2 system + 5 auth + 16 video (8 catalog/admin/view and 8 personal) + 6 personal collection + 8 playlist = **37**. Implicit HEAD, preflight and error handlers are excluded.

## Security and response findings

| Severity | Finding and disposition |
| --- | --- |
| Medium, corrected offline | Express default error pages returned HTML and could include stack or input details in development. Encoded parameter failures now get a generic 400. Unexpected errors before headers are sent get a generic 500 and a fixed log line. Already-started responses are delegated to Express. Existing route-specific errors still take precedence. |
| Low, corrected offline | Unmatched API requests previously reached the HTML default. A terminal /api fallback returns private JSON 404. Non-API paths retain their ordinary fallback. OPTIONS remains handled by CORS. |
| Medium, deployment prerequisite | Browser CORS uses a fixed localhost origin. No production origin setting, proxy trust topology or cross-process quota store is configured. Verify all three before exposing multiple instances or proxying traffic. |
| Medium, integration concern | The React client uses numeric IDs and unscoped browser collections. Hook order and functional-updater persistence issues are described in the frontend plan. Keep guest and account data separate. |
| Residual timing limitation | Step 8.3 observed an in-flight 200 when deletion or unpublishing occurred after the final status read, followed by fresh 404. Playlist eligibility retries are also bounded. There is no delivery-time transaction. |
| Deferred | Current-password confirmation and version revocation protect email changes. Mailbox verification, old-address notices, server logout and refresh tokens are absent. Decide session persistence before implementing the client. |

Bearer verification checks HS256, expiration, user ID, account existence, activity and tokenVersion. The role comes from the current user. Signup chooses user, bcrypt saves use cost 12, and passwords are excluded from normal queries. Password updates condition the save on the authenticated version and activity. Normalized email changes compare the current hash and condition the update on account identity and version. Both revoke prior sessions. Admin privileges apply to video writes and do not bypass personal ownership. Public playlist detail and discovery validate optional tokens when supplied.

Auth returns selected user fields. Public video reads, playlist videos and personal collection joins use allowlists. Admin creation returns the created document, so review future schema additions before exposing them. Personal and admin errors use private cache protection. Ordinary public video responses have no explicit application cache policy. Existing JSON validation, field acceptance, parser order and 400/413/415 differences are documented per route. Unknown fields are rejected for profile, video and playlist metadata writes. Do not assume uniform validation across endpoints. Most errors use success and message, with special health fields and route-specific success envelopes. Validate inputs on the client for usability and keep server checks authoritative.

## Models, integrity and query cost

The schema inventory below excludes the default _id index. A minus sign denotes descending order. The connected startup suite confirmed all declared indexes on fresh test databases. No migration or new query-plan measurement was performed.

| Model | Declared indexes | Integrity and access |
| --- | --- | --- |
| User | Unique email | Normalized login. Auth reloads the account on every protected request. |
| Video | Sparse unique legacyId, (isPublished, category, -createdAt), (isPublished, -views) | Atomic public view increments. Likes update with relationship changes in a transaction and guard against decrement below zero. |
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
| NODE_ENV | production | Deployment setting. The startup validator does not require it. |

- Use a transaction-capable replica set or compatible sharded deployment. A standalone MongoDB instance is insufficient. For Atlas, provision private network access or narrowly scoped allowed addresses, TLS, DNS and a dedicated database user. Confirm connectivity and index permissions separately. No Atlas access was attempted.
- Serve over HTTPS. The browser origin is fixed to http://localhost:5173. Plan the production allowlist or same-origin routing before release. Helmet is enabled. Check the actual deployed headers, iframe policy on the frontend host, preflight and quota-header exposure. CORS is not authorization.
- Express does not explicitly trust proxy addresses. Behind a proxy IP quotas may share one address. Establish the exact trusted hops and header overwrite behavior before enabling proxy trust. Per-process memory quotas reset at restart and do not coordinate replicas.
- Use GET / for liveness and GET /api/health for a database ping (200/503). Health is public and exposes uptime and a timestamp on success. Ensure probes have timeouts. Bind and startup errors are generic. Configure redacted operational logs and request correlation before deployment. No application SIGTERM/SIGINT draining and database shutdown sequence is implemented for a running service. Test controlled restarts separately.
- Backend .gitignore excludes .env and variants except .env.example. Root ignores logs, dependencies, build output and *.local, but lacks blanket root .env, database dump and coverage rules. Keep secrets outside the client and artifacts outside the repository. Review changes before staging.

## Local runtime acceptance passed — 2026-12-29

All 99 permanent tests and 44 connected repeats passed. The full listener verified private JSON fallbacks, CORS preflight and health recovery. A separate check substituted synthetic credentials and fixture IDs into the documented examples and compared status codes, response field shapes, message text where present and private cache headers across 37 operations. Examples describe independent states, so check unwatched status before posting history. Phase 6 and both clean audits passed. See the [roadmap](../../ROADMAP.md) for teardown and rollback evidence.

The backend is ready for local frontend integration. These single-node runs did not verify browser playback, production origin and proxy settings, Atlas connectivity, failover or production load.
