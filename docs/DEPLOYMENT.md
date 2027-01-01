# Deployment and operations

The Compose stack contains the production-mode NestJS API, PostgreSQL and the built React UI served through Nginx. PostgreSQL and the API are internal; Nginx binds to loopback only. This is a staging/local smoke configuration, not a public hosting service.

## Setup

1. Provide separate migration/admin and restricted runtime database connection strings, an independently generated JWT secret, the PostgreSQL administrator password, and the exact HTTPS frontend origin through a secret manager or untracked environment variables. See the required variables in compose.yaml. Never use CI example credentials outside isolated tests.
2. Run `docker compose up -d --wait db`.
3. Run `docker compose --profile ops run --rm migrate` to apply migrations as the database owner.
4. On a fresh database, provision the runtime role using `docker compose exec -T db psql -U peopleos_admin -d peopleos -v ON_ERROR_STOP=1 < ops/create-runtime-role.sql`. Set its unique password using your secret manager or psql's interactive password command. Reapply the relevant grants for future schema changes; do not recreate the role on an existing database.
5. Run `docker compose up -d --build --wait api web`. Confirm /api/health and /api/health/database through the loopback web port (default 8080). Configure an HTTPS reverse proxy and matching origin before real authentication. Production refresh cookies require HTTPS.
6. Never point a deployment at a synthetic test database. Production uses only Starter entitlements until a reviewed real billing adapter exists; sandbox routes are disabled.

## Operational checks

- Liveness: GET /api/health. Readiness: GET /api/health/database, plus the production RLS startup check.
- Logs: `docker compose logs api` emits JSON request metadata, request ID, route, status and latency. No request body, token, or query string. Configure log retention, secret redaction and alerts for sustained errors/latency and failed readiness.
- Keep the database private. Use encrypted backups and rehearse restoring into a separate environment before real data onboarding. Test migration rollback/recovery, secret rotation and incident response.
- Authentication request counters are shared through PostgreSQL. Compose trusts one Nginx hop that replaces the forwarded address. Keep the API internal and review client IP handling if adding another proxy.
- CI uses synthetic credentials and a disposable database. CI container verification is not public deployment or a production security audit.
- Real subscription provider, pricing, invoices, cancellation, refunds, email delivery, external model evaluation and payroll compliance are separate go-live requirements. No real payments are processed.

## Local HTTPS release

Run `./ops/local-stack.sh` from the project on a machine with Docker Compose 2.24.4 or newer, OpenSSL and curl. The helper builds the images, deploys migrations, applies the restricted role grants and checks database readiness over HTTPS. It uses a separate Compose project named `peopleos-release` with its own database volume. Open the [frontend](https://localhost:8443) and [test inbox](http://127.0.0.1:8025) on this machine. Both ports bind to loopback. Anyone with local inbox access can read invitations and password reset links. Mailpit captures messages locally. Do not use real employee data.

The generated certificate is self-signed. Browsers may display a trust warning. Inspect the certificate using `openssl x509 -in .env.local-stack/local.crt -noout -fingerprint -sha256`. To verify the API with this certificate, run `curl --cacert .env.local-stack/local.crt https://localhost:8443/api/health/database`. Use synthetic data here.

Keep the ignored `.env.local-stack` directory private and preserve its config alongside a protected database backup. Losing it can prevent access to the database or enrolled authenticators. The helper leaves the development .env files alone. Use `./ops/local-stack.sh ps` for status, `./ops/local-stack.sh stop` to pause, and `./ops/local-stack.sh start` to resume. Running it again without arguments rebuilds and upgrades the local release. Back up the volume before upgrading. The optional `down` command removes the containers and keeps the volume.

## Local verification and recovery

- Run `./ops/status.sh` to check service status, the HTTPS database endpoint, migration and workspace counts, snapshot freshness and recent API latency and errors. These checks run on demand.
- Run `./ops/local-stack.sh backup` for an extra encrypted PostgreSQL snapshot. The backup service saves on startup and every 24 hours while running. Upgrades also take snapshots before migrations on existing databases and after the stack starts.
- Snapshots are stored in `.env.local-stack/snapshots` and removed after 14 days by the next successful save. Protect `.env.local-stack/backup-key` separately from the snapshots. Keep a secure copy of the configuration including the MFA key. Storage on a single computer cannot cover loss of the host.
- Run `./ops/restore-drill.sh` to decrypt the newest snapshot into a disposable PostgreSQL container with networking disabled. Compare the reported counts with the source at backup time. The script removes the test container when finished. It never replaces the running database. A full recovery also needs runtime grants, configuration and sign-in checks.

## Defensive checks and scheduled work

Run `npm run security:check` from the repository root for tracked filename checks, Compose defaults and dependency advisories. The audit contacts the configured npm registry. Use `npm run security:check -- --local` to additionally validate the local HTTPS headers, permissions, port bindings, API user and read-only filesystem, job index, snapshot age and service status. These are specific controls, not a full security assessment. The GitHub workflow includes push, pull request, manual and weekly runs after publication to the appropriate branch.

Local Compose uses the backup service to publish only workspace IDs with active automation settings to a dedicated volume. The API reads the index through a read-only mount and uses tenant-scoped transactions as the restricted role. The backup key and database administrator credentials stay outside the API. A stale index fails the status script after 35 minutes. Check the backup and API logs before restarting services. A hosted installation needs a scheduler and an equivalent scoped index. No outbound provider or external alert destination is enabled by the local helper.

For an extended isolated API regression set `PEOPLEOS_EXTENDED_QA=1` with the synthetic test database configured as described in the README. This exercises 600 dashboard reads at concurrency five. The result is a local performance sample. Set `PEOPLEOS_TEST_MAIL=1` only with disposable Mailpit on SMTP port 11025 and HTTP port 18025.

For staging and production configuration, approval and application rollback, see the [hosted release guide](HOSTING.md).
