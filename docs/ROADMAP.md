# Roadmap

## Local integration update — 31 December 2026

The current checkout extends the accepted phase baselines below. It includes the local HTTPS deployment, workspace navigation, authenticator and session controls, owner profile linking, invitation reservations and revocation, employee CSV import and exports, attendance, calendar-aware leave with individual allowances, policy revision numbers and PDF payslips. GitHub main remains the migration lineage. The older backup branch uses a different database schema and cannot be applied to this volume.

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
- [x] Refresh sessions, logout and single-process rate limiting (API, unit and live Chromium tests passed)
- [x] Run the two-tenant PostgreSQL integration suite (GitHub Actions, 27 December 2026)
- [x] Database-level RLS and least-privilege database role (restricted-role CI passed)
- [x] Chromium session regression (login, reload, concurrent tabs, cookie privacy and logout)

Phase 1 development acceptance: complete on 27 December 2026; production hardening and cross-browser compatibility remain follow-ups.

## Phase 2 — Employee Core
- [x] Employee CRUD with tenant scoping (create/read/update/status; reversible archive and restore instead of hard deletion)
- [x] Departments/designations (job title field)
- [x] Audit trail for employee, department and invitation-driven profile changes
- [x] Owner/admin audit history and archive/restore UI
- [x] Real PostgreSQL integration and Chromium browser regression

Phase 2 development acceptance: complete on 27 December 2026. Archived employees remain EXITED on restoration; login suspension is separate. Audit view shows latest 100 entries; pagination, retention policy and cross-browser verification are future improvements.

## Phase 3 — Leave workflows
- [x] Leave types and balances (configurable annual allowances, pending reservations and cross-year calendar-day accounting)
- [x] Employee request and manager decision (direct-report scope, HR oversight, no self-review)
- [x] Notification events and workflow tests (transactional in-app notifications, PostgreSQL and Chromium)

Phase 3 development acceptance: complete on 27 December 2026. Email delivery, accrual, carryover and multiple regional calendars remain follow-ups.

## Phase 4 — Virtual HR assistant
- [x] Company policy knowledge ingestion (employee-visible text, HR publish/edit/archive UI)
- [x] Retrieval with tenant filtering and source excerpts (PostgreSQL full-text; optional model adapter mocked)
- [x] Permission-checked read tools (own leave summaries and HR aggregates)
- [x] Confirm-before-write workflow (expiring single-use own leave drafts)
- [x] Real PostgreSQL integration and Chromium assistant regression

Phase 4 development acceptance: complete on 27 December 2026 for policy retrieval, explicit read tools and leave confirmation. Optional external generation is implemented with mocked tests only; live model evaluation, richer ingestion, semantic search and production operational controls remain follow-ups.

## Phase 5 — Payroll preview
- [x] Salary structures and calculations (effective monthly structures, integer minor units and currency-separated totals)
- [x] Payroll run preview and review (revision-bound human approval and immutable snapshots)
- [x] Idempotency and transactional tests (restricted PostgreSQL role, concurrency and tenant isolation)
- [x] Payslip generation (employee-only printable HTML downloads); no automated disbursement
- [x] Payroll administration and real Chromium regression

Phase 5 development acceptance: complete on 27 December 2026 for payroll preview only. Manual salary deductions, no statutory tax or contribution engine, proration, retrospective roster, corrections after approval, multiparty approval or payments. Real payroll use requires further compliance, security and operational review.

## Phase 6 — Subscription + product UI
- [x] Plan/entitlement model (tenant-scoped seat limits, transactional capacity checks)
- [x] React dashboard and employee portal (role-scoped subscription UI and responsive polish)
- [x] Synthetic billing adapter (signed, replay-safe, versioned events; no real charges)
- [x] Docker and CI configuration, health probes, request metadata and staging deployment runbook
- [ ] Real billing provider, finalized price/plan policy, invoicing, refunds and cancellation lifecycle
- [ ] Actual HTTPS deployment, production monitoring/alerts, backup and restore rehearsal

Phase 6 development acceptance: the local/staging MVP is scoped to the sandbox billing adapter and container verification. Production rejects sandbox changes and uses Starter only. No provider account or real payment flow, external hosting, or live operational acceptance.

## Post-MVP / go-live backlog
- Shift planning, onboarding tasks and document management from the product vision.
- Invitation/notification email delivery; leave accrual and carryover.
- Live AI model evaluation with privacy reviews and richer policy ingestion.
- Payroll compliance, real payroll review and corrections, separate payments integration.
- Production security/privacy review, distributed rate limiting, dependency audits, cross-browser/mobile/accessibility testing, data retention and backup drills.
