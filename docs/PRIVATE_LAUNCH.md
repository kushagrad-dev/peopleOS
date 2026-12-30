# Private deployment checklist

This branch is for synthetic data in a private environment. It does not publish a site. Use a disposable database for the first rehearsal. Stay on a private network or VPN with HTTPS termination. Configure the frontend origin as the exact HTTPS origin. The Compose web port is bound to loopback.

## Fresh database

1. Set PEOPLEOS_DB_ADMIN_PASSWORD, PEOPLEOS_MIGRATION_DATABASE_URL, PEOPLEOS_RUNTIME_DATABASE_URL, JWT_SECRET and FRONTEND_ORIGINS through private deployment secrets. Use independent strong passwords. Both database URLs use host db, port 5432 and database peopleos. Use peopleos_admin for migrations and peopleos_runtime for the API. URL-encode credentials. Keep secrets out of Git.
2. Run the following commands on the private host from the repository root. Set the runtime role password interactively to match the runtime URL.

```sh
docker compose config --quiet
docker compose --profile ops build migrate api web
docker compose up -d --wait db
docker compose --profile ops run --rm migrate
docker compose exec -T db psql -U peopleos_admin -d peopleos -v ON_ERROR_STOP=1 < ops/create-runtime-role.sql
docker compose exec db psql -U peopleos_admin -d peopleos -c '\password peopleos_runtime'
docker compose up -d --wait api web
docker compose up -d backup monitor
docker compose ps
docker compose logs --tail 20 monitor backup
curl --fail http://127.0.0.1:8080/api/health/database
```

Existing installations should take and verify a backup before migrating. Do not rerun CREATE ROLE. Review grants and apply only migrations missing from the existing database. Never use docker compose down -v on a retained deployment. Roll back the application only with a compatible schema. Restore into a new database first.

## Optional features

- No provider is required for the base application. Omit provider values to keep calls disabled.
- For mail set RESEND_API_KEY and MAIL_FROM with a verified sender. Password recovery uses these. Limit DIGEST_TENANTS to comma-separated test workspace UUIDs with authorised recipients. The digest timer runs on API startup and every 15 minutes in the 9 AM IST hour. No catch-up after the hour.
- For optional text generation set PEOPLEOS_AI_ENABLED=true, OPENAI_API_KEY and OPENAI_MODEL. Enable AI in tenant settings. Use synthetic questions only. Verify the provider with a private test before inviting anyone.
- For test payment flows set APP_ORIGIN to the private HTTPS origin without trailing slash, STRIPE_TEST_KEY to a test-only secret and STRIPE_GROWTH_PRICE to the test recurring price ID. Use Workspace setup, then Growth test checkout. After returning, use Sync test subscription. No live keys, automatic renewals sync or customer portal. The hosted test price is configured by the operator.
- Starter, Growth and Scale keep the existing 50, 250 and 1,000 seat limits. Only Growth has a 14-day trial and test checkout. Commercial pricing is undecided.

## Recovery and monitoring

The backup service writes a custom PostgreSQL archive daily to the backups volume. Local retention is roughly seven days. The monitor logs database readiness once per minute. Forward errors and stale-backup alerts to the operator. Arrange encrypted off-host copies before storing important records. A local volume does not protect against losing the host. The ops/verify-private.sh script is only for disposable CI environments. It creates and drops a fixed test database.

Before public launch arrange legal review of the beta notices, retention and deletion procedures, malware scanning, provider delivery checks, live billing lifecycle, proxy-aware rate limiting and a private staging rehearsal. Do not advertise successful provider delivery or production readiness based on mocked tests.
