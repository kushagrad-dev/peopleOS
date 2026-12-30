# PeopleOS — Virtual HR for Startups

PeopleOS is a multi-tenant HR SaaS development MVP for lean HR teams. It uses NestJS, TypeScript, Prisma/PostgreSQL and React/Tailwind.

## Lean roadmap updates

The private branch adds attendance, employee files, onboarding and offboarding, expense approvals, daily reporting and optional provider adapters. See the [interview walkthrough](docs/INTERVIEW_GUIDE.md) and [private deployment checklist](docs/PRIVATE_LAUNCH.md). Use synthetic employee records only.

## Implemented workflows

- Workspace creation, invitation onboarding, role-based access, session restoration and logout.
- Employee directory, department management, reversible archive/restore and audit history.
- Leave requests, direct-report review, balances and in-app notifications.
- Policy-grounded HR assistant with permission-checked reads and explicit leave confirmation.
- Payroll preview, revision-bound human approval and employee-only printable payslips.
- Subscription seat entitlements with synthetic signed events and a role-scoped plan UI.

Payroll is preview-only. No automated disbursement or real subscription payments. Hosted checkout accepts Stripe test credentials only. The optional AI generation adapter is not live-validated. See [roadmap](docs/ROADMAP.md), [project log](docs/PROJECT_LOG.md) and [deployment guide](docs/DEPLOYMENT.md) for acceptance and limits.

## Local development

Use Node.js 24 and an isolated PostgreSQL database. Configure untracked environment variables from .env.example. Apply migrations with an administrator connection, provision the restricted runtime role using ops/create-runtime-role.sql, and use its connection string for the API. Do not use production or real employee data for tests.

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
