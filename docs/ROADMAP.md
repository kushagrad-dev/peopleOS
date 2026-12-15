# Roadmap

## Phase 0 — Foundation (started)
- [x] Repository scaffold and documentation
- [x] Product brief and architecture choices
- [x] NestJS health endpoint skeleton
- [ ] Install dependencies and verify runtime

## Phase 1 — Tenant + Auth
- [ ] Prisma/PostgreSQL setup and first migration
- [ ] Tenant/company creation
- [ ] Authentication and role model
- [ ] Tenant context and isolation tests

## Phase 2 — Employee Core
- [ ] Employee CRUD with tenant scoping
- [ ] Departments/designations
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
- [ ] React dashboard and employee portal
- [ ] Billing provider integration
- [ ] Docker, CI, deploy, observability
