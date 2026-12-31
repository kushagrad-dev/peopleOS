#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
./ops/local-stack.sh ps
curl --fail --silent --show-error --max-time 8 --cacert .env.local-stack/local.crt https://localhost:8443/api/health/database
echo
docker exec peopleos-release-db-1 psql -v ON_ERROR_STOP=1 -U peopleos_admin -d peopleos -c '
 SELECT (SELECT count(*) FROM "Tenant") AS workspaces,
 (SELECT count(*) FROM "Employee" WHERE "archivedAt" IS NULL) AS profiles,
 (SELECT count(*) FROM "AuthSession" WHERE "revokedAt" IS NULL AND "expiresAt">now()) AS sessions,
 (SELECT count(*) FROM "_prisma_migrations" WHERE finished_at IS NOT NULL) AS migrations;'
docker exec peopleos-release-backup-1 bash -c 'find /snapshots -name "*.dump.gpg" -mmin -1500 | grep -q .'
docker exec peopleos-release-api-1 node -e '
const index = process.env.WORKSPACE_JOB_FILE;
if (!index || Date.now() - require("fs").statSync(index).mtimeMs > 35 * 60000)
  throw new Error("Workspace job index is stale");
console.log("Workspace job index is current");
'
docker logs --since 15m peopleos-release-api-1 2>&1 | node -e '
const events=require("fs").readFileSync(0,"utf8").split("\n").flatMap(line=>{
 try { const item=JSON.parse(line); return item.event==="http_request"?[item]:[] }catch{return []}
});
const times=events.map(r=>r.durationMs).sort((a,b)=>a-b);
const errors=events.filter(r=>r.status>=500).length;
const p95=times[Math.ceil(times.length*0.95)-1]??0;
console.log(JSON.stringify({minutes:15,requests:times.length,serverErrors:errors,p95ms:p95}));
if(errors>=3||p95>2000)process.exitCode=1;
'
