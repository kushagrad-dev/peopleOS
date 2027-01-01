# Roadmap

## Local integration update — 1 January 2027

[Phases 7–15](#phases-715) describe the current local release. Earlier acceptance notes are historical milestones.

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

## Phases 7–15

| Phase | Available in the local release | Remaining work before broader use |
| --- | --- | --- |
| 7 · Workspace | Dashboard breakdowns, workspace search, dark theme and reduced motion | Test with assistive technologies, physical devices and representative user roles |
| 8 · Employee lifecycle | Reporting lines, onboarding and departure tasks, probation dates, review notes, private static PDFs, automatic session revocation on exit and draft letters | Review existing exited accounts, configure malware scanning and approve retention rules |
| 9 · Time and leave | Shift editing and cancellation, corrections, regional calendars, monthly reports, scheduled accrual and manual carryover | Verify regional holidays, eligibility and annual renewal with HR |
| 10 · Assistant | Reviewable PDF, text and Markdown imports, page history, CSV metrics and monthly request limits | Evaluate accuracy, privacy and costs with a configured provider. English OCR supports up to five image-only pages. Check mixed layouts and language coverage |
| 11 · Payroll | Proration, one-time adjustments, revision checks and locked approvals | Validate with payroll specialists, add jurisdiction rules, settlement, post-approval corrections and payments |
| 12 · Communication | Local inbox, invitations, leave messages, reset codes, preferences and daily reminders with deferred retries | Configure outbound mail, bounce handling and durable delivery for invitations and decisions |
| 13 · Billing | Optional Stripe test checkout, portal, trial and subscription updates | Test against a provider account, approve pricing, reconcile invoices, cancellations and refunds, implement live billing |
| 14 · Operations | Local HTTPS, database health, encrypted snapshots, isolated restore drill and log rotation | Hosted environment, managed secrets, off-site recovery, alert routing and rollback exercises |
| 15 · Release checks | Shared request counters, read-only API, weekly CI configuration, browser and automated accessibility checks | Hosted CI results, production-scale load tests, independent security and privacy reviews, approved terms and pilot acceptance |

## Phases 16–24

| Phase | Implemented locally | Scope still open |
| --- | --- | --- |
| 16 · Accounts | New password policy, enrollment gate, throttling, alerts and session expiry | Supply and maintain an approved offline compromised-password digest list |
| 17 · Privacy | Authenticated encryption for employee record notes and PDFs, rotation tool, redaction, ClamAV and local audit checkpoint | Set retention rules, review other sensitive fields and provide independent checkpoint storage |
| 18 · Defensive checks | Dependency and image package reports, tracked-file checks, administrator dashboard, Dependabot configuration | Enable remote checks and triage updates |
| 19 · Hosting | Separate Compose projects, release config validation, TLS proxy, resource limits, backups and rollback command | Rehearse public TLS and rollback on a target host |
| 20 · Performance | Indexed queries, pooled connections, audit cursor, directory display pages, static caching, queued decision mail | Load-test the actual target. Large directory searches still load full data for authorized roles |
| 21 · Operations | Aggregate metrics, Grafana, alerts, encrypted restore drills and incident runbook | Configure off-host log storage, alert receivers and recovery objectives |
| 22 · Delivery | Release jobs, SBOMs, release notes, migration and coverage gates | Publish commits, provision protected runners and verify hosted checks |
| 23 · Frontend | Idle notice, session extension, read retries, mobile layout, loading and onboarding states | Assistive technology and physical device validation |
| 24 · Handoff | API index, admin and employee guides, local release tests and evidence | Independent review, commercial requirements and pilot acceptance |

See the [launch checklist](LAUNCH.md) for outstanding decisions and acceptance checks. Use synthetic records during evaluation. See the [local deployment guide](DEPLOYMENT.md#local-https-release) for backup and inbox access and the [project log](PROJECT_LOG.md) for verification results.

## Local follow-up through Phase 27

- Phase 25 added company sign-in links, password feedback and team breakdowns.
- Phase 26 added payroll draft consistency checks and improved the offline HR assistant.
- Phase 27 added repeatable synthetic data, stricter hosted configuration checks, real payslip PDF integration checks and higher automated coverage floors.

See the [workspace guide](WORKSPACE.md#local-demo) and [release evidence](SECURITY.md). Hosted acceptance remains open.
