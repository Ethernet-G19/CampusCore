// Production Next UI and Chromium. External Spring HTTP is a controlled fixture;
// real Spring/PostgreSQL authorization and concurrency are tested separately by the backend suite.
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
const key = randomBytes(64); const accounts = new Map();
const facultyId = randomUUID();
const rooms = [
  { id: randomUUID(), name: 'Seminar room', location: 'Learning centre · Floor 1', description: 'A quiet space for group discussion and new ideas.', capacity: 24, facultyId, facultyName: 'Computing', active: true },
  { id: randomUUID(), name: 'Study room', location: 'Library · Floor 2', description: 'Make progress together in a focused setting.', capacity: 8, facultyId, facultyName: 'Computing', active: true },
];
let backend, next, browser, origin; let output = '';
const listening = (server) => new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', () => resolve(server.address().port)); });
const reviewer = (actor) => actor.role === 'SYSTEM_ADMIN' || ['FACULTY_ADMIN', 'MAIN_REP'].includes(actor.role) && actor.facultyId;
function record(actor, overrides = {}) {
  const startTime = new Date(Date.now() + 3 * 86400000).toISOString();
  return { id: randomUUID(), facilityId: rooms[0].id, facilityName: rooms[0].name, facultyId,
    requesterId: actor.id, reviewerId: null, status: 'PENDING', createdAt: new Date().toISOString(), reviewedAt: null,
    startTime, endTime: new Date(Date.parse(startTime) + 3600000).toISOString(), purpose: 'Group study session', ...overrides };
}
before(async () => {
  backend = createServer(async (req, res) => {
    const reply = (status, data) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(data)); };
    try {
      const { payload } = await jwtVerify((req.headers.authorization || '').replace(/^Bearer /, ''), key);
      const actor = accounts.get(payload.sub); if (!actor) return reply(401, {});
      const url = new URL(req.url, 'http://fixture.test'); actor.calls.push(`${req.method} ${url.pathname}`);
      if (url.pathname === '/api/v1/session') return reply(actor.contextStatus || 200, { displayName: 'Test user', role: actor.role,
        facultyId: actor.facultyId, facultyName: actor.facultyId ? 'Computing' : null, password: 'PRIVATE' });
      if (url.pathname === '/api/v1/faculties') return reply(200, [{ id: facultyId, name: 'Computing' }]);
      if (url.pathname === '/api/v1/facilities' && req.method === 'GET') return reply(actor.catalogueStatus || 200, actor.facilities);
      if (/\/facilities\/[^/]+\/availability$/.test(url.pathname)) {
        const gate = actor.gate;
        if (gate && url.searchParams.get('date') === gate.date) { gate.arrived(); await gate.release; }
        return reply(200, { facilityId: url.pathname.split('/')[4], date: url.searchParams.get('date'), zone: url.searchParams.get('zone') || 'UTC',
          busyRanges: actor.busy?.[url.searchParams.get('date')] || [] });
      }
      if (url.pathname === '/api/v1/bookings/me') return reply(200, actor.mine);
      if (url.pathname === '/api/v1/bookings/pending') return reply(reviewer(actor) ? 200 : 403, reviewer(actor) ? actor.queue : {});
      if (url.pathname === '/api/v1/bookings' && req.method === 'POST') {
        let raw = ''; for await (const chunk of req) raw += chunk;
        const body = JSON.parse(raw); actor.posts.push(body);
        if (actor.postDelay) await pause(actor.postDelay);
        if (actor.postStatus) return reply(actor.postStatus, { message: 'The facility already has an approved booking in this time range' });
        const room = actor.facilities.find((room) => room.id === body.facilityId);
        if (!room || !actor.facultyId && actor.role !== 'SYSTEM_ADMIN') return reply(403, {});
        const booking = record(actor, { ...body, facilityName: room.name }); actor.mine.push(booking); return reply(201, booking);
      }
      const match = url.pathname.match(/^\/api\/v1\/bookings\/([^/]+)\/(approve|reject|cancel)$/);
      if (match) {
        const [, id, action] = match; actor.actions.push(action);
        if (actor.actionStatus) return reply(actor.actionStatus, {});
        if (action !== 'cancel' && !reviewer(actor)) return reply(403, {});
        const booking = (action === 'cancel' ? actor.mine : actor.queue).find((item) => item.id === id);
        if (!booking) return reply(404, {});
        if (action === 'cancel') booking.status = 'CANCELLED';
        else { booking.status = action === 'approve' ? 'APPROVED' : 'REJECTED'; booking.reviewerId = actor.id; booking.reviewedAt = new Date().toISOString(); actor.queue = actor.queue.filter((item) => item.id !== id); }
        return reply(200, booking);
      }
      return reply(404, {});
    } catch { return reply(401, {}); }
  });
  const backendPort = await listening(backend); const reserve = createServer(); const port = await listening(reserve);
  await new Promise((resolve) => reserve.close(resolve)); origin = `http://127.0.0.1:${port}`;
  next = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '-H', '127.0.0.1', '-p', String(port)], {
    env: { ...process.env, BACKEND_URL: `http://127.0.0.1:${backendPort}`, JWT_SECRET: key.toString('base64'), NEXT_TELEMETRY_DISABLED: '1' }, stdio: ['ignore', 'pipe', 'pipe'] });
  next.stdout.on('data', (chunk) => { output += chunk; }); next.stderr.on('data', (chunk) => { output += chunk; });
  let ready = false;
  for (let i = 0; i < 100; i++) { try { ready = (await fetch(origin + '/dashboard/bookings', { redirect: 'manual' })).status === 307; } catch { /* starting */ }
    if (ready) break; if (next.exitCode !== null) throw Error('Next failed: ' + output); await pause(100); }
  assert.ok(ready, 'Build the production UI before running browser tests');
  browser = await chromium.launch({ headless: true, ...(process.env.PLAYWRIGHT_EXECUTABLE_PATH ? { executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH } : {}) });
});
after(async () => {
  await browser?.close();
  if (next && next.exitCode === null) await new Promise((resolve) => { next.once('exit', resolve); next.kill('SIGTERM'); });
  if (backend) await new Promise((resolve) => backend.close(resolve));
});
async function open(t, role = 'STUDENT', overrides = {}, width = 1440) {
  const actor = { id: randomUUID(), role, facultyId, facilities: rooms, mine: [], queue: [], calls: [], posts: [], actions: [], ...overrides };
  accounts.set(actor.id, actor);
  const context = await browser.newContext({ viewport: { width, height: 1000 }, timezoneId: 'Asia/Colombo' });
  const token = await new SignJWT({ role: `ROLE_${overrides.jwtRole || role}` }).setProtectedHeader({ alg: 'HS512' }).setSubject(actor.id).setExpirationTime('1h').sign(key);
  await context.addCookies([{ name: 'campuscore_token', value: token, url: origin, httpOnly: true, sameSite: 'Lax' }]);
  const page = await context.newPage(); const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('request', (request) => { if (request.resourceType() === 'fetch') assert.equal(new URL(request.url()).origin, origin); });
  t.after(async () => { await context.close(); accounts.delete(actor.id); assert.deepEqual(errors, []); });
  await page.goto(origin + '/dashboard/bookings');
  return { page, actor };
}
const visible = (locator) => locator.waitFor({ state: 'visible' });
async function ready(page) { await visible(page.locator('article').getByRole('heading', { name: 'Seminar room', exact: true })); await visible(page.getByText('No approved bookings on this date.')); }
async function modal(page) { await page.getByRole('button', { name: 'Request this space', exact: true }).click(); await visible(page.getByRole('dialog')); }
async function fill(page, purpose = 'A planned study session') {
  const d = new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10);
  await page.getByLabel('Start time', { exact: true }).fill(`${d}T10:00`); await page.getByLabel('End time', { exact: true }).fill(`${d}T11:00`);
  await page.getByLabel('Purpose', { exact: true }).fill(purpose);
}
test('unauthenticated bookings redirect to existing login', async () => {
  assert.equal((await fetch(origin + '/dashboard/bookings', { redirect: 'manual' })).status, 307);
});
for (const role of ['SYSTEM_ADMIN', 'FACULTY_ADMIN', 'MAIN_REP', 'SUB_REP', 'STUDENT']) test(`${role} sees role-appropriate review controls`, async (t) => {
  const { page, actor } = await open(t, role); await ready(page);
  assert.equal(await page.getByRole('button', { name: /Approval queue/ }).count(), ['SYSTEM_ADMIN', 'FACULTY_ADMIN', 'MAIN_REP'].includes(role) ? 1 : 0);
  if (!['SYSTEM_ADMIN', 'FACULTY_ADMIN', 'MAIN_REP'].includes(role)) assert.equal(actor.calls.filter((c) => c.endsWith('/pending')).length, 0);
});
test('booking request uses absolute instants and refreshes My bookings', async (t) => {
  const { page, actor } = await open(t); await ready(page); await modal(page); await fill(page); await page.getByRole('button', { name: 'Submit request', exact: true }).click();
  await visible(page.getByText('Booking request submitted. Awaiting review.'));
  assert.deepEqual(Object.keys(actor.posts[0]).sort(), ['endTime', 'facilityId', 'purpose', 'startTime']);
  assert.ok(actor.posts[0].startTime.endsWith('04:30:00.000Z'), '10:00 Colombo must be stored as 04:30 UTC');
  await page.getByRole('button', { name: /My bookings/ }).click(); await visible(page.getByText('A planned study session')); await visible(page.getByText('Pending', { exact: true }));
  await page.reload(); await page.getByRole('button', { name: /My bookings/ }).click(); await visible(page.getByText('A planned study session'));
});
test('409 retains the draft without claiming success', async (t) => {
  const { page, actor } = await open(t, 'STUDENT', { postStatus: 409 }); await ready(page); await modal(page); await fill(page); await page.getByRole('button', { name: 'Submit request', exact: true }).click();
  await visible(page.getByRole('dialog').getByRole('alert').filter({ hasText: 'already has an approved booking' }));
  assert.equal(await page.getByLabel('Purpose', { exact: true }).inputValue(), 'A planned study session'); assert.equal(actor.posts.length, 1);
  assert.equal(await page.getByText('Booking request submitted. Awaiting review.').count(), 0);
});
test('duplicate submissions are disabled while in flight', async (t) => {
  const { page, actor } = await open(t, 'STUDENT', { postDelay: 400 }); await ready(page); await modal(page); await fill(page); await page.getByRole('button', { name: 'Submit request', exact: true }).click();
  await visible(page.getByRole('button', { name: 'Submitting…' })); assert.equal(await page.getByLabel('Purpose', { exact: true }).isDisabled(), true);
  await visible(page.getByText('Booking request submitted. Awaiting review.')); assert.equal(actor.posts.length, 1);
});
test('invalid local range and blank purpose never reach the proxy mutation', async (t) => {
  const { page, actor } = await open(t); await ready(page); await modal(page); await fill(page, ' ');
  await page.getByRole('button', { name: 'Submit request', exact: true }).click(); await visible(page.getByRole('dialog').getByRole('alert'));
  assert.equal(actor.posts.length, 0);
});
test('cancellation requires confirmation and refreshes the returned status', async (t) => {
  const { page, actor } = await open(t); actor.mine.push(record(actor)); await page.getByRole('button', { name: 'Refresh bookings' }).click();
  await page.getByRole('button', { name: /My bookings/ }).click(); await visible(page.getByRole('button', { name: 'Cancel booking', exact: true }));
  await page.getByRole('button', { name: 'Cancel booking', exact: true }).click(); assert.equal(actor.actions.length, 0);
  await page.getByRole('button', { name: 'Confirm cancellation', exact: true }).click(); await visible(page.getByText('Booking cancelled.'));
  await visible(page.getByText('Cancelled', { exact: true })); assert.deepEqual(actor.actions, ['cancel']);
});
test('Main Rep empty queue explains scope and where to find personal requests', async (t) => {
  const { page } = await open(t, 'MAIN_REP');
  await ready(page);
  await page.getByRole('button', { name: /Approval queue/ }).click();
  await visible(page.getByText('There are no other requests awaiting review in your faculty. Your own requests appear in My bookings.'));
  await visible(page.getByRole('heading', { name: 'No requests to review' }));
});

for (const action of ['Approve', 'Reject']) test(`administrator can ${action.toLowerCase()} and refresh the queue`, async (t) => {
  const { page, actor } = await open(t, 'FACULTY_ADMIN'); actor.queue.push(record(actor)); await ready(page); await page.getByRole('button', { name: 'Refresh bookings' }).click();
  await page.getByRole('button', { name: /Approval queue/ }).click(); const button = page.getByRole('button', { name: `${action} Seminar room`, exact: true }); await visible(button); await button.click();
  await visible(page.getByText(action === 'Approve' ? 'Booking approved.' : 'Booking rejected.')); await visible(page.getByRole('heading', { name: 'No requests to review' }));
  assert.deepEqual(actor.actions, [action.toLowerCase()]);
});
test('live session role, rather than stale JWT role, controls review visibility', async (t) => {
  const { page } = await open(t, 'STUDENT', { jwtRole: 'SYSTEM_ADMIN' }); await ready(page); assert.equal(await page.getByRole('button', { name: /Approval queue/ }).count(), 0);
});
test('unassigned faculty administrator cannot request or review', async (t) => {
  const { page } = await open(t, 'FACULTY_ADMIN', { facultyId: null }); await ready(page);
  assert.equal(await page.getByRole('button', { name: 'Request this space', exact: true }).isDisabled(), true);
  assert.equal(await page.getByRole('button', { name: /Approval queue/ }).count(), 0);
});
test('empty and failed catalogues are honest and retryable', async (t) => {
  const { page, actor } = await open(t, 'STUDENT', { catalogueStatus: 503 }); await visible(page.locator('main').getByRole('alert'));
  actor.catalogueStatus = 200; actor.facilities = []; await page.getByRole('button', { name: 'Retry', exact: true }).first().click(); await visible(page.getByRole('heading', { name: 'No facilities available' }));
});
test('context failure hides review controls and permits retry', async (t) => {
  const { page, actor } = await open(t, 'SYSTEM_ADMIN', { contextStatus: 503 }); await visible(page.locator('main').getByRole('alert'));
  assert.equal(await page.getByRole('button', { name: /Approval queue/ }).count(), 0);
  actor.contextStatus = 200; await page.getByRole('button', { name: 'Retry', exact: true }).first().click(); await visible(page.getByRole('button', { name: /Approval queue/ }));
});
test('modal traps focus, closes on Escape, and restores trigger focus', async (t) => {
  const { page } = await open(t); await ready(page); await modal(page); await page.keyboard.press('Shift+Tab');
  assert.equal(await page.evaluate(() => document.querySelector('dialog').contains(document.activeElement)), true);
  await page.keyboard.press('Escape'); await page.getByRole('dialog').waitFor({ state: 'detached' });
  assert.equal(await page.getByRole('button', { name: 'Request this space', exact: true }).evaluate((el) => el === document.activeElement), true);
});
test('credentials stay HttpOnly and no browser storage contains tokens', async (t) => {
  const { page } = await open(t); await ready(page);
  assert.equal(await page.evaluate(() => document.cookie.includes('campuscore_token')), false);
  assert.deepEqual(await page.evaluate(() => [localStorage.length, sessionStorage.length]), [0, 0]);
  const response = await page.request.patch(origin + `/api/bookings/${randomUUID()}/approve`, { headers: { origin: 'https://attacker.test' } });
  assert.equal(response.status(), 403);
});
test('out-of-order availability cannot overwrite the latest selected date', async (t) => {
  const { page, actor } = await open(t); await ready(page);
  const a = new Date(Date.now() + 4 * 86400000).toISOString().slice(0, 10); const b = new Date(Date.now() + 5 * 86400000).toISOString().slice(0, 10);
  let arrived; let release; const reached = new Promise((resolve) => { arrived = resolve; });
  actor.gate = { date: a, arrived, release: new Promise((resolve) => { release = resolve; }) }; t.after(() => release());
  actor.busy = { [a]: [{ startTime: `${a}T05:00:00Z`, endTime: `${a}T06:00:00Z` }] };
  await page.getByLabel('Booking date', { exact: true }).fill(a); await reached;
  await page.getByLabel('Booking date', { exact: true }).fill(b); await visible(page.getByText('No approved bookings on this date.'));
  const old = page.waitForResponse((res) => res.url().includes(`date=${a}`)); release(); await (await old).finished();
  assert.equal(await page.getByText('Reserved', { exact: false }).count(), 0); await visible(page.getByText('No approved bookings on this date.'));
});
for (const width of [320, 375, 768, 1440]) test(`catalogue and modal fit ${width}px without horizontal overflow`, async (t) => {
  const { page } = await open(t, 'STUDENT', {}, width); await ready(page);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await page.screenshot({ path: path.join(tmpdir(), `campuscore-t8b-bookings-${width}.png`), fullPage: true });
  await modal(page); assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  assert.ok(await page.getByRole('dialog').evaluate((el) => el.scrollWidth <= el.clientWidth));
  const box = await page.getByRole('button', { name: 'Submit request', exact: true }).boundingBox(); assert.ok(box.height >= 44);
  await page.screenshot({ path: path.join(tmpdir(), `campuscore-t8b-booking-modal-${width}.png`), fullPage: true });
});

test('page uses Facility Booking heading and CampusCore SVG icons', async (t) => {
  const { page } = await open(t); await ready(page);
  await visible(page.getByRole('heading', { name: 'Facility Booking', exact: true }));
  assert.equal(await page.locator('article').first().locator('svg').count(), 2);
  assert.equal(await page.getByText('▦', { exact: true }).count(), 0);
});
test('expired queue requests show name, short actions, and permit rejection only', async (t) => {
  const { page, actor } = await open(t, 'FACULTY_ADMIN');
  actor.queue.push(record(actor, { requesterName: 'Amal Perera', startTime: new Date(Date.now() - 3600000).toISOString(), endTime: new Date(Date.now() - 1800000).toISOString() }));
  await ready(page); await page.getByRole('button', { name: 'Refresh bookings' }).click();
  await page.getByRole('button', { name: /Approval queue/ }).click();
  await visible(page.getByText('Expired pending', { exact: true })); await visible(page.getByText('Amal Perera', { exact: true }));
  const approve = page.getByRole('button', { name: 'Approve Seminar room', exact: true });
  const reject = page.getByRole('button', { name: 'Reject Seminar room', exact: true });
  assert.equal(await approve.textContent(), 'Approve'); assert.equal(await reject.textContent(), 'Reject');
  assert.equal(await approve.isDisabled(), true); assert.equal(await reject.isEnabled(), true);
  await reject.click(); await visible(page.getByText('Booking rejected.')); assert.deepEqual(actor.actions, ['reject']);
});
test('an open queue disables approval as the start time passes', async (t) => {
  const { page, actor } = await open(t, 'FACULTY_ADMIN'); await ready(page);
  await page.clock.install({ time: Date.now() });
  actor.queue.push(record(actor, { startTime: new Date(Date.now() + 60000).toISOString(), endTime: new Date(Date.now() + 3600000).toISOString() }));
  await page.getByRole('button', { name: 'Refresh bookings' }).click(); await page.getByRole('button', { name: /Approval queue/ }).click();
  const approve = page.getByRole('button', { name: 'Approve Seminar room', exact: true }); await visible(approve);
  assert.equal(await approve.isEnabled(), true); await page.clock.runFor(61000);
  assert.equal(await approve.isDisabled(), true); await visible(page.getByText('Expired pending', { exact: true })); assert.deepEqual(actor.actions, []);
});
test('400 action validation has no misleading retry control', async (t) => {
  const { page, actor } = await open(t, 'FACULTY_ADMIN', { actionStatus: 400 }); await ready(page);
  actor.queue.push(record(actor)); await page.getByRole('button', { name: 'Refresh bookings' }).click();
  await page.getByRole('button', { name: /Approval queue/ }).click(); await page.getByRole('button', { name: 'Approve Seminar room', exact: true }).click();
  const alert = page.locator('main').getByRole('alert'); await visible(alert);
  assert.doesNotMatch(await alert.innerText(), /retry|try again/i); assert.equal(await alert.getByRole('button').count(), 0);
});
test('desktop booking cards use two columns without repetitive labels', async (t) => {
  const { page, actor } = await open(t); await ready(page);
  actor.mine.push(record(actor), record(actor, { purpose: 'Research planning' }));
  await page.getByRole('button', { name: 'Refresh bookings' }).click(); await page.getByRole('button', { name: /My bookings/ }).click();
  const cards = page.locator('article'); await visible(cards.nth(1));
  const a = await cards.nth(0).boundingBox(); const b = await cards.nth(1).boundingBox();
  assert.equal(a.y, b.y); assert.ok(b.x > a.x); assert.ok(a.height < 280);
  assert.equal(await page.getByText('Your booking', { exact: true }).count(), 0);
});
