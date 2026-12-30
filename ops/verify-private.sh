#!/bin/sh
# CI only. Restore a disposable copy, never replace the source.
set -eu
docker compose run --rm --no-deps -e ONCE=1 backup
docker compose exec -T db createdb -U peopleos_admin peopleos_restore_test
docker compose run --rm --no-deps --entrypoint sh backup -ec '
  pg_restore --exit-on-error --no-owner --no-acl -d peopleos_restore_test "$(ls -t /backups/*.dump | head -1)"
  psql -v ON_ERROR_STOP=1 -d peopleos_restore_test -c "SELECT count(*) FROM public.\"Expense\""
'
docker compose exec -T db dropdb -U peopleos_admin peopleos_restore_test
node - <<'NODE'
const check=async()=>{
 const response=await fetch('http://127.0.0.1:8080/api/health/database')
 if(!response.ok)throw Error('Readiness failed')
 await response.text()
}
;(async()=>{for(let i=0;i<5;i++)await Promise.all(Array.from({length:5},check))})().catch(e=>{console.error(e);process.exitCode=1})
NODE
