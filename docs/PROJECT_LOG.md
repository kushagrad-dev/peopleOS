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
**Status:** Implemented, compiled and API tested. Git commit and push pending.

### What was implemented
1. Installed `class-validator` and `class-transformer`.
2. Configured a global ValidationPipe in `src/main.ts`.
3. Enabled whitelist to reject undeclared request properties.
4. Enabled forbidNonWhitelisted to reject unexpected properties.
5. Enabled transform for DTO transformation.
6. Created RegisterDto for registration request validation.
7. Created LoginDto for login request validation.
8. Added validation for tenant ID, full name, email and password.
9. Updated AuthController to use RegisterDto and LoginDto.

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

### Remaining work
- Add DTO validation to employee and department APIs.
- Replace unrestricted registration with an invitation-based onboarding workflow.
- Implement login rate limiting.
- Add automated validation tests.
- Review authentication security before production deployment.

### Git
- Commit: Pending.
- GitHub push: Pending.
