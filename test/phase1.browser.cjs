const { test } = require('node:test');
const assert = require('node:assert/strict');
const { buffer, text } = require('node:stream/consumers');
const { spawn } = require('node:child_process');
const { randomUUID, randomBytes } = require('node:crypto');
const engine = process.env.PEOPLEOS_BROWSER_ENGINE || 'chromium';
const browserType = require('playwright')[engine];

test(engine + ' session, employee core and HR assistant regression', { timeout: 120000 }, async () => {
  const database = process.env.PEOPLEOS_TEST_DATABASE_URL;
  assert.ok(database, 'Use a separate migrated local test database');
  const url = new URL(database);
  assert.ok(['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) && /test/i.test(url.pathname));
  const origin = 'http://localhost:5173';
  const api = 'http://localhost:3000/api';
  const backend = spawn(process.execPath, ['dist/main.js'], {
    env: { ...process.env, RECORD_KEYS:randomBytes(32).toString("hex"), SMTP_URL: '', NODE_ENV: 'test', PORT: '3000', DATABASE_URL: database,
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
    browser = await browserType.launch({ headless: true, channel: process.env.PEOPLEOS_BROWSER_CHANNEL || undefined });
    const context = await browser.newContext();
    context.setDefaultTimeout(10000);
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
    async function visit(tab, route) {
      await tab.locator('nav a[href="#' + route + '"]').click();
      await tab.waitForLoadState('networkidle');
    }
    await page.getByRole('button', { name: 'Dark mode' }).click();
    await page.getByRole('button', { name: 'Search workspace' }).click();
    await page.getByLabel('Search pages and people').fill('attendance');
    await page.getByRole('dialog').getByRole('link', {name:'Time & attendance'}).click();
    await page.getByText('Monthly attendance',{exact:true}).waitFor();
    await page.getByRole('button', { name: 'Dark mode' }).click();
    await visit(page, 'people');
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
    await visit(page, 'time');
    await page.getByText('Schedule a shift',{exact:true}).click();
    const form = page.locator('form').filter({has:page.getByRole('button',{name:'Schedule',exact:true})});
    await form.getByRole('combobox').selectOption({label:'Browser Employee'});
    const period = new Date().toISOString().slice(0,7);
    await form.locator('[name=start]').fill(period+'-15T09:00');
    await form.locator('[name=end]').fill(period+'-15T16:00');
    await form.locator('[name=reason]').fill('Morning coverage');
    await form.getByRole('button',{name:'Schedule',exact:true}).click();
    await page.locator('summary').filter({hasText:'7.00 h scheduled'}).click();
    await page.getByText('Edit or cancel shift',{exact:true}).click();
    const change = page.locator('form').filter({has:page.getByRole('button',{name:'Save shift'})});
    await change.locator('[name=end]').fill(period+'-15T17:00');
    await change.getByRole('button',{name:'Save shift'}).click();
    await page.locator('summary').filter({hasText:'8.00 h scheduled'}).waitFor();
    await page.getByText('Edit or cancel shift',{exact:true}).click();
    page.once('dialog',dialog=>dialog.accept());
    await change.getByRole('button',{name:'Cancel shift'}).click();
    await page.getByText(/CANCELLED · Morning coverage/).waitFor();
    await visit(page, 'people');
    await row.waitFor();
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
    await visit(page, 'settings');
    const audit = page.locator('#audit');
    await audit.getByText('EMPLOYEE · ARCHIVED', { exact: true }).waitFor();
    await audit.getByText('EMPLOYEE · RESTORED', { exact: true }).waitFor();

    // The policy library is published by an HR role and read by an invited employee.
    await visit(page, 'assistant');
    const assistant = page.locator('#assistant');
    if (engine === 'chromium') {
      const scan = await context.newPage();
      await scan.setContent('<canvas width="740" height="260"></canvas>');
      await scan.evaluate(() => {
        const canvas = document.querySelector('canvas').getContext('2d');
        canvas.fillStyle = 'white';
        canvas.fillRect(0, 0, 740, 260);
        canvas.fillStyle = 'black';
        canvas.font = '36px Arial';
        canvas.fillText('Synthetic policy review', 40, 100);
        canvas.fillText('Our office opens on Monday.', 40, 165);
      });
      const buffer = await scan.pdf({printBackground:true});
      await scan.close();
      await assistant.locator('input[accept*=".pdf"]').setInputFiles({name:'scan.pdf',mimeType:'application/pdf',buffer});
      await page.waitForFunction(() => Array.from(document.querySelectorAll('textarea')).some(
        item => /policy review/i.test(item.value)), undefined, {timeout:25000});
    }
    await assistant.getByLabel('Policy title').fill('Browser volunteering');
    await assistant.getByLabel('Policy text').fill('Employees may request two days for volunteering.');
    await assistant.getByRole('button', { name: 'Publish policy' }).click();
    await assistant.locator('li').filter({ hasText: 'Browser volunteering' }).waitFor();
    await assistant.getByLabel('Policy question').fill('volunteering days');
    await assistant.getByRole('button', { name: 'Ask HR assistant' }).click();
    await assistant.getByRole('heading', { name: 'Browser volunteering' }).waitFor();
    await assistant.getByRole('button', { name: 'Team summary' }).click();
    await assistant.getByText('pendingLeaves', { exact: true }).waitFor();

    await visit(page, 'overview');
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
    assert.equal(await guest.getByRole('link', { name: 'People', exact: true }).count(), 0);
    // Configure leave allowance with the real HR UI before submitting a draft.
    const managerEmail = 'browser-manager@example.test';
    const managerInvite = await fetch(api + '/auth/invitations', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + accessToken }, body: JSON.stringify({ fullName: 'Browser Manager', email: managerEmail, role: 'MANAGER' }) });
    assert.equal(managerInvite.status, 201);
    const managerRegistration = await fetch(api + '/auth/register', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ invitationToken: (await managerInvite.json()).invitationToken, password }) });
    assert.equal(managerRegistration.status, 201);
    await visit(page, 'team-leave');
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
    await visit(guest, 'leave');
    await guest.getByLabel('Balance year').selectOption('2030');
    await guest.getByText('3 days left', { exact: true }).waitFor();
    await visit(guest, 'assistant');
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
    await visit(guest, 'leave');
    await guest.getByLabel('Balance year').selectOption('2030');
    await guest.getByText('1 day left', { exact: true }).waitFor();
    const managerContext = await browser.newContext();
    const managerPage = await managerContext.newPage();
    await managerPage.goto(origin);
    await managerPage.getByPlaceholder('Enter your company tenant ID').fill(tenant.id);
    await managerPage.getByPlaceholder('you@company.com').fill(managerEmail);
    await managerPage.getByPlaceholder('Enter your password').fill(password);
    await login(managerPage).click();
    await managerPage.getByRole('heading', { name: 'Welcome, Browser Manager' }).waitFor();
    assert.equal(await managerPage.getByRole('link', { name: 'People', exact: true }).count(), 0);
    assert.equal(await managerPage.getByRole('heading', { name: 'Leave settings' }).count(), 0);
    await visit(managerPage, 'team-leave');
    const team = managerPage.locator('section').filter({ has: managerPage.getByRole('heading', { name: 'Team leave requests', exact: true }) }).last();
    const requestCard = team.locator('article').filter({ hasText: 'Browser draft test' });
    await requestCard.getByRole('button', { name: 'Approve', exact: true }).click();
    await requestCard.getByText('APPROVED', { exact: true }).waitFor();
    await guest.getByRole('button', { name: 'Refresh notifications' }).click();
    const notification = guest.locator('#notifications li').filter({ hasText: 'Leave request approved' });
    await notification.getByRole('button', { name: 'Mark as read' }).click();
    await notification.getByText('Read', { exact: true }).waitFor();
    // Payroll preview and employee-only approved payslip in real Chromium.
    await visit(page, 'payroll');
    await visit(guest, 'payroll');
    await visit(managerPage, 'payroll');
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
    const printSlip = await text(await download.createReadStream());
    assert.ok(printSlip.includes('Browser Invited') && printSlip.replace(/\s/g, ' ').includes('INR 1,050.00'));
    assert.ok(!printSlip.includes('Browser Manager'));
    const pdf = guest.waitForEvent('download');
    await employeePayroll.getByRole('button', { name: 'Download PDF' }).click();
    const pdfBytes = await buffer(await (await pdf).createReadStream());
    assert.equal(pdfBytes.subarray(0, 5).toString(), '%PDF-');
    await managerPayroll.getByRole('button', { name: 'Refresh payslips' }).click();
    await managerPayroll.getByText('Net pay: INR 1,500.00', { exact: true }).waitFor();
    assert.equal(await managerPayroll.getByText('Net pay: INR 1,050.00', { exact: true }).count(), 0);
    // Owner-only plan selection, actual API entitlement and restricted portal.
    await visit(page, 'settings');
    await visit(guest, 'settings');
    await visit(managerPage, 'settings');
    const billing = page.locator('#billing');
    await billing.getByRole('heading', { name: 'Starter plan active' }).waitFor();
    assert.equal(await guest.locator('#billing').count(), 0);
    assert.equal(await managerPage.locator('#billing').count(), 0);
    await billing.getByRole('button', { name: 'Select Growth' }).click();
    await billing.getByRole('heading', { name: 'Growth plan active' }).waitFor();
    await page.reload();
    await billing.getByRole('heading', { name: 'Growth plan active' }).waitFor();
    await managerContext.close();
    await isolated.close();
    if (engine === 'chromium') {
      await page.clock.install();
      await page.reload();
      await billing.getByRole('heading',{name:'Growth plan active'}).waitFor();
      await page.waitForLoadState('networkidle');
      await page.clock.fastForward(28*60000);
      const extend=page.getByRole('button',{name:'Stay signed in'});
      await extend.click();
      await extend.waitFor({state:'hidden'});
      await page.setViewportSize({width:375,height:820});
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
      await page.setViewportSize({width:1280,height:800});
    }
    await page.getByRole('button', { name: 'Sign out', exact: true }).click();
    await Promise.all([login(page).waitFor(), login(second).waitFor()]);
    assert.ok(!(await context.cookies()).some((item) => item.name === 'peopleos_refresh'));
    await page.reload();
    await login(page).waitFor();
    await context.close();
  } finally {
    try { await browser?.close(); } finally { backend.kill(); frontend.kill(); }
  }
});
