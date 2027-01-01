# PeopleOS on Vercel and Render

[Open the frontend](https://peopleos-kushagrad.vercel.app). The first deployment is an interactive sample with no accounts, remote API requests or access to the Docker database. Keep this version live until the Render health check succeeds.

## Render API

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
