# VidTube — AI Development Instructions

## 1. Project Overview

Project name: VidTube
Project type: Full-stack video streaming application
Project owner: Manu Mohandas
Workspace: E:\vidtube

Frontend:
- React
- Vite
- React Router
- Context API
- Custom CSS
- Lucide React
- Oxlint
- ES modules

Backend:
- Node.js
- Express
- MongoDB
- Mongoose
- JWT
- bcryptjs
- Helmet
- CORS
- Express Rate Limit
- CommonJS modules

## 2. Project Structure

- Frontend source: src/
- Backend source: server/
- Models: server/models/
- Controllers: server/controllers/
- Routes: server/routes/
- Middleware: server/middleware/
- Utilities: server/utils/
- Tests: server/tests/

Respect the existing project architecture.

## 3. Current Project Status

- Phases 1 through 6 are completed according to
  the project owner's previous verification.
- Phase 6 baseline commit: a309704
- Phase 7 — Playlist Management completed with local verification.
- The Phase 7 checkpoint includes server/models/Playlist.js.
- Phase 8 — Backend finalization and API testing completed with isolated local verification.
- Phase 9 completed frontend API configuration, authentication and account integration.
- Read docs/FRONTEND_INTEGRATION.md for verification results and deployment limitations.
- Preserve memory-only authentication, the existing UI and local guest collections.
- Run node --test tests/*.test.js from the repository root for frontend regression.
- Phase 10 frontend feature integration is complete. Static, mocked and isolated live catalog checks passed.
- Count the first YouTube PLAYING event per API video navigation. Isolated
  database checks used simulated YouTube callbacks.
- Step 10.6 account interactions passed offline and isolated live checks.
- Step 10.7 personal collections passed offline and isolated live checks.
  Keep guest data separate and never replay
  an uncertain history increment. Confirm the scope before clearing history.
- Step 10.8 playlist management passed offline and isolated live checks.
  Only owners may edit or delete account playlists.
- Step 10.9 membership, public discovery and ordered playlist navigation
  passed offline and isolated live checks. External YouTube playback remains
  unverified.
- Step 10.10 passed 270 frontend tests, 99 backend tests, Phase 6 concurrency
  and both consistency audits. See docs/FRONTEND_INTEGRATION.md for limits.
  Phase 10 was committed and synchronized at 84d4e28.
- Phase 11 is complete. Step 11.1 introduced a read-only dashboard at /admin for
  published videos. Verify the signed-in administrator through auth/me.
  Public video reads must continue excluding drafts for every caller.
  Step 11.2 adds GET /api/admin/videos and GET /api/admin/videos/:id.
  Keep these reads private and enforce the current administrator role.
  All eight isolated video tests passed. Step 11.3 adds draft creation
  and metadata editing. Never include publication changes in metadata edits.
  Step 11.4 confirms publication, unpublication and deletion separately.
  Keep the private preflight check and never automatically replay a write.
  Step 11.5 passed isolated lifecycle verification and both audits.
  Phase 11 was committed and synchronized at e4a1244.
- Phase 12 is complete. Step 12.1 established the offline baseline and proposed
  the remaining sequence in ROADMAP.md. Step 12.2 verified the origin policy
  and browser quota headers. See server/docs/READINESS.md for CORS_ORIGINS.
  Step 12.3 reviewed all 39 operations. Step 12.3A updated dependencies.
  Both full and runtime audits passed. Keep Vite off untrusted networks.
  Step 12.4 measured frontend and isolated database performance. See
  docs/FRONTEND_INTEGRATION.md and server/docs/READINESS.md for results.
  Step 12.4A added the Video publication and recency index with an _id
  tie-breaker. Like indexes remain unchanged. Step 12.5 passed all 398
  permanent tests, Phase 6 concurrency, live Chrome and both audits.
  Await approval for the Git checkpoint and separately for Phase 13.
  Keep database tests, dependency changes and deployment separately approved.
- Use useApiQuery for reads with stable service functions and explicit access.
  Keep view increments and all other writes outside read hooks.
- Reuse src/config/api.js, the centralized Fetch client and session-aware useAuth request.
- Keep API ObjectIds distinct from numeric local IDs. Preserve the static dataset,
  numeric guest collections and existing routes. Never automatically upload,
  merge or delete guest data when authentication changes.
- Keep account data in memory and discard stale results on session changes.
- Preserve and review the existing Playlist model.

## 4. Development Workflow

For every assigned development step:

1. Inspect relevant existing files.
2. Understand existing implementation.
3. Establish a focused implementation plan.
4. Implement only the assigned requirements.
5. Run appropriate validation and authorized tests.
6. Fix errors introduced by the changes.
7. Review the final code changes.
8. Provide a structured completion report.

Do not proceed to another phase without approval.

Follow the approved development roadmap.
Do not invent additional project requirements.

## 5. Coding Standards

- Write clean, readable and maintainable code.
- Follow existing naming conventions.
- Reuse existing middleware and utilities.
- Avoid unnecessary dependencies.
- Avoid duplicate code.
- Maintain consistent API response structures.
- Preserve backward compatibility.
- Do not perform unrelated refactoring.
- Explain important implementation decisions.

## 6. Backend Security

- Validate user input.
- Validate MongoDB ObjectIds.
- Enforce authentication and authorization.
- Enforce resource ownership.
- Preserve token version validation.
- Prevent unauthorized access to private data.
- Maintain appropriate rate limiting.
- Preserve private response cache protection.
- Do not weaken existing security controls.
- Never expose passwords, tokens or secrets.

## 7. Database Integrity

- Prevent duplicate relationship records.
- Preserve unique indexes.
- Use atomic operations where appropriate.
- Preserve existing transaction guarantees.
- Handle concurrent requests safely.
- Maintain consistent document references.
- Prevent orphaned records.
- Protect unpublished videos.
- Never modify production data without approval.

## 8. Frontend Standards

- Preserve the existing VidTube design.
- Maintain responsive layouts.
- Reuse existing components.
- Follow React Hooks rules.
- Handle loading, error and empty states.
- Avoid unnecessary re-renders.
- Do not expose sensitive backend configuration.

## 9. Testing Requirements

Verify relevant cases, including:

- Successful requests.
- Invalid input.
- Missing authentication.
- Unauthorized access.
- Cross-user data isolation.
- Duplicate requests.
- Nonexistent resources.
- Concurrent requests.
- Database consistency.
- Existing feature regressions.

Frontend validation commands:

npm run lint
npm run build

Use JavaScript syntax checks for modified
backend files.

Backend scripts must be run from server/.

Inspect database-connected tests before running them.
Use an isolated test database and temporary test data
with explicit approval.

Never fabricate test results.
Clearly distinguish passed, failed and unrun tests.

## 10. Git Rules

- Check Git status before editing.
- Preserve existing uncommitted work.
- Never delete untracked user files.
- Never force-push.
- Never reset Git history.
- Never commit or push without approval.
- Never commit .env files or secrets.
- Provide suggested commit messages.

## 11. Restricted Actions

Require explicit approval before:

- Installing or upgrading dependencies.
- Modifying environment files.
- Running database-connected tests.
- Running database seeds or migrations.
- Deleting database records.
- Making destructive file changes.
- Committing or pushing code.
- Deploying the application.

## 12. Completion Report

After each development task, report:

- Step objective.
- Implementation summary.
- Files created.
- Files modified.
- Commands executed.
- Test results.
- Security verification.
- Remaining issues.
- Suggested next step.

Explain the work in beginner-friendly language.

Wait for the project owner's approval before
starting the next development step.
