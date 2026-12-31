#!/usr/bin/env bash
# Restore a local snapshot into a disposable container with no network.
set -euo pipefail
cd "$(dirname "$0")/.."
sandbox=$(docker run --rm -d --network none -e POSTGRES_PASSWORD="$(openssl rand -hex 32)" -e POSTGRES_DB=verify postgres:16)
trap 'docker stop "$sandbox" >/dev/null' EXIT
for i in {1..45}; do
  if docker exec "$sandbox" pg_isready -U postgres -d verify -h 127.0.0.1 >/dev/null; then break; fi
  sleep 1
done
docker exec peopleos-release-backup-1 bash /snapshot.sh read |
  docker exec -i "$sandbox" pg_restore -U postgres --no-owner --no-acl --exit-on-error -d verify
docker exec "$sandbox" psql -v ON_ERROR_STOP=1 -U postgres -d verify -c 'SELECT count(*) AS migrations FROM "_prisma_migrations" WHERE finished_at IS NOT NULL' -c 'SELECT count(*) AS workspaces FROM "Tenant"' -c 'SELECT count(*) AS profiles FROM "Employee"'
docker exec -i "$sandbox" psql -v ON_ERROR_STOP=1 -U postgres -d verify <<'SQL'
DO $$
BEGIN
 IF EXISTS (SELECT 1 FROM "_prisma_migrations" WHERE finished_at IS NULL AND rolled_back_at IS NULL)
 OR (SELECT count(*) FROM pg_class c JOIN pg_namespace n ON c.relnamespace=n.oid
     WHERE n.nspname='public' AND c.relkind='r' AND c.relrowsecurity AND c.relforcerowsecurity)<23
 THEN RAISE EXCEPTION 'Incomplete migrations or missing row-level security'; END IF;
END $$;
SQL
