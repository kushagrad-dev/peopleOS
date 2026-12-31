# Operations and incident response

## Routine checks

Run `npm run security:check -- --local` from the repository root. Open [Grafana](http://127.0.0.1:3301/d/peopleos-operations) as the local Grafana administrator. The generated initial password is in the private local config under `GRAFANA_ADMIN_PASSWORD`. Keep this password separate from PeopleOS logins. Grafana stores password changes in its own volume.

The API emits request IDs, route templates, status and elapsed time to container logs. Use `./ops/status.sh` for a 15-minute summary and `docker logs --since 15m peopleos-release-api-1` for investigation. Avoid copying private logs into tickets. The internal Prometheus listener exposes aggregate timings and counts without route arguments or employee identifiers. The dashboard covers rate, p95 latency, errors, job failures, memory, database size, backup age and job index age. Alerts evaluate locally. Off-site paging requires a destination, an on-call owner and a delivery test.

## When an alert fires

1. Record UTC time, release tag, affected service, request IDs and scope. Start with the least disruptive action. Check container health, scanner freshness, job index status and the most recent good snapshot.
2. If employee data may be exposed, isolate the public edge, preserve access logs, restrict affected accounts and protect clean backups. Do not overwrite a failed audit checkpoint. Escalate to the designated incident lead and privacy owner.
3. For failed background mail, check SMTP availability and opt-in state. A decision notice has up to five attempts. Verify provider acceptance before replay because a crash after acceptance can cause duplicate mail. For missed credits, compare audit periods before posting a manual correction.
4. For failed deployment, keep the current database. Roll back the application only when the previous images can read the current schema. Restore incompatible databases to a separate environment first.
5. Recheck scoped reads and sign-in, verify counts and jobs, monitor errors and document causes, impact and follow-up actions. The incident owner authorizes reopening.

## Backup verification and recovery

- Local snapshots are made on startup, every 24 hours while running, and around upgrades. Run `./ops/local-stack.sh backup` before maintenance and `./ops/restore-drill.sh` to verify the latest snapshot in a temporary database with networking disabled. A successful drill checks the archive and schema. No live volume is overwritten.
- Retain encrypted off-host copies and a separately protected copy of the backup key, MFA key, record key ring and configuration. Keep old record keys for the lifespan of backups. Never copy the key into the snapshot directory.
- For real recovery, stop writes, preserve the failed volume, restore a known good archive to a new private database, recreate the runtime role, apply grants and validate the application at the matching release. Check migrations, sample records, MFA, pending jobs, audit continuity and role boundaries before traffic moves. Revoke pre-recovery sessions and review outstanding invitations. Agree acceptable data loss and outage duration with the operator before launch.
- The local audit checkpoint compares previously observed rows against signed digests. It cannot prove completeness before its first run or detect compromise of the entire host. Retain independently protected checkpoints for production.
