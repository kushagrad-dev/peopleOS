# PeopleOS Project Log

This document is the human-readable record of project work. Each entry states what changed, why it was done, how it benefits the product, and the validation status. Update it whenever implementation or decisions change.

## Entry 000 — Project kickoff and foundation
**Date:** 2026-12-14  
**Status:** Created; runtime validation pending.

### What was done
1. Established PeopleOS product brief as an AI-first Virtual HR SaaS for startups and lean HR teams.
2. Selected a modular-monolith direction with NestJS + TypeScript for the API, PostgreSQL + Prisma for data, and React + TypeScript for the future UI.
3. Created a basic NestJS source skeleton with an application module, health module, and health controller.
4. Added a health endpoint at `GET /api/health`.
5. Added product brief, architecture notes, roadmap, and this ongoing log.
6. Documented initial tenant-isolation approach: shared tables with tenant IDs and planned PostgreSQL RLS; tenant context must come from verified authentication.
7. Documented the safety design: AI read actions are permission-scoped; payroll release and high-impact changes need human review.

### Why these choices
- **Modular monolith:** one deployable system is simpler for an MVP and solo developer; module boundaries still allow later service extraction.
- **NestJS:** provides explicit modules/controllers/providers and is well suited to a structured TypeScript backend.
- **Tenant ID + RLS direction:** shared-table architecture is practical to start with; RLS provides an additional database isolation layer when correctly configured and tested.
- **Health endpoint:** gives a simple readiness check for local development, containers, and deployment monitoring.
- **Separate docs:** records reasoning and makes future decisions understandable to a human reviewer or interviewer.

### Benefit to project functionality
- Establishes a runnable API entry-point skeleton and health check.
- Creates a coherent scope and implementation sequence rather than building disconnected features.
- Makes future work auditable and explains architectural trade-offs.
- Keeps security and human approval requirements visible from the beginning.

### Validation / limitations
- Files and scaffold were generated in this starter bundle.
- Dependency installation, compile, tests, and API runtime have **not** been executed in this environment.
- No production-ready auth, database, tenant isolation, AI, payroll, billing, or frontend exists yet.
- Pricing and market differentiators are product hypotheses, not proven customer research.

### Next planned work
Set up Prisma/PostgreSQL, model tenants and users, and implement authentication plus tenant-context enforcement with cross-tenant tests.

## Entry 001 — Department Management
**Date:** 2026-12-16  
**Status:** Implemented, tested, committed and pushed.

### What was done
1. Created the Departments NestJS module and controller.
2. Implemented department creation.
3. Implemented department listing by tenant.
4. Implemented department renaming.
5. Implemented department employee listing.
6. Tested employee assignment to a department.

### Why it was done
Companies need to organize employees into departments and manage their workforce structure.

### Benefit to project functionality
- Supports organizational hierarchy.
- Allows employees to be grouped by department.
- Enables department-level employee retrieval.
- Establishes the foundation for department-based HR workflows.

### Validation
- TypeScript compilation passed.
- Department creation, listing and updating tested.
- Employee assignment tested.
- Department employee listing verified.
- Git commit: `0b86f3b`.

## Entry 002 — Authentication Foundation
**Date:** 2026-12-16  
**Status:** Registration and login implemented and tested; JWT guard integration validation pending.

### What was done
1. Installed NestJS JWT, Passport and bcrypt dependencies.
2. Added global environment configuration using ConfigModule.
3. Configured JWT signing using an environment secret.
4. Implemented user registration.
5. Added bcrypt password hashing.
6. Added duplicate-email prevention within a tenant.
7. Implemented user login and JWT access-token generation.
8. Created JWT strategy and authentication guard.
9. Registered Passport and JWT strategy in AuthModule.

### Why it was done
PeopleOS needs secure authentication before introducing role-based access and tenant-specific authorization.

### Benefit to project functionality
- Enables user registration and login.
- Prevents plain-text password storage.
- Establishes JWT-based identity.
- Provides the foundation for protected APIs.
- Prepares the application for role-based access control.

### Validation
- Registration API tested successfully.
- Duplicate registration returned HTTP 409.
- Login API generated a JWT successfully.
- TypeScript compilation passed before the latest JWT guard changes.
- Latest JWT strategy and guard integration still requires compilation and protected-route testing.

### Remaining security work
- Apply JWT guards to protected endpoints.
- Validate active users against the database on authenticated requests.
- Implement role-based access control.
- Enforce tenant isolation using authenticated tenant context.
- Add cross-tenant access tests.

## Entry 003 — JWT Protected Profile API
**Date:** 2026-12-16
**Status:** Implemented and tested.

### What was implemented
1. Created JWT authentication strategy.
2. Created JwtAuthGuard using Passport.
3. Created CurrentUser decorator.
4. Added GET /api/auth/profile.
5. Protected the profile endpoint using JWT authentication.
6. Registered Passport and JWT strategy in AuthModule.

### Why it was implemented
To ensure that protected PeopleOS APIs can identify and authenticate users before granting access.

### Benefits
- Blocks unauthenticated requests.
- Verifies JWT signatures and expiration.
- Extracts user ID, tenant ID, email and role.
- Provides reusable authentication infrastructure.

### Testing
- TypeScript compilation: Passed.
- Request without token: HTTP 401.
- Request with valid JWT: HTTP 200.
- Authenticated user details returned correctly.

### Remaining work
- Verify user status against the database on every authenticated request.
- Implement role-based authorization.
- Enforce tenant isolation across all business APIs.
- Add security tests for cross-tenant access.

## Entry 004 — Database-Verified JWT Authentication
**Date:** 2026-12-16
**Status:** Implemented and tested.

### What was implemented
1. Updated JwtStrategy to inject PrismaService.
2. Added database lookup for every authenticated request.
3. Verified that the user exists and belongs to the tenant in the JWT.
4. Verified that the user's account status is ACTIVE.
5. Added UnauthorizedException for suspended or deleted users.

### Why it was implemented
To prevent suspended or deleted users from continuing to access protected APIs using previously issued JWT tokens.

### Testing
- TypeScript compilation: Passed.
- Active user with valid JWT: HTTP 200.
- Suspended user with previously issued JWT: HTTP 401.
- Test account reactivated successfully.

### Security benefit
Account suspension now immediately blocks access to JWT-protected endpoints without waiting for the token to expire.

### Remaining work
- Implement role-based authorization.
- Enforce tenant isolation across all business APIs.
- Add cross-tenant access tests.
- Implement refresh-token sessions and secure logout.

## Entry 005 — Authentication Request Validation

**Date:** 2026-12-21  
**Status:** Implemented, compiled and API tested.

### What was implemented
1. Installed `class-validator` and `class-transformer`.
2. Configured a global ValidationPipe in `src/main.ts`.
3. Enabled whitelist to reject undeclared request properties.
4. Enabled forbidNonWhitelisted to reject unexpected properties.
5. Enabled transform for DTO transformation.
6. Created RegisterDto and LoginDto for authentication request validation.
7. Added validation for tenant ID, full name, email and password in the original registration flow.
8. Updated AuthController to use RegisterDto and LoginDto.

### Why it was implemented
To validate incoming API requests before they reach business logic and database operations, reducing invalid input and preventing clients from submitting unexpected properties.

### Benefits
- Consistent request validation across the application.
- Invalid email addresses are rejected.
- Password length requirements are enforced.
- Unexpected properties such as client-supplied roles are rejected.
- Establishes a reusable validation pattern for future modules.

### Validation
- TypeScript compilation: Passed.
- NestJS server startup: Passed.
- Database connection: Passed.
- Valid registration: HTTP 201.
- Valid login: HTTP 201.
- Invalid email: HTTP 400.
- Short password: HTTP 400.
- Unexpected role property: HTTP 400.

### Implementation update
The original open-registration DTO was subsequently replaced with invitation-based registration. The current registration DTO accepts only an invitation token and password. Tenant, email, full name and role are now derived from the stored invitation.

## Entry 006 — Invitation-Based Employee Onboarding

**Date:** 2026-12-22  
**Status:** Implemented, migrated, compiled and manually API tested. Git commit and push pending.

### What was implemented

1. Added an `Invitation` model to `prisma/schema.prisma`.
2. Connected invitations to their owning tenant through `tenantId`.
3. Connected invitations to the user who created them through `invitedById`.
4. Added invitation details:
   - Email
   - Full name
   - Assigned role
   - Hashed invitation token
   - Expiration date
   - Acceptance timestamp
   - Creation timestamp
5. Added indexes for tenant/email and expiration-date queries.
6. Created and applied Prisma migration `add_employee_invitations`.
7. Regenerated Prisma Client using Prisma 6.19.3.
8. Implemented invitation creation in `AuthService`.
9. Implemented secure random token generation using Node.js `crypto.randomBytes`.
10. Stored only the SHA-256 hash of the invitation token in the database.
11. Configured invitations to expire after seven days.
12. Added role-based invitation restrictions:
    - OWNER can invite ADMIN, HR_MANAGER, MANAGER and EMPLOYEE.
    - ADMIN can invite HR_MANAGER, MANAGER and EMPLOYEE.
    - HR_MANAGER can invite MANAGER and EMPLOYEE.
    - MANAGER and EMPLOYEE cannot create invitations.
13. Added `CreateInvitationDto` for invitation request validation.
14. Updated `RegisterDto` to accept only invitation token and password.
15. Implemented invitation-based registration.
16. Derived tenant, email, full name and role from the stored invitation rather than accepting them from the registration request.
17. Used a database transaction and conditional invitation update to prevent reuse of an accepted invitation.
18. Updated `CurrentUser` typing to use the Prisma `Role` enum.
19. Added protected `POST /api/auth/invitations` endpoint.
20. Preserved existing login and profile functionality.

### API endpoints

| Method | Endpoint | Access |
|---|---|---|
| POST | `/api/auth/invitations` | OWNER, ADMIN, HR_MANAGER |
| POST | `/api/auth/register` | Public, valid invitation required |
| POST | `/api/auth/login` | Public |
| GET | `/api/auth/profile` | Authenticated users |

### Why it was implemented

The previous registration flow allowed users to register by supplying a tenant ID. This created a risk of unauthorized users registering themselves into an existing company if they obtained its tenant ID.

Invitation-based onboarding ensures that an authorized company user controls who can join, which tenant they join and which role they receive.

### Security and product benefits

- Prevents unrestricted self-registration into a tenant.
- Makes employee onboarding company-controlled.
- Prevents clients from choosing their own tenant or role during registration.
- Avoids storing raw invitation tokens in the database.
- Limits invitation validity to seven days.
- Prevents successful reuse of accepted invitations.
- Enforces inviter permissions through RBAC.
- Keeps registration and invitation acceptance within the existing authentication module.

### Validation and testing

| Test | Actual result |
|---|---|
| `npx prisma format` | Passed |
| `npx prisma validate` | Passed |
| Prisma migration | Applied successfully |
| Prisma Client generation | Passed |
| `npx tsc --noEmit` | Passed |
| NestJS server startup | Passed |
| PostgreSQL connection | Successful |
| OWNER login | Successful |
| OWNER creates EMPLOYEE invitation | Successful |
| Invited employee registration | Successful |
| Reuse accepted invitation | HTTP 400 — rejected |
| EMPLOYEE attempts invitation creation | HTTP 403 — rejected |
| Invalid invitation token | HTTP 400 — rejected |

### Known limitations and remaining work

- Invitation delivery is currently manual; email integration has not been implemented.
- Invitation expiry was configured but an expired-token API test is still pending.
- Role hierarchy restrictions have been implemented; each role-assignment boundary still needs dedicated API tests.
- Cross-tenant isolation tests for invitation handling remain pending.
- Login rate limiting remains pending.
- Automated integration and end-to-end tests remain pending.
- Production deployment and security review remain pending.

### Git
- Commit: Pending.
- GitHub push: Pending.

## Automated Testing and Build Verification — 24 December 2026

### Jest configuration
- Added root-level `jest.config.js` for TypeScript unit tests using `ts-jest`.
- Configured Jest to run tests from `src/` and ignore generated `dist/` files.
- Aligned `@nestjs/jwt` and `@nestjs/passport` dependencies with the NestJS CommonJS/Jest setup.

### Automated test results

Command: `npm test -- --runInBand`

**Result: 5 test suites passed, 12 tests passed.**

Coverage includes:
- AuthService registration and invitation validation.
- Invalid, expired and previously accepted invitation rejection.
- Password length validation.
- Successful invitation-based registration.
- Tenant, email, name and role assignment from trusted invitation data.
- Password hashing verification.
- Atomic invitation-claim failure handling.
- Employee invitation permission restrictions.
- Controller-level dependency and initialization checks for authentication, employees, departments and tenants.

Note: These are unit tests using mocked dependencies. They do not replace full database integration or end-to-end tests.

### Build verification
- Command: `npm run build`
- Result: Successful NestJS production compilation.

### Current verification status
- Automated tests: 12/12 passed.
- Production build: Passed.
- Manual API security and tenant-isolation checks: Previously passed.
- Git commit and push: Pending.
## Tenant-Scoped Atomic Updates

### Changes
- Replaced employee detail updates with atomic Prisma updateMany operations scoped by employee ID and tenant ID.
- Replaced employee status updates with atomic tenant-scoped operations.
- Replaced department updates with atomic operations scoped by department ID and tenant ID.
- Added affected-row checks to return 404 when no tenant-owned record matches.
- Re-fetch updated records using tenant-scoped queries.

### Tests
- Verified employee updates include both employee ID and tenant ID.
- Verified employee status updates include both employee ID and tenant ID.
- Verified department updates include both department ID and tenant ID.
- Verified unmatched tenant records return 404.

### Verification
- TypeScript check: Passed.
- Automated tests: 18 passed across 5 suites.
- NestJS production build: Passed.

## Leave Management — December 2026

### Implemented
- Employee leave application with CASUAL, SICK, EARNED and UNPAID leave types.
- Employees can view their own leave requests.
- OWNER, ADMIN and HR_MANAGER can view tenant leave requests.
- Authorized reviewers can approve or reject pending requests.
- Employees can cancel their own pending requests.
- Prevents overlapping pending or approved leave requests for the same employee.
- Prevents reviewers from reviewing their own leave requests.
- Tenant-scoped leave access and updates.
- Date-only validation and reason validation.
- Employee profiles are automatically linked or created during invitation registration.

### Verification
- TypeScript check (`npx tsc --noEmit`): Passed.
- Jest: 6 suites passed, 32 tests passed.
- Production build (`npm run build`): Passed.
- Live PostgreSQL health check: Passed.
- Employee leave submission: HTTP 201.
- Employee leave history: HTTP 200.
- Owner leave listing: HTTP 200.
- Owner approval: HTTP 200.
- Employee review attempt: HTTP 403.
- Overlapping leave submission: HTTP 409.
- Employee cancellation: Successful.
- Database confirmed APPROVED and CANCELLED statuses.

### Known limitations
- No leave balance calculations.
- No public holiday or working-day calendar.
- Concurrent overlapping submissions are not yet protected by a database-level exclusion constraint.
- Automated tests use mocked Prisma operations; live API checks separately verified the real PostgreSQL workflow.

### Git
- Leave Management milestone: Pending commit and push.
## Frontend Dashboard - December 2026

### Implemented
The authenticated workspace now loads a role-aware overview. OWNER, ADMIN and HR_MANAGER see employee, department and leave counts; other users see their own leave counts. API health is also displayed. The data comes from existing APIs, not sample records.

The overview includes loading and error states and a Refresh action. The welcome copy was updated to reflect successful authentication.

### Verification
The frontend production build (`npm run build` in `frontend`) passed. The login page rendered at localhost:5173 and an empty submission triggered required-field validation. The authenticated dashboard and live API responses have not yet been tested.

### Remaining work
The dashboard is an initial milestone, not the complete frontend. Employee, department, leave, attendance, AI HR and billing interfaces remain to be implemented and tested. The existing Vite server was already running at port 5173; a second dev server was blocked by its lock.

### Git
The frontend was previously untracked. Its first commit captures the pre-existing frontend files as well as this dashboard change. Environment files are excluded.

## Employee Directory - December 2026

Added a role-gated employee directory to the authenticated dashboard. It loads employees and departments, supports search and department filtering, and provides create and edit forms using the existing employee API. Refresh, loading, validation and error states are included.

### Verification
In `frontend`, `npm run build` passed. `npm run lint` reported 0 errors and 1 React hooks warning on the initial directory load effect; the state updates occur after the API requests. Authenticated UI and live create/edit flows have not yet been tested.

### Remaining work
Department, leave, attendance, AI HR and billing interfaces remain to be implemented and tested. The employee API does not currently support clearing an existing department or joining date through the update form.

## Department Management - December 2026

Added department listing, creation and renaming to the role-gated employee area using the existing department API. Saving refreshes the employee directory and dashboard counts. The API has no department delete endpoint, so no delete action is shown.

### Verification
`npm run build` passed in `frontend`; `npm run lint` reported 0 errors and the same 1 directory-load warning. Authenticated UI and live department create/rename flows have not yet been tested.

### Remaining work
Leave, attendance, AI HR and billing interfaces remain to be implemented and tested.

## Leave Management - December 2026

Added a personal leave section for authenticated users to request leave, see status and review notes, and cancel pending requests. HR roles can view the team list and approve or reject pending requests with an optional note. The team view excludes the user's own requests from review and refreshes after personal leave changes. API errors, loading states and basic form validation are shown.

### Verification
In `frontend`, `npm run build` passed; `npm run lint` reported 0 errors and 3 React hooks warnings on initial load effects (employee directory and the two leave views). Authenticated UI and live submit, cancel and review flows have not been tested.

### Remaining work
Attendance, AI HR and billing interfaces remain to be implemented and tested. Verify all authenticated flows against a test tenant.

## Invitation Acceptance - December 2026

Added an invitation acceptance form from sign-in. It collects a token and password, checks confirmation and calls the existing registration endpoint. On success it returns the tenant ID and email to the sign-in form; no automatic login is assumed.

Added workspace section links for Overview, People (HR roles) and Leave, with anchors on their corresponding sections.

### Verification
In `frontend`, `npm run build` passed and `npm run lint` reported 0 errors and 3 existing React hooks warnings. In the browser, the invitation form opened, required-field and password-mismatch validation worked, and Back to sign in returned to login. Live registration with a valid invitation was not tested.

### Remaining work
Test authenticated flows and registration against a test tenant. Attendance, AI HR and billing have no implemented backend modules yet; their interfaces remain to be implemented and tested once contracts are available.

## Workspace Creation - December 2026

Added a workspace creation form from sign-in for the existing tenant endpoint. It collects company and owner details, checks password confirmation, and returns the new tenant ID and owner email to sign-in without automatically logging in.

### Verification
In `frontend`, `npm run build` passed. `npm run lint` reported 0 errors and 3 React hooks warnings. In the browser, the creation form opened, required-field validation worked, and Back to sign in returned to login. A live workspace creation and the success handoff were not tested; no workspace was created.

### Remaining work
Test the complete creation flow against a test tenant. Attendance, AI HR and billing still need backend contracts and interfaces.

## Invitation Creation - December 2026

Added an HR-only invitation form in the People section using POST /auth/invitations. Role choices follow the backend's inviter permissions. The form displays the returned one-time token and expiry, with guidance to share it securely; the current backend does not send email automatically.

### Verification
In `frontend`, `npm run build` passed and `npm run lint` reported 0 errors and 3 existing React hooks warnings. The authenticated form and live invitation flow were not tested; no invitation was created.

### Remaining work
Test invitation creation and registration end to end against a test tenant. Add a production delivery mechanism for invitations when the backend supports it. Attendance, AI HR and billing still need backend contracts and interfaces.

## Employee Status UI - December 2026

Added a separate status control to the employee edit view for ACTIVE, ON_LEAVE and EXITED. It uses PATCH /employees/:id/status and updates the directory and overview after success. The control notes that this changes the employee record, not login access or leave requests.

### Verification
In `frontend`, `npm run build` passed and `npm run lint` reported 0 errors and 3 existing React hooks warnings. The authenticated UI and live status update were not tested; no employee status was changed.

### Remaining work
Test status changes and error states against a test tenant. Attendance, AI HR and billing still need backend contracts and interfaces.

## Backend Integration Verification - December 2026

The frontend uses the configured API base URL, defaulting to localhost:3000/api. The existing backend health and database endpoints responded successfully.

Verified workspace creation, owner and invited employee sign-in, department and employee creation/edit/status, invitation registration, and leave submission and approval against a separate local test database and backend. No real emails were sent.

Added a refresh action to My leave requests. After an owner approved a pending request, refreshing the employee list updated its status and overview count. Frontend production build passed.

Remaining: invitation delivery needs a production mechanism. Attendance, AI HR and billing still need backend contracts and interfaces. Browser reload currently clears the in-memory session.


## Phase 1 — Auth and tenant hardening (27 December 2026)

Added hashed database-backed sessions with 15-minute access tokens, seven-day absolute refresh expiry, atomic refresh-token rotation and revocation. JWT validation now requires a live session and the current active user and role. Refresh cookies use HttpOnly, SameSite=Lax and Secure in production. The frontend restores authentication through the refresh endpoint and stores access tokens only in memory. Logout revokes the matching session. Configured explicit frontend origins, origin validation for cookie operations, and a bounded single-process IP rate limiter for login, registration, refresh and workspace creation. Added tests for session rotation, replay, expiration, revocation, current roles and throttling, and a dedicated two-tenant live API test.

**Validation:** GitHub Actions [run 52059214760](https://github.com/kushagrad-dev/peopleOS/actions/runs/52059214760) passed on commit `470f300`: Prisma validation/generation, all four migrations on disposable PostgreSQL 16, 8 Jest suites / 39 tests, backend build, the real API integration test (tenant isolation, invitations, RBAC, refresh rotation, revocation), and frontend build. The first run exposed the ESM ConfigService/Jest compatibility issue; isolated the dependency in the unit test and reran successfully. Browser reload and multi-tab behavior still require manual or browser automation. npm reported 7 existing backend dependency vulnerabilities (3 moderate, 4 high); review before production. Existing sessions and previously issued JWTs without a session ID will require re-login after migration. RLS, distributed rate limiting, cross-tab/browser session race testing, cleanup of expired session rows and production deployment remain pending. Invitation email delivery and account recovery remain separate work.

Run only against an isolated local PostgreSQL database with test in its name:
```bash
npm ci
npx prisma generate
npm run build
npm test -- --runInBand
# Set PEOPLEOS_TEST_DATABASE_URL to a fresh local synthetic test database first.
DATABASE_URL="$PEOPLEOS_TEST_DATABASE_URL" npx prisma migrate deploy
npm run test:integration
cd frontend && npm ci && npm run build
```

Migration is additive. Do not run the integration suite against real HR records. In production, configure HTTPS FRONTEND_ORIGINS, a unique high-entropy JWT_SECRET, same-site frontend/API deployment and proxy-aware distributed throttling. A new login is required after upgrading from legacy tokens. RLS is deliberately not activated on the shared schema until every workflow has a tested tenant-scoped database transaction and non-owner runtime role.


## Phase 1 browser regression — 27 December 2026
Added automated Chromium testing for live sign-in, reload, simultaneous tab restoration, HttpOnly cookie behavior, isolated browser contexts and cross-tab sign-out. Web Locks serialize refresh cookie changes in supporting browsers, and BroadcastChannel clears other tabs after explicit login/logout. Auth tokens remain in memory. The test uses synthetic records and disposable PostgreSQL. CI execution pending for this commit; browsers without Web Locks/BroadcastChannel still need compatibility testing.


## Phase 1 database isolation — 27 December 2026
Implemented forced RLS on Tenant, User, Department, Employee, Invitation, LeaveRequest and AuthSession. Scoped application operations use Prisma interactive transactions with bound transaction-local settings; login/onboarding/refresh bootstrap selects are narrowly scoped, and mutation requires tenant context. The public database health endpoint now runs SELECT 1 instead of enumerating companies. Production startup rejects superuser, RLS bypass and table-owner roles. CI provisions an isolated least-privilege role and asserts direct unscoped reads are empty, cross-tenant writes fail, token bootstrap scope is read-only and context does not persist outside a transaction.

Deployment: apply migrations using a separate migration-owner connection, provision runtime role with ops/create-runtime-role.sql and an independently assigned password, configure DATABASE_URL to the runtime role, and configure the frontend origins. Do not apply production migrations without backup and staging verification. Local development using a database superuser may bypass RLS, so use the restricted role to exercise the policies. Browser and RLS CI results pending for this milestone.


### Phase 1 acceptance — 27 December 2026
GitHub Actions [run 52061011047](https://github.com/kushagrad-dev/peopleOS/actions/runs/52061011047) passed on `a042d12`: Prisma validation and migrations, restricted database role provisioning, 8 Jest suites / 39 tests, backend build, real PostgreSQL API and RLS integration, frontend build, and live Chromium regression. Phase 1 development acceptance is satisfied. Chromium was tested; Firefox, Safari and browsers without Web Locks/BroadcastChannel are not verified. Distributed throttling, dependency vulnerability remediation, expired session cleanup, account recovery, email delivery, staging and production operations remain follow-up work.


## Phase 2 — Employee and department audit trail — 27 December 2026
Added append-only tenant-scoped audit events for employee creation, edits and status changes, and department creation and renaming. Audit writes share the business transaction and record actor ID, entity ID, action and changed field names, not sensitive values. The owner/admin-only GET /api/audit endpoint returns the most recent 100 events. Added forced RLS, restricted runtime grants and integration checks for access, tenant isolation and denial of deletion. CI verification pending. Audit UI, archive workflow and remaining Phase 2 regression tests are next.


### Phase 2 archive implementation — 27 December 2026
Audit foundation CI [52061397067](https://github.com/kushagrad-dev/peopleOS/actions/runs/52061397067) passed. Added a reversible archive for EXITED employees: ordinary directories exclude archived records, archived records cannot be edited, and restore retains EXITED status. Records and leave history remain intact; archive is not an account suspension or deletion. New leave requests from exited/archived employees and invitation registration against exited/archived profiles are blocked. Invitation-created/linked employee profiles are now audited. Migration and regression verification pending.

### Phase 2 UI and regression — 27 December 2026
Added current/archived directory controls, explicit confirmation for archive/restore, and owner/admin read-only audit history. Browser coverage extends real Chromium testing to employee creation, editing, status, archive/restore, department creation, audit history and employee access restrictions. CI pending. Hard deletion is deliberately excluded to preserve historical HR records.

First expanded browser CI [52064302047](https://github.com/kushagrad-dev/peopleOS/actions/runs/52064302047): all backend and build checks passed; Chromium timed out locating the status dropdown by exact label. Added a specific accessible name and updated the locator. Rerun pending.

### Phase 2 acceptance — 27 December 2026
GitHub Actions [run 52064621920](https://github.com/kushagrad-dev/peopleOS/actions/runs/52064621920) passed on `d259847`: Prisma validation and migrations; restricted-role PostgreSQL; 8 Jest suites / 42 tests; backend build; two-tenant API integration (archive/restore lifecycle, cross-tenant rejection, protected audit listing and append-only runtime grants); frontend build; real Chromium employee and department creation/editing, status change, archive/restore, audit history, invited employee role visibility and Phase 1 session regression. The initial browser selector failure was corrected with an explicit accessible label. Phase 2 development acceptance is complete. No production data was changed. Remaining improvements: separate account offboarding/suspension workflow, audit pagination/retention policy, Firefox/Safari verification, and deployment hardening. Next: Phase 3 leave balances, policy and notification workflows.


## Phase 4 — Virtual HR assistant foundation — 27 December 2026
Started Phase 4 at the user's request; Phase 3 leave balances/policies/notifications are not marked complete. Added tenant-published text policies, PostgreSQL full-text retrieval and source excerpts. Added explicit self-leave and HR aggregate read tools; role and tenant checks are independent of any model. Optional OpenAI Responses synthesis is off by default and requires deployment configuration, workspace owner opt-in, and per-question opt-in. Only question and selected policy excerpts are sent; no employee or leave records or write tools. Provider failure falls back to excerpts. Added single-use, expiring leave drafts with an explicit authenticated confirm or discard endpoint; confirmation claims the draft and reuses normal leave submission in one transaction. Drafts are user- and tenant-scoped; no automatic decisions, payroll changes or approval actions. New tables use forced RLS and least-privilege grants. Backend implementation pending CI; UI and regression tests next. 

### Phase 4 assistant UI and regression — 27 December 2026
Added policy administration UI, source-grounded FAQ view, optional owner/per-question synthesis controls, self/HR summaries, and explicit leave preview/confirm/discard. Added browser checks against disposable PostgreSQL for publishing, retrieving, employee visibility and preview/confirmation. No API key is used in CI; external provider contract is mocked. Production model output quality and operational controls require staging verification.

### Phase 4 acceptance — 27 December 2026
GitHub Actions [run 52065578024](https://github.com/kushagrad-dev/peopleOS/actions/runs/52065578024) passed on `f278f0b`: Prisma validation/generation and migrations; restricted-role PostgreSQL; 9 Jest suites / 47 tests; real two-tenant API integration for policy isolation, RBAC, archival and draft confirmation/replay/discard; backend and frontend builds; real Chromium UI regression including policy publication/search, employee navigation restrictions, leave preview/confirmation and prior session/employee core tests. Optional OpenAI Responses integration tested with mock provider, no real key/data, no live model calls. Development acceptance is complete for the planned assistant MVP; not production certification. Remaining: external model staging/evaluation and privacy review, distributed limits, expired draft cleanup, semantic search and document ingestion beyond plain text, Phase 3 leave balance and notification logic, cross-browser testing and deployment. No production records changed.


## Phase 3 — Leave workflows — 27 December 2026
Implemented annual tenant-level allowances for existing paid leave types and inclusive UTC calendar-day balances, including cross-year accounting. Missing policy is explicitly unconfigured (no cap); unpaid leave has no cap. Pending and approved requests reserve days; rejection and cancellation release them. Shared submission logic covers normal and assistant-confirmed leave. A tenant transaction advisory lock serializes submissions, allowance updates and decisions to avoid simultaneous overbooking. HR assigns direct reporting managers; managers can see and decide only assigned employees' leave, while HR retains tenant-wide review. In-app notification events are written in the same transaction as leave changes and are recipient-scoped. Leave decisions, policy changes, reporting changes and submissions are audited without recording reasons in audit/notification payloads. Added forced RLS and restricted runtime grants for both new tables. UI: leave settings, balance year selection, direct-report review and notification list/read. Added real database and Chromium regression tests; CI pending, not yet accepted. No production data touched. Deliberate MVP limits: no statutory default, holidays/work schedules, accrual, carryover, part days, per-employee exceptions or email delivery; lowering an allowance does not revoke existing approvals, and may produce a negative balance. Manager changes apply to current reporting assignments.

### Phase 3 acceptance — 27 December 2026
GitHub Actions [run 52066633361](https://github.com/kushagrad-dev/peopleOS/actions/runs/52066633361) passed on `8d2a611`: Prisma schema/generation/migrations, restricted runtime role, 48 Jest tests, backend build, real PostgreSQL integration, frontend build and real Chromium. Integration covers cross-tenant policies and notifications, balance reservation and release, simultaneous requests with one remaining day, shared assistant confirmation balance check, direct-report manager versus unrelated and foreign manager access, rejection/approval and notification recipient ownership. Chromium covers configuring allowance, assigning a manager, employee balance and assistant submission, manager sign-in and approval, employee notification and mark-as-read, plus prior regressions. The first expanded integration run rejected a synthetic manager email containing spaces; corrected the fixture and reran all checks. Phase 3 development acceptance complete. No production data touched. Remaining workflow scope and production limitations are documented above.


## Phase 5 — Payroll preview — 27 December 2026
Added monthly effective-dated salary structures using bounded integer minor units with base pay, allowances and manually entered deductions; supported INR, USD, EUR and GBP totals remain separate. Current non-exited/non-archived employees joining by period end are eligible; missing salary blocks preview. Each tenant/month has one idempotent run with immutable line snapshots. Draft refresh atomically rebuilds lines and increments revision; approval requires the displayed revision, records reviewer and timestamp, publishes employee-only payslips, and is idempotent. Tenant transaction lock serializes payroll writes. Forced RLS, composite tenant foreign keys, restricted grants and draft-only RLS write policies prevent approved run/item modification through the runtime role. Salary values are not included in audit payloads or AI tools. Payroll administration is owner/admin only; all signed-in users can read only their own approved payslips. UI includes effective salary editing, preview, history, explicit confirmation and downloadable printable HTML payslips. No automated payment, tax advice or statutory calculation. Deliberate scope: no bank details, payment provider, jurisdiction-specific tax/contribution engine, leave or attendance proration, retrospective employee roster, corrections after approval or multiparty approval; a single owner can review/approve. Validate these before any real payroll use. Real PostgreSQL and Chromium tests added; CI pending. No production records touched.

### Phase 5 acceptance — 27 December 2026
GitHub Actions [run 52068396297](https://github.com/kushagrad-dev/peopleOS/actions/runs/52068396297) passed all application checks on `c5c5bc0`: Prisma schema/generation/migration; restricted PostgreSQL runtime role; 55 Jest tests; backend and frontend builds; real PostgreSQL integration; real Chromium regression. Integration verifies invalid monetary values, missing salary rollback, effective month selection, duplicate preview/approval concurrency, revision conflicts, immutable approved snapshots after salary edits, cross-tenant and role restrictions, separate currency totals, employee-only payslips and direct SQL denial of approved run updates and item insertion/deletion. Chromium verifies salary editing, preview, draft revision, human approval, employee payslip download and manager/employee privacy, plus prior phases. Initial browser check reached the download but asserted ordinary spaces against Intl nonbreaking currency spaces; the test now normalizes whitespace and the full rerun passed. Phase 5 development acceptance complete for payroll preview only. No production records changed and no payments were initiated. Remaining production limitations are documented above.


## Phase 6 — Subscription and product UI — 27 December 2026
Added Starter/Growth/Scale seat entitlements (50/250/1000 illustrative limits; no pricing). Tenant-scoped subscription and immutable event records use enforced RLS and restricted runtime grants. Each workspace defaults to Starter; a per-tenant transaction lock serializes seat-affecting employee writes with plan changes. Existing employees are retained when a plan drops or is cancelled; new active profiles and reactivation are blocked at capacity. The owner can select synthetic plans in non-production only; owners and admins may view usage. Synthetic provider events use raw-body HMAC, timestamp expiry, event ID deduplication and monotonically increasing version checks. Production ignores synthetic subscription records and disables sandbox changes. Added a role-based subscription screen, responsive dashboard width/spacing and focus visibility. Added separate API/migration/web images, private PostgreSQL/API networking, loopback-only Nginx, secure production origin configuration, metadata-only request logs and request IDs, health probes and a deployment runbook. No real payment or hosting provider, credential, price or production employee data was used. Attendance and richer onboarding remain outside the implemented roadmap.

### Phase 6 acceptance — 27 December 2026
[GitHub Actions run 52069423667](https://github.com/kushagrad-dev/peopleOS/actions/runs/52069423667) passed the application verification steps on `2aa91f5`: Prisma validation/generate/migrate, restricted-role setup, 59 Jest tests, backend and frontend builds, expanded PostgreSQL integration, Chromium regression, and a separate production-mode Docker smoke job. Integration exercises default seat entitlement, employee/manager authorization, incorrect signatures, event replay/conflicting IDs and stale versions, cross-tenant and unscoped SQL denial, fallback on cancellation, a two-request race for the last seat, and downgrade without deleting employees. Chromium selects a synthetic plan as owner, checks persistence through reload and confirms employee/manager billing UI absence. Docker builds all images, migrates disposable PostgreSQL, provisions the non-bypass runtime role and verifies web/API/database readiness and response headers. Capacity-edge invitation/reactivation and production browser authentication require further targeted tests. No external billing provider or live deployment was exercised. The local MVP phase is accepted; remaining production milestones stay unchecked in the roadmap.

## First local HTTPS deployment — 31 December 2026

Deployed GitHub main f694466 on Docker with a dedicated PostgreSQL volume, restricted runtime login, generated secrets and a loopback-only HTTPS proxy. Applied all 11 migrations. Verified database readiness with the local certificate. A Chrome test with a synthetic owner verified secure HTTP-only cookies, sign-in, reload and logout. It also exposed 404 responses from leave queries for an owner without an employee profile. Track this in integration. The browser used an isolated context accepting the self-signed certificate. No public deployment or changes to existing development databases.

## Integrate the local workspace features — 31 December 2026

Ported features from backup/local-main-20261231 at aaf56ee onto the GitHub main API and migration history. Retained the GitHub session rotation, employee archive and restore, reporting lines, confirmed assistant drafts, payroll review and billing sandbox. Two additive migrations extend the existing schema with authenticator fields, work calendars, attendance, leave charge snapshots, individual allowances, invitation revocation and audit details. Applied them to a disposable restore of the first deployment with a restricted runtime role. The migration path from the incompatible older backup database remains unsupported.

Integrated the Framer Motion workspace with the existing HR pages. Added owner profile linking, employee CSV preview and import, audited exports, calendar-aware leave, attendance, PDF payslips and session management. Owners without a profile now receive empty leave results and can link their profile in Settings. Preserved the separate HTML payslip option, role-scoped billing, and audit history.

Both builds and all 59 unit tests passed. The PostgreSQL integration suite passed, including import retries, calendar revisions, individual leave allowances, invitation seat release, authenticator enrollment and one-time recovery codes. Chrome passed the owner, employee and manager workflows, multi-tab sessions, approval, PDF and HTML downloads, billing and logout. Frontend lint exited successfully with ten React warnings about effects and date initialization. Live services, public hosting, payroll compliance and complete production acceptance remain open.

## Local deployment verification — 31 December 2026

Upgraded the running peopleos-release stack to b6c2cdb. All 13 migrations completed. The pre-upgrade synthetic owner could sign in, reload, visit all nine workspace pages at 1366 and 375 pixels, and sign out. Chrome reported no page errors, unexpected HTTP failures, visible alerts or horizontal page overflow. Verified the local TLS certificate with curl and confirmed database readiness. Removed the synthetic verification workspace and disposed of the separate migration test container. The local web, API and database containers remain running.

## Phase 7 dashboard, workspace search and dark theme — 31 December 2026

Added role-filtered workspace search, department, manager and leave breakdowns, linked employee details, persistent workspace theme and cancellable initial data requests. Both builds and frontend lint passed with zero warnings. Browser regression and accessibility checks follow after the workflow pages are integrated.

## Phase 8 employee lifecycle records and private files — 31 December 2026

Added profile records, onboarding and offboarding checklists, probation dates, performance review notes, HR-only document storage, offer and experience letter drafts, and grouped reporting lines. Built API and client, passed lint and verified database isolation, role permissions, checklist completion and multipart upload. Files are limited to 768 KB with a PDF signature check. Malware scanning and approved letter templates remain launch work.

## Phase 9 shift planning, attendance corrections and leave credits — 31 December 2026

Added monthly employee and HR reports, scheduled shifts with overlap prevention, correction requests with HR review, and audited earned leave accrual and carryover posting. Extra hours compare worked and scheduled totals and exclude open shifts. HR initiates credits. Both builds, lint and integration passed including rejection of duplicate shifts, self-approval and duplicate monthly credits.

## Phase 10 reviewed policy imports and assistant controls — 31 December 2026

PDF, Markdown and text drafts are extracted locally before HR review. Added page-scoped question history, HR metrics CSV and an atomic monthly tenant limit on optional model requests. Both builds, lint and five assistant tests passed. AI stays off by default. No external provider credentials were configured. Live evaluation, semantic retrieval, provider cost reconciliation and generated management reports remain open.

## Phase 11 monthly payroll adjustments and review snapshots — 31 December 2026

Added calendar-day base proration, one-time bonus, reimbursement, manual deductions and signed corrections with a required reason. Saving an adjustment rebuilds an open preview and increments its revision. Tests verify leap-year calculations, currency checks and approved-run rejection. Both builds, lint, 60 unit tests and the integration suite passed. Automatic statutory calculations, full and final settlement, compliance review and fund transfers remain outside the verified preview.

## Phase 12 local email delivery and account recovery — 31 December 2026

Added invitation delivery, email preferences, leave decision messages, sign-in reminders, expiring one-use password reset codes and session invalidation. Local SMTP captures synthetic mail in a loopback Mailpit inbox. Verified account reset, code replay rejection and old-session invalidation using a disposable mailbox and database. No external messages sent. External SMTP, delivery retries and scheduled reminders remain open.

## Phase 13 gated Stripe test billing and dependency updates — 31 December 2026

Added optional hosted test checkout, customer portal, trial duration and verified subscription event handling. Server configuration selects price IDs, verifies customers and reloads provider state. No provider keys were configured. Live billing, final pricing, refunds, provider acceptance and a platform-wide admin UI remain open. Updated the package locks and Prisma configuration dependencies. Both npm audits reported zero findings. Both builds, frontend lint, 62 tests and the real API suite passed.

## Phase 14 encrypted backups, restore drills and release checks — 31 December 2026

Local Docker now runs a daily encrypted backup job, captures a pre-upgrade snapshot, rotates logs and checks backup age and schema readiness. Verified a restore of the 13-migration release to a disposable, network-isolated PostgreSQL instance. Added operator status output and cross-engine CI checks. Public hosting, managed databases, external alert delivery and hosted deployment credentials remain unconfigured.

## Phase 15 shared rate limits, accessibility fixes and local release verification — 1 January 2027

Moved request counters into PostgreSQL, keyed by a digest of action and client address. The Compose API trusts one Nginx hop. Added a preview privacy notice, improved text contrast and switched payslip tests to download streams. Added a concurrent reset limit check and a 40-request overview sample at concurrency five. This sample cannot establish production capacity.

Both builds, frontend lint, 62 unit tests and restricted database integration tests with and without test mail passed. The employee, manager and owner workflow passed in Chrome, WebKit and Linux Firefox. Local macOS Firefox could not open its profile, so the Firefox test used the Playwright Docker browser with loopback forwarding. Hosted CI remains unverified.

Upgraded the HTTPS release to 19 migrations. Verified sign-in, nine pages at 375 and 1366 pixels, PDF policy text extraction and logout using a temporary workspace. No horizontal overflow appeared and automated axe checks reported no violations on the nine desktop pages after the contrast fix. Removed the test workspace and restored a fresh encrypted snapshot in isolation with 19 migrations and one original workspace. Verified frontend, API and Mailpit availability. See ROADMAP.md for open release conditions.

## Suspend linked accounts on exit and add audited shift changes — 1 January 2027

Offboarding now revokes active sessions, clears reset codes and stops email notices. Owners can reactivate accounts suspended by this workflow, while prior manual suspensions remain in force. Added revision checks, overlap checks and cancellation history to monthly schedules. Both builds, frontend lint, 62 unit tests and the isolated database workflow passed. The initial test attempted a status change after owner logout and correctly received 401. The revised test verifies offboarding before logout.

## Screen employee PDFs and automate defensive release checks — 1 January 2027

Added time-limited PDF parsing in worker threads for uploads and downloads, static PDF restrictions, stricter browser headers, least-privilege database startup checks and a read-only API container. Added npm run security:check and weekly CI configuration. Builds, lint, 62 unit tests, database and file integration tests and both dependency checks passed locally. PDF screening is a format policy, not antivirus. Hosted CI and the deployed checks are tracked separately.

## Add regional calendars, opt-in monthly credits and scheduled reminders — 1 January 2027

Added versioned regional calendars with workspace fallback, employee assignments and annual opt-in rules for earned leave. A 15-minute worker checks eligible scopes using the restricted database role. It shares the daily digest claim with sign-in and releases it on failed delivery. Exit stops further credits. Test coverage includes concurrent credit and reminder workers, disabling rules, regional holiday charging and browser shift edits. Chrome and the extended isolated database suite passed, with 600 overview requests at concurrency five and a 47 ms p95 on this machine.

## Read English policy scans on device before HR publication — 1 January 2027

Bundled the English model and worker locally. WebAssembly execution is scoped to the worker response. Import extracts up to five image-only pages in a PDF and leaves text in the HR review form. Verified a synthetic canvas PDF through the deployed HTTPS release and the Chromium regression. Build, lint and dependency checks passed. OCR can make transcription errors, particularly on mixed layouts.

## Record release checks and add scheduled CI and launch checklist — 1 January 2027

Deployed 21 migrations and verified five healthy services, job index freshness, encrypted recovery in a disposable database and the original workspace after test cleanup. Chrome, WebKit and Linux Firefox passed the shift workflow and payslip regressions. Checked nine owner pages at phone and desktop widths and automated desktop accessibility rules. The API suite passed with and without Mailpit. CI is configured for captured mail and a weekly extended run. Added the owner decision checklist in docs/LAUNCH.md. No remote push, external provider activation or public deployment was performed.

## Phase 16 account protections and private error handling — 1 January 2027

New passwords require 12 characters and pass common-pattern checks with optional local SHA-256 denylist support. Owners enrolled in MFA can require enrollment for administrators and HR. Added graduated delays, sign-in alerts at five failed passwords, 30-minute server inactivity limits, origin checks on production login and redacted internal errors. Builds, lint, 64 unit tests and isolated integration passed. The final error filter is included in the next full regression.

## Phase 17 protect records and scan attachments — 1 January 2027

Notes and attachments now use authenticated encryption with workspace, employee, record and field binding. Added scoped key rotation and owner-only redaction of expired contents, disabled by default. Uploads stay in memory pending ClamAV and PDF checks, with failures blocking storage or download. Verified the isolated API with a local scanner, record confidentiality, 65 unit tests and the signed local audit checkpoint. The initial release contains zero audit rows. The checkpoint needs separate protection against loss of the host.

## Phase 18 automate dependency checks and add the security dashboard — 1 January 2027

Added owner and administrator metrics, tenant access tests, source and secret pattern checks, weekly dependency proposals and CI package reports for API and web images. Local source checks, both npm audits, builds, lint, unit tests and integration passed. Scans found fixable high or critical package findings in older images. Updated and pinned bases, patched Alpine packages and removed the runtime npm installation. Web rescan passed. Final image verification follows deployment.

## Phase 19 isolate hosting environments and gate releases — 1 January 2027

Added staged and production Compose overlays with Caddy-managed TLS, secret and endpoint checks, resource limits, health gating, versioned image IDs, backup before upgrade and explicit compatible-schema rollback. Validated Caddy and both environment configurations with temporary secrets, including rejection of HTTP origins. Both rebuilt application images passed the fixable high and critical package check. No public release or external DNS change.

## Phase 20 bound database work and queue decision mail — 1 January 2027

Added a bounded Prisma connection pool, scoped indexes, cursor pagination for audit events, directory display pages, compressed static assets and caching for versioned bundles. Overview now derives totals from one grouped query. Decision notices use durable PostgreSQL claims with bounded retries. Kept sensitive API responses uncached and avoided an additional Redis service. Builds, lint, 65 unit tests and the isolated API workflow passed. Additional cursor checks run in the final suite.

## Phase 21 add internal metrics, operational dashboards and recovery checks — 1 January 2027

Prometheus configuration and seven rules validated with promtool. Added the loopback Grafana dashboard, an internal aggregate metrics listener, monitoring checks and incident response documentation. Extended the restore drill to reject unfinished migrations and missing tenant isolation settings. The isolated restore of the previous release passed. Final release checks follow.

## Phase 22 gate deployments and produce release evidence — 1 January 2027

Added CI validation for migration drift, coverage floors based on the measured unit baseline, release notes, checksums, CycloneDX inventories and scheduled encrypted recovery drills. Manual hosted jobs require enabled dedicated runners, with staging preceding production. Fixed an unmodeled audit index and stale backup process by tying container recreation to the script digest. Verified zero schema drift, both hosted configurations, 65 unit tests at 34.53 percent line coverage, 24-migration recovery, active monitoring and security checks. No GitHub job or hosted deployment was run.

## Phase 23 improve session warnings, resilient reads and workspace onboarding — 1 January 2027

Added a cross-tab session activity signal, inactivity warning and extension, bounded GET-only retries, request timeouts, root error fallback, loading skeleton, larger phone controls and initial owner setup links. Builds, lint and all three browser workflows passed, including the Chrome clock simulation and a 375-pixel settings layout check.

## Phase 24 verify the local release and document operator handoff — 1 January 2027

Generated an index of 102 endpoints with a CI freshness check, expanded integration coverage, removed an unused frontend dependency and added workspace, hosting and security guides. The isolated web bundle rollback rehearsal passed. Rebuilt the local HTTPS release, verified both application image gates, navigated nine pages at desktop and phone widths, checked desktop accessibility, imported a PDF and logged out. Removed the synthetic workspace. Local preflight, seven monitoring rules and the encrypted restore drill passed with 24 migrations. See docs/SECURITY.md for scope and docs/LAUNCH.md for hosted and human acceptance work.

## Phase 25 simplify sign-in and expand team insights — 1 January 2027

Added company-only sign-in links, visible password checks and clearer error recovery. Deferred security settings code until needed. Added job and status breakdowns, capped search work and grouped reporting by manager ID in one pass. Frontend lint and production build passed.

## Phase 26 guard payroll approvals and improve offline policy answers — 1 January 2027

Added stale draft detection, calendar and amount validation, indexed monthly adjustments, payslip counts and attributed offline excerpts. Added 20 unit cases and a real database regression for salary changes before approval. All 85 unit tests passed with 35% backend line coverage. Integration passed with isolated PostgreSQL and Mailpit. Both builds and lint checks passed.

## Phase 27 verify demo data, payslip access and hosted configuration — 1 January 2027

Added a repeatable local-only demo script, tested it twice and verified the populated workspace at phone width. Reviewed a draft without approval. Confirmed all nine pages at two widths, automated desktop accessibility checks and PDF import. Raised backend line coverage from 34.53% to 40.07% across 105 passing unit tests. The real API integration generated and parsed a one-page payslip and denied unrelated access. Both hosted configuration suites, both image package gates, local preflight, 28 audit entries and seven monitoring rules passed. The encrypted snapshot restored two workspaces, ten profiles and 24 migrations. Only the local Docker release was deployed.

## Phase 28 prepare the Vercel frontend and Render API routing — 1 January 2027

Added an isolated static deployment build with public sample analytics when the API is unavailable. Live builds accept a validated Render hostname and keep cookie paths under /api. Verified lint, build and Vercel dry run. Only static files and deployment configuration are selected for upload.

## Phase 29 publish Vercel preview and prepare Render database provisioning — 1 January 2027

Published the sample frontend from 7330c3b at https://peopleos-kushagrad.vercel.app and verified HTTP 200, interactive charts, no API requests and no credential fields at 375px and 1366px. Verified the connected frontend build locally without publishing it. Checked render.yaml against the Render schema and tested the scoped database bootstrap twice with a non-superuser owner on a disposable PostgreSQL 16 database. All 24 migrations applied. The Render API and database still require Render authorization.

## Phase 30 connect Vercel to Render and verify hosted sessions — 1 January 2027

Published the reviewed API source to the private deploy/peopleos-render branch at 17fdfee. Deployed a free Singapore Render Node 24 service and dedicated PostgreSQL 16 database. Applied migrations and verified restricted runtime login, then closed external database access. Promoted the connected Vercel build after both health endpoints passed. Verified synthetic registration, sign-in, browser reload and logout on the public alias. Local data was not uploaded. The free database reports expiry on 31 January 2027 at 08:10 UTC. See docs/VERCEL_RENDER.md for limitations and recovery notes.

## Phase 31 apply PeopleOS branding across the website and browser icons — 1 January 2027

Replaced the default favicon with a custom indigo P and mint dot. Updated the shared sign-in, registration, invitation and workspace branding. Frontend lint and production build passed. Deployed to the existing Vercel alias and verified all four hosted icon files against the local files as well as sign-in at 375px and 1366px and registration in Chrome.

## Phase 32 back up Render and rehearse the PostgreSQL migration — 1 January 2027

Created a private encrypted SQL archive of the hosted database and verified restoration with a non-superuser owner in an isolated PostgreSQL 16 container. Confirmed one workspace and one account, 24 completed migrations, 23 enforced row policies at table level and scoped runtime visibility. Removed temporary external access and verified the live health response. Render remains active. Neon Singapore free provisioning requires account-owner Marketplace terms acceptance before cutover.

## Phase 33 switch hosted PeopleOS database to Neon Singapore — 1 January 2027

Provisioned the free Neon PostgreSQL resource in Singapore. Rehearsed a transactional restore, paused the API for a fresh encrypted export and verified 25 tables, 31 rows and 24 migrations at cutover. Preserved the application keys and verified restricted owner-account access. Updated only the Render service secret file and redeployed the same backend revision. Verified the existing account through Vercel in Chrome, including refresh and logout, then confirmed the new session and revocation in Neon. Left the previous Render database intact with external access closed. No live replication is configured.

## Phase 34 record a narrated PeopleOS product walkthrough — 1 January 2027

Recorded a 2 minute 43 second Chrome walkthrough against a separate local sample workspace and removed that workspace after verification. Exported the 1440 by 900 MP4 with English synthetic narration, embedded captions and 14 chapters to Downloads. Verified full video and audio decoding. The subtitle transcript is included here. The invitation remains unsent and payroll is a draft.

## Phase 35 prepare the public repository and demo guide — 1 January 2027

Added live demo instructions, evaluation limits and links to the walkthrough and hosting notes. Checked main, remote branches and the six pull request heads. Reviewed four history scan matches as fixtures or documentation. All 105 unit tests and tracked-file checks passed. Local credentials, snapshots, editor files and the local backup branch are excluded from the push.

## Phase 36 Stabilize scanned policy browser regression — 1 January 2027

The main push reached GitHub but Chromium timed out on scanned policy text. Replaced browser-specific PDF rendering with a fixed synthetic raster PDF. Report import errors and unexpected OCR text separately. Local Chrome passed against a fresh isolated PostgreSQL database.

## Phase 37 Support policy PDF import in older browsers — 1 January 2027

The fixed fixture exposed a PDF import error in CI. Load the matching PDF.js compatibility reader and worker for browsers without Map.getOrInsertComputed. Frontend build and local Chrome regression passed.
