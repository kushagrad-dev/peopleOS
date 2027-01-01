const ts=require('typescript');
const fs=require('node:fs');
const paths=require('node:child_process').execFileSync('git',['ls-files','src/**/*.ts'],{encoding:'utf8'}).trim().split('\n');
const lines=['# PeopleOS API reference','',
  'All routes use the /api prefix. The local release is served by [the HTTPS proxy](https://localhost:8443). Use JSON unless a handler accepts multipart data or returns a download. The login response contains a short-lived access token. Authenticated calls use a Bearer token. Refresh and logout require the HttpOnly session cookie and an allowed Origin. Keep tokens out of logs and query strings.',
  '', 'Role annotations are additional checks. Handlers also enforce ownership, tenant scope, session state and workflow rules. The source links show request fields and response shapes. See the integration test for synthetic examples.',''];
function decorators(n) {
  return (ts.getDecorators(n)??[]).map(d=>d.expression).filter(ts.isCallExpression)
    .map(d=>({name:d.expression.getText(),args:d.arguments.map(a=>ts.isStringLiteral(a)?a.text:a.getText())}));
}
const find=(n,name)=>decorators(n).find(x=>x.name===name);
let routes=0;
for(const path of paths.sort()){
  if(path.endsWith('.spec.ts'))continue;
  const source=ts.createSourceFile(path,fs.readFileSync(path,'utf8'),ts.ScriptTarget.Latest,true);
  for(const item of source.statements.filter(ts.isClassDeclaration)){
    const base=find(item,'Controller');
    if(!base)continue;
    lines.push('## '+item.name.text.replace(/Controller$/,'').replace(/([a-z])([A-Z])/g,'$1 $2'),'','| Method | Endpoint | Declared controls | Handler |','| --- | --- | --- | --- |');
    for(const fn of item.members.filter(ts.isMethodDeclaration)){
      const verb=decorators(fn).find(d=>/^(Get|Post|Patch|Put|Delete)$/.test(d.name));
      if(!verb)continue;
      const url=['/api',base.args[0],verb.args[0]].filter(Boolean).join('/');
      const guards=[...decorators(item),...decorators(fn)].filter(x=>x.name==='UseGuards').flatMap(x=>x.args);
      const roles=(find(fn,'Roles')??find(item,'Roles'))?.args.map(x=>x==='...admin'?'OWNER, ADMIN, HR_MANAGER':x.replace(/^Role\./,'')).join(', ');
      const access=[guards.includes('JwtAuthGuard')?'Session':'Handler checks',roles,guards.includes('AuthRateLimitGuard')?'Throttled':''].filter(Boolean).join(' · ');
      lines.push('| '+verb.name.toUpperCase()+' | `'+url+'` | '+access+' | ['+fn.name.getText()+'](../'+path+'#L'+(source.getLineAndCharacterOfPosition(fn.getStart()).line+1)+') |');
      routes++;
    }
    lines.push('');
  }
}
if(routes<60)throw Error('Unexpected endpoint count');
fs.writeFileSync('docs/API.md',lines.join('\n'));
console.log(routes,'endpoints');
