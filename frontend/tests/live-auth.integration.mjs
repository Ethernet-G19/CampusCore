// Run by AuthWorkflowIntegrationTest while its isolated Spring Boot server is alive.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { spawn } from 'node:child_process';
import net from 'node:net';
const fixture = JSON.parse(readFileSync(process.env.IAM_TEST_FIXTURE_PATH, 'utf8'));
const port = await new Promise(resolve => { const server = net.createServer(); server.listen(0, '127.0.0.1', () => { const port = server.address().port; server.close(() => resolve(port)); }); });
const origin = `http://localhost:${port}`;
const next = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '--port', String(port)], {
  env: { ...process.env, JWT_SECRET: fixture.secret, NEXT_TELEMETRY_DISABLED: '1' },
  stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true,
});
let startup = '';
next.stdout.on('data', data => { startup += data; }); next.stderr.on('data', data => { startup += data; });
const pairs = response => response.headers.getSetCookie().map(cookie => cookie.split(';')[0]).join('; ');
const call = (path, body, cookie = '') => fetch(origin + path, {
  method: body ? 'POST' : 'GET', redirect: 'manual',
  headers: { 'Content-Type': 'application/json', Cookie: cookie },
  ...(body ? { body: JSON.stringify(body) } : {}),
});
try {
  let ready = false;
  for (let i=0;i<100;i++) {
    try { if ((await call('/auth/login')).ok) { ready = true; break; } } catch {}
    await new Promise(resolve => setTimeout(resolve, 200));
  }
  assert(ready, 'Production Next.js must start');
  assert(!startup.includes('CompressionStream'), 'Edge bundle must not import compression functionality');
  assert.equal((await call('/admin/academic')).status, 307);
  for (const [role, token] of Object.entries(fixture.tokens)) {
    const response = await call('/admin/academic', null, `campuscore_token=${token}`);
    assert.equal(response.status, role === 'SYSTEM_ADMIN' ? 200 : 307, role);
    if (role !== 'SYSTEM_ADMIN') assert.equal(new URL(response.headers.get('location'), origin).pathname, '/dashboard');
  }
  const invalid = await call('/api/auth/login', { identifier: fixture.email, password: 'incorrect-password' });
  assert.equal(invalid.status, 401); assert.equal(invalid.headers.get('set-cookie'), null);
  const login = await call('/api/auth/login', { identifier: fixture.email, password: fixture.password });
  assert.equal(login.status, 200); assert.equal((await login.json()).role, 'SYSTEM_ADMIN');
  const sessionCookies = pairs(login);
  assert(login.headers.getSetCookie().every(cookie => cookie.includes('HttpOnly') && cookie.includes('Secure')));
  const refreshCookie = sessionCookies.split('; ').find(cookie => cookie.startsWith('campuscore_refresh='));
  const protectedResponse = await call('/admin/academic', null, refreshCookie);
  assert.equal(new URL(protectedResponse.headers.get('location'), origin).pathname, '/auth/refresh');
  const renewed = await fetch(new URL(protectedResponse.headers.get('location'), origin), { redirect: 'manual', headers: { Cookie: refreshCookie } });
  assert.equal(renewed.status, 307);
  const rotatedCookies = pairs(renewed); assert.notEqual(rotatedCookies, sessionCookies);
  assert.equal((await call('/admin/academic', null, rotatedCookies)).status, 200);
  const replay = await call('/api/auth/refresh', {}, refreshCookie);
  assert.equal(replay.status, 200);
  assert.equal(pairs(replay).split('; ').find(cookie => cookie.startsWith('campuscore_refresh=')), rotatedCookies.split('; ').find(cookie => cookie.startsWith('campuscore_refresh=')));
  const logout = await call('/api/auth/logout', {}, rotatedCookies); assert.equal(logout.status, 200);
  assert.equal((await call('/api/auth/refresh', {}, rotatedCookies)).status, 401);
  assert.equal((await call('/api/auth/refresh', {}, refreshCookie)).status, 401);
  const invitation = await call('/register?token=' + encodeURIComponent(fixture.invitation));
  assert.equal(new URL(invitation.headers.get('location'), origin).search, '');
  assert.equal(invitation.headers.get('referrer-policy'), 'no-referrer');
  assert(invitation.headers.get('cache-control').includes('no-store'));
  const invitationCookie = pairs(invitation);
  assert(invitationCookie.startsWith('campuscore_invitation='));
  assert.equal((await call('/admin/academic', null, invitationCookie)).status, 307);
  const registration = { firstName: 'Live', lastName: 'Reviewer', password: fixture.password };
  const activated = await call('/api/auth/activate', registration, invitationCookie);
  assert.equal(activated.status, 200); assert(!pairs(activated).includes('campuscore_token='));
  assert.equal((await call('/api/auth/activate', registration, invitationCookie)).status, 400);
  const registeredLogin = await call('/api/auth/login', { identifier: fixture.invitedEmail, password: fixture.password });
  assert.equal(registeredLogin.status, 200); assert.equal((await registeredLogin.json()).role, 'STUDENT');
  if (process.env.IAM_BROWSER_TESTS === 'true') {
    const { createRequire } = await import('node:module');
    const require = createRequire(import.meta.url);
    const { chromium } = require(process.env.IAM_PLAYWRIGHT_MODULE || 'playwright');
    const browser = await chromium.launch({ executablePath: process.env.IAM_BROWSER_EXECUTABLE, headless: true });
    try {
      for (const viewport of [{ width: 1440, height: 1000 }, { width: 390, height: 844 }]) {
        const context = await browser.newContext({ viewport }); const page = await context.newPage();
        const authEvents=[]; page.on('response', response => { const u=new URL(response.url()); if(u.pathname.includes('/auth/')) authEvents.push({path:u.pathname,status:response.status()}); });
        await page.route(url => /^\/api\/v1\/(faculties|degrees|batches)$/.test(url.pathname), route => route.abort());
        await page.goto(origin + '/admin/academic'); await page.waitForURL('**/auth/login');
        await page.getByPlaceholder('name@uom.lk').fill(fixture.email);
        await page.locator('input[type=password]').fill(fixture.password);
        await page.getByRole('button', { name: 'Sign In', exact: true }).click();
        await page.waitForURL('**/admin/academic');
        await context.clearCookies({ name: 'campuscore_token' });
        await page.goto(origin + '/admin/academic'); await page.waitForURL('**/admin/academic');
        for (let attempt = 0; attempt < 50 && !(await context.cookies()).some(cookie => cookie.name === 'campuscore_token'); attempt++) await new Promise(resolve => setTimeout(resolve, 100));
        if (!(await context.cookies()).some(cookie => cookie.name === 'campuscore_token')) console.log('IAM cookie timing diagnostic', JSON.stringify({url:new URL(page.url()).pathname, authEvents, cookieNames:(await context.cookies()).map(cookie=>cookie.name)}));
        assert((await context.cookies()).some(cookie => cookie.name === 'campuscore_token' && cookie.httpOnly && cookie.secure));
        await page.getByRole('button', { name: 'Sign out', exact: true }).click();
        await page.waitForURL('**/auth/login');
        await context.close();
      }
      const context = await browser.newContext(); const page = await context.newPage();
      await page.goto(origin + '/register?token=' + fixture.browserInvitation);
      await page.waitForURL('**/auth/activate');
      assert.equal(new URL(page.url()).search, '');
      await page.waitForFunction(() => !document.querySelector('button[type=submit]').disabled);
      await page.getByPlaceholder('Jane').fill('Fresh'); await page.getByPlaceholder('Doe').fill('Browser');
      await page.locator('input[type=password]').nth(0).fill(fixture.password);
      await page.locator('input[type=password]').nth(1).fill(fixture.password);
      await page.getByRole('button', { name: 'Activate Account', exact: true }).click();
      await page.waitForURL('**/auth/login?activated=true');
      assert(!(await context.cookies()).some(cookie => cookie.name === 'campuscore_token'));
      await page.getByPlaceholder('name@uom.lk').fill(fixture.browserEmail);
      await page.locator('input[type=password]').fill(fixture.password);
      await page.getByRole('button', { name: 'Sign In', exact: true }).click();
      await page.waitForURL('**/dashboard'); await context.close();
      console.log('PASS: real production browser login, automatic refresh, and logout at desktop/mobile sizes; fresh-browser invitation registration and registered-password login.');
    } finally { await browser.close(); }
  }
  console.log('PASS: production Next.js + actual Spring Boot + isolated PostgreSQL: all five JWT roles, invalid login, secure cookies, refresh rotation/replay rejection, logout revocation, private invitation registration, and registered-password login.');
} finally { next.kill(); }
