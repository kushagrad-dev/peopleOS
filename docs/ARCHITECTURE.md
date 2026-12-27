# Architecture Notes

## Initial architecture
Start as a modular monolith. This reduces deployment and operational complexity while preserving clear module boundaries; services can be extracted later only when there is a measured need.

## Planned modules
- `auth`: authentication, sessions/tokens
- `tenants`: organization onboarding, tenant context
- `employees`: employee directory and profiles
- `leave`: leave balances, requests, approvals
- `attendance`: attendance records and exceptions
- `payroll`: salary structures, payroll previews, payslips
- `assistant`: policy-grounded chat and tool orchestration
- `notifications`: email and in-app events
- `audit`: audit trail for sensitive operations
- `billing`: plans, subscriptions, entitlements

## Multi-tenancy decision
Initial planned model: shared PostgreSQL tables with a `tenant_id` column, tenant-aware indexes/unique constraints, and PostgreSQL Row-Level Security (RLS) as a defense-in-depth boundary. Tenant identity must be resolved from verified auth/session context—not trusted directly from a user-supplied body or header. Every tenant data access should be scoped.

## Security baseline
- Least privilege and role/permission checks.
- Tenant isolation and tests for cross-tenant denial.
- Secrets only in environment/secret manager.
- Audit sensitive mutations.
- AI tool calls must reuse authenticated user/tenant permissions.
- Human confirmation for payroll release and high-impact changes.

## Current code
The API includes PostgreSQL/Prisma, authentication, tenants, employees, departments and leave workflows. Business queries use authenticated tenant context. The Phase 1 hardening branch adds short-lived access tokens, database-backed refresh sessions, cookie-based restoration, origin checks and single-process request limiting. The RLS migration enables and forces tenant policies on all seven tenant-owned tables. Business operations execute with transaction-local tenant context, and token bootstrap lookups have SELECT-only hash policies. Production requires a non-owner, non-bypass runtime role; migrations use a separate privileged connection. Database policies protect against omitted tenant filters, not arbitrary SQL execution by the trusted application role. PostgreSQL integration and browser verification are required before release.
