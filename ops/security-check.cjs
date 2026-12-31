// Fixed local release checks. No user-provided URLs, credentials or employee data.
const { execFileSync } = require('node:child_process');
const { readFileSync, statSync } = require('node:fs');
const { strict: assert } = require('node:assert');
const run = (cmd, ...args) => execFileSync(cmd, args, { encoding: 'utf8', timeout: 90000 });
const check = (condition, label) => {
  assert.ok(condition, 'Failed check: ' + label);
  console.log('PASS', label);
};
console.log(run('node','ops/source-check.cjs'));
const gitFiles = run('git', 'ls-files', '-z').split('\0');
check(!gitFiles.some(file => /(^|\/)\.env($|\.(?!example$))|\.(key|pem|dump|gpg|p12)$/i.test(file)), 'No tracked environment secrets, keys or dumps');
const compose = readFileSync('compose.yaml', 'utf8');
check(compose.includes('cap_drop: [ALL]') && compose.includes('read_only: true') &&
  compose.includes('BILLING_SANDBOX_ENABLED: "false"'), 'Container defaults');
for (const dir of ['.', 'frontend']) {
  const result = JSON.parse(run('npm', 'audit', '--prefix', dir, '--audit-level=high', '--json'));
  check(result.metadata.vulnerabilities.high === 0 && result.metadata.vulnerabilities.critical === 0,
    dir + ' dependency audit');
}
if (process.argv.includes('--local')) {
  for (const file of ['config','backup-key','local.key']) {
    check(!(statSync('.env.local-stack/' + file).mode & 0o077), 'Local access permissions on ' + file);
  }
  console.log(run('node','ops/audit-check.cjs'));
  check(run('docker','inspect','--format','{{.State.Health.Status}}','peopleos-release-scanner-1').trim()==='healthy','Scanner health');
  const names = ['api','web','db','mail','backup','scanner','prometheus','grafana'].map(service => 'peopleos-release-' + service + '-1');
  const ports = JSON.parse('[' + run('docker','inspect','--format','{{json .NetworkSettings.Ports}}',...names).trim().split('\n').join(',') + ']');
  check(ports.every((map, i) => Object.values(map).flat().filter(Boolean).every(binding =>
    [1,3,7].includes(i) && binding.HostIp === '127.0.0.1')), 'Only web, Grafana and test inbox published on loopback');
  check(run('docker','inspect','--format','{{.Config.User}} {{.HostConfig.ReadonlyRootfs}}',names[0]).trim() === 'node true', 'Non-root read-only API');
  const headers = path => run('curl','--max-time','8','--cacert','.env.local-stack/local.crt','-fsS','-D','-','-o','/dev/null','https://localhost:8443'+path).toLowerCase();
  const web = headers('/');
  const policy = web.split('\n').find(line => line.startsWith('content-security-policy:')) ?? '';
  check(["default-src 'self'", "form-action 'self'", "object-src 'none'", "frame-ancestors 'none'", "script-src 'self'"].every(rule => policy.includes(rule)), 'Content security policy');
  check(web.includes('x-content-type-options: nosniff') && web.includes('referrer-policy: no-referrer'), 'Browser headers');
  check(headers('/api/health/database').includes('cache-control: no-store'), 'Private API responses');
  console.log(run('./ops/status.sh'));
}
