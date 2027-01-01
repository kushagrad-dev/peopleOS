const {readFileSync,statSync}=require('node:fs');
const {strict:assert}=require('node:assert');
const input=JSON.parse(readFileSync(0,'utf8')).services;
const api=input.api.environment;
const host=input.edge.environment.SITE_HOST;
const secret=/^[0-9a-f]{64}$/i;
assert(/^(?:[a-z0-9][a-z0-9-]*\.)+[a-z]{2,}$/.test(host) && api.FRONTEND_ORIGINS==='https://'+host,'Set one matching HTTPS host');
function parseUrl(value) {
  try { return new URL(value); }
  catch { throw new Error('Invalid service URL. Check the private release configuration.'); }
}
const runtime=parseUrl(api.DATABASE_URL);
const admin=parseUrl(input.migrate.environment.DATABASE_URL);
assert(runtime.username==='peopleos_runtime' && admin.username==='peopleos_admin','Separate runtime and admin identities required');
for(const url of [runtime,admin])assert(url.host==='db:5432' && url.pathname==='/peopleos' && url.protocol==='postgresql:','Expected internal database');
assert(admin.password===input.db.environment.POSTGRES_PASSWORD,'Admin credentials disagree');
const backupKey=readFileSync(process.env.RELEASE_DIR+'/backup-key','utf8').trim();
const keys=[backupKey,api.JWT_SECRET,api.MFA_KEY,...api.RECORD_KEYS.split(','),admin.password,runtime.password];
assert(keys.every(k=>secret.test(k)) && new Set(keys.map(k=>k.toLowerCase())).size===keys.length,'Use distinct 32-byte random hex secrets');
for(const file of ['config','backup-key'])assert((statSync(process.env.RELEASE_DIR+'/'+file).mode&0o077)===0,'Restrict secret file permissions');
assert(/^\d+$/.test(api.RECORD_RETENTION_DAYS) && Number(api.RECORD_RETENTION_DAYS)<=36500,'Invalid retention period');
assert(api.BILLING_SANDBOX_ENABLED==='false','Disable billing simulation before release');
if(api.PEOPLEOS_AI_ENABLED==='true'){
  assert(api.OPENAI_API_KEY && api.OPENAI_MODEL,'AI provider configuration incomplete');
  assert(Number.isSafeInteger(Number(api.PEOPLEOS_AI_MONTHLY_LIMIT)) && Number(api.PEOPLEOS_AI_MONTHLY_LIMIT)>0,'Set a positive AI quota');
}
if(api.SMTP_URL){
  const mail=parseUrl(api.SMTP_URL);
  assert(mail.protocol==='smtps:' && mail.hostname,'Use encrypted SMTP on hosted releases');
  assert(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(api.MAIL_FROM) && !/\.test$/i.test(api.MAIL_FROM),'Configure the verified sender address');
}
for(const [service,config] of Object.entries(input))if(service!=='edge')assert(!config.ports?.length,'Unexpected public port');
if(process.argv.includes('--role'))process.stdout.write("ALTER ROLE peopleos_runtime PASSWORD '"+runtime.password+"';\n");
else console.log('Release configuration validated');
