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
- Await approval for Phase 10 before connecting catalog, interactions and playlists.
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
