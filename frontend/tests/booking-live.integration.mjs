/** Real Chromium -> production Next.js -> Spring Boot -> new private PostgreSQL.
 * No HTTP fixtures, route interception, seeded JWTs, or security substitutes.
 * Only bootstrap invitation hashes are inserted; AuthService creates/password-hashes users.
 */
import assert from 'node:assert/strict';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { readFileSync, writeFileSync, readdirSync, existsSync, chmodSync, mkdirSync, realpathSync } from 'node:fs';
import { createRequire } from 'node:module';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { setTimeout as pause } from 'node:timers/promises';

const statePath = process.env.T8B_LIVE_STATE_PATH;
assert.ok(statePath, 'Explicit private T8B runtime state is required');
const stateFile = realpathSync(statePath);
const state = JSON.parse(readFileSync(stateFile, 'utf8'));
const runtime = path.dirname(stateFile);
assert.equal(path.dirname(runtime), realpathSync('/tmp'));
assert.match(path.basename(runtime), /^campuscore-t8b-live-[a-z0-9_]+$/);
assert.match(state.applicationDatabase, /^campuscore_t8b_live_[a-f0-9]{32}_test$/);
assert.equal(readFileSync(path.join(state.data, 't8b-disposable-live-database'), 'utf8'), state.applicationDatabase);
const require = createRequire(import.meta.url);
const { chromium, request: requestFactory } = require(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
const origin = `http://localhost:${state.frontendPort}`; const api = `http://127.0.0.1:${state.backendPort}`;
const privateValues = new Set([state.dbPassword, state.migratorPassword, state.appPassword, state.jwtKey]);
const redact = (value) => {
  let result = String(value);
  for (const secret of privateValues) if (secret) result = result.replaceAll(secret, '[REDACTED]');
  return result.replace(/eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g, '[REDACTED JWT]');
};
const evidence = path.join(runtime, 'evidence'); mkdirSync(evidence, { recursive: true });
const results = []; const exchanges = []; const contexts = []; const runId = randomUUID().slice(0, 8);
let browser, fixtures; const pages = {};
const quote = (value) => `'${String(value).replaceAll("'", "''")}'`;
function sql(statement) {
  const result = spawnSync(path.join(state.pgBin, 'psql'), ['-X', '-w', '-h', '127.0.0.1', '-p', String(state.pgPort),
    '-U', 't8b_bootstrap', '-d', state.applicationDatabase, '-At', '-v', 'ON_ERROR_STOP=1'], {
    input: statement, encoding: 'utf8', env: { PATH: process.env.PATH, PGPASSWORD: state.dbPassword }, timeout: 15000 });
  if (result.status !== 0) throw Error('Private verification SQL failed: ' + redact(result.stderr));
  return result.stdout.trim();
}
assert.equal(sql('SHOW data_directory;'), state.data, 'Actual server must be the new private T8B cluster');
async function check(id, description, action) {
  try { await action(); results.push({ id, description, status: 'PASS' }); console.log(`PASS ${id}: ${description}`); }
  catch (error) { results.push({ id, description, status: 'FAIL', detail: redact(error.stack || error) }); console.log(`FAIL ${id}: ${description}\n${redact(error.stack || error)}`); }
}
async function spring(route, body, token, expected = 200) {
  const response = await fetch(api + route, { method: body ? 'POST' : 'GET', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}) });
  assert.equal(response.status, expected, `Spring ${route} status`);
  const data = await response.json();
  for (const field of ['accessToken', 'refreshToken']) if (data[field]) privateValues.add(data[field]);
  return data;
}
async function bootstrap(label, role, facultyId = null, batchId = null) {
  const actor = { label, role, facultyId, batchId, email: `${label}@t8b.test`, password: randomBytes(24).toString('base64url') };
  privateValues.add(actor.password);
  const invitation = randomUUID(); privateValues.add(invitation);
  const hash = createHash('sha256').update(invitation).digest('hex');
  sql(`INSERT INTO magic_link_tokens(token_hash,email,assigned_role,faculty_id,batch_id,expires_at) VALUES (${quote(hash)},${quote(actor.email)},${quote(role)},${facultyId ? quote(facultyId) : 'NULL'},${batchId ? quote(batchId) : 'NULL'},now()+interval '1 hour');`);
  const auth = await spring('/api/v1/auth/magic-link/redeem', { token: invitation, firstName: 'T8B', lastName: label, password: actor.password });
  actor.id = sql(`SELECT id FROM users WHERE email=${quote(actor.email)};`);
  return { actor, token: auth.accessToken };
}
async function setup() {
  const file = path.join(runtime, 'fixtures.json');
  if (existsSync(file)) {
    fixtures = JSON.parse(readFileSync(file, 'utf8'));
    for (const actor of Object.values(fixtures.actors)) privateValues.add(actor.password);
    return;
  }
  assert.equal(sql('SELECT count(*) FROM users;'), '0', 'Bootstrap only a new empty T8B application database');
  const system = await bootstrap('system.admin', 'SYSTEM_ADMIN');
  const facultyA = await spring('/api/v1/faculties', { name: 'Faculty of Computing — T8B' }, system.token, 201);
  const facultyB = await spring('/api/v1/faculties', { name: 'Faculty of Science — T8B' }, system.token, 201);
  const degreeA = await spring('/api/v1/degrees', { name: 'Computing', facultyId: facultyA.id }, system.token, 201);
  const degreeB = await spring('/api/v1/degrees', { name: 'Science', facultyId: facultyB.id }, system.token, 201);
  const batchA = await spring('/api/v1/batches', { name: 'T8B Computing 2026', year: '2026', degreeId: degreeA.id }, system.token, 201);
  const batchB = await spring('/api/v1/batches', { name: 'T8B Science 2026', year: '2026', degreeId: degreeB.id }, system.token, 201);
  const actors = { system: system.actor };
  for (const [key, label, role, faculty, batch] of [
    ['facultyA', 'faculty.admin.a', 'FACULTY_ADMIN', facultyA.id, null], ['facultyB', 'faculty.admin.b', 'FACULTY_ADMIN', facultyB.id, null],
    ['main', 'main.rep.a', 'MAIN_REP', facultyA.id, batchA.id], ['sub', 'sub.rep.a', 'SUB_REP', facultyA.id, batchA.id],
    ['studentA', 'student.a', 'STUDENT', facultyA.id, batchA.id], ['studentB', 'student.b', 'STUDENT', facultyB.id, batchB.id],
  ]) actors[key] = (await bootstrap(label, role, faculty, batch)).actor;
  const roomA = await spring('/api/v1/facilities', { name: 'Computing Seminar Room', location: 'Computing Building · Level 1', description: 'A shared space for seminars and group projects.', capacity: 30, facultyId: facultyA.id }, system.token, 201);
  const roomB = await spring('/api/v1/facilities', { name: 'Science Discussion Room', location: 'Science Building · Level 2', description: 'A quiet room for discussion and study.', capacity: 16, facultyId: facultyB.id }, system.token, 201);
  const study = await spring('/api/v1/facilities', { name: 'Computing Study Space', location: 'Library · Level 2', description: 'Work together in a focused setting.', capacity: 8, facultyId: facultyA.id }, system.token, 201);
  fixtures = { actors, facultyA, facultyB, batchA, batchB, roomA, roomB, study };
  writeFileSync(file, JSON.stringify(fixtures, null, 2), { mode: 0o600 }); chmodSync(file, 0o600);
  const text = ['T8B PRIVATE LOCAL TEST LOGINS — synthetic users only', `Login URL: ${origin}/auth/login`,
    `After sign-in, open ${origin}/dashboard/bookings`, 'Do not paste these generated passwords into chat, tickets or source control.', '',
    ...Object.values(actors).map((actor) => `${actor.role} | ${actor.email} | ${actor.password}`)].join('\n');
  writeFileSync(path.join(runtime, 'manual-logins.txt'), text, { mode: 0o600 });
}
async function openActor(key, width = 1440) {
  const actor = fixtures.actors[key];
  const context = await browser.newContext({ viewport: { width, height: 1000 }, timezoneId: 'Asia/Colombo' }); contexts.push(context);
  const page = await context.newPage();
  page.on('request', (req) => { if (req.resourceType() === 'fetch') assert.ok([origin, api].includes(new URL(req.url()).origin), 'Browser must contact only the isolated stack'); });
  page.on('response', (res) => { const url = new URL(res.url()); if (url.pathname.startsWith('/api/')) exchanges.push({ method: res.request().method(), path: url.pathname, status: res.status() }); });
  await page.goto(origin + '/auth/login');
  await page.getByPlaceholder('name@uom.lk').fill(actor.email); await page.locator('input[type=password]').fill(actor.password);
  const login = page.waitForResponse((res) => new URL(res.url()).pathname === '/api/auth/login');
  await page.getByRole('button', { name: 'Sign In', exact: true }).click(); const response = await login;
  assert.equal(response.status(), 200, 'Actual browser login succeeds');
  const body = await response.json(); assert.ok(!body.accessToken && !body.refreshToken, 'Login body contains no JWTs');
  await page.waitForURL(actor.role === 'SYSTEM_ADMIN' ? '**/admin/academic' : '**/dashboard');
  const cookies = await context.cookies();
  assert.ok(['campuscore_token', 'campuscore_refresh'].every((name) => cookies.some((c) => c.name === name && c.httpOnly && c.secure)), 'Production cookies stay HttpOnly and Secure');
  for (const cookie of cookies) privateValues.add(cookie.value);
  pages[key] = { actor, page, context };
  await gotoBookings(pages[key]); return pages[key];
}
async function gotoBookings(actor) {
  await actor.page.goto(origin + '/dashboard/bookings');
  await actor.page.waitForFunction(() => document.querySelector('section[aria-labelledby="catalogue-title"]')?.getAttribute('aria-busy') === 'false');
}
async function call(actor, route, method = 'GET', data) {
  return actor.page.evaluate(async ({ route, method, data }) => {
    const response = await fetch(route, { method, credentials: 'same-origin', cache: 'no-store',
      ...(data !== undefined ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) } : {}) });
    return { status: response.status, data: await response.json().catch(() => null) };
  }, { route, method, data });
}
const startDate = (day) => new Date(Date.now() + day * 86400000).toISOString().slice(0, 10);
const range = (day = 7, hour = 10) => ({ startTime: `${startDate(day)}T${String(hour).padStart(2, '0')}:00:00Z`, endTime: `${startDate(day)}T${String(hour + 1).padStart(2, '0')}:00:00Z` });
async function newRoom(name, facultyId = fixtures.facultyA.id, actor = pages.system) {
  const response = await call(actor, '/api/facilities', 'POST', { name: `${name} ${runId}`, location: 'T8B isolated verification', description: 'Synthetic integration check space.', capacity: 12, facultyId });
  assert.equal(response.status, 201); return response.data;
}
async function pending(room, purpose, times = range(), actor = pages.studentA) {
  const response = await call(actor, '/api/bookings', 'POST', { facilityId: room.id, purpose: `${purpose} ${runId}`, ...times });
  assert.equal(response.status, 201); assert.equal(response.data.status, 'PENDING'); return response.data;
}
async function action(actor, booking, name, expected = 200) {
  const response = await call(actor, `/api/bookings/${booking.id}/${name}`, 'PATCH'); assert.equal(response.status, expected); return response;
}
async function uiRequest(room, purpose, expectStatus = 201, day = 3) {
  const actor = pages.studentA; await gotoBookings(actor); const page = actor.page;
  await page.getByRole('button', { name: `Check availability for ${room.name}`, exact: true }).click();
  await page.getByLabel('Booking date', { exact: true }).fill(startDate(day));
  await page.getByRole('button', { name: 'Request this space', exact: true }).click();
  await page.getByLabel('Start time', { exact: true }).fill(`${startDate(day)}T10:00`);
  await page.getByLabel('End time', { exact: true }).fill(`${startDate(day)}T11:00`);
  await page.getByLabel('Purpose', { exact: true }).fill(`${purpose} ${runId}`);
  const posted = page.waitForResponse((res) => new URL(res.url()).pathname === '/api/bookings' && res.request().method() === 'POST');
  await page.getByRole('button', { name: 'Submit request', exact: true }).click();
  const response = await posted; assert.equal(response.status(), expectStatus);
  if (expectStatus === 201) await page.getByText('Booking request submitted. Awaiting review.').waitFor();
  else await page.getByRole('dialog').getByRole('alert').waitFor();
  return response.json();
}
async function uiReview(actor, booking, verb) {
  await gotoBookings(actor); const page = actor.page;
  await page.getByRole('button', { name: /Approval queue/ }).click();
  const article = page.locator('article').filter({ hasText: booking.purpose });
  const changed = page.waitForResponse((res) => new URL(res.url()).pathname === `/api/bookings/${booking.id}/${verb}`);
  await article.getByRole('button', { name: `${verb === 'approve' ? 'Approve' : 'Reject'} ${booking.facilityName}`, exact: true }).click();
  assert.equal((await changed).status(), 200); await page.getByText(verb === 'approve' ? 'Booking approved.' : 'Booking rejected.').waitFor();
}

try {
  await setup();
  browser = await chromium.launch({ headless: true, ...(process.env.PLAYWRIGHT_EXECUTABLE_PATH ? { executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH } : {}) });
  await check('DATABASE', 'Actual isolated PostgreSQL, exact history through V11 and validated exclusion constraint', async () => {
    assert.equal(sql('SELECT string_agg(version,\',\' ORDER BY installed_rank) FROM flyway_schema_history WHERE success;'), '1,2,3,4,5,6,6.5,7,8,9,10,11');
    assert.equal(sql('SELECT count(*) FROM flyway_schema_history WHERE NOT success;'), '0');
    assert.equal(sql("SELECT count(*) FROM pg_constraint WHERE conname='ex_facility_bookings_approved_overlap' AND contype='x' AND convalidated;"), '1');
    assert.equal(sql("SELECT count(*) FROM pg_extension WHERE extname='btree_gist';"), '1');
    assert.equal(sql("SELECT count(DISTINCT role) FROM users;"), '5');
  });
  await check('LOGIN_INVALID', 'Incorrect browser login is rejected by real Spring', async () => {
    const context = await browser.newContext(); contexts.push(context); const page = await context.newPage();
    await page.goto(origin + '/auth/login'); await page.getByPlaceholder('name@uom.lk').fill(fixtures.actors.studentA.email);
    await page.locator('input[type=password]').fill('intentionally-invalid-password');
    const response = page.waitForResponse((res) => new URL(res.url()).pathname === '/api/auth/login');
    await page.getByRole('button', { name: 'Sign In', exact: true }).click(); assert.equal((await response).status(), 401);
  });
  for (const key of Object.keys(fixtures.actors)) await check(`LOGIN_${key}`, `Real password login and authenticated cookie API for ${fixtures.actors[key].role}`, async () => {
    const actor = await openActor(key); const response = await call(actor, '/api/bookings/context');
    assert.equal(response.status, 200); assert.equal(response.data.role, actor.actor.role);
    assert.ok(!await actor.page.evaluate(() => document.cookie.includes('campuscore_token')));
  });
  const adminRoom = await newRoom('Administrator checks');
  await check('FACILITY_ADMIN', 'Own-faculty create/edit by faculty administrator', async () => {
    const room = await newRoom('Faculty managed', fixtures.facultyA.id, pages.facultyA);
    const edit = await call(pages.facultyA, `/api/facilities/${room.id}`, 'PATCH', { capacity: 22 });
    assert.equal(edit.status, 200); assert.equal(edit.data.capacity, 22);
    assert.equal(sql(`SELECT capacity FROM facilities WHERE id=${quote(room.id)};`), '22');
  });
  await check('FACILITY_GLOBAL', 'System administrator manages a different faculty', async () => {
    const room = await newRoom('Global managed', fixtures.facultyB.id);
    assert.equal((await call(pages.system, `/api/facilities/${room.id}`, 'PATCH', { location: 'Edited science location' })).status, 200);
  });
  await check('FACULTY_MANAGER_SCOPE', 'Faculty administrator cannot create/edit across faculties', async () => {
    assert.equal((await call(pages.facultyA, '/api/facilities', 'POST', { name: 'Forbidden', location: 'B', capacity: 2, facultyId: fixtures.facultyB.id })).status, 403);
    assert.equal((await call(pages.facultyA, `/api/facilities/${fixtures.roomB.id}`, 'PATCH', { capacity: 99 })).status, 404);
  });
  for (const key of ['main', 'sub', 'studentA']) await check(`RESTRICT_${key}`, 'Representative/student management and review restrictions', async () => {
    const actor = pages[key];
    assert.equal((await call(actor, '/api/facilities', 'POST', { name: 'Forbidden', location: 'A', capacity: 2, facultyId: fixtures.facultyA.id })).status, 403);
    assert.equal((await call(actor, `/api/facilities/${adminRoom.id}`, 'PATCH', { capacity: 99 })).status, 403);
    if (key === 'main') {
      const own = await pending(adminRoom, 'Main Rep own request', range(16), actor);
      const queue = await call(actor, '/api/bookings/pending');
      assert.equal(queue.status, 200);
      assert.ok(!queue.data.some(row => row.id === own.id));
      await action(actor, own, 'approve', 403);
      await action(actor, own, 'reject', 403);
      const mine = await call(actor, '/api/bookings/me');
      assert.equal(mine.data.find(row => row.id === own.id)?.status, 'PENDING');
      await action(actor, own, 'cancel');
      return;
    }
    assert.equal((await call(actor, '/api/bookings/pending')).status, 403);
    const id = randomUUID(); assert.equal((await call(actor, `/api/bookings/${id}/approve`, 'PATCH')).status, 403);
    assert.equal((await call(actor, `/api/bookings/${id}/reject`, 'PATCH')).status, 403);
    await gotoBookings(actor); assert.equal(await actor.page.getByRole('button', { name: /Approval queue/ }).count(), 0);
  });
  for (const key of ['facultyA', 'main', 'sub', 'studentA']) await check(`SCOPE_${key}`, 'Catalogue, availability and booking are faculty-scoped', async () => {
    const actor = pages[key]; const catalogue = await call(actor, '/api/facilities'); assert.equal(catalogue.status, 200);
    assert.ok(catalogue.data.every((room) => room.facultyId === fixtures.facultyA.id));
    assert.equal((await call(actor, `/api/facilities/${fixtures.roomB.id}/availability?date=${startDate(3)}&zone=Asia%2FColombo`)).status, 404);
    assert.equal((await call(actor, '/api/bookings', 'POST', { facilityId: fixtures.roomB.id, purpose: 'Forbidden cross-faculty', ...range() })).status, 404);
  });
  let submitted;
  await check('SUBMIT_UI', 'Browser request modal persists a real pending booking', async () => {
    submitted = await uiRequest(adminRoom, 'Browser submitted');
    assert.equal(submitted.status, 'PENDING'); assert.equal(sql(`SELECT requester_id FROM facility_bookings WHERE id=${quote(submitted.id)};`), fixtures.actors.studentA.id);
  });
  await check('PERSIST_PENDING', 'Pending status survives full page reload', async () => {
    await gotoBookings(pages.studentA); await pages.studentA.page.getByRole('button', { name: /My bookings/ }).click();
    await pages.studentA.page.locator('article').filter({ hasText: submitted.purpose }).getByText('Pending', { exact: true }).waitFor();
  });
  await check('REVIEW_SCOPE', 'Other-faculty administrator cannot approve or reject', async () => {
    await action(pages.facultyB, submitted, 'approve', 404); await action(pages.facultyB, submitted, 'reject', 404);
  });
  await check('APPROVE_UI', 'Faculty administrator approves in the real browser queue', async () => {
    await uiReview(pages.facultyA, submitted, 'approve'); assert.equal(sql(`SELECT status FROM facility_bookings WHERE id=${quote(submitted.id)};`), 'APPROVED');
  });
  await check('AVAILABILITY', 'Approved booking reserves the correct absolute interval', async () => {
    const response = await call(pages.studentA, `/api/facilities/${adminRoom.id}/availability?date=${startDate(3)}&zone=Asia%2FColombo`);
    assert.equal(response.status, 200); assert.ok(response.data.busyRanges.some((r) => Date.parse(r.startTime) === Date.parse(submitted.startTime)));
  });
  await check('CONFLICT_UI', 'Approved overlap returns clean 409 and retains dialog draft', async () => {
    await uiRequest(adminRoom, 'Conflicting browser draft', 409);
    assert.ok((await pages.studentA.page.getByLabel('Purpose', { exact: true }).inputValue()).startsWith('Conflicting browser draft'));
    await pages.studentA.page.getByRole('button', { name: 'Close booking request', exact: true }).click();
  });
  await check('CANCEL_OWNER', 'Ownership applies to system admin and other students', async () => {
    await action(pages.system, submitted, 'cancel', 403); await action(pages.main, submitted, 'cancel', 403); await action(pages.studentB, submitted, 'cancel', 404);
  });
  await check('CANCEL_UI', 'Owner confirms cancellation; status persists after reload', async () => {
    const page = pages.studentA.page; await gotoBookings(pages.studentA); await page.getByRole('button', { name: /My bookings/ }).click();
    const article = page.locator('article').filter({ hasText: submitted.purpose }); await article.getByRole('button', { name: 'Cancel booking', exact: true }).click();
    await article.getByRole('button', { name: 'Confirm cancellation', exact: true }).click(); await page.getByText('Booking cancelled.').waitFor();
    await gotoBookings(pages.studentA); await page.getByRole('button', { name: /My bookings/ }).click();
    await page.locator('article').filter({ hasText: submitted.purpose }).getByText('Cancelled', { exact: true }).waitFor();
    assert.equal(sql(`SELECT status FROM facility_bookings WHERE id=${quote(submitted.id)};`), 'CANCELLED');
  });
  await check('REJECT_UI', 'Administrator rejection persists and cannot be reopened', async () => {
    const booking = await pending(adminRoom, 'Rejected example'); await uiReview(pages.system, booking, 'reject');
    await action(pages.system, booking, 'approve', 409); assert.equal(sql(`SELECT status FROM facility_bookings WHERE id=${quote(booking.id)};`), 'REJECTED');
  });
  await check('REP_REQUESTS', 'Main/Sub representatives can request and cancel their own bookings', async () => {
    for (const key of ['main', 'sub']) { const own = await pending(adminRoom, `Owned ${key}`, range(8), pages[key]); await action(pages[key], own, 'cancel'); }
  });
  await check('CONCURRENT_APPROVALS', 'Competing real HTTP approvals yield one 200 and one 409', async () => {
    const a = await pending(adminRoom, 'Concurrent A', range(9)); const b = await pending(adminRoom, 'Concurrent B', range(9));
    const responses = await Promise.all([call(pages.system, `/api/bookings/${a.id}/approve`, 'PATCH'), call(pages.facultyA, `/api/bookings/${b.id}/approve`, 'PATCH')]);
    assert.deepEqual(responses.map((r) => r.status).sort(), [200, 409]);
    assert.equal(sql(`SELECT count(*) FROM facility_bookings WHERE id IN (${quote(a.id)},${quote(b.id)}) AND status='APPROVED';`), '1');
  });
  await check('ADJACENCY', 'Back-to-back approved intervals both persist', async () => {
    const a = await pending(adminRoom, 'Adjacent first', range(10, 10)); const b = await pending(adminRoom, 'Adjacent second', range(10, 11));
    await action(pages.facultyA, a, 'approve'); await action(pages.facultyA, b, 'approve');
    assert.equal(sql(`SELECT count(*) FROM facility_bookings WHERE id IN (${quote(a.id)},${quote(b.id)}) AND status='APPROVED';`), '2');
  });
  await check('REFRESH', 'Real refresh rotates HttpOnly cookies and rejects old refresh replay', async () => {
    const actor = pages.studentA; const old = await actor.context.cookies(); const oldRefresh = old.find((c) => c.name === 'campuscore_refresh').value; privateValues.add(oldRefresh);
    await actor.context.clearCookies({ name: 'campuscore_token' }); await gotoBookings(actor);
    const current = await actor.context.cookies(); for (const c of current) privateValues.add(c.value);
    assert.ok(current.some((c) => c.name === 'campuscore_token' && c.httpOnly && c.secure));
    assert.ok(current.find((c) => c.name === 'campuscore_refresh').value !== oldRefresh, 'Refresh token must rotate');
    const replay = await requestFactory.newContext();
    try {
      const renewed = await replay.post(origin + '/api/auth/refresh', { headers: { Cookie: `campuscore_refresh=${oldRefresh}` } });
      assert.equal(renewed.status(), 200);
      const successor = current.find(c => c.name === 'campuscore_refresh').value;
      assert.ok(renewed.headers()['set-cookie'].includes('campuscore_refresh=' + successor));
      await pause(31000);
      assert.equal((await replay.post(origin + '/api/auth/refresh', { headers: { Cookie: `campuscore_refresh=${oldRefresh}` } })).status(), 401);
    }
    finally { await replay.dispose(); }
  });
  await check('REVIEW_NAME_PRIVACY', 'Authorized queue provides name only; personal responses omit it', async () => {
    const booking = await pending(adminRoom, 'Display name privacy', range(12));
    const queue = await call(pages.facultyA, '/api/bookings/pending'); assert.equal(queue.status, 200);
    const row = queue.data.find((item) => item.id === booking.id);
    assert.equal(row.requesterName, 'T8B student.a');
    assert.ok(!('email' in row) && !('requester' in row) && !('password' in row));
    const mine = await call(pages.studentA, '/api/bookings/me');
    assert.ok(mine.data.every((item) => !('requesterName' in item)));
    const foreign = await call(pages.facultyB, '/api/bookings/pending'); assert.ok(!foreign.data.some((item) => item.id === booking.id));
    await action(pages.facultyA, booking, 'reject');
  });
  await check('EXPIRED_REVIEW_UI', 'Expired pending UI blocks approval; backend rejects bypass and permits rejection', async () => {
    const booking = await pending(adminRoom, 'Elapsed request', range(13));
    sql(`UPDATE facility_bookings SET start_time=now()-interval '1 hour',end_time=now()-interval '30 minutes' WHERE id=${quote(booking.id)};`);
    await gotoBookings(pages.facultyA); await pages.facultyA.page.getByRole('button', { name: /Approval queue/ }).click();
    const card = pages.facultyA.page.locator('article').filter({ hasText: booking.purpose });
    await card.getByText('Expired pending', { exact: true }).waitFor();
    assert.equal(await card.getByRole('button', { name: `Approve ${booking.facilityName}`, exact: true }).isDisabled(), true);
    assert.equal(await card.getByRole('button', { name: `Reject ${booking.facilityName}`, exact: true }).isEnabled(), true);
    await action(pages.facultyA, booking, 'approve', 400);
    await uiReview(pages.facultyA, booking, 'reject'); assert.equal(sql(`SELECT status FROM facility_bookings WHERE id=${quote(booking.id)};`), 'REJECTED');
  });
  await check('NOTICEBOARD', 'Actual Noticeboard publication, reading and faculty isolation', async () => {
    const title = 'Live T8B regression ' + runId;
    const created = await call(pages.facultyA, '/api/notices', 'POST', { title, content: 'Synthetic full-stack Noticeboard regression.', category: 'ACADEMIC', audience: 'FACULTY', facultyId: fixtures.facultyA.id });
    assert.equal(created.status, 201); assert.equal((await call(pages.main, '/api/notices', 'POST', { title, content: 'Denied', category: 'ACADEMIC', audience: 'FACULTY', facultyId: fixtures.facultyA.id })).status, 403);
    assert.ok((await call(pages.studentA, '/api/notices?category=ACADEMIC')).data.some((n) => n.id === created.data.id));
    assert.ok(!(await call(pages.studentB, '/api/notices?category=ACADEMIC')).data.some((n) => n.id === created.data.id));
    await pages.studentA.page.goto(origin + '/dashboard/notices'); await pages.studentA.page.getByRole('button', { name: 'Campus Life', exact: true }).click(); await pages.studentA.page.getByRole('heading', { name: title, exact: true }).waitFor();
  });
  await check('INVITATION_BROWSER', 'Real SMTP invitation, browser activation and password login', async () => {
    const actor = fixtures.actors.main; const auth = await spring('/api/v1/auth/login', { email: actor.email, password: actor.password });
    const email = `invited-${runId}@t8b.test`; const password = randomBytes(24).toString('base64url'); privateValues.add(password);
    await spring('/api/v1/admin/invite-student', { email, role: 'STUDENT', facultyId: fixtures.facultyA.id, batchId: fixtures.batchA.id }, auth.accessToken);
    let invitation;
    for (let attempt = 0; attempt < 50 && !invitation; attempt++) {
      for (const name of readdirSync(path.join(runtime, 'mail'))) {
        const message = readFileSync(path.join(runtime, 'mail', name), 'utf8').replace(/=\r?\n/g, '').replaceAll('=3D', '=');
        if (message.includes(email)) invitation = /\/register\?token=([a-f0-9-]{36})/i.exec(message)?.[1];
      }
      if (!invitation) await pause(100);
    }
    assert.ok(invitation, 'Actual local SMTP transport must deliver registration token'); privateValues.add(invitation);
    const context = await browser.newContext(); contexts.push(context); const page = await context.newPage();
    await page.goto(origin + '/register?token=' + invitation); await page.waitForURL('**/auth/activate'); assert.equal(new URL(page.url()).search, '');
    await page.getByPlaceholder('Jane').fill('Invited'); await page.getByPlaceholder('Doe').fill('Reviewer');
    await page.locator('input[type=password]').nth(0).fill(password); await page.locator('input[type=password]').nth(1).fill(password);
    await page.getByRole('button', { name: 'Activate Account', exact: true }).click(); await page.waitForURL('**/auth/login?activated=true');
    assert.ok(!(await context.cookies()).some((c) => c.name === 'campuscore_token'));
    await page.getByPlaceholder('name@uom.lk').fill(email); await page.locator('input[type=password]').fill(password);
    await page.getByRole('button', { name: 'Sign In', exact: true }).click(); await page.waitForURL('**/dashboard');
    assert.equal(sql(`SELECT count(*) FROM users WHERE email=${quote(email)} AND is_activated AND role='STUDENT';`), '1');
  });
  for (const width of [320, 375, 768, 1440]) await check(`LAYOUT_${width}`, 'Real data desktop/mobile layout and screenshot', async () => {
    const actor = pages.studentA; await actor.page.setViewportSize({ width, height: width < 500 ? 844 : 1000 }); await gotoBookings(actor);
    assert.ok(await actor.page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await actor.page.screenshot({ path: path.join(evidence, `bookings-${width}.png`), fullPage: true });
    await actor.page.getByRole('button', { name: 'Request this space', exact: true }).click();
    assert.ok(await actor.page.getByRole('dialog').evaluate((el) => el.scrollWidth <= el.clientWidth));
    const bounds = await actor.page.getByRole('dialog').boundingBox();
    assert.ok(bounds && bounds.y >= 0 && bounds.y + bounds.height <= actor.page.viewportSize().height + 1,
      'Modal stays within the visual viewport, scrolling internally when necessary');
    await actor.page.screenshot({ path: path.join(evidence, `request-${width}.png`), fullPage: false });
    await actor.page.getByRole('button', { name: 'Close booking request', exact: true }).click();
  });
  await check('COMPACT_LAYOUT', 'Facility Booking heading and compact desktop cards match final UI refinements', async () => {
    const page = pages.studentA.page; await gotoBookings(pages.studentA);
    await page.getByRole('heading', { name: 'Facility Booking', exact: true }).waitFor();
    await page.getByRole('button', { name: /My bookings/ }).click();
    const cards = page.locator('article'); await cards.nth(1).waitFor();
    const a = await cards.nth(0).boundingBox(); const b = await cards.nth(1).boundingBox();
    assert.equal(a.y, b.y); assert.ok(b.x > a.x); assert.ok(a.height < 300);
    assert.equal(await page.getByText('Your booking', { exact: true }).count(), 0);
    await page.screenshot({ path: path.join(evidence, 'my-bookings-desktop.png'), fullPage: true });
  });
  for (const key of ['system', 'facultyA', 'main', 'sub', 'studentA']) for (const width of [320, 375, 768, 1024, 1280, 1440, 1920]) {
    await check(`SHELL_${key}_${width}`, 'Real role navigation, responsive shell, catalogue and modal', async () => {
      const actor = pages[key]; const page = actor.page;
      await page.setViewportSize({ width, height: width < 500 ? 900 : 1080 }); await gotoBookings(actor);
      await page.locator('header').getByText('Loading profile…', { exact: true }).waitFor({ state: 'hidden' });
      assert.equal(await page.locator('main').count(), 1); assert.equal(await page.locator('header').count(), 1);
      assert.equal(await page.getByRole('button', { name: /Approval queue/ }).count(), ['system', 'facultyA', 'main'].includes(key) ? 1 : 0);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      const catalogue = await page.locator('section[aria-labelledby="catalogue-title"]').boundingBox();
      const availability = await page.locator('aside[aria-labelledby="availability-title"]').boundingBox();
      if (width < 1280) assert.ok(availability.y >= catalogue.y + catalogue.height - 1, 'Availability stacks below catalogue before the wide breakpoint');
      if (width >= 768) assert.ok((await page.locator('#booking-content article').first().boundingBox()).width >= 240);
      if (width >= 1024) {
        assert.equal((await page.locator('#workspace-sidebar').boundingBox()).width, 280);
        assert.equal((await page.locator('header').boundingBox()).height, 92);
      } else {
        const menu = page.getByRole('button', { name: 'Open navigation menu', exact: true });
        await menu.click(); await page.getByRole('dialog', { name: 'CampusCore navigation', exact: true }).waitFor();
        await page.keyboard.press('Escape'); assert.equal(await menu.evaluate(el => el === document.activeElement), true);
        await menu.click();
      }
      await page.locator('#workspace-sidebar').getByRole('link', { name: 'Home', exact: true }).click();
      await page.waitForURL('**/dashboard');
      await page.getByRole('link', { name: 'Book a campus facility', exact: true }).click(); await page.waitForURL('**/dashboard/bookings');
      await page.waitForFunction(() => document.querySelector('section[aria-labelledby="catalogue-title"]')?.getAttribute('aria-busy') === 'false');
      if (width < 1024) await page.getByRole('button', { name: 'Open navigation menu', exact: true }).click();
      assert.equal(await page.locator('#workspace-sidebar').getByRole('link', { name: 'Facility Booking', exact: true }).getAttribute('aria-current'), 'page');
      if (width < 1024) await page.keyboard.press('Escape');
      await page.screenshot({ path: path.join(evidence, `master-${key}-${width}.png`), fullPage: true });
      await page.getByRole('button', { name: 'Request this space', exact: true }).click();
      const modal = await page.getByRole('dialog', { name: /./ }).boundingBox();
      assert.ok(modal.y >= 0 && modal.y + modal.height <= page.viewportSize().height + 1);
      await page.keyboard.press('Escape'); assert.equal(await page.getByRole('button', { name: 'Request this space', exact: true }).evaluate(el => el === document.activeElement), true);
    });
  }
  for (const [index, width] of [320, 375, 768, 1024, 1280, 1440, 1920].entries()) {
    await check(`MAIN_REP_REVIEW_${width}`, 'Review another requester in the responsive queue', async () => {
      const actor = pages.main;
      const page = actor.page;
      await page.setViewportSize({ width, height: width < 500 ? 900 : 1080 });
      const booking = await pending(adminRoom, `Study session for width ${width}`, range(20 + index));
      await gotoBookings(actor);
      await page.getByRole('button', { name: /Approval queue/ }).click();
      const card = page.locator('article').filter({ hasText: booking.purpose });
      await card.getByText('T8B student.a', { exact: true }).waitFor();
      const verb = index % 2 ? 'reject' : 'approve';
      const decision = card.getByRole('button', { name: new RegExp('^' + (verb === 'approve' ? 'Approve' : 'Reject')) });
      await decision.scrollIntoViewIfNeeded();
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await page.screenshot({ path: path.join(evidence, `main-rep-review-${width}.png`) });
      const changed = page.waitForResponse(res => new URL(res.url()).pathname === `/api/bookings/${booking.id}/${verb}`);
      await decision.click();
      assert.equal((await changed).status(), 200);
      assert.equal(sql(`SELECT status FROM facility_bookings WHERE id=${quote(booking.id)};`), verb === 'approve' ? 'APPROVED' : 'REJECTED');
    });
  }
  await check('SHELL_REFRESH_CONCURRENCY', 'Real simultaneous shell/booking expiry uses one renewal and preserves cookies', async () => {
    // A fresh browser context excludes earlier-page in-flight requests from the expiry schedule.
    const account = fixtures.actors.studentA;
    const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, timezoneId: 'Asia/Colombo' }); contexts.push(context);
    const login = await context.request.post(origin + '/api/auth/login', { data: { identifier: account.email, password: account.password } });
    assert.equal(login.status(), 200);
    const page = await context.newPage(); const actor = { context, page, actor: account };
    const before = await actor.context.cookies(); const oldRefresh = before.find(c => c.name === 'campuscore_refresh').value; privateValues.add(oldRefresh);
    let releaseRequests, requestsArrived, releaseRenewal; const requestsGate = new Promise(resolve => { releaseRequests = resolve; });
    const arrived = new Promise(resolve => { requestsArrived = resolve; });
    const renewalGate = new Promise(resolve => { releaseRenewal = resolve; });
    let gated = 0, rejected = 0, renewals = 0;
    const resource = url => url.pathname === '/api/notices/context' || url.pathname === '/api/facilities' || ['/api/bookings/context', '/api/bookings/me'].includes(url.pathname);
    const observe = response => { if (resource(new URL(response.url())) && response.status() === 401) { rejected++; if (rejected >= 4) releaseRenewal(); } };
    page.on('response', observe);
    await page.route(resource, async route => { gated++; if (gated >= 4) requestsArrived(); await requestsGate; await route.continue(); });
    await page.route('**/api/auth/refresh', async route => { renewals++; await renewalGate; await route.continue(); });
    try {
      await page.goto(origin + '/dashboard/bookings', { waitUntil: 'domcontentloaded' });
      await Promise.race([arrived, pause(10000).then(() => { throw Error('Expected four real initial requests'); })]);
      await actor.context.clearCookies({ name: 'campuscore_token' });
      const prefetch = await actor.context.request.get(origin + '/dashboard/notices', { headers: { 'next-router-prefetch': '1', RSC: '1' } });
      assert.equal(prefetch.status(), 401); assert.equal(prefetch.headers()['set-cookie'], undefined);
      // Gate only the initial requests; retries use the browser's ordinary cookie dispatch.
      await page.unroute(resource); releaseRequests();
      await Promise.race([renewalGate, pause(10000).then(() => { throw Error('Expected four real HTTP 401 responses'); })]);
      await page.waitForFunction(() => document.querySelector('section[aria-labelledby="catalogue-title"]')?.getAttribute('aria-busy') === 'false');
      await page.locator('header').getByText('Student', { exact: true }).waitFor();
      if (renewals !== 1) console.log('Refresh diagnostic', JSON.stringify({renewals, rejected, gated, runtime: await page.evaluate(() => { const s = globalThis[Symbol.for('campuscore.refresh-client.v1')]; return s ? {generation:s.generation, inFlight:!!s.inFlight} : null; })}));
      assert.equal(renewals, 1); assert.equal(rejected, 4);
      const after = await actor.context.cookies(); for (const c of after) privateValues.add(c.value);
      assert.ok(after.find(c => c.name === 'campuscore_token' && c.httpOnly && c.secure));
      assert.notEqual(after.find(c => c.name === 'campuscore_refresh').value, oldRefresh);
      assert.equal((await call(actor, '/api/bookings/context')).status, 200);
    } finally { releaseRequests(); releaseRenewal(); page.off('response', observe); await page.unrouteAll({ behavior: 'wait' }); }
    await page.goto(origin + '/dashboard/notices'); await page.getByRole('heading', { name: 'Campus Noticeboard', exact: true }).waitFor();
    assert.ok(!(await page.locator('main').innerText()).includes('Please sign in again'));
  });
  await check('LOGOUT', 'Real server logout clears the browser session and redirects', async () => {
    const actor = pages.studentB; await gotoBookings(actor); await actor.page.getByRole('button', { name: 'Sign out', exact: true }).click();
    await actor.page.waitForURL('**/auth/login'); assert.ok(!(await actor.context.cookies()).some((c) => c.name === 'campuscore_refresh'));
    await actor.page.goto(origin + '/dashboard/bookings'); await actor.page.waitForURL('**/auth/login');
  });
  await check('PERSISTENCE', 'DB contains real users, hashed credentials and terminal booking outcomes', async () => {
    assert.equal(sql("SELECT bool_and(password LIKE '$2%') FROM users;"), 't');
    assert.equal(sql("SELECT bool_and(length(token_hash)=64) FROM refresh_tokens;"), 't');
    assert.equal(sql("SELECT count(*) FROM (SELECT a.id FROM facility_bookings a JOIN facility_bookings b ON a.facility_id=b.facility_id AND a.id<b.id WHERE a.status='APPROVED' AND b.status='APPROVED' AND tstzrange(a.start_time,a.end_time,'[)') && tstzrange(b.start_time,b.end_time,'[)')) x;"), '0');
  });
} catch (error) {
  results.push({ id: 'SETUP', description: 'Full-stack setup', status: 'FAIL', detail: redact(error.stack || error) });
  console.log('FAIL SETUP: ' + redact(error.stack || error));
} finally {
  for (const context of contexts) await context.close().catch(() => {});
  await browser?.close();
  const summary = { date: new Date().toISOString(), origin, backend: api, database: state.applicationDatabase,
    mockedBackend: false, passed: results.filter((r) => r.status === 'PASS').length, failed: results.filter((r) => r.status === 'FAIL').length,
    skipped: 0, results, exchanges };
  writeFileSync(path.join(evidence, `fullstack-${runId}.json`), JSON.stringify(summary, null, 2));
  writeFileSync(path.join(runtime, 'latest-result.json'), JSON.stringify({ report: path.join(evidence, `fullstack-${runId}.json`), passed: summary.passed, failed: summary.failed, skipped: 0 }));
  console.log(`Full stack: ${summary.passed} passed, ${summary.failed} failed, 0 skipped. Evidence: ${evidence}`);
  if (summary.failed) process.exitCode = 1;
}
