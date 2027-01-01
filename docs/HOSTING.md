# Hosted release rehearsal

This template needs a real staging rehearsal. Keep the local database, Mailpit, monitoring ports and self-signed certificate private. Use separate staging and production hosts with Docker Compose, Node 24, npm, Git, curl, Bash and shasum. Reserve capacity for the amd64 scanner and signature updates. Route public DNS and TCP 80/443 to Caddy. Restrict host administration and Docker access to trusted operators.

## Configuration

Set RELEASE_ROOT to an absolute private directory outside the checkout. The manual script defaults to the repository root. The workflow uses /etc/peopleos. Create a directory named .env.staging or .env.production under that root with permissions 0700. Provision two files from the secret manager with permissions 0600. Never print the rendered Compose configuration.

- **backup-key** contains an independent 32-byte random secret encoded as 64 hex characters. Escrow it separately from snapshots.
- **config** contains one KEY=value per line. Use separate secrets in each environment. Replace every placeholder before validation.

```dotenv
SITE_HOST=<fully-qualified-host>
FRONTEND_ORIGINS=https://<same-host>
JWT_SECRET=<random-64-hex>
MFA_KEY=<different-random-64-hex>
RECORD_KEYS=<another-random-64-hex>
PEOPLEOS_DB_ADMIN_PASSWORD=<admin-64-hex>
PEOPLEOS_MIGRATION_DATABASE_URL=postgresql://peopleos_admin:<same-admin-64-hex>@db:5432/peopleos
PEOPLEOS_RUNTIME_DATABASE_URL=postgresql://peopleos_runtime:<different-runtime-64-hex>@db:5432/peopleos
```

Use an approved smtps:// SMTP_URL and verified MAIL_FROM sender for delivery. Keep retention disabled until reviewed. Back up application keys alongside the recovery plan. Losing them can make restored records unreadable.

## Release

Run from a clean reviewed checkout. First run ./ops/test-release.sh for synthetic configuration checks. Review package reports and migrations before authorizing a deploy.

```sh
export RELEASE_ROOT=/etc/peopleos
./ops/release.sh staging check
./ops/release.sh staging build
tag=$(git rev-parse --short=12 HEAD)
APPROVED_RELEASE="staging-$tag" ./ops/release.sh staging deploy
```

The script checks image IDs, snapshots an existing migrated database, applies migrations and runtime grants, starts services and verifies database health over HTTPS. Check sign-in, tenant isolation, mail, uploads, backup recovery and alert delivery before promotion. Local Grafana and Prometheus are separate. Provision hosted monitoring, external log storage and encrypted off-site copies.

Keep prior checked images and reports on the host. For a compatible schema, set oldtag to the previous reviewed 12-digit commit ID and run the following.

```sh
SCHEMA_COMPATIBLE=yes APPROVED_RELEASE="staging-$oldtag" ./ops/release.sh staging rollback "$oldtag"
```

This changes application images only. For incompatible schemas stop writes and follow the [recovery runbook](RECOVERY.md). Never reverse migrations automatically.

For GitHub Actions, protect main and the staging and production environments with required reviewers. Use dedicated self-hosted runners labeled peopleos-staging and peopleos-production restricted to trusted release jobs. Set RELEASE_ENABLED=true only once isolation and approvals are verified. Dispatch the workflow from main. Production depends on staging. Verify results on each host and record approval and recovery evidence.

## Preflight checks

Run `./ops/test-release.sh` to test both configurations with synthetic inputs. The checker rejects reuse of the backup key, retention outside 0–36500 days, insecure mail transport, a missing or test sender with configured mail, and enabled AI without provider settings or a positive integer monthly limit. Confirm sender ownership and provider access separately.
