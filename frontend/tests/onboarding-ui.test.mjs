// Production Next.js + Chromium regressions for onboarding navigation, stale roster
// responses, responsive layout, and overlapping navigation/API session renewal.
import { before, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import { setTimeout as pause } from 'node:timers/promises';
import { SignJWT, jwtVerify } from 'jose';

const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE || 'playwright');
const key = randomBytes(64);
const facultyId = randomUUID();
const degreeId = randomUUID();
const batchId = randomUUID();
const actors = new Map();
let backend;
let next;
let browser;
let origin;
let refreshCalls = 0;
let alphaSeenResolve;
let alphaSeen = new Promise((resolve) => { alphaSeenResolve = resolve; });
let mutationGate;
let promoted = false;
let currentQueryReads = 0;
const pageTwoMember = rosterItem('last@uom.lk', 'Last');

const listen = (server) => new Promise((resolve, reject) => {
  server.once('error', reject);
  server.listen(0, '127.0.0.1', () => resolve(server.address().port));
});

function rosterItem(email, name) {
  return {
    userId: randomUUID(), email, firstName: name, lastName: 'Student', role: 'STUDENT',
    activationStatus: 'ACTIVE', facultyId, facultyName: 'Engineering', degreeId,
    degreeName: 'Computing', batchId, batchName: 'Batch 26', batchYear: '2026',
    invitedAt: '2026-12-01T00:00:00Z', invitationExpiresAt: null,
  };
}

before(async () => {
  backend = createServer(async (request, response) => {
    const reply = (status, data) => {
      response.writeHead(status, { 'Content-Type': 'application/json' });
      response.end(JSON.stringify(data));
    };
    try {
      const url = new URL(request.url, 'http://fixture.test');
      if (url.pathname === '/api/v1/auth/refresh' && request.method === 'POST') {
        refreshCalls++;
        await pause(75);
        let raw = '';
        for await (const chunk of request) raw += chunk;
        assert.equal(JSON.parse(raw).refreshToken, 'shared-old-refresh');
        const token = await new SignJWT({ role: 'ROLE_SYSTEM_ADMIN' })
          .setProtectedHeader({ alg: 'HS512' }).setSubject('renewed-admin').setExpirationTime('5m').sign(key);
        return reply(200, { accessToken: token, refreshToken: 'shared-new-refresh',
          refreshTokenExpiresAt: Math.floor(Date.now() / 1000) + 3600 });
      }

      const auth = (request.headers.authorization || '').replace(/^Bearer /, '');
      const { payload } = await jwtVerify(auth, key);
      const actor = actors.get(payload.sub);
      if (!actor && payload.sub !== 'renewed-admin') return reply(401, {});
      const role = actor?.role || 'SYSTEM_ADMIN';

      if (url.pathname === '/api/v1/session') return reply(200, {
        displayName: 'Onboarding Tester', role, facultyId, facultyName: 'Engineering', batchId,
      });
      if (url.pathname === '/api/v1/faculties') return reply(200, [{ id: facultyId, name: 'Engineering' }]);
      if (url.pathname === '/api/v1/degrees') return reply(200, [{ id: degreeId, name: 'Computing', facultyId, facultyName: 'Engineering' }]);
      if (url.pathname === '/api/v1/batches') return reply(200, [{ id: batchId, name: 'Batch 26', year: '2026', degreeId, degreeName: 'Computing' }]);
      if (url.pathname === '/api/v1/admin/roster') {
        const search = url.searchParams.get('search') || '';
        if (search === 'last-current') {
          currentQueryReads++;
          return reply(200, { items: [{ ...pageTwoMember, role: promoted ? 'SUB_REP' : 'STUDENT' }],
            page: 0, size: 20, totalElements: 1, totalPages: 1,
            hasNext: false, hasPrevious: false });
        }
        if (search === 'last-page') {
          const page = Number(url.searchParams.get('page') || 0);
          const items = page === 0 ? Array.from({ length: 20 }, (_, i) => rosterItem(`other${i}@uom.lk`, `Other${i}`))
            : page === 1 && !promoted ? [pageTwoMember] : [];
          return reply(200, { items, page, size: 20, totalElements: promoted ? 20 : 21,
            totalPages: promoted ? 1 : 2, hasNext: !promoted && page === 0, hasPrevious: page > 0 });
        }
        if (search === 'alpha') {
          alphaSeenResolve();
          await pause(300);
        }
        const item = search === 'alpha' ? rosterItem('alpha@uom.lk', 'Alpha')
          : search === 'beta' ? rosterItem('beta@uom.lk', 'Beta') : rosterItem('default@uom.lk', 'Default');
        return reply(200, { items: [item], page: 0, size: 20, totalElements: 1, totalPages: 1,
          hasNext: false, hasPrevious: false });
      }
      if (url.pathname === `/api/v1/admin/users/${pageTwoMember.userId}/promote-sub-rep` && request.method === 'POST') {
        if (mutationGate) await mutationGate.promise;
        promoted = true;
        return reply(200, { ...pageTwoMember, role: 'SUB_REP' });
      }
      return reply(404, {});
    } catch {
      return reply(401, {});
    }
  });
  const backendPort = await listen(backend);
  const probe = createServer();
  const port = await listen(probe);
  await new Promise((resolve) => probe.close(resolve));
  origin = `http://localhost:${port}`;
  next = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '-H', '127.0.0.1', '-p', String(port)], {
    env: { ...process.env, BACKEND_URL: `http://127.0.0.1:${backendPort}`, JWT_SECRET: key.toString('base64'), NEXT_TELEMETRY_DISABLED: '1' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let log = '';
  next.stdout.on('data', (chunk) => { log += chunk; });
  next.stderr.on('data', (chunk) => { log += chunk; });
  let ready = false;
  for (let i = 0; i < 100; i++) {
    try { ready = (await fetch(origin + '/dashboard/onboarding', { redirect: 'manual' })).status === 307; } catch { /* starting */ }
    if (ready) break;
    if (next.exitCode !== null) throw Error('Next failed: ' + log);
    await pause(100);
  }
  assert.ok(ready, 'Build the production UI before running onboarding browser tests');
  browser = await chromium.launch({ headless: true,
    ...(process.env.PLAYWRIGHT_EXECUTABLE_PATH ? { executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH } : {}) });
});

after(async () => {
  await browser?.close();
  if (next && next.exitCode === null) await new Promise((resolve) => { next.once('exit', resolve); next.kill('SIGTERM'); });
  if (backend) await new Promise((resolve) => backend.close(resolve));
});

async function open(role) {
  const id = randomUUID();
  actors.set(id, { role });
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  const token = await new SignJWT({ role: `ROLE_${role}` }).setProtectedHeader({ alg: 'HS512' })
    .setSubject(id).setExpirationTime('1h').sign(key);
  await context.addCookies([{ name: 'campuscore_token', value: token, url: origin, httpOnly: true, sameSite: 'Lax' }]);
  const page = await context.newPage();
  await page.goto(origin + '/dashboard/onboarding');
  return { page, context, id };
}

test('permitted and denied roles get one Workspace shell and responsive onboarding layout', async () => {
  const permitted = await open('FACULTY_ADMIN');
  try {
    await permitted.page.getByRole('heading', { name: 'Bulk Onboarding & Representative Management' }).waitFor();
    await permitted.page.getByRole('link', { name: 'Onboarding & Reps' }).waitFor();
    assert.equal(await permitted.page.getByRole('link', { name: 'Onboarding & Reps' }).count(), 1);
    for (const width of [320, 375, 1440]) {
      await permitted.page.setViewportSize({ width, height: 900 });
      assert.equal(await permitted.page.locator('main').count(), 1);
      assert.equal(await permitted.page.locator('aside').count(), 1);
      assert.ok(await permitted.page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `horizontal overflow at ${width}px`);
    }
  } finally {
    await permitted.context.close();
    actors.delete(permitted.id);
  }

  const denied = await open('STUDENT');
  try {
    await denied.page.getByText('Onboarding & Representative Management Restricted').waitFor();
    assert.equal(await denied.page.getByRole('link', { name: 'Onboarding & Reps' }).count(), 0);
  } finally {
    await denied.context.close();
    actors.delete(denied.id);
  }
});

test('late older roster response cannot replace the latest search results', async () => {
  alphaSeen = new Promise((resolve) => { alphaSeenResolve = resolve; });
  const { page, context, id } = await open('FACULTY_ADMIN');
  try {
    await page.getByText('default@uom.lk').waitFor();
    const search = page.getByRole('searchbox', { name: 'Search roster' });
    await search.fill('alpha');
    await alphaSeen;
    await search.fill('beta');
    await page.getByText('beta@uom.lk').waitFor();
    await pause(350);
    assert.equal(await page.getByText('beta@uom.lk').count(), 1);
    assert.equal(await page.getByText('alpha@uom.lk').count(), 0);
  } finally {
    await context.close();
    actors.delete(id);
  }
});

test('delayed promotion does not strand a newer roster search', async () => {
  promoted = false;
  let release;
  mutationGate = { promise: new Promise((resolve) => { release = resolve; }) };
  const { page, context, id } = await open('FACULTY_ADMIN');
  try {
    await page.getByRole('searchbox', { name: 'Search roster' }).fill('last-page');
    await page.getByRole('button', { name: 'Next' }).click();
    await page.getByText('last@uom.lk').waitFor();
    await page.getByRole('button', { name: 'Promote to Sub Rep' }).click();
    await page.getByRole('searchbox', { name: 'Search roster' }).fill('beta');
    await page.getByText('beta@uom.lk').waitFor();
    release();
    await page.getByText('Last Student is now Sub Rep.').waitFor();
    await page.getByText('beta@uom.lk').waitFor();
    assert.equal(await page.getByRole('button', { name: 'Refresh' }).isEnabled(), true);
  } finally {
    release(); mutationGate = undefined;
    await context.close(); actors.delete(id);
  }
});

test('a completed mutation refreshes the changed query after its earlier read', async () => {
  promoted = false;
  currentQueryReads = 0;
  let release;
  mutationGate = { promise: new Promise((resolve) => { release = resolve; }) };
  const { page, context, id } = await open('FACULTY_ADMIN');
  try {
    await page.getByRole('searchbox', { name: 'Search roster' }).fill('last-page');
    await page.getByRole('button', { name: 'Next' }).click();
    await page.getByText('last@uom.lk').waitFor();
    await page.getByRole('button', { name: 'Promote to Sub Rep' }).click();
    await page.getByRole('searchbox', { name: 'Search roster' }).fill('last-current');
    const row = page.getByRole('row').filter({ hasText: 'last@uom.lk' });
    await row.getByText('Student', { exact: true }).waitFor();
    assert.equal(currentQueryReads, 1, 'changed query must finish before mutation commits');
    release();
    await row.getByText('Sub Rep', { exact: true }).waitFor();
    assert.equal(await page.getByRole('searchbox', { name: 'Search roster' }).inputValue(), 'last-current');
    assert.equal(await page.getByRole('status').filter({ hasText: '1 total' }).count(), 1);
    assert.ok(currentQueryReads >= 2, 'mutation must fetch current query after committing');
    assert.equal(await page.getByRole('button', { name: 'Refresh' }).isEnabled(), true);
  } finally {
    release(); mutationGate = undefined;
    await context.close(); actors.delete(id);
  }
});

test('promotion of the only row on page two returns to the remaining page', async () => {
  promoted = false;
  const { page, context, id } = await open('FACULTY_ADMIN');
  try {
    await page.getByRole('searchbox', { name: 'Search roster' }).fill('last-page');
    await page.getByRole('button', { name: 'Next' }).click();
    await page.getByText('last@uom.lk').waitFor();
    await page.getByRole('button', { name: 'Promote to Sub Rep' }).click();
    await page.getByText('other0@uom.lk').waitFor();
    assert.equal(await page.getByText('last@uom.lk').count(), 0);
    assert.equal(await page.getByRole('button', { name: 'Previous' }).isEnabled(), false);
    assert.equal(await page.getByRole('button', { name: 'Refresh' }).isEnabled(), true);
  } finally {
    await context.close(); actors.delete(id);
  }
});

test('navigation and API refresh with the same expired session rotate once and retain both cookies', async () => {
  refreshCalls = 0;
  const context = await browser.newContext();
  const expired = await new SignJWT({ role: 'ROLE_SYSTEM_ADMIN' }).setProtectedHeader({ alg: 'HS512' })
    .setSubject('renewed-admin').setExpirationTime('-1m').sign(key);
  await context.addCookies([
    { name: 'campuscore_token', value: expired, url: origin, httpOnly: true, sameSite: 'Lax' },
    { name: 'campuscore_refresh', value: 'shared-old-refresh', url: origin, httpOnly: true, sameSite: 'Lax' },
  ]);
  const navigation = await context.newPage();
  const api = await context.newPage();
  try {
    await api.goto(origin + '/auth/login');
    const navigationRefreshStarted = new Promise((resolve) => {
      navigation.on('request', (request) => {
        if (new URL(request.url()).pathname === '/auth/refresh') resolve();
      });
    });
    const nav = navigation.goto(origin + '/dashboard/onboarding').catch(() => null);
    await navigationRefreshStarted;
    const apiRefresh = api.evaluate(async () => {
      const response = await fetch('/api/auth/refresh', { method: 'POST' });
      return response.status;
    });
    assert.equal(await apiRefresh, 200);
    const navigationResult = await nav;
    if (navigationResult) await navigationResult.finished().catch(() => null);
    assert.equal(new URL(navigation.url()).pathname, '/dashboard/onboarding', `navigation ended at ${navigation.url()}`);
    await navigation.getByRole('heading', { name: 'Bulk Onboarding & Representative Management' }).waitFor();
    assert.equal(refreshCalls, 2);
    const cookies = await context.cookies();
    assert.equal(cookies.find((cookie) => cookie.name === 'campuscore_refresh')?.value, 'shared-new-refresh');
    assert.ok(cookies.some((cookie) => cookie.name === 'campuscore_token' && cookie.value !== expired));
  } finally {
    await context.close();
  }
});
