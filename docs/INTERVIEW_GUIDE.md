# Explaining PeopleOS in an interview

## A 30-second introduction

PeopleOS is a private HR SaaS prototype for small teams. I used React and TypeScript for the dashboard and NestJS for the API. Prisma connects to PostgreSQL. I designed the expense workflow around two failure cases. Someone might ask for another company's receipt, or two reviewers might act on the same claim. I tested both boundaries against a real database and kept payment testing isolated from live money.

Use this introduction after tracing the code yourself. Describe your own contributions accurately, including AI-assisted development. Do not claim customers, time savings, scale or a live deployment without evidence.

## Walk one request from UI to SQL

1. Open frontend/src/Desk.tsx. A form collects the description, date, rupees and PDF. FormData lets the browser supply the multipart boundary. The Axios interceptor adds an access token.
2. Open src/modules/auth/strategies/jwt.strategy.ts. The strategy checks the token and looks up the unrevoked session and active user. A tenant ID in an expense form would be untrusted.
3. Open src/modules/founder/founder.module.ts. DeskController.submit validates the request and converts a ₹42.50 receipt to 4250 paise. This keeps sums in whole numbers. The database stores the PDF bytes. Listing claims selects metadata only.
4. Open src/prisma/prisma.services.ts. inTenant sets the workspace in a transaction-local PostgreSQL setting. This prevents the value leaking to the next request using the pooled connection. The runtime role cannot bypass row-level security. The migration role stays separate.
5. Review uses one conditional update matching the tenant, pending state and a submitter other than the reviewer. Only one decision can transition that row. Count zero yields HTTP 409. A non-reviewer gets 403.
6. Find the Bus fare test in test/phase1.browser.cjs. It exercises a foreign tenant, self-review, approval, replay and the dashboard. Add a simultaneous approve/reject test as practice.

## Three engineering trade-offs

| Question | How to answer |
| --- | --- |
| Why NestJS with Express? | Nest gives us modules, dependency injection, guards and DTO validation. Express handles HTTP underneath. A modular monolith keeps deployments simple for a small team. |
| Why PostgreSQL instead of a separate cache? | Leave, payroll and seat decisions need fresh transactional data. Redis is on my résumé from other work. PeopleOS does not need it yet. I would measure query latency first and cache only safe aggregates with tenant-specific keys and explicit invalidation. |
| Why store PDFs in the database? | Access checks and backups stay together. The 2 MiB limit bounds individual uploads. At higher volume I would move files to private object storage with scanning and short-lived authorised downloads. |

## Explain the boundaries

- AI. PostgreSQL full-text search ranks company policy excerpts. Optional model synthesis uses those sources. A personal balance question calls deterministic leave logic. No model decides leave, pay or permissions. The letter helper sends only a document category and requires manual insertion.
- Jobs. A Node timer checks configured tenants during 09:00–09:59 IST. An owner/day key limits repeat sends. A process down throughout the window misses that day. A durable queue is a later option.
- Account recovery. A random single-use code expires in 15 minutes. The database stores its digest. The transaction consumes it, changes the bcrypt password hash and revokes sessions. Inspect the replay and old-session tests.
- Billing. A hosted Stripe test checkout is reconciled against server-side session, workspace and price checks. An active paid period or a valid trial increases seat entitlement. Expiry prevents new seats above the limit and preserves existing records. Production renewal events and cancellation handling remain future work.
- Operations. GitHub Actions starts PostgreSQL, applies migrations, runs Jest, API and Chromium tests, builds Docker images and exercises readiness and backup restoration. Twenty-five readiness requests are a smoke check, not a capacity benchmark.

## Five-minute demo

Start with two synthetic workspaces. Show a staff expense, review it as an owner and export CSV. Explain why a missing punch is provisional. Ask for your leave balance, then show the policy sources. Open the trial setup. End with the failing conditions in the regression tests. Be ready to explain why a 409 is expected on a second approval.
