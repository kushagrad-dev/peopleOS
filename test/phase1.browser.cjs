const { test } = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { randomUUID, randomBytes } = require('node:crypto');
const { chromium } = require('playwright');

test('Chromium: session, employee core and HR assistant regression', { timeout: 120000 }, async () => {
  const database = process.env.PEOPLEOS_TEST_DATABASE_URL;
  assert.ok(database, 'Use a separate migrated local test database');
  const url = new URL(database);
  assert.ok(['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) && /test/i.test(url.pathname));
  const origin = 'http://localhost:5173';
  const api = 'http://localhost:3000/api';
  const backend = spawn(process.execPath, ['dist/main.js'], {
    env: { ...process.env, NODE_ENV: 'test', PORT: '3000', DATABASE_URL: database,
      JWT_SECRET: randomBytes(32).toString('hex'), FRONTEND_ORIGINS: origin,
      BILLING_SANDBOX_ENABLED: 'true', BILLING_SANDBOX_SECRET: randomBytes(32).toString('hex') },
    stdio: ['ignore', 'ignore', 'inherit'],
  });
  const frontend = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--host', 'localhost', '--port', '5173', '--strictPort'], {
    cwd: 'frontend', stdio: ['ignore', 'ignore', 'inherit'],
  });
  let browser;
  async function ready(address) {
    for (let i = 0; i < 100; i++) {
      try { if ((await fetch(address)).ok) return; } catch {}
      await new Promise((resolve) => setTimeout(resolve, 200));
    }
    assert.fail('Server did not start: ' + address);
  }
  try {
    await Promise.all([ready(api + '/health'), ready(origin)]);
    const id = randomUUID();
    const email = id + '@example.test';
    const password = randomBytes(24).toString('hex');
    const created = await fetch(api + '/tenants', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Browser Test', slug: 'test-' + id,
        fullName: 'Browser Test Owner', email, password }),
    });
    assert.equal(created.status, 201);
    const { tenant } = await created.json();
    browser = await chromium.launch({ headless: true });
    const context = await browser.newContext();
    const page = await context.newPage();
    const login = (tab) => tab.getByRole('button', { name: 'Sign in to PeopleOS' });
    const welcome = (tab) => tab.getByRole('heading', { name: 'Welcome, Browser Test Owner' });
    await page.goto(origin);
    await login(page).waitFor();
    await page.getByPlaceholder('Enter your company tenant ID').fill(tenant.id);
    await page.getByPlaceholder('you@company.com').fill(email);
    await page.getByPlaceholder('Enter your password').fill(password);
    await login(page).click();
    await welcome(page).waitFor();
    // Exercise the actual employee and department UI against the isolated API.
    await page.getByRole('button', { name: 'Add department' }).click();
    const departmentForm = page.locator('form').filter({ has: page.getByRole('heading', { name: 'New department' }) });
    await departmentForm.getByLabel('Name', { exact: true }).fill('Browser Engineering');
    await departmentForm.getByRole('button', { name: 'Save', exact: true }).click();
    const deptRow = page.locator('li').filter({ hasText: 'Browser Engineering' });
    await deptRow.waitFor();
    await deptRow.getByRole('button', { name: 'Edit' }).click();
    const editDepartment = page.locator('form').filter({ has: page.getByRole('heading', { name: 'Edit department' }) });
    await editDepartment.getByLabel('Name', { exact: true }).fill('Browser Operations');
    await editDepartment.getByRole('button', { name: 'Save', exact: true }).click();
    await page.locator('li').filter({ hasText: 'Browser Operations' }).waitFor();

    await page.getByRole('button', { name: 'Add employee' }).click();
    const employeeForm = page.locator('form').filter({ has: page.getByRole('heading', { name: 'Add employee' }) });
    await employeeForm.getByLabel('Employee code').fill('BROWSER-1');
    await employeeForm.getByLabel('Full name').fill('Browser Employee');
    await employeeForm.getByLabel('Work email').fill('browser-employee@example.test');
    await employeeForm.getByLabel('Department').selectOption({ label: 'Browser Operations' });
    await employeeForm.getByRole('button', { name: 'Save employee' }).click();
    const row = page.locator('li').filter({ hasText: 'Browser Employee' });
    await row.waitFor();
    await row.getByRole('button', { name: 'Edit' }).click();
    const editForm = page.locator('form').filter({ has: page.getByRole('heading', { name: 'Edit employee' }) });
    await editForm.getByLabel('Job title').fill('Browser Analyst');
    await editForm.getByRole('button', { name: 'Save employee' }).click();
    await row.getByText(/Browser Analyst/).waitFor();
    await row.getByRole('button', { name: 'Edit' }).click();
    await page.getByRole('combobox', { name: 'Employee status', exact: true }).selectOption('EXITED');
    await page.getByRole('button', { name: 'Update status' }).click();
    await row.getByText(/EXITED/).waitFor();
    page.once('dialog', dialog => dialog.accept());
    await row.getByRole('button', { name: 'Archive', exact: true }).click();
    await row.waitFor({ state: 'hidden' });
    await page.getByRole('button', { name: 'Archived employees' }).click();
    await row.waitFor();
    page.once('dialog', dialog => dialog.accept());
    await row.getByRole('button', { name: 'Restore', exact: true }).click();
    await row.waitFor({ state: 'hidden' });
    await page.getByRole('button', { name: 'Current employees' }).click();
    await row.getByText(/EXITED/).waitFor();
    const audit = page.locator('#audit');
    await audit.getByText('EMPLOYEE · ARCHIVED', { exact: true }).waitFor();
    await audit.getByText('EMPLOYEE · RESTORED', { exact: true }).waitFor();

    // The policy library is published by an HR role and read by an invited employee.
    const assistant = page.locator('#assistant');
    await assistant.getByLabel('Policy title').fill('Browser volunteering');
    await assistant.getByLabel('Policy text').fill('Employees may request two days for volunteering.');
    await assistant.getByRole('button', { name: 'Publish policy' }).click();
    await assistant.locator('li').filter({ hasText: 'Browser volunteering' }).waitFor();
    await assistant.getByLabel('Policy question').fill('volunteering days');
    await assistant.getByRole('button', { name: 'Ask HR assistant' }).click();
    await assistant.getByRole('heading', { name: 'Browser volunteering' }).waitFor();
    await assistant.getByRole('button', { name: 'Team summary' }).click();
    await assistant.getByText('pendingLeaves', { exact: true }).waitFor();

    const cookie = (await context.cookies()).find((item) => item.name === 'peopleos_refresh');
    assert.ok(cookie?.httpOnly);
    assert.equal(cookie.sameSite, 'Lax');
    assert.equal(await page.evaluate(() => sessionStorage.getItem('peopleos_token')), null);
    assert.ok(!(await page.evaluate(() => document.cookie)).includes('peopleos_refresh'));
    // Reload and a new tab both restore the session; concurrent rotation is serialized.
    const second = await context.newPage();
    await Promise.all([page.reload(), second.goto(origin)]);
    await Promise.all([welcome(page).waitFor(), welcome(second).waitFor()]);
    const rotated = (await context.cookies()).find((item) => item.name === 'peopleos_refresh');
    assert.notEqual(rotated.value, cookie.value);
    const isolated = await browser.newContext();
    const guest = await isolated.newPage();
    await guest.goto(origin);
    await login(guest).waitFor();
    // A real invited employee must not see HR or audit navigation.
    const owner = await fetch(api + '/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ tenantId: tenant.id, email, password }) });
    assert.equal(owner.status, 201);
    const { accessToken } = await owner.json();
    const invitedEmail = 'browser-invited@example.test';
    const invitation = await fetch(api + '/auth/invitations', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + accessToken }, body: JSON.stringify({ fullName: 'Browser Invited', email: invitedEmail, role: 'EMPLOYEE' }) });
    assert.equal(invitation.status, 201);
    const { invitationToken } = await invitation.json();
    const registration = await fetch(api + '/auth/register', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ invitationToken, password }) });
    assert.equal(registration.status, 201);
    await guest.getByPlaceholder('Enter your company tenant ID').fill(tenant.id);
    await guest.getByPlaceholder('you@company.com').fill(invitedEmail);
    await guest.getByPlaceholder('Enter your password').fill(password);
    await login(guest).click();
    await guest.getByRole('heading', { name: 'Welcome, Browser Invited' }).waitFor();
    assert.equal(await guest.getByRole('link', { name: 'Audit history' }).count(), 0);
    assert.equal(await guest.getByRole('link', { name: 'People' }).count(), 0);
    // Configure leave allowance with the real HR UI before submitting a draft.
    const managerEmail = 'browser-manager@example.test';
    const managerInvite = await fetch(api + '/auth/invitations', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + accessToken }, body: JSON.stringify({ fullName: 'Browser Manager', email: managerEmail, role: 'MANAGER' }) });
    assert.equal(managerInvite.status, 201);
    const managerRegistration = await fetch(api + '/auth/register', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ invitationToken: (await managerInvite.json()).invitationToken, password }) });
    assert.equal(managerRegistration.status, 201);
    await page.locator('#overview').getByRole('button', { name: 'Refresh', exact: true }).click();
    await page.getByLabel('Reporting employee').locator('option').filter({ hasText: 'Browser Invited' }).waitFor({ state: 'attached' });
    await page.getByLabel('Reporting employee').selectOption({ label: 'Browser Invited' });
    await page.getByLabel('Reporting manager').selectOption({ label: 'Browser Manager' });
    await page.getByRole('button', { name: 'Save reporting manager' }).click();
    await page.getByText('Reporting manager saved.', { exact: true }).waitFor();
    await page.getByLabel('Allowance year').fill('2030');
    await page.getByLabel('Allowance type').selectOption('CASUAL');
    await page.getByLabel('Allowance days').fill('3');
    await page.getByRole('button', { name: 'Save allowance' }).click();
    await page.getByText('Leave allowance saved.', { exact: true }).waitFor();
    await guest.getByLabel('Balance year').selectOption('2030');
    await guest.getByText('3 days left', { exact: true }).waitFor();
    const guestAssistant = guest.locator('#assistant');
    assert.equal(await guestAssistant.getByRole('heading', { name: 'Published policies' }).count(), 0);
    assert.equal(await guestAssistant.getByRole('button', { name: 'Team summary' }).count(), 0);
    await guestAssistant.getByLabel('Policy question').fill('volunteering days');
    await guestAssistant.getByRole('button', { name: 'Ask HR assistant' }).click();
    await guestAssistant.getByRole('heading', { name: 'Browser volunteering' }).waitFor();
    await guestAssistant.getByLabel('Draft start date').fill('2030-02-01');
    await guestAssistant.getByLabel('Draft end date').fill('2030-02-02');
    await guestAssistant.getByLabel('Draft reason').fill('Browser draft test');
    await guestAssistant.getByRole('button', { name: 'Preview leave request' }).click();
    await guestAssistant.getByRole('heading', { name: 'Review before submitting' }).waitFor();
    await guestAssistant.getByRole('button', { name: 'Confirm and submit leave' }).click();
    await guestAssistant.getByText('Leave request submitted for review.', { exact: true }).waitFor();
    await guestAssistant.getByRole('button', { name: 'My leave summary' }).click();
    await guestAssistant.getByText('PENDING', { exact: true }).waitFor();
    await guest.getByText('1 day left', { exact: true }).waitFor();
    const managerContext = await browser.newContext();
    const managerPage = await managerContext.newPage();
    await managerPage.goto(origin);
    await managerPage.getByPlaceholder('Enter your company tenant ID').fill(tenant.id);
    await managerPage.getByPlaceholder('you@company.com').fill(managerEmail);
    await managerPage.getByPlaceholder('Enter your password').fill(password);
    await login(managerPage).click();
    await managerPage.getByRole('heading', { name: 'Welcome, Browser Manager' }).waitFor();
    assert.equal(await managerPage.getByRole('link', { name: 'People' }).count(), 0);
    assert.equal(await managerPage.getByRole('heading', { name: 'Leave settings' }).count(), 0);
    const team = managerPage.locator('section').filter({ has: managerPage.getByRole('heading', { name: 'Team leave requests', exact: true }) }).last();
    const requestCard = team.locator('article').filter({ hasText: 'Browser draft test' });
    await requestCard.getByRole('button', { name: 'Approve', exact: true }).click();
    await requestCard.getByText('APPROVED', { exact: true }).waitFor();
    await guest.getByRole('button', { name: 'Refresh notifications' }).click();
    const notification = guest.locator('#notifications li').filter({ hasText: 'Leave request approved' });
    await notification.getByRole('button', { name: 'Mark as read' }).click();
    await notification.getByText('Read', { exact: true }).waitFor();
    // Payroll preview and employee-only approved payslip in real Chromium.
    const adminPayroll = page.locator('#payroll');
    const employeePayroll = guest.locator('#payroll');
    const managerPayroll = managerPage.locator('#payroll');
    assert.equal(await employeePayroll.getByRole('heading', { name: 'Payroll administration' }).count(), 0);
    assert.equal(await managerPayroll.getByRole('heading', { name: 'Payroll administration' }).count(), 0);
    await adminPayroll.getByLabel('Payroll period').fill('2030-06');
    await adminPayroll.getByLabel('Payroll employee').locator('option').filter({ hasText: 'Browser Invited' }).waitFor({ state: 'attached' });
    await adminPayroll.getByLabel('Payroll employee').selectOption({ label: 'Browser Invited — missing' });
    await adminPayroll.getByLabel('Monthly base pay').fill('1000.50');
    await adminPayroll.getByLabel('Monthly allowances').fill('100.25');
    await adminPayroll.getByLabel('Monthly deductions').fill('50.75');
    await adminPayroll.getByRole('button', { name: 'Save salary structure' }).click();
    await adminPayroll.getByText('Salary structure saved.', { exact: true }).waitFor();
    await adminPayroll.getByLabel('Payroll employee').locator('option').filter({ hasText: 'Browser Invited — configured' }).waitFor({ state: 'attached' });
    await adminPayroll.getByLabel('Payroll employee').selectOption({ label: 'Browser Manager — missing' });
    await adminPayroll.getByLabel('Monthly base pay').fill('1500');
    await adminPayroll.getByRole('button', { name: 'Save salary structure' }).click();
    await adminPayroll.getByText('2 of 2 employees configured', { exact: true }).waitFor();
    await adminPayroll.getByRole('button', { name: 'Open payroll preview' }).click();
    await adminPayroll.getByText('DRAFT · Revision 1', { exact: true }).waitFor();
    await adminPayroll.getByRole('row').filter({ hasText: 'Browser Invited' }).getByText('INR 1,050.00', { exact: true }).waitFor();
    await employeePayroll.getByRole('button', { name: 'Refresh payslips' }).click();
    await employeePayroll.getByText('No approved payslips yet.', { exact: true }).waitFor();
    await adminPayroll.getByRole('button', { name: 'Refresh draft snapshot' }).click();
    await adminPayroll.getByText('DRAFT · Revision 2', { exact: true }).waitFor();
    page.once('dialog', dialog => dialog.accept());
    await adminPayroll.getByRole('button', { name: 'Approve payroll' }).click();
    await adminPayroll.getByText('APPROVED · Revision 2', { exact: true }).waitFor();
    await employeePayroll.getByRole('button', { name: 'Refresh payslips' }).click();
    await employeePayroll.getByText('Net pay: INR 1,050.00', { exact: true }).waitFor();
    const downloaded = guest.waitForEvent('download');
    await employeePayroll.getByRole('button', { name: 'Download payslip' }).click();
    const download = await downloaded;
    assert.equal(download.suggestedFilename(), 'payslip-2030-06.html');
    const printSlip = await require('node:fs/promises').readFile(await download.path(), 'utf8');
    assert.ok(printSlip.includes('Browser Invited') && printSlip.replace(/\s/g, ' ').includes('INR 1,050.00'));
    assert.ok(!printSlip.includes('Browser Manager'));
    await managerPayroll.getByRole('button', { name: 'Refresh payslips' }).click();
    await managerPayroll.getByText('Net pay: INR 1,500.00', { exact: true }).waitFor();
    assert.equal(await managerPayroll.getByText('Net pay: INR 1,050.00', { exact: true }).count(), 0);
    // Owner-only plan selection, actual API entitlement and restricted portal.
    const billing = page.locator('#billing');
    await billing.getByRole('heading', { name: 'Starter plan active' }).waitFor();
    assert.equal(await guest.locator('#billing').count(), 0);
    assert.equal(await managerPage.locator('#billing').count(), 0);
    await billing.getByRole('button', { name: 'Select Growth' }).click();
    await billing.getByRole('heading', { name: 'Growth plan active' }).waitFor();
    await page.reload();
    await billing.getByRole('heading', { name: 'Growth plan active' }).waitFor();
    // Lean phase 1. Use real sessions, PostgreSQL and browser controls.
    const ops = page.locator('#operations');
    const ownLogin = async (tenantId, emailAddress) => {
      const response = await fetch(api + '/auth/login', { method:'POST',
        headers:{'Content-Type':'application/json'}, body:JSON.stringify({ tenantId, email:emailAddress, password }) });
      assert.equal(response.status,201);
      return (await response.json()).accessToken;
    };
    const callOps = (token, route, body) => fetch(api + '/' + route, {
      method: body ? 'POST' : 'GET',
      headers: { Authorization:'Bearer '+token, 'Content-Type':'application/json' },
      body: body ? JSON.stringify(body) : undefined,
    });
    const adminKey = await ownLogin(tenant.id,email);
    const staffKey = await ownLogin(tenant.id,invitedEmail);
    const other = await fetch(api + '/tenants', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name:'Isolation', slug:'other-'+id, fullName:'Other Owner', email,password }),
    });
    assert.equal(other.status,201);
    const secondTenant = (await other.json()).tenant.id;
    const otherKey = await ownLogin(secondTenant,email);
    const punches = await Promise.all([1,2].map(()=>callOps(staffKey,'attendance/clock-in',{})));
    assert.deepEqual(punches.map(x=>x.status).sort(),[201,409]);
    assert.equal((await callOps(staffKey,'attendance/clock-out',{})).status,201);
    assert.equal((await (await callOps(otherKey,'attendance/me')).json()).shifts.length,0);
    assert.equal((await callOps(staffKey,'operations/team?day=2025-01-01')).status,403);
    const adjustment = { start:'2025-01-01T09:00',end:'2025-01-01T17:30',reason:'Missed both punches' };
    const proposed = await callOps(staffKey,'operations/corrections',adjustment);
    assert.equal(proposed.status,201);
    const decisionPath = 'operations/corrections/'+(await proposed.json()).id;
    const supervisorKey = await ownLogin(tenant.id,managerEmail);
    const direct = await (await callOps(supervisorKey,'operations/team?day=2025-01-01')).json();
    assert.ok(direct.people.some(p => p.fullName === 'Browser Invited'));
    assert.ok(!direct.people.some(p => p.fullName === 'Browser Test Owner'));
    const accept = {status:'Approved'};
    assert.equal((await callOps(otherKey,decisionPath,accept)).status,403);
    assert.equal((await callOps(staffKey,decisionPath,accept)).status,403);
    assert.equal((await callOps(supervisorKey,decisionPath,accept)).status,201);
    assert.equal((await callOps(adminKey,decisionPath,accept)).status,409);
    const report = await (await callOps(adminKey,'operations/team?day=2025-01-01')).json();
    assert.ok(report.people.some(p=>p.minutes===510));
    await ops.getByText('My profile',{exact:true}).click();
    await ops.getByLabel('Preferred name').fill('Sam');
    await ops.getByRole('button',{name:'Save my profile'}).click();
    await ops.getByText('Profile saved.',{exact:true}).waitFor();
    await ops.getByText('Holiday calendar',{exact:true}).click();
    await ops.getByLabel('Holiday date').fill('2027-01-01');
    await ops.getByLabel('Holiday name').fill('Company holiday');
    await ops.getByRole('button',{name:'Add holiday'}).click();
    await ops.getByText('2027-01-01 · Company holiday',{exact:true}).waitFor();
    await ops.getByText('Import employees',{exact:true}).click();
    // Exercise shared-string and inline-string cells before replacing the preview with CSV.
    const { zipSync, strToU8 } = require('../frontend/node_modules/fflate');
    const excelSample = zipSync({
      'xl/sharedStrings.xml': strToU8('<sst><si><t>Excel Analyst</t></si></sst>'),
      'xl/worksheets/sheet1.xml': strToU8('<worksheet><sheetData>'+
        '<row><c r="A1"><v>employeeCode</v></c><c r="B1"><v>fullName</v></c><c r="C1"><v>workEmail</v></c></row>'+
        '<row><c r="A2" t="inlineStr"><is><t>XL01</t></is></c><c r="B2" t="s"><v>0</v></c><c r="C2"><v>excel@example.test</v></c></row>'+
        '</sheetData></worksheet>'),
    });
    await ops.getByLabel('Employee file').setInputFiles({
      name:'preview.xlsx', mimeType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      buffer:Buffer.from(excelSample),
    });
    await ops.getByText(/XL01 · Excel Analyst/).waitFor();
    await ops.getByLabel('Employee file').setInputFiles({
      name:'people.csv',mimeType:'text/csv',
      buffer:Buffer.from('employeeCode,fullName,workEmail,jobTitle\r\nCI22,"Taylor, Alex",alex@example.test,Analyst'),
    });
    await ops.getByRole('button',{name:'Import 1 record'}).click();
    await ops.getByText('1 employee imported.',{exact:true}).waitFor();
    await ops.getByText('Onboarding checklist',{exact:true}).click();
    const checklist = ops.locator('fieldset').filter({hasText:'CI22'});
    await checklist.getByRole('checkbox').first().click();
    await checklist.getByText(/CI22 · 1\/3/).waitFor();
    const snapshot = await (await callOps(adminKey,'operations/workspace')).json();
    assert.equal(snapshot.profile.preferredName,'Sam');
    const isolatedSnapshot = await (await callOps(otherKey,'operations/workspace')).json();
    assert.equal(isolatedSnapshot.holidays.length,0);
    assert.ok(!isolatedSnapshot.employees.some(p=>p.employeeCode==='CI22'));
    const batch = {rows:['CI23','CI22'].map(employeeCode=>({ employeeCode,fullName:'Alex',workEmail:employeeCode+'@example.test' }))};
    assert.equal((await callOps(staffKey,'operations/import',batch)).status,403);
    assert.equal((await callOps(adminKey,'operations/import',batch)).status,409);
    assert.ok(!(await (await callOps(adminKey,'operations/workspace')).json()).employees.some(p=>p.employeeCode==='CI23'));
    // Phase 2: exercise linked employee and HR permissions with disposable data.
    const personnel = async key => {
      const response = await callOps(key,'personnel');
      assert.equal(response.status,200);
      return response.json();
    };
    const staffView = await personnel(staffKey);
    assert.equal(staffView.people.length,1);
    const member = staffView.people[0];
    assert.ok(member.self);
    const pathFor = 'personnel/'+member.id+'/';
    const today = staffView.today.slice(0,10);
    const schedule = {birthday:today.slice(5),probation:today};
    assert.equal((await callOps(staffKey,pathFor+'dates',schedule)).status,403);
    assert.equal((await callOps(adminKey,pathFor+'dates',schedule)).status,201);
    const upload = async (key,bytes) => {
      const form = new FormData();
      form.append('file',new Blob([bytes],{type:'application/pdf'}),'sample.pdf');
      return fetch(api+'/'+pathFor+'files',{method:'POST',headers:{Authorization:'Bearer '+key},body:form});
    };
    const sample = '%PDF-1.4\n%synthetic\n%%EOF';
    assert.equal((await upload(staffKey,sample)).status,403);
    assert.equal((await upload(adminKey,'plain text')).status,400);
    const stored = await upload(adminKey,sample);
    assert.equal(stored.status,201);
    const fileRoute=pathFor+'files/'+(await stored.json()).id;
    assert.equal((await callOps(otherKey,fileRoute)).status,404);
    assert.equal((await callOps(supervisorKey,fileRoute)).status,404);
    assert.equal(await (await callOps(staffKey,fileRoute)).text(),sample);
    const assetInfo={tag:'LT-900',label:'Laptop'};
    const equipment=await callOps(adminKey,pathFor+'assets',assetInfo);
    assert.equal(equipment.status,201);
    const equipmentId=(await equipment.json()).id;
    assert.equal((await callOps(adminKey,pathFor+'assets',assetInfo)).status,409);
    const exitRequest=await callOps(staffKey,pathFor+'resign',{lastDay:'2099-02-01',note:'Synthetic'});
    assert.equal(exitRequest.status,201);
    const exitRoute=pathFor+'exits/'+(await exitRequest.json()).id+'/';
    assert.equal((await callOps(staffKey,exitRoute+'review',{state:'Accepted'})).status,403);
    assert.equal((await callOps(adminKey,exitRoute+'review',{state:'Accepted'})).status,201);
    for(const task of ['access','settlement','handover'])
      assert.equal((await callOps(adminKey,exitRoute+'task',{task,done:true})).status,201);
    assert.equal((await callOps(adminKey,exitRoute+'complete',{})).status,409);
    assert.equal((await callOps(adminKey,pathFor+'assets/'+equipmentId+'/return',{})).status,201);
    assert.equal((await callOps(adminKey,exitRoute+'complete',{})).status,201);
    assert.equal((await personnel(staffKey)).people[0].exits[0].state,'Completed');
    const records=page.locator('#personnel');
    await records.getByText('Refresh records',{exact:true}).click();
    await records.getByText(/Birthday · Browser Invited/).click();
    await records.getByText(/Probation review · Browser Invited/).waitFor();
    await records.getByText('Letters and certificates',{exact:true}).click();
    for(const kind of ['Offer letter','Experience letter','Internship certificate']) {
      await records.getByLabel('Document type').selectOption({label:kind});
      await records.getByLabel('Position',{exact:true}).fill('Analyst');
      await records.getByLabel('Start date',{exact:true}).fill('2024-01-01');
      if(kind==='Offer letter') await records.getByLabel('Compensation and terms').fill('Example terms');
      else await records.getByLabel('End date',{exact:true}).fill('2025-01-01');
      await records.getByLabel('Authorised signatory').fill('Example HR');
      await records.getByText('Generate preview',{exact:true}).click();
      await records.getByRole('heading',{name:kind,exact:true}).waitFor();
      assert.ok((await page.locator('#personnel-print').textContent()).includes('Browser Invited'));
    }
    await page.emulateMedia({media:'print'});
    assert.equal(await records.isVisible(),false);
    assert.ok(await page.locator('#personnel-print').isVisible());
    await page.emulateMedia({media:'screen'});
    assert.equal((await fetch(api+'/'+fileRoute,{method:'DELETE',headers:{Authorization:'Bearer '+adminKey}})).status,200);
    assert.equal((await callOps(staffKey,fileRoute)).status,404);
    const claim = new FormData();
    claim.append('amount','42.50'); claim.append('description','Bus fare'); claim.append('spent',today);
    claim.append('receipt',new Blob([sample]),'receipt.pdf');
    const submitted = await fetch(api+'/desk/expenses',{method:'POST',headers:{Authorization:'Bearer '+staffKey},body:claim});
    assert.equal(submitted.status,201);
    const expenseRoute='desk/expenses/'+(await submitted.json()).id;
    assert.equal((await callOps(otherKey,expenseRoute)).status,404);
    assert.equal((await callOps(staffKey,expenseRoute,accept)).status,403);
    assert.equal((await callOps(adminKey,expenseRoute,accept)).status,201);
    assert.equal((await callOps(adminKey,expenseRoute,accept)).status,409);
    await page.locator('#desk').getByText('Refresh desk').click();
    await page.locator('#desk').getByText(/Bus fare/).waitFor();
    const personalBalance=await callOps(staffKey,'assistant/ask',{question:'What is my leave balance?',useModel:false});
    assert.match((await personalBalance.json()).answer,/remaining leave/);
    assert.equal((await callOps(staffKey,'assistant/letter',{kind:'Offer letter'})).status,403);
    assert.equal((await callOps(staffKey,'launch/trial',{})).status,403);
    assert.equal((await callOps(staffKey,'launch/feedback',{message:'Private test feedback'})).status,201);
    assert.equal((await (await callOps(otherKey,'launch')).json()).feedback.length,0);
    assert.equal((await (await callOps(adminKey,'launch')).json()).feedback[0].message,'Private test feedback');
    assert.equal((await callOps(staffKey,'launch/logo',{logo:''})).status,403);
    assert.equal((await callOps(adminKey,'launch/logo',{logo:'https://invalid.example'})).status,400);
    await page.locator('#setup summary').first().click();
    await page.getByRole('button',{name:'Start 14-day Growth trial'}).click();
    await page.getByText(/Growth trial ends/).waitFor();
    assert.equal((await callOps(adminKey,'launch/trial',{})).status,409);
    assert.equal((await callOps(adminKey,'launch/checkout',{})).status,503);
    assert.equal((await callOps(adminKey,'recovery/reset',{tenantId:tenant.id,code:'0'.repeat(64),password})).status,400);
    // Seed one disposable code without contacting an email provider.
    const { PrismaClient } = require('@prisma/client');
    const isolatedDb = new PrismaClient({ datasources: { db: { url: database } } });
    const code = randomBytes(32).toString('hex');
    try {
      await isolatedDb.$transaction(async tx=>{
        await tx.$queryRaw`SELECT set_config('peopleos.tenant_id', ${secondTenant}, true)`;
        const target=await tx.user.findFirstOrThrow({where:{tenantId:secondTenant,email}});
        await tx.recovery.create({data:{tenantId:secondTenant,userId:target.id,
          digest:require('node:crypto').createHash('sha256').update(code).digest('hex'),
          expires:new Date(Date.now()+60000)}});
      });
    } finally { await isolatedDb.$disconnect(); }
    const newSecret=randomBytes(24).toString('hex');
    const resetBody={tenantId:secondTenant,code,password:newSecret};
    assert.equal((await callOps(otherKey,'recovery/reset',{...resetBody,tenantId:tenant.id})).status,400);
    assert.equal((await callOps(otherKey,'recovery/reset',resetBody)).status,201);
    assert.equal((await callOps(otherKey,'recovery/reset',resetBody)).status,400);
    assert.equal((await callOps(otherKey,'launch')).status,401);
    assert.equal((await callOps(adminKey,'launch')).status,200);
    await managerContext.close();
    await isolated.close();
    await page.getByRole('button', { name: 'Sign out' }).click();
    await Promise.all([login(page).waitFor(), login(second).waitFor()]);
    assert.ok(!(await context.cookies()).some((item) => item.name === 'peopleos_refresh'));
    await page.reload();
    await login(page).waitFor();
    await context.close();
  } finally {
    try { await browser?.close(); } finally { backend.kill(); frontend.kill(); }
  }
});
