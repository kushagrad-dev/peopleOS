// Initialize a dedicated Render Postgres database from an operator environment.
// Only the migration process receives the database owner connection string.
const {spawnSync} = require('node:child_process');
const {readFileSync} = require('node:fs');
const {resolve} = require('node:path');
const {strict: assert} = require('node:assert');
const root = resolve(__dirname, '..');
const password = process.env.RENDER_RUNTIME_PASSWORD;
assert(/^[a-f0-9]{64}$/.test(password || ''), 'Provide an independent 32-byte hex runtime password');
let db;
try { db = new URL(process.env.RENDER_MIGRATION_URL); }
catch { throw Error('Missing or invalid migration URL'); }
assert(['postgres:','postgresql:'].includes(db.protocol) && db.username && db.password &&
  db.username !== 'peopleos_runtime' && db.password !== password && /^\/peopleos[a-z0-9_]*$/.test(db.pathname),
  'Use the dedicated PeopleOS owner URL and separate runtime password');
const local = db.hostname === '127.0.0.1' && db.pathname === '/peopleos_test';
assert(local || /^dpg-[a-z0-9-]+\.[a-z0-9-]+-postgres\.render\.com$/.test(db.hostname),
  'Expected the external Render database host');
const ssl = local ? 'disable' : 'require';
db.search = '';
db.searchParams.set('sslmode',ssl);
if (!local) db.searchParams.set('sslaccept','strict');
const env = {PATH:process.env.PATH,HOME:process.env.HOME};
function run(cmd, args, vars, input) {
  const result = spawnSync(cmd, args, {env:{...env,...vars},input,cwd:root,encoding:'utf8',timeout:180000});
  if (result.status !== 0) throw Error(cmd.split('/').pop()+' failed. Check database connectivity, migration status and role permissions.');
}
const connection = {PGHOST:db.hostname,PGPORT:db.port||'5432',PGDATABASE:db.pathname.slice(1),
  PGUSER:decodeURIComponent(db.username),PGPASSWORD:decodeURIComponent(db.password),
  PGSSLMODE: local ? 'disable' : 'verify-full', PGSSLROOTCERT:process.env.PGSSLROOTCERT || '/etc/ssl/cert.pem'};
const psql = ['-X','-v','ON_ERROR_STOP=1','-q'];
run('psql',psql,connection,'SELECT 1;');
run(resolve(root,'node_modules/.bin/prisma'),['migrate','deploy'],{DATABASE_URL:db.href});
const grants = readFileSync(resolve(root,'ops/create-runtime-role.sql'),'utf8').replace(/^CREATE ROLE .*$/m,'');
run('psql',psql,connection,`
BEGIN;
SELECT NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'peopleos_runtime') AS fresh \\gset
\\if :fresh
  CREATE ROLE peopleos_runtime LOGIN NOINHERIT PASSWORD '${password}';
\\endif
${grants}
COMMIT;
`);
run('psql',psql,{...connection,PGUSER:'peopleos_runtime',PGPASSWORD:password},`
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname=current_user AND
    (rolsuper OR rolbypassrls OR rolcreaterole OR rolcreatedb OR rolreplication))
    OR has_table_privilege(current_user, '"AuditEvent"', 'UPDATE,DELETE,TRUNCATE')
    OR pg_has_role(current_user, (SELECT relowner FROM pg_class WHERE oid='"Tenant"'::regclass), 'MEMBER')
    THEN RAISE EXCEPTION 'Unsafe runtime role'; END IF;
END $$;
SELECT 1 FROM "Tenant" LIMIT 0;
`);
console.log('Migrations and restricted runtime connection verified');
