// Requires a separate, migrated local test database. Never point at development/production data.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { randomUUID, randomBytes, createHmac } = require('node:crypto');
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
  const billingSecret = randomBytes(32).toString('hex');
  const server = spawn(process.execPath, ['dist/main.js'], {
    env: { ...process.env, RECORD_KEYS:randomBytes(32).toString("hex"), SMTP_URL: process.env.PEOPLEOS_TEST_MAIL === '1' ? 'smtp://127.0.0.1:11025' : '', NODE_ENV: 'test', MFA_KEY: randomBytes(32).toString('hex'), PORT: String(port), DATABASE_URL: database,
      JWT_SECRET: randomBytes(32).toString('hex'), FRONTEND_ORIGINS: origin,
      BILLING_SANDBOX_ENABLED: 'true', BILLING_SANDBOX_SECRET: billingSecret },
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
    const extra = await workspace();
    const post = async (path, body = {}, expected = 201) =>
      (await request(path, { token: extra.token, method: 'POST', body, expected })).data;
    const get = async path => (await request(path, { token: extra.token })).data;
    assert.equal((await get('/leaves/balances/my')).profileRequired, true);
    assert.equal((await post('/employees/data/link-owner')).linked, true);
    const csv = 'employeeCode,fullName,workEmail,jobTitle,joiningDate\nA1,Synthetic Person,import@example.test,Analyst,2026-10-01';
    const { previewId } = await post('/employees/data/import', { csv });
    assert.ok(previewId);
    assert.equal((await post('/employees/data/import', { csv, previewId })).imported, 1);
    assert.equal((await post('/employees/data/import', { csv, previewId })).reused, true);
    assert.equal((await get('/overview')).employees, 2);
    const reservation = await post('/auth/invitations', { fullName: 'New person', email: 'invite@example.test', role: 'EMPLOYEE' });
    assert.equal((await get('/billing')).seatsUsed, 3);
    await post('/auth/invitations/' + reservation.invitation.id + '/revoke');
    assert.equal((await get('/billing')).seatsUsed, 2);
    await post('/auth/register', { invitationToken: reservation.invitationToken, password }, 400);
    const shift = await post('/time/attendance/start');
    await post('/time/attendance/start', {}, 409);
    await post('/time/attendance/' + shift.id + '/end');
    assert.ok((await get('/time/attendance')).shifts[0].end);
    await post('/time/calendar/2030', { revision: 0, workingDays: [1,2,3,4,5], holidays: ['2030-01-01'] });
    const leave = await post('/leaves', { leaveType: 'CASUAL', startDate: '2030-01-01', endDate: '2030-01-06', reason: 'Calendar' });
    assert.equal(leave.leave.chargeDays, 3);
    await post('/time/calendar/2030', { revision: 1, workingDays: [0,1,2,3,4,5,6], holidays: [] });
    const balanceAfterEdit = await get('/leaves/balances/my?year=2030');
    assert.equal(balanceAfterEdit.balances.find(b => b.leaveType === 'CASUAL').pendingDays, 3);
    const schedule = {employeeId: leave.leave.employeeId, start:'2030-02-04T08:00:00Z',end:'2030-02-04T16:00:00Z', reason:'Day'};
    const scheduled = await post('/planning/shift',schedule);
    await post('/planning/shift',schedule,409);
    assert.equal((await get('/planning/2030-02'))[0].scheduled + (await get('/planning/2030-02'))[1].scheduled,480);
    const planPath = '/planning/shift/' + scheduled.id;
    const editShift = {start:schedule.start, end:'2030-02-04T15:00:00Z', reason:'Shorter day', revision:1};
    assert.equal((await post(planPath+'/edit',editShift)).revision,2);
    await post(planPath+'/edit',editShift,409);
    await post(planPath+'/cancel',{revision:1},409);
    assert.equal((await post(planPath+'/cancel',{revision:2})).status,'CANCELLED');
    assert.equal((await get('/planning/2030-02')).find(p=>p.own).scheduled,0);
    await post('/planning/shift',schedule);
    await request('/employees/'+leave.leave.employeeId+'/status',{method:'PATCH',token:extra.token,body:{status:'EXITED'},expected:403});
    const correction = await post('/planning/correction/'+shift.id, {start:'2025-02-01T07:00:00Z',end:'2025-02-01T08:00:00Z',reason:'Correction'});
    await post('/planning/review/'+correction.id,{status:'APPROVED'},404);
    await request('/leaves/policies',{method:'PATCH',token:extra.token,body:{year:2030,leaveType:'EARNED',allowanceDays:4}});
    const credit = {employeeId:leave.leave.employeeId,year:2030,month:3,days:2};
    assert.equal((await post('/planning/credit',credit)).allowanceDays,6);
    await post('/planning/credit',credit,409);
    const assignRegion = '/planning/region/'+leave.leave.employeeId;
    await post(assignRegion,{region:'NORTH'},400);
    await post('/time/calendar/2030?region=NORTH',{revision:0,workingDays:[0,1,2,3,4,5,6],holidays:['2030-05-01']});
    await post(assignRegion,{region:'NORTH'});
    assert.deepEqual(await get('/time/regions'),['NORTH']);
    const regional = await post('/leaves',{leaveType:'UNPAID',startDate:'2030-05-01',endDate:'2030-05-03',reason:'Regional'});
    assert.equal(regional.leave.chargeDays,2);
    const recurrence='/planning/recurrence/'+leave.leave.employeeId;
    await post(recurrence,{days:1,start:'2030-04'});
    const { PrismaService } = require('../dist/prisma/prisma.services');
    const { Automation } = require('../dist/automation');
    const jobsDb = new PrismaService({datasources:{db:{url:database}}});
    const jobs = new Automation(jobsDb);
    try {
      const run = () => jobs.processScope(extra.tenant,new Date('2030-04-15T00:00:00Z'));
      await Promise.all([run(),run()]);
      await run();
      const annual=await get('/leaves/balances/my?year=2030');
      assert.equal(annual.balances.find(b=>b.leaveType==='EARNED').allowanceDays,7);
      await post(recurrence,{days:0,start:'2030-04'});
      await jobs.processScope(extra.tenant,new Date('2030-05-15T00:00:00Z'));
      await post('/planning/credit',{...credit,month:5});
    } finally { await jobsDb.$disconnect(); }
    const records = '/employees/' + leave.leave.employeeId + '/records';
    const onboarding = { kind: 'Onboarding', title: 'Start', notes: 'Synthetic' };
    assert.equal((await post(records, onboarding)).created, 3);
    await post(records, onboarding, 409);
    const [task] = await get(records);
    await post(records + '/' + task.id + '/complete');
    assert.equal((await get(records)).filter(r => r.completedAt).length, 1);
    const upload = new FormData();
    upload.set('kind', 'Document');
    upload.set('title', 'Synthetic PDF');
    upload.set('notes', 'Restricted');
    upload.set('file', new Blob(['%PDF-1.4\n%%EOF']), 'sample.pdf');
    const uploadOptions = { method: 'POST', headers: { Authorization: 'Bearer ' + extra.token }, body: upload };
    assert.equal((await fetch(base + records, uploadOptions)).status, 400);
    const { PDFDocument } = require('pdf-lib');
    const staticPdf = await PDFDocument.create();
    staticPdf.addPage();
    upload.set('file',new Blob([await staticPdf.save()]),'sample.pdf');
    const uploaded = await fetch(base + records, { method: 'POST', headers: { Authorization: 'Bearer ' + extra.token }, body: upload });
    assert.equal(uploaded.status, 201);
    const documentId = (await get(records)).find(entry => entry.kind === 'Document').id;
    await db.$transaction(async tx=>{
      await tx.$queryRaw`SELECT set_config('peopleos.tenant_id', ${extra.tenant}, true)`;
      const stored=await tx.employeeRecord.findFirstOrThrow({where:{id:documentId}});
      assert.ok(stored.keyId);
      assert.notEqual(stored.notes,'Restricted');
      assert.notEqual(Buffer.from(stored.file).subarray(0,5).toString(),'%PDF-');
    });
    assert.equal((await get(records)).find(entry=>entry.id===documentId).notes,'Restricted');
    await post(records+'/'+documentId+'/redact',{},409);
    const documentFile = await fetch(base + records + '/' + documentId + '/file', { headers: uploadOptions.headers });
    assert.equal(documentFile.status, 200);
    assert.match(documentFile.headers.get('content-disposition'), /attachment/);
    staticPdf.getForm().createTextField('Example');
    upload.set('file',new Blob([await staticPdf.save()]),'form.pdf');
    assert.equal((await fetch(base + records, uploadOptions)).status, 400);
    assert.equal((await get(records))[0].file, undefined);
    const allocationPath = '/leaves/balances/employee/' + leave.leave.employeeId;
    const allocation = { year: 2030, leaveType: 'CASUAL', allowanceDays: 6 };
    await post(allocationPath, allocation);
    assert.equal((await get(allocationPath + '?year=2030')).entries[0].remaining, 3);
    await post(allocationPath, { ...allocation, allowanceDays: 2 }, 409);
    const { secret } = await post('/auth/security/setup', { password });
    const { TOTP } = require('otpauth');
    await post('/auth/security/require-mfa',{password,required:true},409);
    const { codes } = await post('/auth/security/confirm', { code: new TOTP({ secret }).generate() });
    assert.equal((await post('/auth/security/require-mfa',{password,required:true})).privilegedMfa,true);
    assert.equal((await get('/auth/security')).privilegedMfa,true);
    const credentials = { tenantId: extra.tenant, email: extra.email, password };
    await post('/auth/login', credentials, 403);
    await post('/auth/login', { ...credentials, code: codes[0] });
    await post('/auth/login', { ...credentials, code: codes[0] }, 403);
    assert.equal((await get('/auth/security')).otherSessions, 1);
    await post('/auth/security/sign-out-others');
    assert.equal((await get('/auth/security')).otherSessions, 0);
    assert.equal(await db.workCalendar.count(), 0);
    assert.equal(await db.attendance.count(), 0);

    if (process.env.PEOPLEOS_TEST_MAIL === '1') {
      const temp = await workspace();
      const identity = {tenantId:temp.tenant,email:temp.email};
      await post('/auth/request-reset',identity);
      const inbox='http://127.0.0.1:18025/api/v1/';
      let message;
      for(let i=0;i<30&&!message;i++){
        await new Promise(r=>setTimeout(r,100));
        const list=await (await fetch(inbox+'messages')).json();
        message=list.messages.find(m=>m.To.some(to=>to.Address===temp.email));
      }
      assert.ok(message);
      const mail=await (await fetch(inbox+'message/'+message.ID)).json();
      const code=mail.Text.match(/[a-f0-9]{24}/)[0];
      const reset={...identity,password:randomBytes(18).toString('hex'),code};
      await post('/auth/recover',reset);
      await post('/auth/recover',reset,403);
      await request('/auth/profile',{token:temp.token,expected:401});
      await post('/auth/login',{...identity,password:reset.password});
    }
    const timings = [];
    const batches = process.env.PEOPLEOS_EXTENDED_QA === '1' ? 120 : 8;
    for(let group=0;group<batches;group++){
      await Promise.all(Array.from({length:5},async()=>{
        const start=performance.now();
        const overview=await get('/overview');
        assert.equal(overview.employees,2);
        timings.push(performance.now()-start);
      }));
    }
    console.log('Overview,', timings.length, 'requests at concurrency five, p95 ms',Math.ceil(timings.sort((a,b)=>a-b)[Math.ceil(timings.length*0.95)-1]));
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
    const nextEvents = await request('/audit?before='+audit.data.events[0].id,{token:a.token});
    assert.ok(!nextEvents.data.events.some(event=>event.id===audit.data.events[0].id));
    await request('/audit?before='+audit.data.events[0].id,{token:b.token,expected:404});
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
    assert.equal((await request('/auth/security',{token:employeeToken})).data.overview,undefined);
    assert.ok((await request('/auth/security',{token:a.token})).data.overview.administrators>=1);
    await request(records, { token: employeeToken, expected: 403 });
    assert.deepEqual((await request(records, { token: b.token })).data, []);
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

    // Phase 3: yearly allowance, concurrency, direct reports, and notification ownership.
    const policyBody = { year: 2030, leaveType: 'CASUAL', allowanceDays: 3 };
    await request('/leaves/policies', { method: 'PATCH', token: employeeToken, expected: 403, body: policyBody });
    await request('/leaves/policies', { method: 'PATCH', token: a.token, body: policyBody });
    assert.equal((await request('/leaves/policies?year=2030', { token: b.token })).data.policies.length, 0);
    assert.equal(await db.leavePolicy.count(), 0);
    assert.equal(await db.leaveNotification.count(), 0);
    const balance = async () => (await request('/leaves/balances/my?year=2030', { token: employeeToken })).data.balances.find(row => row.leaveType === 'CASUAL');
    assert.equal((await balance()).remainingDays, 1);
    const submit = (startDate) => fetch(base + '/leaves', { method: 'POST', headers: { Authorization: 'Bearer ' + employeeToken, 'Content-Type': 'application/json' },
      body: JSON.stringify({ leaveType: 'CASUAL', startDate, endDate: startDate, reason: 'Concurrent synthetic request' }) });
    const attempts = await Promise.all([submit('2030-02-01'), submit('2030-02-02')]);
    assert.deepEqual(attempts.map(r => r.status).sort(), [201, 409]);
    const reserved = (await attempts.find(r => r.status === 201).json()).leave;
    assert.equal((await balance()).remainingDays, 0);
    await request('/leaves/' + reserved.id + '/cancel', { method: 'PATCH', token: employeeToken });
    assert.equal((await balance()).remainingDays, 1);
    const blockedDraft = (await request('/assistant/drafts', { method: 'POST', expected: 201, token: employeeToken,
      body: { leaveType: 'CASUAL', startDate: '2030-03-01', endDate: '2030-03-02', reason: 'Over allowance' } })).data.draft;
    await request('/assistant/drafts/' + blockedDraft.id + '/confirm', { method: 'PATCH', token: employeeToken, expected: 409 });
    async function managerAccount(name, workspace) {
      const email = name.toLowerCase().replace(/ /g, '-') + '@example.test';
      const invite = (await request('/auth/invitations', { method: 'POST', expected: 201, token: workspace.token, body: { fullName: name, email, role: 'MANAGER' } })).data;
      await request('/auth/register', { method: 'POST', expected: 201, body: { invitationToken: invite.invitationToken, password } });
      const login = (await request('/auth/login', { method: 'POST', expected: 201, body: { tenantId: workspace.tenant, email, password } })).data;
      return { token: login.accessToken, id: login.user.id };
    }
    const manager = await managerAccount('Manager One', a);
    const unrelated = await managerAccount('Manager Two', a);
    const foreign = await managerAccount('Foreign Manager', b);
    const reporting = (await request('/leaves/reporting', { token: a.token })).data;
    const report = reporting.employees.find(e => e.userId === employee.data.user.id);
    assert.ok(report);
    const assignment = '/leaves/reporting/' + report.id;
    await request(assignment, { method: 'PATCH', token: a.token, body: { managerUserId: foreign.id }, expected: 400 });
    await request(assignment, { method: 'PATCH', token: b.token, body: { managerUserId: foreign.id }, expected: 404 });
    await request(assignment, { method: 'PATCH', token: a.token, body: { managerUserId: manager.id } });
    assert.equal((await request('/leaves', { token: unrelated.token })).data.totalRequests, 0);
    await request('/leaves/' + confirmed.data.leave.id + '/review', { method: 'PATCH', token: unrelated.token, expected: 404, body: { status: 'APPROVED' } });
    await request('/leaves/' + confirmed.data.leave.id + '/review', { method: 'PATCH', token: foreign.token, expected: 404, body: { status: 'APPROVED' } });
    assert.ok((await request('/leaves', { token: manager.token })).data.leaves.some(l => l.id === confirmed.data.leave.id));
    const direct = (await request('/leaves', { method: 'POST', expected: 201, token: employeeToken, body: { leaveType: 'CASUAL', startDate: '2030-04-01', endDate: '2030-04-01', reason: 'Direct report test' } })).data.leave;
    const inbox = (await request('/leaves/notifications', { token: manager.token })).data.notifications;
    const submitted = inbox.find(n => n.leaveId === direct.id && n.event === 'SUBMITTED');
    assert.ok(submitted);
    assert.equal(submitted.reason, undefined);
    await request('/leaves/notifications/' + submitted.id + '/read', { method: 'PATCH', token: unrelated.token, expected: 404 });
    await request('/leaves/notifications/' + submitted.id + '/read', { method: 'PATCH', token: manager.token });
    if(process.env.PEOPLEOS_TEST_MAIL === '1')await request('/auth/security/notices',{method:'POST',body:{emailNotices:true},token:employeeToken,expected:201});
    await request('/leaves/' + direct.id + '/review', { method: 'PATCH', token: manager.token, body: { status: 'REJECTED' } });
    assert.equal((await balance()).remainingDays, 1);
    await request('/leaves/' + confirmed.data.leave.id + '/review', { method: 'PATCH', token: manager.token, body: { status: 'APPROVED' } });
    const finalBalance = await balance();
    assert.equal(finalBalance.approvedDays, 2);
    assert.equal(finalBalance.pendingDays, 0);
    assert.equal(finalBalance.remainingDays, 1);
    if (process.env.PEOPLEOS_TEST_MAIL === '1') {
      const digestDb = new PrismaService({datasources:{db:{url:database}}});
      const worker = new Automation(digestDb);
      const previousSmtp = process.env.SMTP_URL;
      process.env.SMTP_URL = 'smtp://127.0.0.1:11025';
      try {
        await Promise.all([worker.processScope(a.tenant),worker.processScope(a.tenant)]);
        const stamp = () => digestDb.inTenant(a.tenant, async tx => (await tx.user.findUniqueOrThrow({
          where:{id:employee.data.user.id},select:{lastDigest:true}
        })).lastDigest);
        const delivered = await digestDb.inTenant(a.tenant,tx=>tx.leaveNotification.count({
          where:{userId:employee.data.user.id,mailedAt:{not:null},event:{in:['APPROVED','REJECTED']}}
        }));
        assert.equal(delivered,2);
        const firstDigest = await stamp();
        assert.ok(firstDigest);
        await worker.processScope(a.tenant);
        assert.deepEqual(await stamp(), firstDigest);
      } finally {
        if(previousSmtp===undefined) delete process.env.SMTP_URL;
        else process.env.SMTP_URL=previousSmtp;
        await digestDb.$disconnect();
      }
    }
    const employeeInbox = (await request('/leaves/notifications', { token: employeeToken })).data.notifications;
    assert.ok(employeeInbox.some(n => n.event === 'APPROVED' && n.leaveId === confirmed.data.leave.id));
    assert.ok(employeeInbox.some(n => n.event === 'REJECTED' && n.leaveId === direct.id));
    await request('/leaves/' + direct.id + '/review', { method: 'PATCH', token: manager.token, expected: 409, body: { status: 'APPROVED' } });

    // Phase 5: integer payroll, effective structures, transactional snapshots, idempotency and privacy.
    const payrollPeriod = '2030-06';
    const salaryBody = { effectiveMonth: '2030-01', currency: 'INR', baseMinor: 100050, allowanceMinor: 10025, deductionMinor: 5075 };
    const salaryPath = '/payroll/salaries/' + report.id;
    await request('/payroll/salaries?period=' + payrollPeriod, { token: employeeToken, expected: 403 });
    await request('/payroll/runs', { token: manager.token, expected: 403 });
    await request(salaryPath, { method: 'PATCH', token: b.token, body: salaryBody, expected: 404 });
    await request(salaryPath, { method: 'PATCH', token: employeeToken, body: salaryBody, expected: 403 });
    await request(salaryPath, { method: 'PATCH', token: a.token, body: { ...salaryBody, deductionMinor: 999999 }, expected: 400 });
    await request(salaryPath, { method: 'PATCH', token: a.token, body: { ...salaryBody, baseMinor: 0.1 }, expected: 400 });
    await request('/payroll/runs', { method: 'POST', token: a.token, body: { period: payrollPeriod }, expected: 409 });
    assert.equal((await request('/payroll/runs', { token: a.token })).data.runs.length, 0);
    const payrollEmployees = (await request('/payroll/salaries?period=' + payrollPeriod, { token: a.token })).data.employees;
    assert.equal(payrollEmployees.length, 3);
    assert.ok(!payrollEmployees.some(e => e.id === emp.employee.id));
    for (const person of payrollEmployees) {
      await request('/payroll/salaries/' + person.id, { method: 'PATCH', token: a.token,
        body: person.id === report.id ? salaryBody : { ...salaryBody, currency: 'USD' } });
    }
    // A future salary must not alter a prior month.
    await request(salaryPath, { method: 'PATCH', token: a.token, body: { ...salaryBody, effectiveMonth: '2030-07', baseMinor: 200000 } });
    assert.equal((await request('/payroll/salaries?period=' + payrollPeriod, { token: a.token })).data.employees.find(e => e.id === report.id).salary.baseMinor, 100050);
    assert.equal(await db.salaryStructure.count(), 0);
    assert.equal(await db.payrollRun.count(), 0);
    assert.equal(await db.payrollItem.count(), 0);
    const createPreview = () => request('/payroll/runs', { method: 'POST', token: a.token, body: { period: payrollPeriod }, expected: 201 });
    const previews = await Promise.all([createPreview(), createPreview()]);
    const first = previews[0].data;
    assert.equal(first.run.id, previews[1].data.run.id);
    assert.equal(first.run.items.length, 3);
    assert.equal(first.run.items.find(e => e.employeeId === report.id).netMinor, 105000);
    assert.equal(first.totals.length, 2);
    assert.equal(first.run.revision, 1);
    const runPath = '/payroll/runs/' + first.run.id;
    assert.equal((await request('/payroll/payslips/my', { token: employeeToken })).data.payslips.length, 0);
    await request(runPath, { token: employeeToken, expected: 403 });
    await request(runPath, { token: b.token, expected: 404 });
    await request(runPath + '/approve', { method: 'PATCH', token: b.token, body: { revision: 1 }, expected: 404 });
    await request(runPath + '/approve', { method: 'PATCH', token: manager.token, body: { revision: 1 }, expected: 403 });
    await request(salaryPath, { method: 'PATCH', token: a.token, body: { ...salaryBody, effectiveMonth: payrollPeriod, baseMinor: 110050 } });
    assert.equal((await createPreview()).data.run.items.find(e => e.employeeId === report.id).netMinor, 105000);
    await request(runPath + '/approve', { method: 'PATCH', token: a.token, body: { revision: 1 }, expected: 409 });
    const rebuilt = (await request(runPath + '/refresh', { method: 'PATCH', token: a.token, body: { revision: 1 } })).data.run;
    assert.equal(rebuilt.revision, 2);
    assert.equal(rebuilt.items.find(e => e.employeeId === report.id).netMinor, 115000);
    await request(runPath + '/approve', { method: 'PATCH', token: a.token, body: { revision: 1 }, expected: 409 });
    const approve = () => request(runPath + '/approve', { method: 'PATCH', token: a.token, body: { revision: 2 } });
    const approvals = await Promise.all([approve(), approve()]);
    assert.equal(approvals[0].data.run.status, 'APPROVED');
    assert.equal(approvals[0].data.run.approvedAt, approvals[1].data.run.approvedAt);
    await request(runPath + '/refresh', { method: 'PATCH', token: a.token, body: { revision: 2 }, expected: 409 });
    await request(salaryPath, { method: 'PATCH', token: a.token, body: { ...salaryBody, effectiveMonth: payrollPeriod, baseMinor: 130000 } });
    const own = (await request('/payroll/payslips/my', { token: employeeToken })).data.payslips;
    assert.equal(own.length, 1);
    assert.equal(own[0].employeeId, report.id);
    assert.equal(own[0].netMinor, 115000);
    const pdfPath = '/payroll/payslips/my/' + own[0].id + '/pdf';
    await request(pdfPath, { token: manager.token, expected: 404 });
    await request(pdfPath, { token: foreign.token, expected: 404 });
    const payslipPdf = await fetch(base + pdfPath, { headers: { Origin: origin, Authorization: 'Bearer ' + employeeToken } });
    assert.equal(payslipPdf.status, 200);
    assert.match(payslipPdf.headers.get('content-type'), /^application\/pdf/);
    const parsedSlip = await PDFDocument.load(await payslipPdf.arrayBuffer());
    assert.equal(parsedSlip.getPageCount(), 1);
    assert.equal(own[0].run.period, payrollPeriod);
    const mgrSlips = (await request('/payroll/payslips/my', { token: manager.token })).data.payslips;
    assert.equal(mgrSlips.length, 1);
    assert.notEqual(mgrSlips[0].employeeId, report.id);
    assert.equal((await request('/payroll/payslips/my', { token: foreign.token })).data.payslips.length, 0);
    assert.equal((await request('/payroll/runs', { token: b.token })).data.runs.length, 0);
    await db.$transaction(async tx => {
      await tx.$queryRaw`SELECT set_config('peopleos.tenant_id', ${a.tenant}, true)`;
      assert.equal((await tx.payrollRun.updateMany({ where: { id: first.run.id }, data: { revision: 3 } })).count, 0);
      assert.equal((await tx.payrollItem.deleteMany({ where: { runId: first.run.id } })).count, 0);
    });
    const adjustment = {period:payrollPeriod,currency:'INR',bonus:4000,reimbursement:2000,correction:-1000,deduction:500,payableDays:null,reason:'One time'};
    const adjustmentPath = '/payroll/adjustments/' + report.id;
    await request(adjustmentPath, {method:'PATCH',token:a.token,body:adjustment,expected:409});
    await request(adjustmentPath, {method:'PATCH',token:a.token,body:{...adjustment,period:'2030-07'}});
    const nextRun = (await request('/payroll/runs',{method:'POST',token:a.token,expected:201,body:{period:'2030-07'}})).data.run;
    assert.equal(nextRun.items.find(e=>e.employeeId===report.id).adjustment.bonus,4000);
    // Even a restricted-role SQL transaction cannot append items to approved payroll.
    await assert.rejects(db.$transaction(async tx => {
      await tx.$queryRaw`SELECT set_config('peopleos.tenant_id', ${a.tenant}, true)`;
      await tx.payrollItem.create({ data: { tenantId: a.tenant, runId: first.run.id, employeeId: emp.employee.id,
        employeeName: 'Invalid insertion', employeeCode: 'BLOCKED', currency: 'INR',
        baseMinor: 100, allowanceMinor: 0, deductionMinor: 0, grossMinor: 100, netMinor: 100 } });
    }));
    const payrollAudit = (await request('/audit', { token: a.token })).data.events;
    assert.equal(payrollAudit.filter(e => e.entityId === first.run.id && e.action === 'STATUS_CHANGED').length, 1);

    // Entitlements, signed event replay and tenant separation.
    const bill = await request('/billing', { token: a.token });
    assert.equal(bill.data.entitlement, 'STARTER');
    assert.equal(bill.data.seatLimit, 50);
    assert.equal(bill.headers.get('cache-control'), 'no-store');
    assert.ok(bill.headers.get('x-request-id'));
    await request('/billing', { token: employeeToken, expected: 403 });
    await request('/billing/sandbox/plan', { token: manager.token, method: 'PATCH', body: { plan: 'GROWTH' }, expected: 403 });
    const event = { tenantId: b.tenant, eventId: randomUUID(), version: 2, plan: 'GROWTH', status: 'ACTIVE' };
    async function billingEvent(value, valid = true, expected = 200) {
      const body = JSON.stringify(value);
      const timestamp = String(Math.floor(Date.now() / 1000));
      const signature = createHmac('sha256', billingSecret).update(timestamp + '.').update(body).digest('hex');
      const response = await fetch(base + '/billing/sandbox/events', { method: 'POST', body,
        headers: { 'Content-Type': 'application/json', 'x-billing-timestamp': timestamp,
          'x-billing-signature': valid ? signature : '0'.repeat(64) } });
      const data = await response.json();
      assert.equal(response.status, expected, JSON.stringify(data));
      return data;
    }
    await billingEvent(event, false, 401);
    assert.equal((await billingEvent(event)).applied, true);
    assert.equal((await billingEvent(event)).duplicate, true);
    await billingEvent({ ...event, plan: 'SCALE' }, true, 409);
    assert.equal((await billingEvent({ ...event, eventId: randomUUID(), version: 1, plan: 'SCALE' })).applied, false);
    assert.equal((await request('/billing', { token: b.token })).data.entitlement, 'GROWTH');
    assert.equal((await request('/billing', { token: a.token })).data.entitlement, 'STARTER');
    assert.equal(await db.subscription.count(), 0);
    assert.equal(await db.billingEvent.count(), 0);
    await billingEvent({ ...event, eventId: randomUUID(), version: 3, status: 'CANCELLED' });
    assert.equal((await request('/billing', { token: b.token })).data.entitlement, 'STARTER');
    // Fill the isolated workspace to one short of capacity, then race two creations.
    const current = (await request('/billing', { token: b.token })).data.seatsUsed;
    assert.ok(current < 49);
    await db.$transaction(async tx => {
      await tx.$queryRaw`SELECT set_config('peopleos.tenant_id', ${b.tenant}, true)`;
      await tx.employee.createMany({ data: Array.from({ length: 49 - current }, (_, n) => ({
        tenantId: b.tenant, employeeCode: 'CAP-' + n, fullName: 'Synthetic Seat ' + n, workEmail: 'cap-' + n + '@example.test'
      })) });
    });
    const createSeat = n => fetch(base + '/employees', { method: 'POST', headers: { Authorization: 'Bearer ' + b.token, 'Content-Type': 'application/json' },
      body: JSON.stringify({ employeeCode: 'RACE-' + n, fullName: 'Synthetic Race ' + n, workEmail: 'race-' + n + '@example.test' }) });
    const results = await Promise.all([createSeat(1), createSeat(2)]);
    assert.deepEqual(results.map(r => r.status).sort(), [201, 409]);
    assert.equal((await request('/billing', { token: b.token })).data.seatsUsed, 50);
    await request('/billing/sandbox/plan', { method: 'PATCH', token: b.token, body: { plan: 'GROWTH' } });
    assert.equal((await createSeat(3)).status, 201);
    await request('/billing/sandbox/plan', { method: 'PATCH', token: b.token, body: { plan: 'STARTER' } });
    assert.equal((await createSeat(4)).status, 409);
    assert.equal((await request('/billing', { token: b.token })).data.seatsUsed, 51);

    const updateStatus = status => request('/employees/'+report.id+'/status',
      {method:'PATCH',token:a.token,body:{status}});
    await updateStatus('EXITED');
    await request('/auth/profile',{token:employeeToken,expected:401});
    const oldLogin = {tenantId:a.tenant,email:'invited@example.test',password};
    await request('/auth/login',{method:'POST',body:oldLogin,expected:401});
    await updateStatus('ACTIVE');
    await request('/auth/profile',{token:employeeToken,expected:401});
    await request('/auth/login',{method:'POST',body:oldLogin,expected:201});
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

    const privileged=await post('/auth/invitations',{fullName:'Enrollment Test',role:'ADMIN',email:'enroll@example.test'});
    await post('/auth/register',{invitationToken:privileged.invitationToken,password});
    const restricted=await request('/auth/login',{method:'POST',body:{email:'enroll@example.test',tenantId:extra.tenant,password},expected:201});
    assert.equal(restricted.data.user.enrollMfa,true);
    const restrictedToken=restricted.data.accessToken;
    await request('/overview',{token:restrictedToken,expected:403});
    const setup=await request('/auth/security/setup',{token:restrictedToken,body:{password},method:'POST',expected:201});
    await request('/auth/security/confirm',{token:restrictedToken,body:{code:new TOTP({secret:setup.data.secret}).generate()},method:'POST',expected:201});
    await request('/overview',{token:restrictedToken});
    await db.$transaction(async tx=>{
      await tx.$queryRaw`SELECT set_config('peopleos.tenant_id', ${extra.tenant}, true)`;
      await tx.authSession.updateMany({where:{userId:restricted.data.user.id},data:{lastSeen:new Date(Date.now()-31*60000)}});
    });
    await request('/auth/profile',{token:restrictedToken,expected:401});
    await request('/auth/refresh',{method:'POST',cookie:restricted.cookie,expected:401});
    // The optional mail test above already consumed one request in this window.
    // Empty bodies fail validation without issuing or sending a reset code.
    const remaining = process.env.PEOPLEOS_TEST_MAIL === '1' ? 19 : 20;
    const burst = await Promise.all(Array.from({ length: remaining + 2 }, async () => {
      const response = await fetch(base + '/auth/request-reset', {
        method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json' }, body: '{}',
      });
      await response.arrayBuffer();
      return response.status;
    }));
    assert.equal(burst.filter(status => status === 400).length, remaining);
    assert.equal(burst.filter(status => status === 429).length, 2);
  } finally {
    server.kill();
    await db.$disconnect();
  }
});
