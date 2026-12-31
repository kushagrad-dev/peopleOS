// Local append-only audit checkpoint. Store no raw audit data outside the DB.
const {execFileSync}=require('node:child_process');
const fs=require('node:fs');
const {createHmac}=require('node:crypto');
const path='.env.local-stack/audit.json';
const key=fs.readFileSync('.env.local-stack/backup-key');
const sign=value=>createHmac('sha256',key).update('audit-check-v1\0'+value).digest('hex');
const lines=execFileSync('docker',['exec','peopleos-release-db-1','psql','-XAt','-U','peopleos_admin','-d','peopleos','-c',
  'SELECT id, encode(sha256(convert_to(to_jsonb(a)::text,\'UTF8\')),\'hex\') FROM "AuditEvent" a ORDER BY id'],
  {encoding:'utf8',maxBuffer:64*1024*1024}).trim().split('\n').filter(Boolean);
const entries=Object.fromEntries(lines.map(line=>line.split('|')));
if(fs.existsSync(path)){
  const previous=JSON.parse(fs.readFileSync(path,'utf8'));
  if(previous.mac!==sign(JSON.stringify(previous.entries)) ||
      Object.entries(previous.entries).some(([id,digest])=>entries[id]!==digest)) throw Error('Audit checkpoint mismatch. Preserve the previous checkpoint and investigate.');
} else if(!process.argv.includes('--initialize'))throw Error('Missing audit checkpoint. Verify backup before initializing.');
const temp=path+'.'+process.pid;
fs.writeFileSync(temp,JSON.stringify({entries,mac:sign(JSON.stringify(entries))}),{mode:0o600,flag:'wx'});
fs.renameSync(temp,path);
console.log('Verified audit entries',lines.length);
