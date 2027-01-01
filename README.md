# PeopleOS — Virtual HR for Startups

PeopleOS is a multi-tenant HR workspace for small teams. Manage employees, track attendance, request leave, search published company policies and review payroll drafts.

**[Open the live demo](https://peopleos-kushagrad.vercel.app)** · [Workspace guide](docs/WORKSPACE.md) · [Walkthrough transcript](docs/PeopleOS-Walkthrough.srt)

Choose **New company? Create a workspace**, use fictional details and save your company ID for sign-in. Link your employee profile in **Settings** to try attendance and leave. A different reviewer must decide your leave request.

Use synthetic data only. This evaluation app does not process payroll payments. The hosted preview uses React on Vercel, a NestJS API on Render and PostgreSQL on Neon. See the [deployment notes](docs/VERCEL_RENDER.md) for limitations.

## Verify the local release

Run `./ops/local-stack.sh` and open [the local frontend](https://localhost:8443) on this computer. The [deployment guide](docs/DEPLOYMENT.md#local-https-release) covers the self-signed certificate and persistent volume. Use **New company? Create a workspace** with synthetic details, save the company ID, and sign in. Under **Settings**, link your employee profile to use leave and attendance. Configure an authenticator there if desired and save recovery codes privately.

The [phase tracker](docs/ROADMAP.md#phases-715) covers phases 7–27. Read the [workspace guide](docs/WORKSPACE.md), [API reference](docs/API.md), [security report](docs/SECURITY.md) and [operations runbook](docs/RECOVERY.md). Local email appears in [Mailpit](http://127.0.0.1:8025). Use synthetic data only.

Run `npm run security:check -- --local` with the release running to check dependencies, permissions, container settings, browser headers, backup freshness and the job index. See the [launch checklist](docs/LAUNCH.md).

## Implemented workflows

- Linked account suspension on exit, session revocation and owner-controlled reactivation.
- Regional work calendars, editable shifts, scheduled leave credits and opt-in daily reminders.
- English OCR for scanned policies and static PDF screening for HR records.

- Workspace search, dark mode, onboarding and departure tasks, private documents and letter drafts.
- Shift scheduling, time correction review, earned leave credits, policy imports and payroll adjustments.
- Email preferences, account recovery, encrypted local backups and isolated restore checks.

- Role-specific navigation, Framer Motion transitions and reduced-motion support.
- Attendance shifts, work calendars, leave charge snapshots and individual leave allocations.
- Authenticator enrollment, recovery codes, session controls and invitation revocation.
- CSV preview and import, personal and directory exports, and owner profile linking.
- Workspace creation, invitation onboarding, role-based access, session restoration and logout.
- Employee directory, department management, reversible archive/restore and audit history.
- Leave requests, direct-report review, balances and in-app notifications.
- Policy-grounded HR assistant with permission-checked reads and explicit leave confirmation.
- Payroll preview, revision-bound human approval and employee-only PDF and printable HTML payslips.
- Subscription seat entitlements with synthetic signed events, optional Stripe test checkout and a role-scoped plan UI.

Payroll is preview-only. No automated disbursement, real subscription payments or live provider integration. The optional AI generation adapter is not live-validated. See [roadmap](docs/ROADMAP.md), [project log](docs/PROJECT_LOG.md) and [deployment guide](docs/DEPLOYMENT.md) for acceptance and limits.

## Local development

Use Node.js 24 and an isolated PostgreSQL database. Configure untracked environment variables from .env.example. For authenticator setup, configure MFA_KEY as 64 random hexadecimal characters, separate from JWT_SECRET. Apply migrations with an administrator connection, provision the restricted runtime role using ops/create-runtime-role.sql, and use its connection string for the API. Do not use production or real employee data for tests.

```bash
npm ci
npx prisma generate
npm run start:dev
```

In a second terminal:

```bash
cd frontend
npm ci
npm run dev
```

The API default is http://localhost:3000/api and the frontend default is http://localhost:5173. Create a workspace through the UI, then invite test users. Never put JWTs, passwords or invitation tokens in source control.

## Verification

```bash
npx prisma validate
npm test -- --runInBand
npm run build
npm run test:integration
cd frontend && npm ci && npm run build
```

Integration tests require PEOPLEOS_TEST_DATABASE_URL pointing at a migrated local test-only database with the restricted runtime role. GitHub Actions also runs headless Chromium and container smoke checks.

## Key API areas

| Area | Endpoints |
| --- | --- |
| Health | GET /api/health, GET /api/health/database |
| Workspace | POST /api/tenants |
| Session | POST /api/auth/login, /register, /refresh, /logout; GET /api/auth/profile |
| Employee core | /api/employees, /api/departments, /api/audit |
| Leave | /api/leaves |
| Assistant | /api/assistant |
| Payroll | /api/payroll |
| Subscription | GET /api/billing; sandbox-only plan changes and signed events |

Protected endpoints derive tenant identity from verified authentication, not a client-supplied tenant filter.

See the [hosted release guide](docs/HOSTING.md) before preparing staging.

See [Vercel and Render deployment](docs/VERCEL_RENDER.md) for the hosted preview and API connection steps.
