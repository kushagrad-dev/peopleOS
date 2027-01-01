#!/usr/bin/env bash
# Verify the encrypted hosted archive inside an isolated, disposable cluster.
set -euo pipefail
cd "$(dirname "$0")/.."
archive=${1:?Provide the encrypted SQL archive path}
[[ -s "$archive" && "$archive" == *.sql.gpg ]] || exit 1
db=$(docker run --rm -d --network none -e POSTGRES_PASSWORD="$(openssl rand -hex 32)" \
  -v "$PWD/.env.render/backup-key:/run/secrets/backup-key:ro" \
  -v "$(cd "$(dirname "$archive")" && pwd)/$(basename "$archive"):/data.gpg:ro" postgres:16)
trap 'docker stop "$db" >/dev/null' EXIT
for attempt in {1..45}; do
  if docker exec "$db" pg_isready -h 127.0.0.1 -U postgres >/dev/null; then break; fi
  sleep 1
done
docker exec "$db" psql -Xq -v ON_ERROR_STOP=1 -U postgres -c 'CREATE ROLE verify_owner LOGIN' -c 'CREATE DATABASE verify OWNER verify_owner'
docker exec "$db" gpg --batch --quiet --pinentry-mode loopback --passphrase-file /run/secrets/backup-key --decrypt /data.gpg |
  sed -E '/^ALTER TABLE ONLY public\..* ALTER COLUMN .* SET \(pg_attver=[0-9]+\);$/d' |
  docker exec -i "$db" psql -Xq -1 -v ON_ERROR_STOP=1 -U verify_owner -d verify >/dev/null
docker exec -i "$db" psql -Xq -v ON_ERROR_STOP=1 -U postgres -d verify <<'SQL'
DO $$
BEGIN
 IF EXISTS (SELECT FROM pg_policies WHERE policyname='peopleos_export_read')
 OR (SELECT count(*) FROM pg_class WHERE relnamespace='public'::regnamespace AND relkind='r' AND relrowsecurity AND relforcerowsecurity)<>23
 OR (SELECT count(*) FROM "_prisma_migrations" WHERE finished_at IS NOT NULL)<>24
 THEN RAISE EXCEPTION 'Check restored schema, policies and migrations'; END IF;
END $$;
SELECT (SELECT count(*) FROM "Tenant") AS workspaces, (SELECT count(*) FROM "User") AS accounts,
  (SELECT count(*) FROM "Employee") AS employees, (SELECT count(*) FROM "AuditEvent") AS events;
SQL
docker exec -i "$db" psql -Xq -v ON_ERROR_STOP=1 -U postgres -d verify <ops/create-runtime-role.sql
docker exec -i "$db" psql -Xq -v ON_ERROR_STOP=1 -U postgres -d verify <<'SQL'
BEGIN;
CREATE TEMP TABLE expected AS SELECT t.id, count(u.id) AS accounts FROM "Tenant" t
  LEFT JOIN "User" u ON u."tenantId"=t.id GROUP BY t.id;
GRANT SELECT ON expected TO peopleos_runtime;
SET LOCAL ROLE peopleos_runtime;
DO $$
DECLARE workspace record;
BEGIN
 IF EXISTS (SELECT FROM "Tenant") OR EXISTS (SELECT FROM "User")
 OR has_table_privilege(current_user,'"AuditEvent"','DELETE,UPDATE,TRUNCATE')
 THEN RAISE EXCEPTION 'Unexpected runtime access'; END IF;
 FOR workspace IN SELECT * FROM expected LOOP
   PERFORM set_config('peopleos.tenant_id',workspace.id::text,true);
   IF (SELECT count(*) FROM "Tenant")<>1
   OR (SELECT count(*) FROM "User")<>workspace.accounts
   OR EXISTS (SELECT FROM "User" WHERE "tenantId"<>workspace.id)
   THEN RAISE EXCEPTION 'Workspace access mismatch'; END IF;
 END LOOP;
END $$;
ROLLBACK;
SQL
echo 'Verified runtime role and workspace counts'
