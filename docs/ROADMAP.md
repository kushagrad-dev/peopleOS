# Roadmap

## Phase 0 — Foundation
- [x] Repository scaffold and documentation
- [x] Product brief and architecture choices
- [x] NestJS health endpoint skeleton
- [x] Install dependencies and verify runtime

## Phase 1 — Tenant + Auth
- [x] Prisma/PostgreSQL setup and first migration
- [x] Tenant/company creation
- [x] Authentication and role model
- [x] Tenant context and initial isolation tests (prior manual and unit verification)
- [x] Refresh sessions, logout and single-process rate limiting (API and unit tests passed; browser verification pending)
- [x] Run the two-tenant PostgreSQL integration suite (GitHub Actions, 27 December 2026)
- [ ] Database-level RLS and least-privilege database role (implemented; CI verification pending)

## Phase 2 — Employee Core
- [ ] Employee CRUD with tenant scoping (create/read/update/status implemented; archival/delete pending)
- [x] Departments/designations (job title field)
- [ ] Audit trail for changes

## Phase 3 — Leave workflows
- [ ] Leave types and balances
- [ ] Employee request and manager decision
- [ ] Notification events and workflow tests

## Phase 4 — Virtual HR assistant
- [ ] Company policy knowledge ingestion
- [ ] Retrieval with tenant filtering
- [ ] Permission-checked read tools
- [ ] Confirm-before-write workflow

## Phase 5 — Payroll preview
- [ ] Salary structures and calculations
- [ ] Payroll run preview and review
- [ ] Idempotency and transactional tests
- [ ] Payslip generation; no automated disbursement initially

## Phase 6 — Subscription + product UI
- [ ] Plan/entitlement model
- [x] React dashboard and employee portal (core workflows; polish and regression testing pending)
- [ ] Billing provider integration
- [ ] Docker, CI, deploy, observability
