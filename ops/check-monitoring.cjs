const {execFileSync} = require('node:child_process');
const assert=require('node:assert/strict');
async function verify(){
  const response=await fetch('http://127.0.0.1:3301/api/health',{signal:AbortSignal.timeout(5000)});
  assert.equal((await response.json()).database,'ok');
  const query=path=>JSON.parse(execFileSync('docker',['exec','peopleos-release-api-1','node','-e',
    'fetch('+JSON.stringify('http://prometheus:9090/api/v1/'+path)+',{signal:AbortSignal.timeout(5000)}).then(r=>r.text()).then(console.log)'],
    {encoding:'utf8',timeout:10000})).data;
  const targets=query('targets').activeTargets;
  assert.ok(targets.some(t=>t.labels.job==='peopleos'&&t.health==='up'),'Metrics target is not yet up');
  const rules=query('rules').groups.flatMap(g=>g.rules);
  assert.ok(rules.length>=7,'Missing alert rules');
  for(const metric of ['peopleos_backup_timestamp','peopleos_database_bytes','peopleos_jobs_index_timestamp','peopleos_http_total']){
    assert.ok(query('query?query='+metric).result.length>0,'Missing metric '+metric);
  }
  const alerts=rules.filter(r=>r.state==='firing').map(r=>r.name);
  console.log(JSON.stringify({grafana:'ok',metrics:'up',rules:rules.length,alerts}));
  if(alerts.length)process.exitCode=1;
}
verify().catch(e=>{console.error(e.message);process.exitCode=1;});
