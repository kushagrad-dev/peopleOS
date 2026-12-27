// Requires a separate, migrated local test database. Never point at development/production data.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { randomUUID, randomBytes } = require('node:crypto');
const net = require('node:net');
const { PrismaClient } = require('@prisma/client');

test('Phase 1 real API: tenant isolation, sessions, invitations and RBAC', { timeout: 120000 }, async () => {
  const database = process.env.PEOPLEOS_TEST_DATABASE_URL;
  assert.ok(database, 'Set PEOPLEOS_TEST_DATABASE_URL to an isolated database');
  const url = new URL(database);
  assert.ok(['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) &&
    /test/i.test(url.pathname), 'Only a local database with test in its name is permitted');

  const socket = net.createServer();
  await new Promise((resolve) => socket.listen(0, '127.0.0.1', resolve));
  const port = socket.address().port;
  await new Promise((resolve) => socket.close(resolve));
  const origin = 'http://localhost:5173';
  const db = new PrismaClient({ datasources: { db: { url: database } } });
  const server = spawn(process.execPath, ['dist/main.js'], {
    env: { ...process.env, NODE_ENV: 'test', PORT: String(port), DATABASE_URL: database,
      JWT_SECRET: randomBytes(32).toString('hex'), FRONTEND_ORIGINS: origin },
    stdio: ['ignore', 'ignore', 'inherit'],
  });
  const base = 'http://127.0.0.1:' + port + '/api';
  const password = randomBytes(24).toString('hex');
  async function request(path, { method = 'GET', body, token, cookie, expected = 200, from = origin } = {}) {
    const headers = { Origin: from };
    if (body) headers['Content-Type'] = 'application/json';
    if (token) headers.Authorization = 'Bearer ' + token;
    if (cookie) headers.Cookie = cookie;
    const response = await fetch(base + path, { method, headers, body: body && JSON.stringify(body) });
    const data = await response.json();
    assert.equal(response.status, expected, path + ': ' + JSON.stringify(data.message ?? data.status));
    return { data, cookie: response.headers.get('set-cookie')?.split(';')[0], headers: response.headers };
  }
  async function workspace() {
    const suffix = randomUUID();
    const email = suffix + '@example.test';
    const { data } = await request('/tenants', { method: 'POST', expected: 201,
      body: { name: 'Test ' + suffix, slug: 'test-' + suffix, fullName: 'Test Owner', email, password } });
    const login = await request('/auth/login', { method: 'POST', expected: 201,
      body: { tenantId: data.tenant.id, email, password } });
    return { tenant: data.tenant.id, token: login.data.accessToken, cookie: login.cookie, email };
  }

  try {
    let ready = false;
    for (let i = 0; i < 100; i++) {
      if (server.exitCode !== null) break;
      try { if ((await fetch(base + '/health')).ok) { ready = true; break; } } catch {}
      await new Promise((resolve) => setTimeout(resolve, 200));
    }
    assert.ok(ready, 'Backend did not start; migrate the test database and build first');
    const a = await workspace();
    const b = await workspace();
    assert.ok(a.cookie && b.cookie);
    const [role] = await db.$queryRaw`SELECT NOT (rolsuper OR rolbypassrls) AS restricted FROM pg_roles WHERE rolname = current_user`;
    assert.equal(role.restricted, true, 'RLS must be tested using a non-bypass runtime role');
    assert.equal(await db.tenant.count(), 0, 'Unscoped tenant query must fail closed');
    await request('/auth/login', { method: 'POST', expected: 401,
      body: { tenantId: b.tenant, email: a.email, password } });
    const { data: dep } = await request('/departments', { method: 'POST', expected: 201,
      token: a.token, body: { name: 'Engineering' } });
    const { data: emp } = await request('/employees', { method: 'POST', expected: 201,
      token: a.token, body: { fullName: 'Test Employee', employeeCode: 'TEST-1',
        workEmail: 'employee@example.test', departmentId: dep.department.id } });
    // Deliberately omit application tenant filters to exercise database policies.
    assert.equal(await db.employee.count(), 0);
    await db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT set_config('peopleos.tenant_id', ${a.tenant}, true)`;
      assert.equal(await tx.employee.count(), 1);
      assert.equal(await tx.tenant.findUnique({ where: { id: b.tenant } }), null);
    });
    assert.equal(await db.employee.count(), 0, 'Transaction-local scope must not leak');
    await assert.rejects(db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT set_config('peopleos.tenant_id', ${b.tenant}, true)`;
      await tx.department.create({ data: { tenantId: a.tenant, name: 'Forbidden insert' } });
    }));
    await db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT set_config('peopleos.tenant_id', ${b.tenant}, true)`;
      const result = await tx.employee.updateMany({ where: { id: emp.employee.id }, data: { fullName: 'Forbidden update' } });
      assert.equal(result.count, 0);
    });
    const audit = await request('/audit', { token: a.token });
    assert.ok(audit.data.events.some((event) => event.entityId === emp.employee.id && event.action === 'CREATED'));
    assert.ok(audit.data.events.some((event) => event.entityId === dep.department.id && event.action === 'CREATED'));
    const otherAudit = await request('/audit', { token: b.token });
    assert.equal(otherAudit.data.events.length, 0);
    await assert.rejects(db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT set_config('peopleos.tenant_id', ${a.tenant}, true)`;
      await tx.auditEvent.deleteMany();
    }), 'Runtime role must not delete audit events');
    const list = await request('/employees', { token: b.token });
    assert.equal(list.data.totalEmployees, 0);
    await request('/employees/' + emp.employee.id + '/status', { method: 'PATCH', expected: 404,
      token: b.token, body: { status: 'EXITED' } });
    await request('/departments/' + dep.department.id + '/employees', { token: b.token, expected: 404 });
    await request('/employees', { method: 'POST', expected: 400, token: b.token,
      body: { fullName: 'Other Employee', employeeCode: 'TEST-2', workEmail: 'other@example.test',
        departmentId: dep.department.id } });

    const employeePath = '/employees/' + emp.employee.id;
    await request(employeePath + '/archive', { method: 'PATCH', token: a.token, expected: 409 });
    await request(employeePath + '/archive', { method: 'PATCH', token: b.token, expected: 404 });
    await request(employeePath + '/status', { method: 'PATCH', token: a.token, body: { status: 'EXITED' } });
    await request(employeePath + '/archive', { method: 'PATCH', token: a.token });
    await request(employeePath + '/archive', { method: 'PATCH', token: a.token, expected: 409 });
    assert.equal((await request('/employees', { token: a.token })).data.totalEmployees, 0);
    assert.equal((await request('/departments/' + dep.department.id + '/employees', { token: a.token })).data.totalEmployees, 0);
    assert.equal((await request('/employees/archived', { token: a.token })).data.employees[0].id, emp.employee.id);
    assert.equal((await request('/employees/archived', { token: b.token })).data.totalEmployees, 0);
    await request(employeePath, { method: 'PATCH', token: a.token, expected: 404, body: { fullName: 'Blocked edit' } });
    await request(employeePath + '/status', { method: 'PATCH', token: a.token, expected: 404, body: { status: 'ACTIVE' } });
    await request(employeePath + '/restore', { method: 'PATCH', token: b.token, expected: 404 });
    await request(employeePath + '/restore', { method: 'PATCH', token: a.token });
    assert.equal((await request('/employees', { token: a.token })).data.employees[0].status, 'EXITED');
    const history = (await request('/audit', { token: a.token })).data.events;
    assert.ok(history.some(e => e.entityId === emp.employee.id && e.action === 'ARCHIVED'));
    assert.ok(history.some(e => e.entityId === emp.employee.id && e.action === 'RESTORED'));
    assert.equal(history.filter(e => e.entityId === emp.employee.id && e.action === 'ARCHIVED').length, 1);

    const invite = await request('/auth/invitations', { method: 'POST', token: a.token, expected: 201,
      body: { email: 'invited@example.test', fullName: 'Invited Employee', role: 'EMPLOYEE' } });
    const invitationHash = require('node:crypto').createHash('sha256').update(invite.data.invitationToken).digest('hex');
    await db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT set_config('peopleos.invitation_hash', ${invitationHash}, true)`;
      assert.equal(await tx.invitation.count(), 1);
      assert.equal(await tx.user.count(), 0);
      const result = await tx.invitation.updateMany({ data: { acceptedAt: new Date() } });
      assert.equal(result.count, 0, 'Token bootstrap scope must be read-only');
    });
    await request('/auth/register', { method: 'POST', expected: 201,
      body: { invitationToken: invite.data.invitationToken, password } });
    await request('/auth/register', { method: 'POST', expected: 400,
      body: { invitationToken: invite.data.invitationToken, password } });
    const employee = await request('/auth/login', { method: 'POST', expected: 201,
      body: { tenantId: a.tenant, email: 'invited@example.test', password } });
    await request('/employees', { expected: 403, token: employee.data.accessToken });
    await request('/audit', { expected: 403, token: employee.data.accessToken });
    await request('/employees/archived', { expected: 403, token: employee.data.accessToken });
    await request(employeePath + '/archive', { method: 'PATCH', expected: 403, token: employee.data.accessToken });
    const onboardingAudit = (await request('/audit', { token: a.token })).data.events;
    assert.ok(onboardingAudit.some(e => e.actorId === employee.data.user.id && e.action === 'CREATED' && e.entityType === 'EMPLOYEE'));
    await request('/employees', { expected: 401 });

    // Phase 4: policy evidence, role checks, tenant isolation and explicit confirmation.
    const employeeToken = employee.data.accessToken;
    const policy = (await request('/assistant/policies', { method: 'POST', expected: 201, token: a.token,
      body: { title: 'Volunteer leave', content: 'Volunteer leave may be requested for two days.' } })).data.policy;
    const evidence = (await request('/assistant/ask', { method: 'POST', expected: 201, token: employeeToken,
      body: { question: 'volunteer leave' } })).data;
    assert.equal(evidence.mode, 'extractive');
    assert.equal(evidence.sources[0].id, policy.id);
    assert.equal((await request('/assistant/ask', { method: 'POST', expected: 201, token: b.token,
      body: { question: 'volunteer leave' } })).data.sources.length, 0);
    assert.equal(await db.policyDocument.count(), 0);
    await request('/assistant/policies/' + policy.id, { method: 'PATCH', expected: 404, token: b.token,
      body: { title: 'Other', content: 'Forbidden' } });
    await request('/assistant/policies', { method: 'POST', expected: 403, token: employeeToken,
      body: { title: 'Forbidden', content: 'Forbidden' } });
    await request('/assistant/settings', { method: 'PATCH', expected: 403, token: employeeToken, body: { enabled: true } });
    await request('/assistant/team-summary', { expected: 403, token: employeeToken });
    assert.ok((await request('/assistant/team-summary', { token: a.token })).data.employees >= 1);
    assert.deepEqual((await request('/assistant/my-leave', { token: employeeToken })).data.summary, []);
    const draft = (await request('/assistant/drafts', { method: 'POST', expected: 201, token: employeeToken,
      body: { leaveType: 'CASUAL', startDate: '2030-01-05', endDate: '2030-01-06', reason: 'Synthetic test' } })).data.draft;
    assert.equal((await request('/leaves/my', { token: employeeToken })).data.totalRequests, 0);
    await request('/assistant/drafts/' + draft.id + '/confirm', { method: 'PATCH', expected: 404, token: b.token });
    await request('/assistant/drafts/' + draft.id + '/confirm', { method: 'PATCH', expected: 404, token: a.token });
    const confirmed = await request('/assistant/drafts/' + draft.id + '/confirm', { method: 'PATCH', token: employeeToken });
    assert.equal(confirmed.data.leave.status, 'PENDING');
    await request('/assistant/drafts/' + draft.id + '/confirm', { method: 'PATCH', expected: 409, token: employeeToken });
    assert.equal((await request('/leaves/my', { token: employeeToken })).data.totalRequests, 1);
    const discarded = (await request('/assistant/drafts', { method: 'POST', expected: 201, token: employeeToken,
      body: { leaveType: 'CASUAL', startDate: '2030-01-08', endDate: '2030-01-09', reason: 'Discard test' } })).data.draft;
    await request('/assistant/drafts/' + discarded.id + '/discard', { method: 'PATCH', token: employeeToken });
    await request('/assistant/drafts/' + discarded.id + '/confirm', { method: 'PATCH', expected: 409, token: employeeToken });
    await request('/assistant/policies/' + policy.id + '/archive', { method: 'PATCH', token: a.token });
    assert.equal((await request('/assistant/ask', { method: 'POST', expected: 201, token: employeeToken,
      body: { question: 'volunteer leave' } })).data.sources.length, 0);

    await request('/auth/refresh', { method: 'POST', cookie: a.cookie, from: 'https://untrusted.example', expected: 403 });
    const refreshed = await request('/auth/refresh', { method: 'POST', cookie: a.cookie });
    assert.notEqual(refreshed.cookie, a.cookie);
    assert.match(refreshed.headers.get('set-cookie'), /HttpOnly/i);
    await request('/auth/refresh', { method: 'POST', cookie: a.cookie, expected: 401 });
    await request('/auth/profile', { token: refreshed.data.accessToken });
    await request('/auth/logout', { method: 'POST', cookie: refreshed.cookie });
    await request('/auth/profile', { token: refreshed.data.accessToken, expected: 401 });
    await request('/auth/refresh', { method: 'POST', cookie: refreshed.cookie, expected: 401 });
    await request('/auth/profile', { token: b.token });
  } finally {
    server.kill();
    await db.$disconnect();
  }
});
