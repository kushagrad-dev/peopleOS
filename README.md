# PeopleOS — AI-first Virtual HR for Startups

PeopleOS is a multi-tenant, subscription-based HR SaaS for Indian startups and small companies. The product vision is to help a founder or lean HR team manage employee records, onboarding, leave, attendance, payroll preparation, and routine HR questions from one platform.

## Development status
Foundation and initial data-model design. The Prisma schema is authored locally; migrations, authentication, tenant enforcement, and API integration are still pending validation and implementation.

## Stack
- NestJS + TypeScript API
- PostgreSQL + Prisma
- React + TypeScript UI (planned)
- Redis + BullMQ for background work (planned)
- Docker + GitHub Actions (planned)

## Safety principle
AI can answer policy questions and prepare routine actions. Payroll release, salary changes, and other high-impact actions require authorized human approval.

## Documentation
- `docs/PRODUCT_BRIEF.md` — customer problems and product vision
- `docs/ARCHITECTURE.md` — system design and tenancy
- `docs/PROJECT_LOG.md` — what changed, why, impact, validation
- `docs/ROADMAP.md` — staged delivery plan
