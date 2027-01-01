# PeopleOS on Vercel, Render and Neon

[Open the frontend](https://peopleos-kushagrad.vercel.app). The connected preview is live. The Vercel production alias forwards /api to [Render](https://peopleos-kushagrad.onrender.com/api/health/database). The deployment uses a separate synthetic workspace and database. Never enter real employee information.

## Current deployment on 1 January 2027

- Vercel project peopleos-kushagrad serves the connected static build. The first sample-only deployment remains a rollback option.
- Render service peopleos-kushagrad runs Node 24 in Singapore from the private deploy/peopleos-render branch at 17fdfee. Automatic deploys are disabled. The native service runs npm ci with development dependencies, Prisma generation, npm run build and production pruning. It starts with `node --env-file=/etc/secrets/peopleos.env dist/main.js`. Keep the runtime URL and keys in the Render secret file. The Docker Blueprint below is an alternative for a new deployment. Do not create a duplicate service.
- The hosted database is now peopleos-postgres on the Neon free plan in Singapore. Keep the Neon integration in the Vercel workspace. Render uses the restricted peopleos_runtime login with verified TLS and a five-connection pool. The Neon owner URL must never be published in a VITE variable or copied into the Render API. Vercel's static upload contains only built assets and routing configuration.
- The original Render PostgreSQL 16 database is retained as a point-in-time rollback source with external access closed. Its **31 January 2027 at 08:10 UTC** expiry applies only to that old copy. It receives no replication from Neon. Before any rollback, stop writes and reconcile changes made since cutover.
- The current API secret file is backed by the ignored local .env.render/peopleos-neon.env. The former peopleos.env in that directory references the old database. Render still expects the uploaded file to be named peopleos.env. Keep the same application keys when changing the URL.
- The test account and runtime configuration are stored separately under the local ignored .env.render directory. Keep them private and move long-lived keys into managed storage before production use.
- On 1 January, Chrome verified account creation, login, page reload with session refresh, and logout through the public frontend. Recheck after each deployment.


## Original Render-only setup for a separate evaluation

1. Use an isolated Render project and a dedicated Render Postgres 16 database named peopleos. Keep the API and database in the same region. The Blueprint targets the free Singapore web service for evaluation. Confirm plan availability, costs, data region and retention before creating resources. [Free Render Postgres expires after 30 days](https://render.com/docs/free). Use synthetic data only.
2. Limit external database access to the migration host during setup. Use the operator's secret manager to supply RENDER_MIGRATION_URL (the external owner URL) and RENDER_RUNTIME_PASSWORD (a unique random 32-byte hex value). Set PGSSLROOTCERT to the system CA bundle if it differs from /etc/ssl/cert.pem. Run npm ci and node ops/render-database.cjs in a clean checkout with psql installed. The owner needs schema and role creation permissions. The script deploys migrations, grants limited access to peopleos_runtime and tests that login. It preserves an existing role password. Keep these values out of source control, logs and the frontend. Close external database access after verification.
3. Use render.yaml from the reviewed deployment branch of the private repository. Grant Render access to that repository only. Supply DATABASE_URL using the internal database host, peopleos_runtime username and the matching runtime password. Supply distinct, random 64-character hex strings for MFA_KEY and RECORD_KEYS. The Blueprint generates JWT_SECRET. Preserve the keys across deployments. Never supply the owner URL to the web service.
4. Confirm the Render URL serves /api/health/database with a connected response. Do not enable authentication on Vercel until verified. Attachment uploads and downloads stay unavailable without a private ClamAV service. Background scheduling needs a workspace index. Production mail, external AI, payments and hosted monitoring are outside the free preview.

## Vercel static release

From a clean checkout install the frontend lockfile dependencies with npm ci --prefix frontend. Use Node 24. Run one build per new empty output folder outside the repository.

```sh
node ops/vercel-build.cjs "$OUT" --preview
# For a connected release use a separate directory and the verified Render origin.
node ops/vercel-build.cjs "$CONNECTED_OUT" "$RENDER_ORIGIN"
```

Link only the selected output directory to the existing peopleos-kushagrad project. Review vercel deploy --prod --dry before vercel deploy --prod. The upload should contain only dist assets and vercel.json. The connected build proxies /api through the Vercel hostname to keep the refresh cookie on the frontend origin. Keep FRONTEND_ORIGINS limited to the production HTTPS origin. Verify health through the frontend, registration with synthetic data, sign-in, refresh and logout. Revert to the sample deployment if these checks fail.

## Render export and recovery

The first Render export and restore rehearsal succeeded on 1 January 2027. Neon became the source of truth after the 1 January cutover. The following steps apply to the archived Render source only. Keep the app's MFA and record keys unchanged across the move. Use synthetic data only.

- Use a dedicated migration host, temporarily allow only its address, and remove that rule even if export fails. Run ops/render-export.sh inside the PostgreSQL 16 image with owner PG connection variables, verified TLS, a read-only key at /run/secrets/backup-key and a private writable /snapshots mount. Never run the export concurrently with schema changes. It takes short table locks. Its owner-only read policies exist inside one rolled-back transaction. No runtime role gets these permissions.
- Use only completed render-*.sql.gpg archives. Files ending in .tmp are incomplete. Store the recovery key separately in protected storage. To rehearse, use `./ops/render-restore-drill.sh .env.render/snapshots/<archive>.sql.gpg`. The drill uses .env.render/backup-key and a disposable network-isolated container. It excludes Render-specific pg_attver metadata and verifies migrations, row-level security and per-workspace visibility.
- At cutover, pause writes and workers, take a fresh archive, repeat the drill and restore into an empty target transactionally. Verify complete row counts and permissions before updating the API connection. Retain the original instance for rollback, and reconcile any writes before switching back. After login, refresh and logout checks, resume traffic and confirm the public database health response.
