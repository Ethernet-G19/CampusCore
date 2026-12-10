// Real production Next UI in Chromium; only the external Spring HTTP server is substituted.
// Build first. PLAYWRIGHT_MODULE may point to an existing Playwright Core installation.
import { before, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { setTimeout as pause } from 'node:timers/promises';
import { SignJWT, jwtVerify } from 'jose';

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
const key = randomBytes(64);
const accounts = new Map();
const facultyA = { id: randomUUID(), name: 'Faculty A' };
const facultyB = { id: randomUUID(), name: 'Faculty B' };
let backend, next, browser, origin;
let serverOutput = '';
const outputDirectory = tmpdir();
const redact = (value) => String(value).replaceAll(key.toString('base64'), '[REDACTED]')
  .replace(/eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g, '[REDACTED JWT]');
const requestLabel = (value) => {
  const url = new URL(value, 'http://fixture.test');
  return url.pathname + (url.searchParams.has('category') ? `?category=${url.searchParams.get('category')}` : '');
};

function signal() {
  let resolve;
  const promise = new Promise((done) => { resolve = done; });
  return { promise, resolve };
}
const noticeGate = (category = 'ACADEMIC') => ({ category, arrived: signal(), release: signal(), finished: signal() });
async function waitForSignal(event, description) {
  let timer;
  try {
    return await Promise.race([event.promise, new Promise((_, reject) => {
      timer = setTimeout(() => reject(Error(description)), 30000);
    })]);
  } finally { clearTimeout(timer); }
}
const isFeedResponse = (response) => new URL(response.url()).pathname === '/api/notices'
  && !new URL(response.url()).searchParams.has('category') && response.request().method() === 'GET';

function fixture(category = 'ACADEMIC', overrides = {}) {
  return { id: randomUUID(), title: 'UI test notice', content: 'Content supplied only by the test server.',
    category, audience: 'GENERAL', authorId: randomUUID(), authorName: 'Test Author', facultyId: null,
    facultyName: null, createdAt: new Date().toISOString(), ...overrides };
}
const listening = (server) => new Promise((resolve, reject) => {
  server.once('error', reject);
  server.listen(0, '127.0.0.1', () => resolve(server.address().port));
});

before(async () => {
  backend = createServer(async (req, res) => {
    let actor;
    const record = (event) => actor?.diagnostics.fixture.push({ request: requestLabel(req.url), ...event });
    res.once('finish', () => record({ event: 'finish', status: res.statusCode }));
    res.once('close', () => record({ event: 'close', completed: res.writableFinished }));
    const reply = (status, data) => {
      record({ event: 'reply', status });
      res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(data));
    };
    try {
      const { payload } = await jwtVerify((req.headers.authorization || '').replace(/^Bearer /, ''), key);
      actor = accounts.get(payload.sub);
      if (!actor) return reply(401, {});
      record({ event: 'received', method: req.method });
      const url = new URL(req.url, 'http://fixture.test');
      if (url.pathname === '/api/v1/session') return reply(actor.contextStatus || 200, {
        displayName: 'UI Test User', role: actor.role, facultyId: actor.faculty?.id ?? null,
        facultyName: actor.faculty?.name ?? null, password: 'never relay this field',
      });
      if (url.pathname === '/api/v1/faculties') return reply(200, [facultyA, facultyB]);
      const removal = req.method === 'DELETE' && url.pathname.match(/^\/api\/v1\/notices\/([^/]+)$/);
      if (removal) {
        actor.deletes = [...(actor.deletes || []), removal[1]];
        actor.notices = actor.notices.filter((notice) => notice.id !== removal[1]);
        record({ event: 'reply', status: 204 });
        res.writeHead(204); return res.end();
      }
      if (url.pathname !== '/api/v1/notices') return reply(404, {});
      if (req.method === 'GET') {
        const category = url.searchParams.get('category'); actor.queries.push(category);
        const gate = actor.gate;
        if (gate?.category === category) {
          res.once('finish', () => gate.finished.resolve(true));
          res.once('close', () => gate.finished.resolve(res.writableFinished));
          gate.arrived.resolve();
          await gate.release.promise;
        }
        return reply(actor.getStatus || 200, actor.notices.filter((notice) => !category || notice.category === category));
      }
      let raw = ''; for await (const chunk of req) raw += chunk;
      const body = JSON.parse(raw); actor.posts.push(body);
      if (actor.postDelay) await pause(actor.postDelay);
      if (actor.postStatus) return reply(actor.postStatus, { message: 'Your role is read-only for notices.' });
      const faculty = body.audience === 'FACULTY' ? [facultyA, facultyB].find((item) => item.id === body.facultyId) : body.audience === 'BATCH' ? actor.faculty : null;
      const { poll, ...rest } = body;
      const notice = fixture(body.category, { ...rest, ...(body.audience === 'BATCH' ? { batchNumber: 'B24' } : {}), ...(poll ? { poll: { pollId: randomUUID(), question: poll.question, closesAt: poll.closesAt, closedAt: null, open: true } } : {}), authorId: actor.id, authorName: 'UI Test User',
        facultyId: faculty?.id ?? null, facultyName: faculty?.name ?? null });
      actor.notices.push(notice); return reply(201, notice);
    } catch (error) {
      actor?.diagnostics.fixture.push({ event: 'exception', message: redact(error.message) });
      reply(401, {});
    }
  });
  const backendPort = await listening(backend);
  const reservation = createServer(); const nextPort = await listening(reservation);
  await new Promise((resolve) => reservation.close(resolve));
  origin = `http://127.0.0.1:${nextPort}`;
  next = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '-H', '127.0.0.1', '-p', String(nextPort)], {
    env: { ...process.env, JWT_SECRET: key.toString('base64'), BACKEND_URL: `http://127.0.0.1:${backendPort}`,
      NEXT_TELEMETRY_DISABLED: '1' }, stdio: ['ignore', 'pipe', 'pipe'],
  });
  next.stdout.on('data', (chunk) => { serverOutput += chunk; });
  next.stderr.on('data', (chunk) => { serverOutput += chunk; });
  let ready = false;
  for (let attempt = 0; attempt < 100; attempt++) {
    try { const response = await fetch(`${origin}/dashboard/notices`, { redirect: 'manual', signal: AbortSignal.timeout(1000) }); ready = response.status === 307; } catch { /* starting */ }
    if (ready) break;
    if (next.exitCode !== null) throw Error(`Next failed to start: ${serverOutput}`);
    await pause(100);
  }
  assert.ok(ready, 'Build first: production Next server must be ready');
  browser = await chromium.launch({ headless: true, ...(process.env.PLAYWRIGHT_EXECUTABLE_PATH
    ? { executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH } : {}) });
});

after(async () => {
  await browser?.close();
  if (next && next.exitCode === null) {
    await new Promise((resolve) => { next.once('exit', resolve); next.kill('SIGTERM'); });
  }
  if (backend) await new Promise((resolve) => backend.close(resolve));
});

async function open(t, role = 'STUDENT', overrides = {}, viewport = { width: 1440, height: 1000 }) {
  const actor = { id: randomUUID(), role, faculty: facultyA, notices: [], queries: [], posts: [],
    diagnostics: { fixture: [], browser: [] }, ...overrides };
  accounts.set(actor.id, actor);
  const token = await new SignJWT({ role: `ROLE_${role}` }).setProtectedHeader({ alg: 'HS512' })
    .setSubject(actor.id).setExpirationTime('1h').sign(key);
  const context = await browser.newContext({ viewport });
  await context.addCookies([{ name: 'campuscore_token', value: token, url: origin, httpOnly: true, sameSite: 'Lax' }]);
  const page = await context.newPage();
  page.on('request', (request) => {
    if (new URL(request.url()).pathname.startsWith('/api/')) actor.diagnostics.browser.push({ event: 'request', request: requestLabel(request.url()) });
  });
  page.on('response', (response) => {
    if (new URL(response.url()).pathname.startsWith('/api/')) actor.diagnostics.browser.push({ event: 'response', request: requestLabel(response.url()), status: response.status() });
  });
  page.on('requestfailed', (request) => actor.diagnostics.browser.push({ event: 'requestfailed', request: requestLabel(request.url()), error: redact(request.failure()?.errorText) }));
  const pageErrors = []; page.on('pageerror', (error) => {
    pageErrors.push(redact(error.message));
    actor.diagnostics.browser.push({ event: 'pageerror', message: redact(error.message) });
  });
  t.after(async () => { await context.close(); accounts.delete(actor.id); assert.deepEqual(pageErrors, []); });
  await page.goto(`${origin}/dashboard/notices`);
  return { page, actor };
}

async function diagnose(t, page, actor, action) {
  try { await action(); }
  catch (error) {
    const feed = await page.locator('#notice-feed').textContent().catch(() => 'Page unavailable');
    t.diagnostic(redact(JSON.stringify({ ...actor.diagnostics, feed, serverOutput: serverOutput.slice(-2000) })));
    throw error;
  }
}
async function composer(page) { await page.getByRole('button', { name: '+ Create notice', exact: true }).click(); }
async function fill(page, title = 'Published UI test', content = 'New test server content') {
  await page.getByLabel('Notice title', { exact: true }).fill(title);
  await page.getByLabel('Notice content', { exact: true }).fill(content);
}
const visible = (locator) => locator.waitFor({ state: 'visible' });
const publish = (page) => page.getByRole('button', { name: 'Publish notice', exact: true }).click();
// The feed opens on Academics; GENERAL and FACULTY notices live under Campus Life.
// Waiting for the first load to finish also means the page is hydrated, so the click is not lost.
const campusLife = async (page) => {
  await page.locator('#notice-feed[aria-busy="false"]').waitFor({ state: 'attached' });
  await page.getByRole('button', { name: 'Campus Life', exact: true }).click();
};

test('unauthenticated Noticeboard redirects to the existing login', async () => {
  const response = await fetch(`${origin}/dashboard/notices`, { redirect: 'manual' });
  assert.equal(response.status, 307); assert.equal(new URL(response.headers.get('location')).pathname, '/auth/login');
});

for (const role of ['STUDENT']) test(`${role} sees the live feed and no functional composer`, async (t) => {
  const { page } = await open(t, role, { notices: [fixture()] });
  await campusLife(page);
  await visible(page.getByRole('heading', { name: 'UI test notice' }));
  await visible(page.getByText('Your role has read-only access in Sprint 1.'));
  assert.equal(await page.getByRole('button', { name: /Create notice|Publish notice/ }).count(), 0);
});

test('System Admin can publish General notices and reload them from the API', async (t) => {
  const { page, actor } = await open(t, 'SYSTEM_ADMIN');
  await composer(page); await fill(page); await publish(page);
  await page.waitForFunction(() => document.body.textContent.includes('Notice published successfully.')
    || document.querySelector('[role="alert"]'));
  assert.deepEqual((await page.getByRole('alert').allTextContents()).filter((text) => text.trim()), [], 'Successful publication should not show an error');
  await visible(page.getByText('Notice published successfully.'));
  await visible(page.getByRole('heading', { name: 'Published UI test' }));
  assert.deepEqual(Object.keys(actor.posts[0]).sort(), ['audience', 'category', 'content', 'facultyId', 'title']);
  assert.equal(actor.posts[0].audience, 'GENERAL'); assert.equal(actor.posts[0].facultyId, null);
  await page.reload(); await campusLife(page);
  await visible(page.getByRole('heading', { name: 'Published UI test' }));
});

test('System Admin loads real faculty options and publishes to the selected ID', async (t) => {
  const { page, actor } = await open(t, 'SYSTEM_ADMIN');
  await composer(page); await fill(page);
  await page.getByLabel('Audience', { exact: true }).selectOption('FACULTY');
  assert.equal(await page.getByLabel('Faculty', { exact: true }).locator('option').count(), 3);
  await page.getByLabel('Faculty', { exact: true }).selectOption(facultyB.id);
  await publish(page); await visible(page.getByText('Notice published successfully.'));
  assert.equal(actor.posts[0].facultyId, facultyB.id);
  await visible(page.getByText('Faculty · Faculty B', { exact: true }));
});

test('switching from Faculty to General never submits a stale faculty ID', async (t) => {
  const { page, actor } = await open(t, 'SYSTEM_ADMIN');
  await composer(page); await fill(page);
  await page.getByLabel('Audience', { exact: true }).selectOption('FACULTY');
  await page.getByLabel('Faculty', { exact: true }).selectOption(facultyB.id);
  await page.getByLabel('Audience', { exact: true }).selectOption('GENERAL');
  await publish(page); await visible(page.getByText('Notice published successfully.'));
  assert.equal(actor.posts[0].facultyId, null);
});

test('Faculty Admin is locked to assigned faculty with no audience/faculty picker', async (t) => {
  const { page, actor } = await open(t, 'FACULTY_ADMIN');
  await composer(page); await visible(page.getByText('Faculty audience · Faculty A'));
  assert.equal(await page.getByLabel('Audience', { exact: true }).count(), 0);
  assert.equal(await page.getByLabel('Faculty', { exact: true }).count(), 0);
  await fill(page); await publish(page); await visible(page.getByText('Notice published successfully.'));
  assert.equal(actor.posts[0].audience, 'FACULTY'); assert.equal(actor.posts[0].facultyId, facultyA.id);
});

test('Faculty Admin without an assigned faculty cannot open the composer', async (t) => {
  const { page } = await open(t, 'FACULTY_ADMIN', { faculty: null });
  await visible(page.getByText('Publishing is unavailable until a faculty is assigned to your account.'));
  assert.equal(await page.getByRole('button', { name: /Create notice/ }).count(), 0);
});

test('required whitespace-only fields fail validation without an HTTP publication', async (t) => {
  const { page, actor } = await open(t, 'SYSTEM_ADMIN');
  await composer(page); await fill(page, '   ', '   '); await publish(page);
  await visible(page.getByRole('alert').filter({ hasText: 'Enter a notice title and content.' }));
  assert.equal(actor.posts.length, 0);
});

test('Faculty audience requires a faculty selection', async (t) => {
  const { page, actor } = await open(t, 'SYSTEM_ADMIN');
  await composer(page); await fill(page); await page.getByLabel('Audience', { exact: true }).selectOption('FACULTY');
  await publish(page); await visible(page.getByText('Select a valid faculty.')); assert.equal(actor.posts.length, 0);
});

test('failed publication keeps the draft and displays the backend error', async (t) => {
  const { page, actor } = await open(t, 'SYSTEM_ADMIN', { postStatus: 403 });
  await composer(page); await fill(page); await publish(page);
  await visible(page.getByRole('alert').filter({ hasText: 'Your role is read-only for notices.' }));
  assert.equal(await page.getByLabel('Notice title', { exact: true }).inputValue(), 'Published UI test');
  assert.equal(await page.getByText('Notice published successfully.').count(), 0);
  assert.equal(actor.posts.length, 1);
});

test('publishing disables duplicate submissions while waiting', async (t) => {
  const { page, actor } = await open(t, 'SYSTEM_ADMIN', { postDelay: 600 });
  await composer(page); await fill(page); await publish(page);
  const pending = page.getByRole('button', { name: 'Publishing…', exact: true });
  await visible(pending); assert.equal(await pending.isDisabled(), true);
  assert.equal(await page.getByLabel('Notice title', { exact: true }).isDisabled(), true);
  await visible(page.getByText('Notice published successfully.')); assert.equal(actor.posts.length, 1);
});

test('tab buttons split one feed by audience and never add a category request', async (t) => {
  const { page, actor } = await open(t, 'STUDENT', { notices: [
    fixture('ACADEMIC', { title: 'Academic test', audience: 'BATCH', batchNumber: 'B24', facultyId: facultyA.id, facultyName: facultyA.name }),
    fixture('CAMPUS_LIFE', { title: 'Campus test' })] });
  await visible(page.getByRole('heading', { name: 'Academic test', exact: true }));
  assert.equal(await page.getByRole('heading', { name: 'Campus test', exact: true }).count(), 0);
  await page.getByRole('button', { name: 'Campus Life', exact: true }).click();
  await visible(page.getByRole('heading', { name: 'Campus test', exact: true }));
  assert.equal(await page.getByRole('heading', { name: 'Academic test', exact: true }).count(), 0);
  assert.equal(await page.getByRole('button', { name: 'Campus Life', exact: true }).getAttribute('aria-pressed'), 'true');
  assert.deepEqual(actor.queries, [null]);
});

test('switching tabs while the feed is loading shows only the chosen tab once the feed arrives', async (t) => {
  const gate = noticeGate(null);
  t.after(() => gate.release.resolve());
  const { page, actor } = await open(t, 'STUDENT', { gate, notices: [
    fixture('ACADEMIC', { title: 'Academic item', audience: 'BATCH', batchNumber: 'B24', facultyId: facultyA.id, facultyName: facultyA.name }),
    fixture('CAMPUS_LIFE', { title: 'Campus item' })] });
  await diagnose(t, page, actor, async () => {
    try {
      await waitForSignal(gate.arrived, 'The feed request did not reach the fixture');
      await page.getByRole('button', { name: 'Campus Life', exact: true }).click();
      const feedResponse = page.waitForResponse(isFeedResponse);
      gate.release.resolve();
      const response = await feedResponse;
      assert.equal(response.status(), 200);
      assert.equal(await response.finished(), null);
      assert.equal(await waitForSignal(gate.finished, 'The feed fixture response did not complete'), true);
      await visible(page.getByRole('heading', { name: 'Campus item', exact: true }));
      assert.equal(await page.getByRole('heading', { name: 'Academic item', exact: true }).count(), 0);
      assert.deepEqual(actor.queries, [null]);
    } finally { gate.release.resolve(); }
  });
});

test('publishing a Campus Life notice switches to its tab and refreshes the live feed', async (t) => {
  const { page, actor } = await open(t, 'SYSTEM_ADMIN');
  assert.equal(await page.getByRole('button', { name: 'Academics', exact: true }).getAttribute('aria-pressed'), 'true');
  await composer(page); await fill(page);
  assert.equal(await page.getByLabel('Category', { exact: true }).count(), 0);
  await publish(page); await visible(page.getByRole('heading', { name: 'Published UI test' }));
  assert.equal(await page.getByRole('button', { name: 'Campus Life', exact: true }).getAttribute('aria-pressed'), 'true');
  assert.equal(actor.posts[0].category, 'CAMPUS_LIFE');
});

test('loading transitions to the honest empty state', async (t) => {
  const gate = noticeGate(null);
  t.after(() => gate.release.resolve());
  const { page, actor } = await open(t, 'STUDENT', { gate });
  await diagnose(t, page, actor, async () => {
    try {
      await waitForSignal(gate.arrived, 'The empty-feed request did not reach the fixture');
      await visible(page.getByText('Loading notices…'));
      assert.equal(await page.locator('#notice-feed').getAttribute('aria-busy'), 'true');
      assert.equal(await page.getByRole('heading', { name: 'No notices yet' }).count(), 0);
      const emptyResponse = page.waitForResponse(isFeedResponse);
      gate.release.resolve();
      const response = await emptyResponse;
      assert.equal(response.status(), 200);
      assert.deepEqual(await response.json(), []);
      assert.equal(await response.finished(), null);
      assert.equal(await waitForSignal(gate.finished, 'The empty fixture response did not complete'), true);
      await visible(page.getByRole('heading', { name: 'No notices yet' }));
      assert.equal(await page.locator('#notice-feed').getAttribute('aria-busy'), 'false');
      assert.equal(await page.getByText('Loading notices…').count(), 0);
      assert.equal(await page.locator('article').count(), 0);
      assert.deepEqual(actor.queries, [null]);
    } finally { gate.release.resolve(); }
  });
});

test('feed errors have a working retry', async (t) => {
  const { page, actor } = await open(t, 'STUDENT', { getStatus: 503 });
  await visible(page.getByRole('heading', { name: 'We couldn’t load the notices' }));
  actor.getStatus = 200; actor.notices = [fixture()];
  await page.getByRole('button', { name: 'Retry notices' }).click();
  await campusLife(page);
  await visible(page.getByRole('heading', { name: 'UI test notice' }));
});

test('permission lookup failure hides publication and can be retried', async (t) => {
  const { page, actor } = await open(t, 'SYSTEM_ADMIN', { contextStatus: 503 });
  await visible(page.getByRole('button', { name: 'Retry permissions' }));
  assert.equal(await page.getByRole('button', { name: /Create notice/ }).count(), 0);
  actor.contextStatus = 200; await page.getByRole('button', { name: 'Retry permissions' }).click();
  await visible(page.getByRole('button', { name: '+ Create notice', exact: true }));
});

test('a feed reload failure after publication does not lose success or republish the notice', async (t) => {
  const { page, actor } = await open(t, 'SYSTEM_ADMIN');
  await visible(page.getByRole('heading', { name: 'No notices yet' }));
  await composer(page); await fill(page); actor.getStatus = 503;
  await publish(page);
  await visible(page.getByText('Notice published successfully.'));
  await visible(page.getByRole('heading', { name: 'We couldn’t load the notices' }));
  assert.equal(await page.getByLabel('Notice title', { exact: true }).count(), 0);
  actor.getStatus = 200; await page.getByRole('button', { name: 'Retry notices' }).click();
  await visible(page.getByRole('heading', { name: 'Published UI test' }));
  assert.equal(actor.posts.length, 1);
});

test('cards are newest first, show author/audience/time, and render content as text', async (t) => {
  const { page } = await open(t, 'STUDENT', { notices: [
    fixture('ACADEMIC', { title: 'Older test', createdAt: '2026-01-01T08:00:00Z' }),
    fixture('ACADEMIC', { title: 'Newest test', content: '<script>window.untrusted=true</script>\nSecond line', createdAt: '2026-02-01T08:00:00Z' }),
  ] });
  await campusLife(page);
  await visible(page.getByRole('heading', { name: 'Newest test' }));
  assert.deepEqual(await page.locator('article h3').allTextContents(), ['Newest test', 'Older test']);
  assert.equal(await page.locator('article time').first().getAttribute('datetime'), '2026-02-01T08:00:00Z');
  assert.equal(await page.locator('article').first().getByText('Test Author', { exact: true }).count(), 1);
  assert.equal(await page.locator('article').first().getByText('General · All campus', { exact: true }).count(), 1);
  assert.equal(await page.evaluate(() => window.untrusted), undefined);
});

for (const width of [320, 375, 768, 1440]) test(`feed and composer fit a ${width}px viewport without horizontal scrolling`, async (t) => {
  const { page } = await open(t, 'SYSTEM_ADMIN', { notices: [fixture('ACADEMIC', { title: 'Long'.repeat(60), content: 'long-content'.repeat(60) })] }, { width, height: 900 });
  await campusLife(page);
  await visible(page.locator('article'));
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'Feed must fit viewport');
  await page.screenshot({ path: path.join(outputDirectory, `campuscore-stage4-feed-${width}.png`), fullPage: true });
  await composer(page); await visible(page.getByLabel('Notice title', { exact: true }));
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'Composer must fit viewport');
  await page.screenshot({ path: path.join(outputDirectory, `campuscore-stage4-composer-${width}.png`), fullPage: true });
  const box = await page.getByRole('button', { name: 'Publish notice', exact: true }).boundingBox();
  assert.ok(box.width >= 44 && box.height >= 44, 'Publication must have an accessible touch target');
});

for (const role of ['MAIN_REP', 'SUB_REP']) test(`${role} publishes to My batch with an optional poll`, async (t) => {
  const { page, actor } = await open(t, role);
  await composer(page);
  await visible(page.getByLabel('Audience (Academics)', { exact: true }));
  assert.deepEqual(await page.locator('#notice-scope option').evaluateAll((items) => items.map((item) => item.value)), ['BATCH', 'DEGREE_BATCH']);
  await fill(page, 'B24 orientation', 'All B24 students attend.');
  await page.getByLabel('Add a poll to this notice').check();
  await page.getByLabel('Poll question').fill('Which day suits you?');
  await page.getByLabel('Poll option 1', { exact: true }).fill('Monday');
  await page.getByLabel('Poll option 2', { exact: true }).fill('Tuesday');
  const deadline = new Date(Date.now() + 86400000);
  const local = new Date(deadline.getTime() - deadline.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  await page.getByLabel('Voting closes').fill(local);
  await publish(page);
  await visible(page.getByText('Notice published successfully.'));
  const body = actor.posts[0];
  assert.equal(body.audience, 'BATCH'); assert.equal(body.category, 'ACADEMIC'); assert.equal(body.facultyId, null);
  assert.equal(body.poll.question, 'Which day suits you?');
  assert.deepEqual(body.poll.options, ['Monday', 'Tuesday']);
  assert.ok(Date.parse(body.poll.closesAt) > Date.now());
});

const batchNotice = () => fixture('ACADEMIC', { title: 'Batch to delete', audience: 'BATCH', batchNumber: 'B24', facultyId: facultyA.id, facultyName: facultyA.name });

for (const role of ['MAIN_REP', 'SUB_REP']) test(role + ' can cancel, then confirm, a notice deletion', async (t) => {
  const notice = batchNotice();
  const { page, actor } = await open(t, role, { notices: [notice] });
  const start = page.getByRole('button', { name: 'Delete notice', exact: true });
  await start.click();
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  await visible(start);
  assert.equal(actor.deletes, undefined);
  await start.click();
  await page.getByRole('button', { name: 'Yes, delete', exact: true }).click();
  await visible(page.getByText('Notice deleted.'));
  assert.deepEqual(actor.deletes, [notice.id]);
  assert.equal(await page.locator('article').count(), 0);
  await page.reload();
  await visible(page.getByRole('heading', { name: 'No notices yet' }));
});

test('STUDENT sees no delete button', async (t) => {
  const { page } = await open(t, 'STUDENT', { notices: [batchNotice()] });
  await visible(page.getByText('Your Noticeboard access'));
  await visible(page.locator('article'));
  assert.equal(await page.getByRole('button', { name: 'Delete notice', exact: true }).count(), 0);
});
