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
- Rate limits are single-process and a reverse proxy can aggregate client IPs; configure reviewed trusted-proxy settings and shared limits before a multi-instance launch.
- CI uses synthetic credentials and a disposable database. CI container verification is not public deployment or a production security audit.
- Real subscription provider, pricing, invoices, cancellation, refunds, email delivery, external model evaluation and payroll compliance are separate go-live requirements. No real payments are processed.

## Local HTTPS release

Run `./ops/local-stack.sh` from the project on a machine with Docker Compose 2.24.4 or newer, OpenSSL and curl. The helper builds the images, deploys migrations, applies the restricted role grants and checks database readiness over HTTPS. It uses a separate Compose project named `peopleos-release` with its own database volume. Only the web proxy is published, on loopback at [https://localhost:8443](https://localhost:8443).

The generated certificate is self-signed. Browsers may display a trust warning. Inspect the certificate using `openssl x509 -in .env.local-stack/local.crt -noout -fingerprint -sha256`. To verify the API with this certificate, run `curl --cacert .env.local-stack/local.crt https://localhost:8443/api/health/database`. Use synthetic data here.

Keep the ignored `.env.local-stack` directory private and preserve its config alongside a protected database backup. Losing it can prevent access to the database or enrolled authenticators. The helper leaves the development .env files alone. Use `./ops/local-stack.sh ps` for status, `./ops/local-stack.sh stop` to pause, and `./ops/local-stack.sh start` to resume. Running it again without arguments rebuilds and upgrades the local release. Back up the volume before upgrading. The optional `down` command removes the containers and keeps the volume.
