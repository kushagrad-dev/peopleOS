// Check only first-party tracked files. Never print matches.
const {execFileSync}=require('node:child_process');
const {readFileSync,statSync}=require('node:fs');
const files=execFileSync('git',['ls-files','-z'],{encoding:'utf8'}).split('\0').filter(Boolean);
const patterns=[
  ['private key material',/-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/],
  ['provider credential',/\b(?:ghp_[a-zA-Z0-9]{36}|sk_live_[A-Za-z0-9]{20,}|AKIA[A-Z0-9]{16})\b/],
  ['literal application secret',/(?:JWT_SECRET|RECORD_KEYS|MFA_KEY)\s*[:=]\s*["']?[a-fA-F0-9]{64}\b/],
];
const rules=[
  ['dynamic code execution',/\beval\s*\(|\bnew Function\s*\(/],
  ['unreviewed HTML rendering',/dangerouslySetInnerHTML|\.innerHTML\s*=/],
  ['unparameterized database call',/\$(?:execute|query)RawUnsafe\b/],
  ['TLS verification disabled',/rejectUnauthorized\s*:\s*false/],
];
const findings=[];
for(const path of files){
  if(!statSync(path,{throwIfNoEntry:false})?.isFile())continue;
  const src=readFileSync(path,'utf8');
  for(const [name,re] of [...patterns,...(/^(frontend\/)?src\/.*\.tsx?$/.test(path)?rules:[])])
    if(re.test(src))findings.push({path,name});
}
console.log(JSON.stringify({files:files.length,findings}));
if(findings.length)process.exitCode=1;
