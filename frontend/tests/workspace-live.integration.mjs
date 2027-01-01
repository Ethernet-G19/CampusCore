// Opt-in T8A acceptance: production Next.js -> real Spring Boot -> a NEW local test DB.
// Run from frontend. Supply T8A_PG_PORT for a dedicated cluster and installed browser paths.
import { before, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { createServer } from 'node:net';
import { randomBytes, randomUUID, createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
import { setTimeout as pause } from 'node:timers/promises';
import path from 'node:path';

assert.equal(process.env.T8A_LIVE_TESTS, 'true', 'Explicitly enable T8A_LIVE_TESTS=true');
const pgPort = process.env.T8A_PG_PORT || '5432';
assert.match(pgPort || '', /^\d+$/, 'Supply the port of a dedicated test cluster');
assert.notEqual(pgPort, '5432', 'Use a dedicated cluster');
const win = process.platform === 'win32';
const pgBin = process.env.T8A_PG_BIN || (win ? 'D:\\PostgreSQL\\17\\bin' : '/Applications/Postgres.app/Contents/Versions/latest/bin');
const dbPassword = process.env.T8A_PG_PASSWORD || process.env.NOTICEBOARD_TEST_DB_PASSWORD || '';
const pgUser = process.env.T8A_PG_USER || (win ? 'postgres' : 't8a_review');
const database = `campuscore_t8a_${randomUUID().slice(0, 8)}_test`;
const output = process.env.T8A_ARTIFACTS || path.join(process.env.TEMP || '/tmp', database);
mkdirSync(output, { recursive: true, mode: 0o700 });
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
const key = randomBytes(64).toString('base64');
const children = [], actors = new Map(), privateValues = new Set([key, ...(dbPassword ? [dbPassword] : [])]);
const roles = { SYSTEM_ADMIN: 'System Administrator', FACULTY_ADMIN: 'Faculty Administrator', MAIN_REP: 'Main Representative', SUB_REP: 'Sub Representative', STUDENT: 'Student' };
const environments = Object.fromEntries(['PATH', 'HOME', 'JAVA_HOME', 'TMPDIR', 'LANG', 'SystemRoot', 'TEMP', 'TMP', 'USERPROFILE', 'APPDATA', 'LOCALAPPDATA', 'COMSPEC'].filter(k => process.env[k]).map(k => [k, process.env[k]]));
let browser, origin, api, backendLog = '', nextLog = '', facultyA, facultyB, batchId, receiptlessEntry, entryWithReceipt;
const receiptBytes = Buffer.from('%PDF-1.7\nTest receipt\n');
const redact = value => {
  let result = String(value);
  for (const secret of privateValues) result = result.replaceAll(secret, '[REDACTED]');
  return result.replace(/eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g, '[REDACTED JWT]');
};
const quote = value => `'${String(value).replaceAll("'", "''")}'`;
function sql(statement, db = database) {
  const r = spawnSync(path.join(pgBin, 'psql' + (win ? '.exe' : '')), ['-X', '-w', '-h', '127.0.0.1', '-p', pgPort, '-U', pgUser, '-d', db, '-At', '-v', 'ON_ERROR_STOP=1'], {
    env: { ...environments, PGPASSWORD: dbPassword, PGCONNECT_TIMEOUT: '3' }, input: statement, encoding: 'utf8', timeout: 15000,
  });
  assert.equal(r.status, 0, redact(r.stderr)); return r.stdout.trim();
}
async function port() {
  const server = createServer();
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  const result = server.address().port; await new Promise(resolve => server.close(resolve)); return result;
}
function start(command, args, cwd, env, onLog) {
  const child = spawn(command, args, { cwd, env: { ...environments, ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
  child.stdout.on('data', data => onLog(data.toString())); child.stderr.on('data', data => onLog(data.toString()));
  children.push(child); return child;
}
async function ready(url, child, status) {
  for (let i = 0; i < 200; i++) {
    assert.equal(child.exitCode, null, 'Service exited during startup');
    try { if ((await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(1000) })).status === status) return; } catch { /* starting */ }
    await pause(150);
  }
  throw Error('Service startup timed out; inspect redacted logs');
}
async function spring(route, body, actor, status = 200) {
  const response = await fetch(api + route, { method: body ? 'POST' : 'GET', headers: { 'Content-Type': 'application/json', ...(actor ? { Authorization: `Bearer ${actor.token}` } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
  assert.equal(response.status, status, `Spring ${route}`); return response.json();
}
async function account(role, facultyId) {
  const token = randomUUID(), password = randomBytes(24).toString('base64url');
  privateValues.add(token); privateValues.add(password);
  const actor = { role, email: `${role.toLowerCase()}-${randomUUID().slice(0, 8)}@t8a.test`, password, displayName: `Shell ${roles[role]}` };
  sql(`INSERT INTO magic_link_tokens(token_hash,email,assigned_role,faculty_id,expires_at) VALUES (${quote(createHash('sha256').update(token).digest('hex'))},${quote(actor.email)},${quote(role)},${facultyId ? quote(facultyId) + '::uuid' : 'NULL'},now()+interval '1 hour');`);
  await spring('/api/v1/auth/magic-link/redeem', { token, firstName: 'Shell', lastName: roles[role], password });
  const login = await spring('/api/v1/auth/login', { email: actor.email, password });
  actor.token = login.accessToken; privateValues.add(login.accessToken); privateValues.add(login.refreshToken);
  actors.set(role, actor); return actor;
}
async function open(t, role = 'STUDENT', viewport = { width: 1920, height: 1080 }, route = '/dashboard') {
  const actor = actors.get(role), context = await browser.newContext({ viewport });
  const errors = []; const page = await context.newPage(); page.on('pageerror', error => errors.push(redact(error.message)));
  t.after(async () => { await context.close(); assert.deepEqual(errors, [], 'No uncaught browser errors'); });
  const response = await context.request.post(origin + '/api/auth/login', { data: { identifier: actor.email, password: actor.password } });
  assert.equal(response.status(), 200, 'Real Next login');
  for (const cookie of await context.cookies()) privateValues.add(cookie.value);
  if (route) await page.goto(origin + route);
  return { actor, context, page };
}
async function settled(page) {
  await page.locator('header').getByText('Loading profile…').waitFor({ state: 'hidden' });
  await page.locator('section[aria-busy=true]').waitFor({ state: 'hidden' });
}
async function fits(page) {
  const bounds = await page.evaluate(() => ({ viewport: innerWidth, width: document.documentElement.scrollWidth }));
  assert.ok(bounds.width <= bounds.viewport, `Horizontal overflow: ${JSON.stringify(bounds)}`);
}
async function campusLife(page) {
  await page.getByRole('button', { name: 'Campus Life', exact: true }).click();
  await page.locator('main article').first().waitFor(); await settled(page);
}
async function menu(page) { await page.getByRole('button', { name: 'Open navigation menu', exact: true }).click(); }
const visible = locator => locator.waitFor({ state: 'visible' });

before(async () => {
  assert.equal(sql(`SELECT count(*) FROM pg_database WHERE datname=${quote(database)}`, 'postgres'), '0');
  sql(`CREATE DATABASE ${database} TEMPLATE template0`, 'postgres');
  const backendPort = await port(), nextPort = await port();
  api = `http://127.0.0.1:${backendPort}`; origin = `http://localhost:${nextPort}`;
  const backend = start('java', ['-jar', path.resolve('../backend/target/backend-0.0.1-SNAPSHOT.jar'), '--server.address=127.0.0.1', `--server.port=${backendPort}`, '--spring.flyway.clean-disabled=true', '--spring.flyway.baseline-on-migrate=false'], path.resolve('../backend'), {
    DB_URL: `jdbc:postgresql://127.0.0.1:${pgPort}/${database}`, DB_USERNAME: pgUser, DB_PASSWORD: dbPassword, JWT_SECRET_KEY: key, JWT_EXPIRATION: '900000', MAIL_HOST: '127.0.0.1', MAIL_PORT: '1', STORAGE_DIRECTORY: path.join(output, 'receipts'),
  }, value => { backendLog += value; });
  await ready(api + '/api/v1/session', backend, 401);
  const next = start(process.execPath, ['node_modules/next/dist/bin/next', 'start', '-H', '127.0.0.1', '-p', String(nextPort)], process.cwd(), { JWT_SECRET: key, BACKEND_URL: api, BACKEND_API_URL: api, NEXT_TELEMETRY_DISABLED: '1' }, value => { nextLog += value; });
  await ready(origin + '/dashboard', next, 307);
  const versions = sql("SELECT CASE WHEN success THEN version ELSE 'FAILED' END FROM flyway_schema_history WHERE version IS NOT NULL OR NOT success ORDER BY installed_rank").split(/\r?\n/);
  assert.deepEqual(versions, ['1', '2', '3', '4', '5', '6', '6.5', '7', '8', '9', '10', '11']);
  const admin = await account('SYSTEM_ADMIN');
  facultyA = await spring('/api/v1/faculties', { name: `T8A Faculty A ${randomUUID().slice(0, 8)}` }, admin, 201);
  facultyB = await spring('/api/v1/faculties', { name: `T8A Faculty B ${randomUUID().slice(0, 8)}` }, admin, 201);
  const degree = await spring('/api/v1/degrees', { name: 'Ledger test degree', facultyId: facultyA.id }, admin, 201);
  batchId = randomUUID();
  sql(`INSERT INTO batches (id, name, year, degree_id) VALUES ('${batchId}', 'Ledger test batch', '2026', '${degree.id}')`);
  for (const role of Object.keys(roles).slice(1)) {
    const actor = await account(role, facultyA.id);
    if (role !== 'FACULTY_ADMIN') sql(`UPDATE users SET batch_id='${batchId}' WHERE email=${quote(actor.email)}`);
  }
  const entry = {
    scope: 'BATCH', facultyId: facultyA.id, batchId, type: 'INCOME', amount: '25.00',
    category: 'Fees', description: 'Workspace Ledger fixture', transactionDate: '2026-01-01',
  };
  const facultyAdmin = actors.get('FACULTY_ADMIN');
  receiptlessEntry = await spring('/api/v1/ledger', entry, facultyAdmin, 201);
  const form = new FormData();
  form.append('entry', new Blob([JSON.stringify({ ...entry, description: 'Receipt fixture' })],
    { type: 'application/json' }), 'entry.json');
  form.append('receipt', new Blob([receiptBytes], { type: 'application/pdf' }), 'private.pdf');
  const upload = await fetch(api + '/api/v1/ledger', {
    method: 'POST', headers: { Authorization: `Bearer ${facultyAdmin.token}` }, body: form,
  });
  assert.equal(upload.status, 201);
  entryWithReceipt = await upload.json();
  for (let i = 0; i < 6; i++) await spring('/api/v1/notices', { title: `T8A Academic ${i}`, content: `Persisted notice ${i}. ` + (i === 2 ? 'LongContent'.repeat(40) : 'Campus update.'), category: 'ACADEMIC', audience: 'GENERAL', facultyId: null }, admin, 201);
  await spring('/api/v1/notices', {
    title: 'Library hours during assessment week',
    content: 'The library will stay open until 9 p.m. on weekdays during assessment week. Group study rooms are available by reservation.',
    category: 'ACADEMIC', audience: 'GENERAL', facultyId: null,
  }, admin, 201);
  await spring('/api/v1/notices', { title: 'Other faculty only', content: 'Must be scoped by Spring.', category: 'ACADEMIC', audience: 'FACULTY', facultyId: facultyB.id }, admin, 201);
  browser = await chromium.launch({ headless: true, executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH });
  writeFileSync(path.join(output, 'environment.json'), JSON.stringify({ database, pgPort, origin, api }, null, 2));
  console.log(`T8A isolated services: PostgreSQL ${pgPort}/${database}; Spring ${backendPort}; Next ${nextPort}`);
}, { timeout: 90000 });

after(async () => {
  await browser?.close();
  for (const child of children.reverse()) if (child.exitCode === null && child.signalCode === null) await new Promise(resolve => { child.once('exit', resolve); child.kill('SIGTERM'); });
  writeFileSync(path.join(output, 'spring.log'), redact(backendLog), { mode: 0o600 });
  writeFileSync(path.join(output, 'next.log'), redact(nextLog), { mode: 0o600 });
});

test('Ledger navigation and populated Student controls use authenticated sessions', async t => {
  for (const role of Object.keys(roles)) {
    const { page } = await open(t, role);
    await visible(page.locator('header').getByText(actors.get(role).displayName, { exact: true }));
    const link = page.getByRole('link', { name: 'Financial Ledger', exact: true });
    if (role === 'SYSTEM_ADMIN') {
      assert.equal(await link.count(), 0);
      await page.goto(origin + '/dashboard/ledger');
      assert.equal(new URL(page.url()).pathname, '/dashboard');
      continue;
    }
    await link.click();
    await page.waitForURL('**/dashboard/ledger');
    assert.equal(await link.getAttribute('aria-current'), 'page');
    assert.equal(await page.getByRole('main').count(), 1);
    assert.equal(await page.locator('header').count(), 1);
    if (role === 'FACULTY_ADMIN') {
      await page.getByRole('combobox', { name: 'Select authorized ledger' }).selectOption(batchId);
    }
    if (role === 'STUDENT') {
      await visible(page.getByText('View financial records for your assigned batch. Receipt viewing is unavailable.', { exact: true }));
      const redactedRows = page.getByRole('cell', { name: 'Batch transaction', exact: true });
      await visible(redactedRows.first());
      assert.equal(await redactedRows.count(), 2);
      assert.equal(await page.getByRole('button', { name: /^Reverse\b/ }).count(), 0);
      assert.equal(await page.getByRole('button', { name: 'Add entry', exact: true }).count(), 0);
      assert.equal(await page.getByRole('button', { name: /^Preview receipt/ }).count(), 0);
    } else {
      await visible(page.getByRole('button', { name: 'Add entry', exact: true }));
      await visible(page.getByRole('button', { name: 'Reverse Receipt fixture', exact: true }));
      await visible(page.getByRole('button', { name: 'Preview receipt for Receipt fixture', exact: true }));
    }
  }
});

test('Ledger receipt proxy returns sanitized 404, refuses unauthorized access and streams valid binary', async t => {
  const receiptUrl = id => `${origin}/api/ledger/${id}/receipt?scope=BATCH&facultyId=${facultyA.id}&batchId=${batchId}`;
  const admin = await open(t, 'FACULTY_ADMIN', undefined, null);
  const student = await open(t, 'STUDENT', undefined, null);

  const missing = await admin.context.request.get(receiptUrl(receiptlessEntry.id));
  assert.equal(missing.status(), 404);
  assert.equal((await missing.json()).message, 'Ledger resource not found');

  const denied = await student.context.request.get(receiptUrl(entryWithReceipt.id));
  assert.equal(denied.status(), 403);

  for (const role of ['FACULTY_ADMIN', 'MAIN_REP', 'SUB_REP']) {
    const { context } = role === 'FACULTY_ADMIN' ? admin : await open(t, role, undefined, null);
    const receipt = await context.request.get(receiptUrl(entryWithReceipt.id));
    assert.equal(receipt.status(), 200, role);
    assert.equal(receipt.headers()['content-type'], 'application/octet-stream');
    assert.equal(receipt.headers()['content-disposition'], 'attachment; filename="receipt"');
    assert.deepEqual(await receipt.body(), receiptBytes);
  }
});

for (const role of Object.keys(roles)) for (const width of [1920, 768, 320, 375]) test(`${role} ${width}px: identity, Home/feed, navigation, active state and Noticeboard`, async t => {
  const { page } = await open(t, role, { width, height: width === 1920 ? 1080 : 900 });
  await settled(page); await visible(page.locator('header').getByText(roles[role], { exact: true }));
  await visible(page.locator('header').getByText(actors.get(role).displayName, { exact: true }));
  await campusLife(page);
  assert.equal(await page.locator('main article').count(), 5, 'Home shows five newest persisted notices');
  if (role !== 'SYSTEM_ADMIN') assert.ok(!(await page.locator('main').textContent()).includes('Other faculty only'));
  await fits(page);
  const main = await page.locator('main').boundingBox();
  if (width === 1920) {
    assert.equal((await page.locator('#workspace-sidebar').boundingBox()).width, 280);
    assert.equal((await page.locator('header').boundingBox()).height, 92);
    const feed = await page.getByRole('group', { name: 'Home notice category' }).boundingBox();
    const glance = await page.getByRole('complementary', { name: 'At a glance' }).boundingBox();
    assert.ok(Math.abs(feed.width / (feed.width + glance.width) - 0.65) < 0.02);
    assert.ok(main.x >= 280);
  } else { assert.ok(main.x < 40); await menu(page); }
  await visible(page.locator('#workspace-sidebar a[aria-current=page]').filter({ hasText: 'Home' }));
  assert.equal(await page.locator('#workspace-sidebar').getByRole('link', { name: 'Academic administration', exact: true }).count(), role === 'SYSTEM_ADMIN' ? 1 : 0);
  assert.equal(await page.locator('#workspace-sidebar').getByRole('link', { name: 'Calendar', exact: true }).count(), 1);
  assert.equal(await page.locator('#workspace-sidebar').getByRole('link', { name: 'Free Slot Matcher', exact: true }).count(), 1);
  assert.equal(await page.locator('#workspace-sidebar [aria-disabled=true]').count(), 3);
  await visible(page.locator('#workspace-sidebar [aria-disabled=true]').filter({ hasText: 'Study Resources' }));
  await visible(page.locator('#workspace-sidebar [aria-disabled=true]').filter({ hasText: 'Lost & Found' }));
  await visible(page.locator('#workspace-sidebar [aria-disabled=true]').filter({ hasText: 'Settings' }));
  assert.equal(await page.locator('#workspace-sidebar [aria-disabled=true] a, #workspace-sidebar [aria-disabled=true] button').count(), 0);
  await page.locator('#workspace-sidebar').getByRole('link', { name: 'Noticeboard', exact: true }).click();
  await page.waitForURL('**/dashboard/notices'); await settled(page); await visible(page.getByRole('heading', { name: 'Campus Noticeboard', exact: true }));
  await fits(page);
  assert.equal(await page.getByRole('complementary', { name: 'At a glance' }).count(), 0, 'Home composition does not wrap module pages');
  assert.equal(await page.getByRole('button', { name: '+ Create notice', exact: true }).count(), ['SYSTEM_ADMIN', 'FACULTY_ADMIN', 'MAIN_REP', 'SUB_REP'].includes(role) ? 1 : 0);
  if (width < 1024) { await menu(page); }
  await visible(page.locator('#workspace-sidebar a[aria-current=page]').filter({ hasText: 'Noticeboard' }));
  await page.locator('#workspace-sidebar').getByRole('link', { name: 'Home', exact: true }).click();
  await page.waitForURL('**/dashboard'); await settled(page);
  const header = await page.locator('header').boundingBox();
  const heading = await page.getByRole('heading', { name: 'Welcome back, Shell.', exact: true }).boundingBox();
  assert.ok(heading.y >= header.y + header.height, 'Navigation focus must keep the destination heading below the sticky header');
  if (role === 'STUDENT') await page.screenshot({ path: path.join(output, `home-${width}.png`), fullPage: true });
});

test('Home shows an empty Academics tab and a populated newest-first Campus Life tab', async t => {
  const { page } = await open(t); await settled(page);
  await visible(page.getByRole('status').getByText('No notices yet', { exact: true }));
  assert.equal(await page.getByRole('button', { name: 'Academics', exact: true }).getAttribute('aria-pressed'), 'true');
  await campusLife(page);
  assert.equal(await page.getByRole('button', { name: 'Campus Life', exact: true }).getAttribute('aria-pressed'), 'true');
  const data = (await (await page.request.get(origin + '/api/notices')).json())
    .filter(n => ['GENERAL', 'FACULTY'].includes(n.audience)).sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  assert.deepEqual(await page.locator('main article h3').allTextContents(), data.slice(0, 5).map(n => n.title));
});

const auditViewports = [[1920, 1080], [1440, 900], [1024, 768], [768, 1024], [390, 844], [375, 820], [320, 640]];
for (const [width, height] of auditViewports) test(`Phase 1 Home feed at ${width}×${height}`, async t => {
  const { page } = await open(t, 'STUDENT', { width, height });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await settled(page);
  const academics = page.getByRole('button', { name: 'Academics', exact: true });
  const campusLifeButton = page.getByRole('button', { name: 'Campus Life', exact: true });
  const noticeboard = page.getByRole('link', { name: 'Open full Noticeboard', exact: true });
  const heading = page.getByRole('heading', { level: 1, name: 'Welcome back, Shell.', exact: true });

  const typography = await heading.evaluate(async element => {
    await document.fonts.ready;
    const styles = getComputedStyle(element);
    return [styles.fontFamily, styles.fontSize];
  });
  assert.match(typography[0], /inter/i);
  assert.equal(typography[1], width >= 640 ? '31px' : '25px');

  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Tab');
  assert.equal(await academics.evaluate(element => element === document.activeElement), true);
  await page.keyboard.press('Tab');
  assert.equal(await campusLifeButton.evaluate(element => element === document.activeElement), true);
  const target = await campusLifeButton.boundingBox();
  assert.ok(target.width >= 44 && target.height >= 44, 'Notice category has a 44px target');
  assert.deepEqual(await campusLifeButton.evaluate(element => {
    const style = getComputedStyle(element);
    return [element.matches(':focus-visible'), style.outlineStyle, style.outlineWidth, style.outlineOffset, style.outlineColor];
  }), [true, 'solid', '2px', '2px', 'rgb(0, 111, 139)']);
  await page.keyboard.press('Space');
  await page.getByRole('heading', { name: 'Library hours during assessment week', exact: true }).waitFor();
  assert.equal(await campusLifeButton.getAttribute('aria-pressed'), 'true');
  assert.equal(await academics.getAttribute('aria-pressed'), 'false');
  assert.equal(await page.getByRole('region', { name: 'Campus life updates' }).getAttribute('aria-busy'), 'false');
  await fits(page);

  if (width === 375) {
    await page.evaluate(() => scrollTo(0, 0));
    await page.screenshot({ path: path.join(output, 'phase1-home-keyboard-focus.png') });
  }
  await page.keyboard.press('Tab');
  assert.equal(await noticeboard.evaluate(element => element === document.activeElement), true);
  assert.equal(await noticeboard.evaluate(element => getComputedStyle(element).outlineWidth), '2px');
  await noticeboard.blur();
  await page.evaluate(() => scrollTo(0, 0));
  await page.screenshot({ path: path.join(output, `phase1-home-${width}x${height}.png`) });
  if (width === 375) {
    await page.emulateMedia({ forcedColors: 'active' });
    const selectedBorder = await campusLifeButton.evaluate(element => getComputedStyle(element).borderColor);
    const inactiveBorder = await academics.evaluate(element => getComputedStyle(element).borderColor);
    assert.notEqual(selectedBorder, inactiveBorder, 'Pressed state stays distinguishable in forced colours');
  }
});

test('Home loading states, feed failure/retry and profile failure/retry recover against real services', async t => {
  const { page } = await open(t, 'STUDENT', { width: 375, height: 900 }, null);
  let release; const gate = new Promise(resolve => { release = resolve; });
  t.after(() => release());
  await page.route('**/api/notices**', async route => { await gate; await route.continue(); });
  await page.goto(origin + '/dashboard');
  await visible(page.getByRole('status').getByText(/Loading campus notices/)); await visible(page.getByText(/Loading profile/));
  await page.screenshot({ path: path.join(output, 'home-loading.png'), fullPage: true });
  release(); await settled(page); await page.unrouteAll({ behavior: 'wait' });
  await page.route(/\/api\/notices$/, route => route.fulfill({ status: 503, json: { error: 'Test outage' } }));
  await page.route('**/api/notices/context', route => route.fulfill({ status: 503, json: { error: 'Test outage' } }));
  await page.reload(); await visible(page.getByRole('alert').getByText('Campus updates could not be loaded.', { exact: true }));
  await visible(page.getByRole('button', { name: 'Retry profile', exact: true })); await fits(page);
  await page.screenshot({ path: path.join(output, 'home-error.png'), fullPage: true });
  await page.unrouteAll({ behavior: 'wait' });
  await page.getByRole('button', { name: 'Retry', exact: true }).focus();
  await page.keyboard.press('Enter');
  assert.equal(await page.getByRole('button', { name: 'Academics', exact: true }).evaluate(element => element === document.activeElement), true);
  await page.getByRole('button', { name: 'Retry profile', exact: true }).click();
  await visible(page.locator('header').getByText('Student', { exact: true })); await settled(page);
  await campusLife(page); assert.equal(await page.locator('main article').count(), 5);
});

test('late Home response cannot overwrite the newly selected tab', async t => {
  const { page } = await open(t, 'STUDENT', { width: 375, height: 900 }, null);
  let release; const gate = new Promise(resolve => { release = resolve; });
  t.after(() => release());
  let held = false;
  await page.route(/\/api\/notices$/, async route => { if (!held) { held = true; await gate; } await route.continue(); });
  await page.goto(origin + '/dashboard'); await visible(page.getByText(/Loading campus notices/));
  await page.getByRole('button', { name: 'Campus Life', exact: true }).click();
  await page.locator('main article').first().waitFor();
  release(); await page.unrouteAll({ behavior: 'wait' }); await pause(800);
  assert.equal(await page.locator('main article').count(), 5, 'A stale Academics response must not replace Campus Life');
});
test('mobile keyboard: focus trap, Escape, close button, backdrop and navigation focus', async t => {
  const { page } = await open(t, 'STUDENT', { width: 375, height: 900 }); await settled(page);
  const toggle = page.getByRole('button', { name: 'Open navigation menu', exact: true });
  const close = page.getByRole('button', { name: 'Close menu', exact: true });
  await toggle.focus(); await page.keyboard.press('Enter'); await visible(page.getByRole('dialog', { name: 'CampusCore navigation' }));
  assert.equal(await close.evaluate(e => e === document.activeElement), true);
  await page.locator('#workspace-sidebar').getByRole('link', { name: 'CampusCore', exact: true }).focus();
  await page.keyboard.press('Shift+Tab'); assert.equal(await page.getByRole('button', { name: 'Sign out', exact: true }).evaluate(e => e === document.activeElement), true);
  await page.keyboard.press('Tab'); assert.equal(await page.locator('#workspace-sidebar').getByRole('link', { name: 'CampusCore', exact: true }).evaluate(e => e === document.activeElement), true);
  await page.keyboard.press('Escape'); assert.equal(await toggle.evaluate(e => e === document.activeElement), true);
  await menu(page); await close.click(); assert.equal(await toggle.evaluate(e => e === document.activeElement), true);
  await menu(page); await page.getByRole('button', { name: 'Close navigation menu', exact: true }).click({ position: { x: 370, y: 300 } }); assert.equal(await toggle.evaluate(e => e === document.activeElement), true);
  await menu(page); await page.locator('#workspace-sidebar').getByRole('link', { name: 'Noticeboard', exact: true }).focus(); await page.keyboard.press('Enter');
  await page.waitForURL('**/dashboard/notices');
  await page.waitForFunction(() => document.activeElement?.id === 'workspace-main', null, { timeout: 3000 });
  assert.equal(await page.locator('#workspace-main').evaluate(e => e === document.activeElement), true, 'Focus moves into destination content after drawer navigation');
  await menu(page); await page.locator('#workspace-sidebar').getByRole('link', { name: 'Noticeboard', exact: true }).click();
  assert.equal(await toggle.evaluate(e => e === document.activeElement), true, 'Selecting the current route restores the menu toggle');
});

test('open mobile drawer resets when resized to desktop', async t => {
  const { page } = await open(t, 'STUDENT', { width: 375, height: 900 }); await settled(page); await menu(page);
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.getByRole('dialog').waitFor({ state: 'hidden', timeout: 3000 });
  await page.setViewportSize({ width: 375, height: 900 });
  assert.equal(await page.getByRole('button', { name: 'Open navigation menu', exact: true }).getAttribute('aria-expanded'), 'false');
});

test('skip link reaches main; desktop sidebar/header stay fixed while scrolling', async t => {
  const { page } = await open(t); await settled(page);
  await page.keyboard.press('Tab'); assert.equal(await page.getByRole('link', { name: 'Skip to main content', exact: true }).evaluate(e => e === document.activeElement), true);
  await page.keyboard.press('Enter'); assert.equal(await page.locator('main').evaluate(e => e === document.activeElement), true);
  await page.evaluate(() => window.scrollTo(0, 600));
  assert.equal((await page.locator('header').boundingBox()).y, 0); assert.equal((await page.locator('#workspace-sidebar').boundingBox()).y, 0);
});

test('all five real sessions enforce admin routing, protect cookies and sign out', async t => {
  for (const role of Object.keys(roles)) {
    const { page, context } = await open(t, role); await settled(page);
    const cookies = await context.cookies();
    for (const name of ['campuscore_token', 'campuscore_refresh']) { const cookie = cookies.find(c => c.name === name); assert.ok(cookie?.httpOnly && cookie.secure && cookie.sameSite === 'Lax'); }
    const session = await (await page.request.get(origin + '/api/notices/context')).json(); assert.equal(session.role, role); assert.equal(session.displayName, actors.get(role).displayName);
    assert.equal(await page.evaluate(() => document.cookie.includes('campuscore_')), false);
    assert.equal(await page.evaluate(() => localStorage.length + sessionStorage.length), 0);
    await page.goto(origin + '/admin/academic'); await page.waitForURL(role === 'SYSTEM_ADMIN' ? '**/admin/academic' : '**/dashboard');
    if (role === 'SYSTEM_ADMIN') await page.goto(origin + '/dashboard');
    await page.getByRole('button', { name: 'Sign out', exact: true }).click(); await page.waitForURL('**/auth/login');
    assert.equal((await context.cookies()).filter(c => ['campuscore_token', 'campuscore_refresh'].includes(c.name)).length, 0);
    await page.goto(origin + '/dashboard'); await page.waitForURL('**/auth/login');
  }
});

for (const width of [1024, 1280, 1440]) test(`${width}px desktop breakpoint keeps module width and keyboard navigation usable`, async t => {
  const { page } = await open(t, 'STUDENT', { width, height: 900 }); await settled(page); await fits(page);
  assert.equal(await page.getByRole('button', { name: 'Open navigation menu', exact: true }).isVisible(), false);
  const shield = await page.locator('#workspace-sidebar img[src="/shell-icons/shield.svg"]').boundingBox();
  assert.equal(shield.width, 20); assert.equal(shield.height, 20);
  await page.locator('#workspace-sidebar').getByRole('link', { name: 'Noticeboard', exact: true }).focus();
  await page.keyboard.press('Enter'); await page.waitForURL('**/dashboard/notices'); await settled(page); await fits(page);
});

test('Academic UI and proxy preserve cohort numbers across create, reads, update, omit and clear', async t => {
  const { page, context } = await open(t, 'SYSTEM_ADMIN', undefined, '/admin/academic');
  const name = `Cohort ${randomUUID().slice(0, 8)}`;
  await page.getByRole('button', { name: 'Faculty Management' }).click();
  await visible(page.getByRole('button', { name: /^Student Batches \(/ }));
  await page.getByRole('button', { name: /^Student Batches \(/ }).click();
  await page.getByRole('button', { name: '+ Add Batch' }).click();
  const modal = page.getByRole('heading', { name: 'Add New Student Batch' }).locator('xpath=../../..');
  await modal.locator('select').selectOption(sql(`SELECT id FROM degrees WHERE name='Ledger test degree' AND faculty_id='${facultyA.id}'`));
  await modal.getByPlaceholder('e.g. SE 2024 Intake - Fall').fill(name);
  await modal.getByPlaceholder('2024', { exact: true }).fill('2026');
  await modal.locator('#batch-number').fill('B26');
  await modal.getByRole('button', { name: 'Create Batch' }).click();
  const row = page.getByRole('row').filter({ hasText: name });
  await row.getByText('B26', { exact: true }).waitFor();
  const id = sql(`SELECT id FROM batches WHERE name=${quote(name)}`);
  assert.match(id, /^[0-9a-f-]{36}$/);
  assert.equal(sql(`SELECT batch_number FROM batches WHERE id='${id}'`), 'B26');
  const read = async route => {
    const response = await context.request.get(origin + '/api/academic/' + route);
    assert.equal(response.status(), 200, route);
    return response.json();
  };
  for (const route of ['batches', `batches/${id}`, `batches?degreeId=${sql(`SELECT degree_id FROM batches WHERE id='${id}'`)}`,
    `degrees/${sql(`SELECT degree_id FROM batches WHERE id='${id}'`)}/batches`]) {
    const result = await read(route);
    assert.equal((Array.isArray(result) ? result.find(item => item.id === id) : result).batchNumber, 'B26');
  }
  sql(`UPDATE users SET batch_id='${id}' WHERE email=${quote(actors.get('MAIN_REP').email)}`);
  const notice = await spring('/api/v1/notices', { title: `Cohort ${name}`, content: 'Cohort routing check',
    category: 'ACADEMIC', audience: 'BATCH' }, actors.get('MAIN_REP'), 201);
  assert.equal(notice.batchNumber, 'B26');
  await page.reload();
  await page.getByRole('button', { name: 'Faculty Management' }).click();
  await page.getByRole('button', { name: /^Student Batches \(/ }).click();
  await page.getByRole('row').filter({ hasText: name }).getByText('B26', { exact: true }).waitFor();
  await page.getByRole('row').filter({ hasText: name }).getByRole('button', { name: 'Edit' }).click();
  const edit = page.getByRole('heading', { name: 'Edit Student Batch' }).locator('xpath=../../..');
  await edit.locator('#batch-number').fill('B27');
  await edit.getByRole('button', { name: 'Save Changes' }).click();
  await page.getByRole('row').filter({ hasText: name }).getByText('B27', { exact: true }).waitFor();
  assert.equal(sql(`SELECT batch_number FROM batches WHERE id='${id}'`), 'B27');
  await page.reload();
  await page.getByRole('button', { name: 'Faculty Management' }).click();
  await page.getByRole('button', { name: /^Student Batches \(/ }).click();
  await page.getByRole('row').filter({ hasText: name }).getByText('B27', { exact: true }).waitFor();
  const payload = { name, year: '2026', degreeId: sql(`SELECT degree_id FROM batches WHERE id='${id}'`) };
  const put = async (data, headers = { Origin: origin }) => context.request.put(origin + `/api/academic/batches/${id}`, { data, headers });
  assert.equal((await (await put(payload)).json()).batchNumber, 'B27', 'omission preserves stored number');
  assert.equal((await (await put({ ...payload, batchNumber: null })).json()).batchNumber, null);
  assert.equal(sql(`SELECT coalesce(batch_number,'<null>') FROM batches WHERE id='${id}'`), '<null>');
  await page.reload();
  await page.getByRole('button', { name: 'Faculty Management' }).click();
  await page.getByRole('button', { name: /^Student Batches \(/ }).click();
  await page.getByRole('row').filter({ hasText: name }).getByText('Not set', { exact: true }).waitFor();
  const post = async data => context.request.post(origin + '/api/academic/batches', { data, headers: { Origin: origin } });
  const stored = batchId => sql(`SELECT coalesce(batch_number,'<null>') FROM batches WHERE id='${batchId}'`);
  for (const [sent, expected] of [['\u001cb26\u001f', 'B26'], ['\u001c', null]]) {
    const created = await post({ ...payload, name: `Cohort ${randomUUID().slice(0, 8)}`, batchNumber: sent });
    assert.equal(created.status(), 201);
    const body = await created.json();
    assert.equal(body.batchNumber, expected);
    assert.equal(stored(body.id), expected ?? '<null>');
    const updated = await put({ ...payload, batchNumber: sent });
    assert.equal(updated.status(), 200);
    assert.equal((await updated.json()).batchNumber, expected);
    assert.equal(stored(id), expected ?? '<null>');
  }
  for (const bad of ['C27', 'B1234567', 27]) assert.equal((await put({ ...payload, batchNumber: bad })).status(), 400);
  assert.equal((await put({ ...payload, unknown: true })).status(), 400);
  assert.equal((await put({ ...payload, batchNumber: 'B28' }, { Origin: 'https://other.test' })).status(), 403);
  const student = await open(t, 'STUDENT', undefined, null);
  assert.equal((await student.context.request.put(origin + `/api/academic/batches/${id}`, { data: { ...payload, batchNumber: 'B28' }, headers: { Origin: origin } })).status(), 403);
  assert.equal(sql(`SELECT coalesce(batch_number,'<null>') FROM batches WHERE id='${id}'`), '<null>');
});
