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
The API includes PostgreSQL/Prisma, authentication, tenants, employees, departments and leave workflows. Business queries use authenticated tenant context. The Phase 1 hardening branch adds short-lived access tokens, database-backed refresh sessions, cookie-based restoration, origin checks and single-process request limiting. The RLS migration enables and forces tenant policies on the tenant-owned tables (ten after the Phase 4 migration). Business operations execute with transaction-local tenant context, and token bootstrap lookups have SELECT-only hash policies. Production requires a non-owner, non-bypass runtime role; migrations use a separate privileged connection. Database policies protect against omitted tenant filters, not arbitrary SQL execution by the trusted application role. PostgreSQL integration and browser verification are required before release.


## Phase 4 assistant boundary
Published text policies are employee-visible, with HR-only publish/edit/archive and tenant-scoped PostgreSQL full-text retrieval. Evidence comes from the top three matching policy excerpts; English lexical search is not semantic retrieval. The default is extractive and does not contact a model. Optional server configuration `PEOPLEOS_AI_ENABLED=true`, `OPENAI_MODEL` and `OPENAI_API_KEY` must be set only through environment/secret manager; owner workspace opt-in and explicit question opt-in are also required. Requests contain only selected policy excerpts and the user question, with storage disabled in the provider request. Never put private employee information in published policies or opt-in questions. The provider receives no database tools and cannot authorize or execute actions. Generated answers are advisory with source excerpts; failures degrade to local retrieval. Live provider evaluation and data processing review remain required before rollout. Explicit read endpoints check authenticated role and tenant. A leave preview is persisted with a 15-minute expiry; a separate authenticated confirmation atomically consumes the user-bound draft and submits through the same leave logic as the normal API. No automatic employment/payroll decisions, no arbitrary tool execution. RLS covers both new tables; user scoping is enforced in the application. Expired draft cleanup and distributed request limiting remain operational work.


## Phase 6 subscription boundary

The subscription and billing-event tables use forced tenant RLS. Seat entitlements apply to non-archived, non-exited employee profiles. A per-tenant transaction lock serializes profile creation, invitation profile creation, status/archival changes and synthetic subscription events. Starter/Growth/Scale seat caps are 50/250/1000, illustrative only; no prices are specified. Cancelled or past-due subscriptions fall back to Starter; downgrades preserve existing records, but block creation or reactivation beyond the limit. Owners alone can change synthetic plans; owners and admins may view usage. Signed synthetic provider events validate the raw body and short-lived timestamp, serialize per tenant, deduplicate by event ID, and reject stale versions; records cannot be modified by the runtime role. Production ignores sandbox subscriptions and rejects synthetic changes. No external billing provider or payment credentials are configured.

Production-mode containers use the restricted RLS database role, separate migration process, HTTPS-only allowed origins, secure session cookies, private database/API networking, health probes and request metadata logs. External TLS termination, distributed rate limits, monitoring alerts, backup drills, privacy/security reviews and real hosting are separate go-live requirements. See [deployment guide](DEPLOYMENT.md).
