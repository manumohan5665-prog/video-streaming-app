# Playlist regression tests

Run from `server/` with the installed dependencies and Node.js 24.

| Command | Scope | Expected result |
| --- | --- | --- |
| `npm run test:playlists:offline` | Schema, controllers, middleware, audit fixtures and environment checks | 15 tests pass without MongoDB |
| `npm run test:playlists:integration` | All eight playlist endpoints, privacy, authentication, validation and quotas | 5 HTTP tests pass |
| `npm run test:playlists:concurrency` | Races, capacity, visibility, lifecycle cleanup and rollback | 8 tests pass |

## Connected tests

Obtain explicit approval before either connected command. Use a fresh PowerShell
session without application credentials or database URI settings. Make sure
`mongod` is available on PATH. No running database or application is required.
Set these two switches only for the test session.

```powershell
$env:NODE_ENV = 'test'
$env:VIDTUBE_PLAYLIST_TEST = 'local-replica'
npm run test:playlists:integration
npm run test:playlists:concurrency
```

For the E-drive setup used in Step 7.11, set both `$env:TEMP = 'E:\'` and
`$env:TMP = 'E:\'` in that shell before running the connected commands.
Check free space first. Each run retains its own data directory. The harness
prints the generated database name and both loopback ports after verifying
the Mongoose connection target.

Close that shell when finished. No environment file is needed. Missing opt-in,
a supplied application signing secret or a recognized database URI variable
causes a nonzero exit before setup. The harness accepts no database address.
It generates synthetic accounts and a temporary signing key, mounts the real
playlist and video routers on loopback and skips application startup and dotenv.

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
- These tests do not measure production throughput, multi-node failover, global
  server startup or deployment settings. The standalone Phase 6 test and audit
  commands have separate configuration and are not launched by these scripts.
