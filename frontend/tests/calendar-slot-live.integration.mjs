// Opt-in: production Next -> real Spring -> a fresh disposable PostgreSQL container.
// Build frontend and backend first. No HTTP interception, mocked services or signed fixture sessions.
// CAL62_BASELINE=true records the audited defects instead of claiming acceptance.
import { before, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { createServer } from 'node:net';
import { randomBytes, randomUUID, createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { setTimeout as pause } from 'node:timers/promises';
import path from 'node:path';
import { chromium } from 'playwright';

assert.equal(process.env.CAL62_LIVE_TESTS, 'true', 'Enable CAL62_LIVE_TESTS=true explicitly');
const baseline = process.env.CAL62_BASELINE === 'true';
const output = path.resolve(process.env.CAL62_ARTIFACTS || '../evidence/calendar-slot');
mkdirSync(output, { recursive: true });
const pgName = `campuscore-cal62-${randomUUID().slice(0, 8)}`;
const database = 'campuscore_cal62_test';
const key = randomBytes(64).toString('base64');
const secrets = new Set([key]);
const actors = new Map(), children = [], observations = [];
const roles = ['SYSTEM_ADMIN', 'FACULTY_ADMIN', 'MAIN_REP', 'SUB_REP', 'STUDENT'];
const sizes = [[1920, 1080], [1440, 900], [1024, 768], [768, 1024], [390, 844], [375, 820], [320, 640]];
const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Colombo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
const instant = (day, time) => new Date(`${day}T${time}:00+05:30`).toISOString();
let browser, origin, api, faculty, degree, batch, pgStarted = false;
let springLog = '', nextLog = '';
const redact = value => {
  let text = String(value);
  for (const secret of secrets) text = text.replaceAll(secret, '[REDACTED]');
  return text.replace(/eyJ[\w-]+\.[\w-]+\.[\w-]+/g, '[REDACTED JWT]');
};
const quote = value => `'${String(value).replaceAll("'", "''")}'`;
function docker(args, input) {
  const result = spawnSync('docker', args, { input, encoding: 'utf8', timeout: 30000 });
  assert.equal(result.status, 0, redact(result.stderr));
  return result.stdout.trim();
}
function sql(statement) {
  return docker(['exec', '-i', pgName, 'psql', '-X', '-U', 'cal62', '-d', database, '-At', '-v', 'ON_ERROR_STOP=1'], statement);
}
async function port() {
  const server = createServer();
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const result = server.address().port;
  await new Promise(resolve => server.close(resolve));
  return result;
}
function start(command, args, cwd, env, log) {
  const child = spawn(command, args, { cwd, env: { ...process.env, ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
  children.push(child);
  child.stdout.on('data', data => log(data.toString()));
  child.stderr.on('data', data => log(data.toString()));
  return child;
}
async function ready(url, child, status) {
  for (let i = 0; i < 300; i++) {
    assert.equal(child.exitCode, null, 'Service exited; inspect redacted service logs');
    try { if ((await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(1000) })).status === status) return; } catch { /* startup */ }
    await pause(200);
  }
  throw Error('Service startup timeout');
}
async function spring(route, actor, body, method = body ? 'POST' : 'GET', status = 200) {
  const response = await fetch(api + '/api/v1' + route, {
    method, headers: { 'Content-Type': 'application/json', ...(actor ? { Authorization: `Bearer ${actor.token}` } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  assert.equal(response.status, status, `Spring ${method} ${route}: ${redact(await response.clone().text())}`);
  return status === 204 ? null : response.json();
}
async function account(role, facultyId) {
  const token = randomUUID(), password = randomBytes(24).toString('base64url');
  secrets.add(token); secrets.add(password);
  const actor = { role, email: `${role.toLowerCase()}-${randomUUID().slice(0, 8)}@cal62.test`, password };
  sql(`INSERT INTO magic_link_tokens(token_hash,email,assigned_role,faculty_id,expires_at) VALUES (${quote(createHash('sha256').update(token).digest('hex'))},${quote(actor.email)},${quote(role)},${facultyId ? quote(facultyId) + '::uuid' : 'NULL'},now()+interval '1 hour')`);
  await spring('/auth/magic-link/redeem', null, { token, firstName: 'Calendar', lastName: role, password });
  const login = await spring('/auth/login', null, { email: actor.email, password });
  actor.token = login.accessToken;
  secrets.add(login.accessToken); secrets.add(login.refreshToken);
  actors.set(role, actor);
  return actor;
}
async function open(role, viewport = { width: 390, height: 844 }) {
  const context = await browser.newContext({ viewport, hasTouch: viewport.width < 640 });
  const actor = actors.get(role);
  const response = await context.request.post(origin + '/api/auth/login', { data: { identifier: actor.email, password: actor.password } });
  assert.equal(response.status(), 200, 'Authenticated through the real Next login');
  const page = await context.newPage();
  page.on('pageerror', error => observations.push({ error: redact(error.message) }));
  return { page, context };
}
async function settled(page) {
  await page.getByText('Loading scoped calendar events...').waitFor({ state: 'hidden' });
  await page.getByRole('button', { name: 'Refreshing...', exact: true }).waitFor({ state: 'hidden' });
  await page.locator('header').getByText('Loading profile…').waitFor({ state: 'hidden' });
  await page.evaluate(() => document.fonts.ready);
}
async function fits(page) {
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'Document fits viewport');
}
async function search(page, duration = 30) {
  await page.getByLabel('Min Duration', { exact: false }).fill(String(duration));
  const response = page.waitForResponse(r => r.url().endsWith('/api/slot-matcher/search') && r.request().method() === 'POST');
  await page.getByRole('button', { name: 'Search Free Slots', exact: true }).click();
  const result = await response;
  assert.equal(result.status(), 200);
  return result.json();
}

before(async () => {
  docker(['run', '-d', '--name', pgName, '-e', 'POSTGRES_HOST_AUTH_METHOD=trust', '-e', 'POSTGRES_DB=' + database, '-e', 'POSTGRES_USER=cal62', '-p', '127.0.0.1::5432', 'postgres:17']);
  pgStarted = true;
  for (let i = 0; i < 100; i++) {
    const result = spawnSync('docker', ['exec', pgName, 'pg_isready', '-U', 'cal62', '-d', database]);
    if (result.status === 0) break;
    await pause(100);
  }
  const pgPort = docker(['port', pgName, '5432/tcp']).split(':').at(-1);
  const backendPort = await port(), nextPort = await port();
  api = `http://127.0.0.1:${backendPort}`; origin = `http://localhost:${nextPort}`;
  const backend = start(process.env.CAL62_JAVA || 'java', ['-jar', path.resolve('../backend/target/backend-0.0.1-SNAPSHOT.jar'), '--server.address=127.0.0.1', `--server.port=${backendPort}`, '--spring.flyway.clean-disabled=true', '--spring.flyway.baseline-on-migrate=false'], path.resolve('../backend'), {
    DB_URL: `jdbc:postgresql://127.0.0.1:${pgPort}/${database}`, DB_USERNAME: 'cal62', DB_PASSWORD: '', JWT_SECRET_KEY: key,
    MAIL_HOST: '127.0.0.1', MAIL_PORT: '1', STORAGE_DIRECTORY: path.join(output, 'receipts'),
  }, text => { springLog += text; });
  await ready(api + '/api/v1/session', backend, 401);
  const next = start(process.execPath, ['node_modules/next/dist/bin/next', 'start', '-H', '127.0.0.1', '-p', String(nextPort)], process.cwd(), {
    JWT_SECRET: key, BACKEND_URL: api, BACKEND_API_URL: api, NEXT_TELEMETRY_DISABLED: '1',
  }, text => { nextLog += text; });
  await ready(origin + '/dashboard', next, 307);
  const migrations = sql('SELECT version FROM flyway_schema_history WHERE success ORDER BY installed_rank').split(/\r?\n/);
  assert.deepEqual(migrations, ['1', '2', '3', '4', '5', '6', '6.5', '7', '8', '9', '10', '11']);
  const admin = await account('SYSTEM_ADMIN');
  faculty = await spring('/faculties', admin, { name: 'CAL62 Computing' }, 'POST', 201);
  degree = await spring('/degrees', admin, { name: 'CAL62 Computing', facultyId: faculty.id }, 'POST', 201);
  batch = randomUUID();
  sql(`INSERT INTO batches(id,name,year,degree_id) VALUES (${quote(batch)},'CAL62 2027','2027',${quote(degree.id)})`);
  for (const role of roles.slice(1)) {
    const actor = await account(role, faculty.id);
    if (role !== 'FACULTY_ADMIN') sql(`UPDATE users SET degree_id=${quote(degree.id)},batch_id=${quote(batch)} WHERE email=${quote(actor.email)}`);
  }
  for (const [role, title, scope] of [
    ['SYSTEM_ADMIN', 'Campus-wide examination briefing', 'GENERAL'],
    ['MAIN_REP', 'ResearchMethods'.repeat(12), 'BATCH'],
    ['SUB_REP', 'Project presentation and assessment deadline', 'BATCH'],
  ]) await spring('/calendar/events', actors.get(role), {
    title, description: 'Complete event description with authorized scoped actions.', eventType: 'EVENT', scope,
    ...(scope === 'BATCH' ? { facultyId: faculty.id, degreeId: degree.id, batchId: batch } : {}),
    startTime: instant(today, '10:00'), endTime: instant(today, '11:00'), timezone: 'Asia/Colombo',
  }, 'POST', 201);
  const otherFaculty = await spring('/faculties', admin, { name: 'CAL62 Other Faculty' }, 'POST', 201);
  await spring('/calendar/events', admin, { title: 'Other faculty private event', eventType: 'EVENT', scope: 'FACULTY', facultyId: otherFaculty.id, startTime: instant(today, '12:00'), endTime: instant(today, '13:00'), timezone: 'Asia/Colombo' }, 'POST', 201);
  browser = await chromium.launch({ headless: true, executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH || '/usr/bin/chromium' });
  writeFileSync(path.join(output, 'environment.json'), JSON.stringify({ baseline, migrations, browser: browser.version(), today, pgName, database, pgPort, origin, api }, null, 2));
}, { timeout: 120000 });

after(async () => {
  await browser?.close();
  for (const child of children.reverse()) if (child.exitCode === null && child.signalCode === null) {
    await new Promise(resolve => { child.once('exit', resolve); child.kill('SIGTERM'); });
  }
  if (pgStarted) docker(['rm', '-f', '-v', pgName]); // Only the uniquely named disposable test container.
  writeFileSync(path.join(output, 'spring.log'), redact(springLog));
  writeFileSync(path.join(output, 'next.log'), redact(nextLog));
  writeFileSync(path.join(output, 'observations.json'), JSON.stringify(observations, null, 2));
});

for (const role of roles) test(`${role}: seven-width Calendar/Slot renders, scoping and keyboard controls`, async () => {
  const { page, context } = await open(role);
  try {
    const visibleEvents = await spring(`/calendar/events?from=${encodeURIComponent(instant(today, '00:00'))}&to=${encodeURIComponent(instant(today, '23:59'))}`, actors.get(role));
    assert.equal(visibleEvents.some(event => event.title === 'Other faculty private event'), role === 'SYSTEM_ADMIN');
    for (const [width, height] of sizes) {
      await page.setViewportSize({ width, height });
      await page.goto(origin + '/dashboard/calendar'); await settled(page);
      const tiles = page.locator('[aria-label="Month days"] > button');
      if (baseline) {
        assert.equal(await tiles.count(), 0, 'Reproduce CAL-01: no day buttons');
        assert.equal(await page.getByRole('button', { name: 'Month', exact: true }).getAttribute('aria-pressed'), null);
      } else {
        assert.ok(await tiles.count() >= 28);
        const empty = page.locator('[aria-label="Month days"] > button[aria-label$=", 0 events"]').first();
        await empty.focus(); await page.keyboard.press('Space');
        assert.equal(await empty.getAttribute('aria-pressed'), 'true');
        await page.getByText('No events scheduled for this day.', { exact: true }).waitFor();
        const populated = page.locator('[aria-label="Month days"] > button[aria-current="date"]');
        await populated.focus(); await page.keyboard.press('Enter');
        assert.equal(await populated.getAttribute('aria-pressed'), 'true');
        assert.ok(await populated.evaluate(el => getComputedStyle(el).outlineStyle !== 'none'), 'Visible keyboard focus');
        const details = page.getByRole('region', { name: `Events on ${today}` });
        assert.equal(await details.getByRole('button', { name: /^Edit / }).count(), visibleEvents.filter(event => event.canModify).length);
        for (const event of visibleEvents) await details.getByText(event.title, { exact: true }).waitFor();
        await tiles.first().focus(); await page.keyboard.press('Tab');
        assert.ok(await tiles.nth(1).evaluate(el => el === document.activeElement), 'Days follow normal keyboard order');
        await populated.focus(); await page.keyboard.press('Enter');
        const bounds = await tiles.evaluateAll(elements => elements.map(el => ({ width: el.clientWidth, scroll: el.scrollWidth, height: el.clientHeight })));
        assert.ok(bounds.every(box => box.scroll <= box.width && box.height >= 50), 'Day indicators fit all tiles');
        await fits(page);
      }
      await page.screenshot({ path: path.join(output, `calendar-${role}-${width}.png`), fullPage: true });
      await page.goto(origin + '/dashboard/slot-matcher'); await settled(page);
      const unlabelled = await page.locator('main input, main select').evaluateAll(elements => elements.filter(el => !el.labels?.length).length);
      assert.equal(unlabelled, baseline ? 5 : 0);
      if (!baseline) await fits(page);
      await page.screenshot({ path: path.join(output, `slot-${role}-${width}.png`), fullPage: true });
      observations.push({ role, width, height, unlabelled, baseline });
    }
  } finally { await context.close(); }
});

if (!baseline) {
  test('Calendar modes, touch, dialog cancel/save/delete and focus restoration at phone widths', async () => {
    for (const [width, height] of [[320, 640], [375, 820], [390, 844]]) {
      const { page, context } = await open('MAIN_REP', { width, height });
      try {
        await page.goto(origin + '/dashboard/calendar'); await settled(page);
        for (const mode of ['Week', 'Agenda', 'Month']) {
          await page.getByRole('button', { name: mode, exact: true }).focus(); await page.keyboard.press('Enter');
          assert.equal(await page.getByRole('button', { name: mode, exact: true }).getAttribute('aria-pressed'), 'true');
          assert.equal(await page.locator('[aria-label="Calendar view"] [aria-pressed=true]').count(), 1);
          await fits(page);
        }
        const day = page.locator('[aria-label="Month days"] > button[aria-current="date"]');
        await day.tap();
        const add = page.getByRole('button', { name: '+ Add Event', exact: true });
        await add.focus(); await page.keyboard.press('Enter');
        const dialog = page.getByRole('dialog');
        await dialog.waitFor();
        assert.ok(await dialog.getByLabel('Title *', { exact: true }).evaluate(el => el === document.activeElement));
        assert.ok(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth), 'Dialog content fits the phone width');
        await page.screenshot({ path: path.join(output, `calendar-create-dialog-${width}.png`) });
        const buttons = dialog.getByRole('button');
        await buttons.last().focus(); await page.keyboard.press('Tab');
        assert.ok(await dialog.getByRole('button', { name: 'Close dialog' }).evaluate(el => el === document.activeElement));
        await page.keyboard.press('Shift+Tab');
        assert.ok(await buttons.last().evaluate(el => el === document.activeElement));
        await page.keyboard.press('Escape');
        assert.ok(await add.evaluate(el => el === document.activeElement));
        await add.tap();
        await dialog.getByLabel('Title *', { exact: true }).fill(`Keyboard lifecycle ${width}`);
        await dialog.getByRole('button', { name: 'Create Event', exact: true }).click();
        await dialog.waitFor({ state: 'hidden' });
        await page.getByRole('status').getByText('Calendar event created.', { exact: true }).waitFor();
        assert.ok(await add.evaluate(el => el === document.activeElement));
        const edit = page.getByRole('region').getByRole('button', { name: `Edit Keyboard lifecycle ${width}`, exact: true });
        await edit.focus(); await page.keyboard.press('Enter');
        await dialog.getByLabel('Title *', { exact: true }).waitFor();
        await page.screenshot({ path: path.join(output, `calendar-edit-dialog-${width}.png`) });
        await page.keyboard.press('Escape');
        assert.ok(await edit.evaluate(el => el === document.activeElement));
        await page.keyboard.press('Enter');
        await dialog.getByRole('button', { name: 'Save Changes', exact: true }).click();
        await dialog.waitFor({ state: 'hidden' });
        await page.getByRole('status').getByText('Calendar event updated.', { exact: true }).waitFor();
        assert.ok(await edit.evaluate(el => el === document.activeElement), 'Save retains the connected edit trigger');
        const remove = page.getByRole('button', { name: `Delete Keyboard lifecycle ${width}`, exact: true });
        await remove.focus(); await page.keyboard.press('Enter');
        await page.getByRole('status').getByText('Calendar event deleted.', { exact: true }).waitFor();
        assert.ok(await page.getByRole('heading', { level: 2 }).first().evaluate(el => el === document.activeElement), 'Deleted trigger falls back to period heading');
      } finally { await context.close(); }
    }
  });

  test('Slot labels, validation, six presets, consent independent of busy blocks and aggregate durations', async () => {
    const { page, context } = await open('STUDENT', { width: 320, height: 640 });
    try {
      await page.goto(origin + '/dashboard/slot-matcher'); await settled(page);
      for (const name of ['Day', 'Start', 'End', 'From *', 'To (max 14d) *']) {
        const control = page.getByLabel(name, { exact: true });
        assert.equal(await control.count(), 1);
        await page.locator(`label[for="${await control.getAttribute('id')}"]`).click();
        assert.ok(await control.evaluate(el => el === document.activeElement));
      }
      await page.getByLabel('End', { exact: true }).fill('08:00');
      await page.getByRole('button', { name: 'Add Busy Block' }).click();
      await page.getByRole('alert').getByText('End time must be after start time.').waitFor();
      assert.equal(await page.getByLabel('End', { exact: true }).getAttribute('aria-describedby'), 'slot-matcher-busy-error');
      await page.getByLabel('End', { exact: true }).fill('11:00');
      await page.getByRole('button', { name: 'Add Busy Block' }).click();
      await page.getByRole('status').getByText('Busy block added.').waitFor();
      assert.equal((await spring('/slot-matcher/consent', actors.get('STUDENT'))).consented, false, 'Busy block is not consent');
      let result = await search(page);
      assert.equal(result.participantCount, 0); assert.deepEqual(result.freeSlots, []);
      for (const role of ['MAIN_REP', 'SUB_REP']) await spring('/slot-matcher/consent', actors.get(role), { consented: true }, 'PUT');
      result = await search(page);
      assert.equal(result.participantCount, 2); assert.deepEqual(result.freeSlots, []);
      await page.getByRole('button', { name: 'Enable Participation' }).click();
      await page.getByRole('status').getByText('You have opted in to batch slot matching.').waitFor();
      result = await search(page);
      assert.equal(result.participantCount, 3); assert.ok(result.freeSlots.length > 0);
      for (const role of ['MAIN_REP', 'SUB_REP']) assert.deepEqual(await spring('/slot-matcher/my-slots', actors.get(role)), [], 'Members without busy blocks still count');
      for (const preset of [15, 30, 45, 60, 90, 120]) {
        const button = page.getByRole('button', { name: `${preset}m`, exact: true });
        await button.click();
        assert.equal(await button.getAttribute('aria-pressed'), 'true');
        result = await search(page, preset);
        assert.equal(result.minDurationMinutes, preset);
      }
      for (const duration of [16, 1440]) {
        result = await search(page, duration);
        assert.equal(result.minDurationMinutes, duration);
        assert.ok(result.freeSlots.every(slot => slot.durationMinutes >= duration));
        for (const slot of result.freeSlots) assert.deepEqual(Object.keys(slot).sort(), ['durationMinutes', 'endTime', 'startTime'], 'Aggregates disclose no member schedules');
      }
      for (const invalid of ['14', '1441', '15.5', '']) {
        await page.getByLabel('Min Duration', { exact: false }).fill(invalid);
        assert.equal(await page.getByLabel('Min Duration', { exact: false }).evaluate(el => el.checkValidity()), false);
      }
      await page.getByLabel('Min Duration', { exact: false }).fill('30');
      const validTo = await page.getByLabel('To (max 14d) *', { exact: true }).inputValue();
      await page.getByLabel('To (max 14d) *', { exact: true }).fill(`${today}T01:00`);
      await page.getByRole('button', { name: 'Search Free Slots', exact: true }).click();
      await page.getByRole('alert').getByText('End time must be after start time.').waitFor();
      assert.equal(await page.getByLabel('From *', { exact: true }).getAttribute('aria-describedby'), 'slot-matcher-search-error');
      await page.getByRole('button', { name: 'Withdraw Participation' }).click();
      await page.getByRole('status').getByText('You have withdrawn from batch slot matching.').waitFor();
      await page.getByText('No search run yet', { exact: true }).waitFor();
      assert.equal((await spring('/slot-matcher/consent', actors.get('STUDENT'))).consented, false);
      assert.equal((await spring('/slot-matcher/my-slots', actors.get('STUDENT'))).length, 1, 'Withdrawal retains private blocks');
      await page.getByLabel('To (max 14d) *', { exact: true }).fill(validTo);
      result = await search(page);
      assert.equal(result.participantCount, 2); assert.deepEqual(result.freeSlots, [], 'Withdrawal restores privacy suppression');
      await page.getByRole('button', { name: 'Remove', exact: true }).click();
      await page.getByRole('status').getByText('Busy block removed.').waitFor();
    } finally { await context.close(); }
  });
  test('No uncaught Chromium errors', () => assert.deepEqual(observations.filter(item => item.error), []));
}
