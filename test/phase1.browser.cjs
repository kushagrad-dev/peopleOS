const { test } = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { randomUUID, randomBytes } = require('node:crypto');
const { chromium } = require('playwright');

test('Chromium: login, reload, concurrent tabs, cookie privacy and logout', { timeout: 120000 }, async () => {
  const database = process.env.PEOPLEOS_TEST_DATABASE_URL;
  assert.ok(database, 'Use a separate migrated local test database');
  const url = new URL(database);
  assert.ok(['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) && /test/i.test(url.pathname));
  const origin = 'http://localhost:5173';
  const api = 'http://localhost:3000/api';
  const backend = spawn(process.execPath, ['dist/main.js'], {
    env: { ...process.env, NODE_ENV: 'test', PORT: '3000', DATABASE_URL: database,
      JWT_SECRET: randomBytes(32).toString('hex'), FRONTEND_ORIGINS: origin },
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
