/** Opt-in REAL Next -> Spring -> local PostgreSQL acceptance run. No HTTP mocks.
 * Creates a NEW *_test database and retains it. Refuses any existing database.
 * Never deletes records, drops schemas, changes privileges, or calls Flyway clean.
 */
import assert from 'node:assert/strict';
import { createServer as tcpServer } from 'node:net';
import { spawn, spawnSync } from 'node:child_process';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { tmpdir } from 'node:os';
import { setTimeout as pause } from 'node:timers/promises';

assert.equal(process.env.NOTICEBOARD_LIVE_TESTS, 'true', 'Explicitly enable NOTICEBOARD_LIVE_TESTS=true');
const root = path.resolve('..');
assert.ok(existsSync(path.join(root, 'backend/pom.xml')), 'Run from frontend');
const database = process.env.NOTICEBOARD_LIVE_DB || 'campuscore_noticeboard_live_test';
assert.match(database, /^campuscore_noticeboard_live(?:_[a-z0-9]+)?_test$/, 'Use a dedicated Noticeboard live-test database');
const win = process.platform === 'win32';
const exe = win ? '.exe' : '';
const pgBin = process.env.NOTICEBOARD_PG_BIN || (win ? 'D:\\PostgreSQL\\17\\bin' : '/Applications/Postgres.app/Contents/Versions/latest/bin');
const dbPassword = process.env.NOTICEBOARD_PG_PASSWORD || process.env.NOTICEBOARD_LIVE_DB_PASSWORD || process.env.NOTICEBOARD_TEST_DB_PASSWORD || '';
const dbUser = process.env.NOTICEBOARD_PG_USER || (win ? 'postgres' : process.env.USER);
const pgPort = process.env.NOTICEBOARD_PG_PORT || '5432';
assert.match(pgPort, /^\d+$/, 'Use a numeric local PostgreSQL port');
assert.match(dbUser || '', /^[a-zA-Z_][a-zA-Z0-9_]*$/);
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
const key = randomBytes(64).toString('base64');
const runId = randomUUID().slice(0, 8);
const privateValues = new Set([key, ...(dbPassword ? [dbPassword] : [])]);
const actors = {};
const results = [];
const notices = {};
const createdNotices = [];
const children = [];
const contexts = [];
let browser, smtp, backend, frontend, backendLog = '', frontendLog = '', origin, api;
const messages = new Map();
const outputDirectory = tmpdir();
const baseEnv = Object.fromEntries(['PATH', 'HOME', 'JAVA_HOME', 'TMPDIR', 'LANG', 'SystemRoot', 'TEMP', 'TMP', 'USERPROFILE', 'APPDATA', 'LOCALAPPDATA', 'COMSPEC'].filter((name) => process.env[name])
  .map((name) => [name, process.env[name]]));
const redact = (value) => {
  let text = String(value);
  for (const secret of privateValues) text = text.replaceAll(secret, '[REDACTED]');
  return text.replace(/eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g, '[REDACTED JWT]');
};
function sql(statement, db = database) {
  const response = spawnSync(path.join(pgBin, 'psql' + exe), ['-X', '-w', '-h', '127.0.0.1', '-p', pgPort,
    '-U', dbUser, '-d', db, '-At', '-v', 'ON_ERROR_STOP=1'], {
    env: { ...baseEnv, PGPASSWORD: dbPassword, PGCONNECT_TIMEOUT: '3' }, input: statement, encoding: 'utf8', timeout: 15000,
  });
  if (response.status !== 0) throw Error(`Local test SQL failed: ${redact(response.stderr || 'connection unavailable')}`);
  return response.stdout.trim();
}
const quote = (value) => `'${String(value).replaceAll("'", "''")}'`;
async function port() {
  const server = tcpServer();
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  const number = server.address().port; await new Promise((resolve) => server.close(resolve)); return number;
}
function start(command, args, options, onLog) {
  const child = spawn(command, args, { ...options, stdio: ['ignore', 'pipe', 'pipe'] });
  child.stdout.on('data', (chunk) => onLog(chunk.toString()));
  child.stderr.on('data', (chunk) => onLog(chunk.toString()));
  children.push(child); return child;
}
async function ready(url, child, expected, log) {
  for (let attempt = 0; attempt < 150; attempt++) {
    if (child.exitCode !== null || child.signalCode !== null) throw Error(`Application exited: ${redact(log())}`);
    try { if ((await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(1000) })).status === expected) return; } catch { /* starting */ }
    await pause(200);
  }
  throw Error(`Application startup timed out: ${redact(log())}`);
}
async function check(id, description, action) {
  try { await action(); results.push({ id, description, status: 'PASS' }); console.log(`PASS ${id}: ${description}`); }
  catch (error) { const detail = redact(error.stack || error); results.push({ id, description, status: 'FAIL', detail }); console.log(`FAIL ${id}: ${description}\n${detail}`); }
}
function newActor(label, role) {
  const actor = { label, role, email: `${label}-${runId}@noticeboard.test`, password: randomBytes(24).toString('base64url'),
    firstName: 'Live', lastName: label.replaceAll('_', ' ') };
  privateValues.add(actor.password); actors[label] = actor; return actor;
}
async function http(route, body, actor, expected = 200, attempt = 0) {
  const response = await fetch(api + route, { method: body ? 'POST' : 'GET', signal: AbortSignal.timeout(15000),
    headers: { 'Content-Type': 'application/json', ...(actor ? { Authorization: `Bearer ${actor.accessToken}` } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}) });
  if (response.status === 401 && actor && attempt === 0) { await login(actor); return http(route, body, actor, expected, 1); }
  assert.equal(response.status, expected, `Spring ${route}`);
  const data = await response.json(); return data;
}
async function login(actor) {
  const data = await http('/api/v1/auth/login', { email: actor.email, password: actor.password });
  actor.accessToken = data.accessToken; privateValues.add(data.accessToken); privateValues.add(data.refreshToken);
}
async function redeem(actor, token) {
  privateValues.add(token);
  await http('/api/v1/auth/magic-link/redeem', { token, firstName: actor.firstName, lastName: actor.lastName, password: actor.password });
  await login(actor);
}
async function bootstrap(actor) {
  const token = randomUUID(); privateValues.add(token);
  // Only bootstrap invitations in the newly created, empty test DB. Password hashing and user creation remain in AuthService.
  const digest = createHash('sha256').update(token).digest('hex');
  sql(`INSERT INTO public.magic_link_tokens(token_hash,email,assigned_role,expires_at) VALUES
    (${quote(digest)},${quote(actor.email)},${quote(actor.role)},now()+interval '1 hour');`);
  await redeem(actor, token);
}
async function invite(actor, issuer, route, faculty, batch) {
  await http(route, { email: actor.email, role: actor.role, facultyId: faculty.id, ...(batch ? { batchId: batch.id } : {}) }, issuer);
  for (let attempt = 0; attempt < 30 && !messages.has(actor.email); attempt++) await pause(100);
  const message = messages.get(actor.email); assert.ok(message, 'Local SMTP sink must receive the invitation');
  const decoded = message.replace(/=\r?\n/g, '').replaceAll('=3D', '=');
  const token = /\/register\?token=([a-f0-9-]{36})/i.exec(decoded)?.[1];
  assert.ok(token, 'Invitation must contain a real registration token'); await redeem(actor, token);
}
async function open(actor) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } }); contexts.push(context);
  context.setDefaultTimeout(15000); const page = await context.newPage(); actor.page = page; actor.context = context;
  await page.goto(`${origin}/auth/login`);
  await page.getByPlaceholder('name@uom.lk').fill(actor.email);
  await page.locator('input[type=password]').fill(actor.password);
  await page.getByRole('button', { name: 'Sign In', exact: true }).click();
  await page.waitForURL(actor.role === 'SYSTEM_ADMIN' ? '**/admin/academic' : '**/dashboard');
  await page.goto(`${origin}/dashboard/notices`);
  await page.getByText(actor.role === 'SYSTEM_ADMIN' ? 'System Admin' : actor.role === 'FACULTY_ADMIN' ? 'Faculty Admin'
    : actor.role === 'MAIN_REP' ? 'Main Rep' : actor.role === 'SUB_REP' ? 'Sub Rep' : 'Student', { exact: true }).first().waitFor();
  await page.getByRole('button', { name: 'Academics', exact: true }).waitFor();
  await page.waitForFunction(() => document.querySelector('#notice-feed')?.getAttribute('aria-busy') === 'false');
}
async function request(actor, route, body, headers = {}) {
  const send = () => actor.context.request.fetch(origin + route, { method: body ? 'POST' : 'GET',
    ...(body ? { data: body } : {}), headers: { ...(body ? { Origin: origin } : {}), ...headers }, maxRedirects: 0 });
  let response = await send();
  if (response.status() === 401) { const refreshed = await actor.context.request.post(`${origin}/api/auth/refresh`);
    assert.equal(refreshed.status(), 200); response = await send(); }
  return response;
}
const pollDeadline = () => {
  const d = new Date(Date.now() + 86400000); const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
};
const pollOf = (question) => ({ question, options: ['Yes', 'No'] });
async function browserPublish(actor, name, audience, faculty, category = 'ACADEMIC', degreeName = '', poll = null) {
  const page = actor.page;
  await page.getByRole('button', { name: '+ Create notice', exact: true }).click();
  await page.getByLabel('Notice title', { exact: true }).fill(`${runId} ${name}`);
  await page.getByLabel('Notice content', { exact: true }).fill(`Live Ticket 5 verification: ${name}.`);
  // Category is derived from the audience by the composer; there is no Category field any more.
  if (actor.role === 'SYSTEM_ADMIN') {
    await page.getByLabel('Audience', { exact: true }).selectOption(audience);
    if (faculty) await page.getByLabel('Faculty', { exact: true }).selectOption(faculty.id);
  }
  if (actor.role === 'MAIN_REP' || actor.role === 'SUB_REP') {
    await page.getByLabel('Audience (Academics)', { exact: true }).selectOption(audience);
    if (audience === 'DEGREE_BATCH') await page.getByLabel('Degree', { exact: true }).selectOption({ label: degreeName });
  }
  if (poll) {
    await page.getByLabel('Add a poll to this notice').check();
    await page.getByLabel('Poll question', { exact: true }).fill(poll.question);
    await page.getByLabel('Poll option 1', { exact: true }).fill(poll.options[0]);
    await page.getByLabel('Poll option 2', { exact: true }).fill(poll.options[1]);
    await page.getByLabel('Voting closes', { exact: true }).fill(pollDeadline());
  }
  // A real expired access cookie produces an initial 401. Wait for the service's refresh/retry result.
  const posted = page.waitForResponse((response) => response.url() === `${origin}/api/notices`
    && response.request().method() === 'POST' && response.status() !== 401);
  await page.getByRole('button', { name: 'Publish notice', exact: true }).click();
  const response = await posted; assert.equal(response.status(), 201, `${actor.label} ${audience}: ${await response.text()}`);
  const notice = await response.json(); createdNotices.push(notice); notices[name] = notice;
  await page.getByText('Notice published successfully.').waitFor();
  await page.getByRole('heading', { name: notice.title, exact: true }).waitFor(); return notice;
}

try {
  // Read-only name check immediately followed by CREATE without IF NOT EXISTS. A collision fails closed.
  assert.equal(sql(`SELECT count(*) FROM pg_database WHERE datname=${quote(database)};`, 'postgres'), '0',
    'Database already exists: STOP and inspect it; choose a new unused name for another run');
  assert.ok(dbPassword || sql("SELECT count(*) FROM pg_hba_file_rules WHERE type='host' AND address='127.0.0.1' AND auth_method='trust';", 'postgres') !== '0',
    'This runner requires the locally verified passwordless role; never invent a password');
  const created = spawnSync(path.join(pgBin, 'createdb' + exe), ['-w', '-h', '127.0.0.1', '-p', pgPort, '-U', dbUser,
    '--template=template0', database], { env: { ...baseEnv, PGPASSWORD: dbPassword, PGCONNECT_TIMEOUT: '3' }, encoding: 'utf8' });
  assert.equal(created.status, 0, 'Creating the new isolated database must succeed');
  assert.equal(sql("SELECT count(*) FROM information_schema.tables WHERE table_schema='public';"), '0');
  console.log(`Isolated PostgreSQL database: ${database}; no existing database changed.`);

  // Local SMTP transport, not an application mock. No external mail provider is contacted.
  smtp = tcpServer((socket) => {
    socket.write('220 localhost Ticket5 test SMTP\r\n');
    let buffer = '', data = false, recipient = '', body = '';
    socket.on('data', (chunk) => {
      buffer += chunk.toString();
      while (buffer.includes('\n')) {
        const end = buffer.indexOf('\n'); const line = buffer.slice(0, end).replace(/\r$/, ''); buffer = buffer.slice(end + 1);
        if (data) { if (line === '.') { messages.set(recipient, body); body = ''; data = false; socket.write('250 Accepted\r\n'); } else body += line + '\r\n'; }
        else if (/^(EHLO|HELO)/i.test(line)) socket.write('250 localhost\r\n');
        else if (/^RCPT TO:/i.test(line)) { recipient = /<([^>]+)>/.exec(line)?.[1]; socket.write('250 OK\r\n'); }
        else if (/^DATA$/i.test(line)) { data = true; socket.write('354 End with dot\r\n'); }
        else if (/^QUIT$/i.test(line)) { socket.end('221 Bye\r\n'); }
        else socket.write('250 OK\r\n');
      }
    });
  });
  await new Promise((resolve, reject) => { smtp.once('error', reject); smtp.listen(0, '127.0.0.1', resolve); });
  const backendPort = await port(); const nextPort = await port();
  api = `http://127.0.0.1:${backendPort}`; origin = `http://localhost:${nextPort}`;
  const classpathFile = process.env.NOTICEBOARD_BACKEND_CLASSPATH_FILE;
  const launch = classpathFile ? ['-cp', readFileSync(classpathFile, 'utf8').trim(), 'com.campuscore.backend.BackendApplication']
    : ['-jar', path.join(root, 'backend/target/backend-0.0.1-SNAPSHOT.jar')];
  backend = start('java', [...launch,
    '--server.address=127.0.0.1', `--server.port=${backendPort}`,
    '--spring.jpa.hibernate.ddl-auto=validate', '--spring.flyway.clean-disabled=true',
    '--spring.flyway.validate-on-migrate=true', '--spring.flyway.baseline-on-migrate=false'], {
    cwd: path.join(root, 'backend'), env: { ...baseEnv, DB_URL: `jdbc:postgresql://127.0.0.1:${pgPort}/${database}`,
      DB_USERNAME: dbUser, DB_PASSWORD: dbPassword, JWT_SECRET_KEY: key, JWT_EXPIRATION: '20000',
      MAIL_HOST: '127.0.0.1', MAIL_PORT: String(smtp.address().port), MAIL_USERNAME: 'ticket5@noticeboard.test',
      MAIL_PASSWORD: '', MAIL_SMTP_AUTH: 'false', MAIL_STARTTLS_ENABLE: 'false', MAIL_STARTTLS_REQUIRED: 'false', MAGIC_LINK_BASE_URL: origin },
  }, (chunk) => { backendLog += chunk; });
  await ready(`${api}/api/v1/notices`, backend, 401, () => backendLog);
  assert.match(backendLog, /Initialized JPA EntityManagerFactory/);
  console.log('PASS startup: actual Spring Boot + Java 25 + Hibernate validation.');
  frontend = start(process.execPath, ['node_modules/next/dist/bin/next', 'start', '-H', '127.0.0.1', '-p', String(nextPort)], {
    cwd: process.cwd(), env: { ...baseEnv, JWT_SECRET: key, BACKEND_URL: api, BACKEND_API_URL: api, NEXT_TELEMETRY_DISABLED: '1' },
  }, (chunk) => { frontendLog += chunk; });
  await ready(`${origin}/dashboard/notices`, frontend, 307, () => frontendLog);
  console.log('PASS startup: production Next.js connected to the real local backend.');

  await check('MIGRATIONS', 'Flyway complete schema through V11 and validated Noticeboard CHECK constraints', async () => {
    const versions = sql("SELECT version || ':' || success::text FROM public.flyway_schema_history ORDER BY installed_rank;").split(/\r?\n/);
    assert.deepEqual(versions, ['1:true', '2:true', '3:true', '4:true', '5:true', '6:true', '6.5:true', '7:true', '8:true', '9:true', '10:true', '11:true']);
    assert.ok(versions.every((v) => v.endsWith(':true')), `Failed migration found: ${versions.join(', ')}`);
    assert.equal(sql("SELECT count(*) FROM pg_constraint WHERE conrelid='public.notices'::regclass AND conname='ck_notice_audience_shape' AND convalidated;"), '1');
  });

  const admin = newActor('system_admin', 'SYSTEM_ADMIN'); await bootstrap(admin);
  const noFaculty = newActor('no_faculty', 'STUDENT'); await bootstrap(noFaculty);
  const facultyA = await http('/api/v1/faculties', { name: `Live A ${runId}` }, admin, 201);
  const facultyB = await http('/api/v1/faculties', { name: `Live B ${runId}` }, admin, 201);
  const degree = await http('/api/v1/degrees', { name: `Live degree ${runId}`, facultyId: facultyA.id }, admin, 201);
  const batch = await http('/api/v1/batches', { name: `Live batch ${runId}`, year: '2026', degreeId: degree.id }, admin, 201);
  // Reps can only publish when the batch has a cohort number (V6). Set it in the new test DB.
  sql(`UPDATE public.batches SET batch_number='B24' WHERE id=${quote(batch.id)}::uuid;`);
  const facultyAdmin = newActor('faculty_admin_a', 'FACULTY_ADMIN');
  const facultyAdminB = newActor('faculty_admin_b', 'FACULTY_ADMIN');
  await invite(facultyAdmin, admin, '/api/v1/admin/appoint-faculty-admin', facultyA);
  await invite(facultyAdminB, admin, '/api/v1/admin/appoint-faculty-admin', facultyB);
  const main = newActor('main_rep', 'MAIN_REP'); await invite(main, facultyAdmin, '/api/v1/admin/appoint-rep', facultyA, batch);
  const student = newActor('student', 'STUDENT'); await invite(student, main, '/api/v1/admin/invite-student', facultyA, batch);
  const sub = newActor('sub_rep', 'STUDENT'); await invite(sub, main, '/api/v1/admin/invite-student', facultyA, batch);
  sub.role = 'SUB_REP'; await invite(sub, main, '/api/v1/admin/appoint-rep', facultyA, batch);
  console.log('PASS setup: seven real registered accounts; all five roles, two faculties, one unassigned student.');
  browser = await chromium.launch({ headless: true, ...(process.env.PLAYWRIGHT_EXECUTABLE_PATH
    ? { executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH } : {}) });
  for (const actor of Object.values(actors)) await open(actor);
  const valid = { title: `Denied ${runId}`, content: 'Permission verification', category: 'ACADEMIC', audience: 'FACULTY', facultyId: facultyA.id };

  await check('01', 'System Admin publishes a GENERAL notice through the browser', async () => { await browserPublish(admin, 'general academic', 'GENERAL'); });
  await check('02', 'System Admin selects a real faculty and publishes a FACULTY notice', async () => { await browserPublish(admin, 'faculty B life', 'FACULTY', facultyB, 'CAMPUS_LIFE'); });
  await check('03', 'Faculty Admin publishes only to the assigned faculty', async () => {
    assert.equal(await facultyAdmin.page.getByLabel('Faculty', { exact: true }).count(), 0);
    await browserPublish(facultyAdmin, 'faculty A academic', 'FACULTY', facultyA);
  });
  await check('04', 'Faculty Admin cannot publish to another faculty', async () => {
    assert.equal((await request(facultyAdmin, '/api/notices', { ...valid, facultyId: facultyB.id })).status(), 403);
  });
  await check('05', 'Student cannot publish; reps cannot publish FACULTY or GENERAL notices', async () => {
    for (const actor of [main, sub]) {
      assert.equal(await actor.page.getByRole('button', { name: '+ Create notice', exact: true }).count(), 1);
      assert.equal((await request(actor, '/api/notices', valid)).status(), 403);
      assert.equal((await request(actor, '/api/notices', { ...valid, audience: 'GENERAL', facultyId: null })).status(), 403);
    }
    for (const actor of [student]) {
      assert.equal(await actor.page.getByRole('button', { name: /Create notice|Publish notice/ }).count(), 0);
      assert.equal((await request(actor, '/api/notices', valid)).status(), 403);
    }
  });
  await check('06', 'Unauthenticated Next/Spring notice and session APIs return 401', async () => {
    for (const route of ['/api/notices', '/api/notices/context']) assert.equal((await fetch(origin + route)).status, 401);
    for (const route of ['/api/v1/notices', '/api/v1/session']) assert.equal((await fetch(api + route)).status, 401);
    assert.equal((await fetch(origin + '/api/notices', { method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json' }, body: JSON.stringify(valid) })).status, 401);
  });
  await check('07', 'GENERAL notices are visible to every authenticated role', async () => {
    for (const actor of Object.values(actors)) assert.ok((await (await request(actor, '/api/notices')).json()).some((notice) => notice.id === notices['general academic'].id));
  });
  await check('08', 'Faculty isolation and System Admin visibility are enforced', async () => {
    for (const actor of Object.values(actors)) {
      const visible = (await (await request(actor, '/api/notices')).json()).map((notice) => notice.id);
      assert.equal(visible.includes(notices['faculty B life'].id), actor === admin || actor === facultyAdminB, actor.label);
      assert.equal(visible.includes(notices['faculty A academic'].id), ![facultyAdminB, noFaculty].includes(actor), actor.label);
    }
  });
  await check('09', 'An unassigned student sees only GENERAL notices', async () => {
    assert.ok((await (await request(noFaculty, '/api/notices')).json()).every((notice) => notice.audience === 'GENERAL'));
  });
  await check('R1', 'Main Rep and Sub Rep publish a whole-batch notice and a one-degree notice in the browser', async () => {
    for (const rep of [main, sub]) {
      await browserPublish(rep, `${rep.label} batch`, 'BATCH', null);
      await browserPublish(rep, `${rep.label} degree`, 'DEGREE_BATCH', null, 'ACADEMIC', degree.name);
    }
  });
  await check('R2', 'Batch notices reach the cohort student and stay hidden from outsiders', async () => {
    for (const name of ['main_rep batch', 'main_rep degree', 'sub_rep batch', 'sub_rep degree']) {
      const id = notices[name].id;
      const seen = async (actor) => (await (await request(actor, '/api/notices')).json()).some((notice) => notice.id === id);
      assert.equal(await seen(student), true, name);
      for (const outsider of [noFaculty, facultyAdminB]) assert.equal(await seen(outsider), false, name);
    }
  });
  await check('P1', 'Main Rep and Sub Rep publish polls for a whole batch and for one degree', async () => {
    await browserPublish(main, 'main_rep poll batch', 'BATCH', null, 'ACADEMIC', '', pollOf('Main batch poll?'));
    await browserPublish(main, 'main_rep poll degree', 'DEGREE_BATCH', null, 'ACADEMIC', degree.name, pollOf('Main degree poll?'));
    await browserPublish(sub, 'sub_rep poll degree', 'DEGREE_BATCH', null, 'ACADEMIC', degree.name, pollOf('Sub degree poll?'));
    for (const name of ['main_rep poll batch', 'main_rep poll degree', 'sub_rep poll degree']) assert.ok(notices[name].poll?.pollId, name);
  });
  const settledFeed = (page) => page.waitForFunction(() => document.querySelector('#notice-feed')?.getAttribute('aria-busy') === 'false');
  const cardOf = (page, title) => page.locator('article').filter({ has: page.getByRole('heading', { name: title, exact: true }) });
  await check('P2', 'Poll shows unvoted, then voted, and the vote survives a reload', async () => {
    const notice = notices['main_rep poll batch']; const page = student.page;
    await page.reload(); await settledFeed(page);
    const card = cardOf(page, notice.title);
    await card.getByRole('button', { name: 'Vote or view results', exact: true }).click();
    await card.getByText('Choose an option below to vote.').waitFor();
    assert.equal(await card.getByText(/\(your vote\)/).count(), 0);
    await card.getByRole('button', { name: 'Yes', exact: true }).click();
    await card.getByText(/Yes \(your vote\)/).waitFor();
    await page.reload(); await settledFeed(page);
    await card.getByRole('button', { name: 'Vote or view results', exact: true }).click();
    await card.getByText(/Yes \(your vote\)/).waitFor();
    assert.equal(sql(`SELECT count(*) FROM public.poll_votes WHERE poll_id=${quote(notice.poll.pollId)}::uuid;`), '1');
  });
  await check('P3', 'A failed vote shows an error and a retry succeeds', async () => {
    const notice = notices['sub_rep poll degree']; const page = student.page;
    await page.reload(); await settledFeed(page);
    const card = cardOf(page, notice.title);
    await card.getByRole('button', { name: 'Vote or view results', exact: true }).click();
    await card.getByText('Choose an option below to vote.').waitFor();
    await page.route('**/api/polls/*/votes', (route) => route.fulfill({ status: 503, contentType: 'application/json',
      body: JSON.stringify({ error: 'Service Unavailable', message: 'Voting is temporarily unavailable.' }) }));
    await card.getByRole('button', { name: 'Yes', exact: true }).click();
    await card.getByRole('alert').getByText('Voting is temporarily unavailable.').waitFor();
    assert.equal(sql(`SELECT count(*) FROM public.poll_votes WHERE poll_id=${quote(notice.poll.pollId)}::uuid;`), '0');
    await page.unroute('**/api/polls/*/votes');
    await card.getByRole('button', { name: 'Yes', exact: true }).click();
    await card.getByText(/Yes \(your vote\)/).waitFor();
    assert.equal(sql(`SELECT count(*) FROM public.poll_votes WHERE poll_id=${quote(notice.poll.pollId)}::uuid;`), '1');
  });
  await check('D1', 'A peer rep deletes another rep\u2019s poll notice after a warning that names the author', async () => {
    const victim = await browserPublish(sub, 'peer delete target', 'BATCH', null, 'ACADEMIC', '', pollOf('Delete me?'));
    const page = main.page;
    await page.reload(); await settledFeed(page);
    const card = cardOf(page, victim.title);
    await card.getByRole('button', { name: 'Delete notice', exact: true }).click();
    const warning = card.getByRole('group', { name: 'Confirm notice deletion' });
    await warning.getByText(`Written by ${victim.authorName}.`).waitFor();
    assert.match(await warning.textContent(), /permanent/i);
    await warning.getByRole('button', { name: 'Yes, delete', exact: true }).click();
    await card.waitFor({ state: 'detached' });
    assert.equal(sql(`SELECT count(*) FROM public.notices WHERE id=${quote(victim.id)}::uuid;`), '0');
    assert.equal(sql(`SELECT count(*) FROM public.polls WHERE id=${quote(victim.poll.pollId)}::uuid;`), '0');
    createdNotices.splice(createdNotices.findIndex((n) => n.id === victim.id), 1); delete notices['peer delete target'];
  });
  await check('D2', 'Sub Rep publishes a whole-batch poll and deletes the Main Rep\u2019s whole-batch poll notice', async () => {
    const own = await browserPublish(sub, 'sub_rep poll batch', 'BATCH', null, 'ACADEMIC', '', pollOf('Sub batch poll?'));
    assert.ok(own.poll?.pollId, 'Sub Rep whole-batch poll must be created');
    const victim = await browserPublish(main, 'main delete target', 'BATCH', null, 'ACADEMIC', '', pollOf('Sub, delete me?'));
    const page = sub.page;
    await page.reload(); await settledFeed(page);
    const card = cardOf(page, victim.title);
    await card.getByRole('button', { name: 'Delete notice', exact: true }).click();
    const warning = card.getByRole('group', { name: 'Confirm notice deletion' });
    await warning.getByText(`Written by ${victim.authorName}.`).waitFor();
    await warning.getByRole('button', { name: 'Yes, delete', exact: true }).click();
    await card.waitFor({ state: 'detached' });
    assert.equal(sql(`SELECT count(*) FROM public.notices WHERE id=${quote(victim.id)}::uuid;`), '0');
    assert.equal(sql(`SELECT count(*) FROM public.polls WHERE id=${quote(victim.poll.pollId)}::uuid;`), '0');
    createdNotices.splice(createdNotices.findIndex((n) => n.id === victim.id), 1); delete notices['main delete target'];
  });
  await check('10', 'Both tabs retrieve matching live notices by audience', async () => {
    await student.page.reload(); await student.page.waitForFunction(() => document.querySelector('#notice-feed')?.getAttribute('aria-busy') === 'false');
    for (const [label, audiences] of [['Academics', ['BATCH', 'DEGREE_BATCH']], ['Campus Life', ['GENERAL', 'FACULTY']]]) {
      await student.page.getByRole('button', { name: label, exact: true }).click();
      await student.page.waitForFunction(() => document.querySelector('#notice-feed')?.getAttribute('aria-busy') === 'false');
      const data = (await (await request(student, '/api/notices')).json()).filter((notice) => audiences.includes(notice.audience));
      assert.ok(data.length > 0, label); assert.ok(data.every((notice) => audiences.includes(notice.audience)));
      assert.equal(await student.page.locator('article').count(), data.length);
    }
  });
  await check('11', 'Browser publications are present in PostgreSQL with the correct author', async () => {
    for (const notice of createdNotices) assert.equal(sql(`SELECT count(*) FROM public.notices n JOIN public.users u ON u.id=n.author_id WHERE n.id=${quote(notice.id)}::uuid AND n.title=${quote(notice.title)} AND u.first_name || ' ' || u.last_name=${quote(notice.authorName)};`), '1');
  });
  await check('12', 'Published notices appear in the real feed', async () => {
    await facultyAdmin.page.getByRole('heading', { name: notices['faculty A academic'].title, exact: true }).waitFor();
  });
  await check('13', 'Reload retrieves persisted notices from PostgreSQL', async () => {
    await facultyAdmin.page.reload(); await facultyAdmin.page.getByRole('button', { name: 'Campus Life', exact: true }).click(); await facultyAdmin.page.getByRole('heading', { name: notices['faculty A academic'].title, exact: true }).waitFor();
  });
  await check('14', 'Displayed author matches the authenticated publisher', async () => {
    const notice = notices['faculty A academic']; assert.equal(notice.authorName, `${facultyAdmin.firstName} ${facultyAdmin.lastName}`);
    await facultyAdmin.page.locator('article').filter({ has: facultyAdmin.page.getByRole('heading', { name: notice.title, exact: true }) }).getByText(notice.authorName, { exact: true }).waitFor();
  });
  await check('15', 'Faculty options come from real authorized faculty records', async () => {
    const context = await (await request(admin, '/api/notices/context')).json();
    assert.deepEqual(context.faculties.map((faculty) => faculty.id).sort(), [facultyA.id, facultyB.id].sort());
    assert.equal(sql('SELECT count(*) FROM public.faculties;'), '2');
  });
  await check('16', 'Session context ignores client-supplied identity, role and faculty', async () => {
    const context = await (await request(student, `/api/notices/context?role=SYSTEM_ADMIN&facultyId=${facultyB.id}&email=${encodeURIComponent(admin.email)}`)).json();
    assert.equal(context.role, 'STUDENT'); assert.equal(context.facultyId, facultyA.id); assert.deepEqual(context.faculties, []);
    assert.deepEqual(Object.keys(context).sort(), ['displayName', 'faculties', 'facultyId', 'facultyName', 'role']);
  });
  await check('17', 'Real JWT expiration triggers refresh, rotates cookies and restores protected navigation', async () => {
    const actor = noFaculty;
    await actor.page.reload();
    const cookies = await actor.context.cookies();
    const access = cookies.find((cookie) => cookie.name === 'campuscore_token');
    const refresh = cookies.find((cookie) => cookie.name === 'campuscore_refresh');
    assert.ok(access?.httpOnly && access.secure && refresh?.httpOnly && refresh.secure);
    privateValues.add(access.value); privateValues.add(refresh.value);
    const expiry = JSON.parse(Buffer.from(access.value.split('.')[1], 'base64url').toString()).exp;
    while (Date.now() < expiry * 1000 + 1100) await pause(Math.min(1000, expiry * 1000 + 1100 - Date.now()));
    const refreshing = actor.page.waitForResponse((response) => /\/(api\/)?auth\/refresh$/.test(new URL(response.url()).pathname), { timeout: 40000 });
    await actor.page.reload();
    assert.ok([200, 307].includes((await refreshing).status()));
    await actor.page.waitForFunction(() => document.querySelector('#notice-feed')?.getAttribute('aria-busy') === 'false');
    const after = await actor.context.cookies(); const rotated = after.find((cookie) => cookie.name === 'campuscore_refresh');
    assert.ok(rotated && rotated.value !== refresh.value, 'Refresh cookie must rotate'); privateValues.add(rotated.value);
    const replay = await fetch(`${api}/api/v1/auth/refresh`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ refreshToken: refresh.value }) });
    assert.equal(replay.status, 200);
    assert.equal((await replay.json()).refreshToken, rotated.value);
    await pause(31000);
    assert.equal((await fetch(`${api}/api/v1/auth/refresh`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ refreshToken: refresh.value }) })).status, 401);
    await actor.context.clearCookies({ name: 'campuscore_token' });
    await actor.page.goto(`${origin}/dashboard/notices`); await actor.page.waitForURL('**/dashboard/notices');
    await actor.page.getByRole('heading', { name: 'Campus Noticeboard' }).waitFor();
  });
  await check('18', 'Cross-origin POST is rejected while same-origin browser publication succeeds', async () => {
    assert.equal((await request(admin, '/api/notices', valid, { Origin: 'https://external.invalid', 'Sec-Fetch-Site': 'cross-site' })).status(), 403);
    await browserPublish(admin, 'general life', 'GENERAL', null, 'CAMPUS_LIFE');
  });
  await check('NAVIGATION', 'System Admin can navigate from academic administration to Noticeboard and back', async () => {
    await admin.page.goto(`${origin}/admin/academic`);
    const link = admin.page.getByRole('link', { name: 'Noticeboard', exact: true });
    assert.equal(await link.count(), 1, 'Academic administration must offer a Noticeboard link');
    await link.click(); await admin.page.waitForURL('**/dashboard/notices');
    await admin.page.getByRole('link', { name: 'Academic administration', exact: true }).click();
    await admin.page.waitForURL('**/admin/academic');
    await admin.page.setViewportSize({ width: 375, height: 900 });
    await admin.page.getByRole('button', { name: 'Open navigation menu', exact: true }).click();
    await admin.page.getByRole('link', { name: 'Noticeboard', exact: true }).click();
    await admin.page.waitForURL('**/dashboard/notices');
    await admin.page.goBack(); await admin.page.waitForURL('**/admin/academic');
    await admin.page.setViewportSize({ width: 1440, height: 1000 });
  });
  await check('VALIDATION', 'Unknown faculty, invalid scope and spoofed author are rejected or safely ignored by Spring', async () => {
    assert.equal((await request(admin, '/api/notices', { ...valid, facultyId: randomUUID() })).status(), 404);
    assert.equal((await request(admin, '/api/notices', { ...valid, audience: 'GENERAL' })).status(), 400);
    assert.equal((await request(admin, '/api/notices', { ...valid, facultyId: null })).status(), 400);
    assert.equal((await request(admin, '/api/notices', { ...valid, authorId: randomUUID() })).status(), 400);
  });
  await check('ORDERING', 'The real API returns persisted notices newest first', async () => {
    const data = await (await request(admin, '/api/notices')).json();
    assert.equal(data.length, createdNotices.length);
    for (let index = 1; index < data.length; index++) assert.ok(Date.parse(data[index - 1].createdAt) >= Date.parse(data[index].createdAt));
  });
  await check('EXPOSURE', 'Public session/notice JSON, browser storage and logs contain no credentials', async () => {
    for (const actor of Object.values(actors)) {
      for (const route of ['/api/notices/context', '/api/notices']) {
        const response = await request(actor, route); const body = await response.text();
        for (const secret of privateValues) assert.ok(!body.includes(secret), 'Public response must not contain credentials');
        assert.ok(!/"(?:password|accessToken|refreshToken|tokenHash)"/.test(body));
      }
      const storage = await actor.page.evaluate(() => JSON.stringify({ ...localStorage, ...sessionStorage }));
      for (const secret of privateValues) assert.ok(!storage.includes(secret), 'Browser storage must not contain credentials');
      assert.ok(!/eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/.test(storage), 'JWTs must not be stored in browser storage');
    }
    for (const secret of privateValues) assert.ok(!(backendLog + frontendLog).includes(secret), 'Application logs must not contain credentials');
  });
  const report = { database, backend: api, frontend: origin, runId,
    accounts: Object.values(actors).map(({ label, role }) => ({ label, role })),
    results, notices: createdNotices, retainedRecords: JSON.parse(sql("SELECT json_build_object('users',(SELECT count(*) FROM public.users),'faculties',(SELECT count(*) FROM public.faculties),'notices',(SELECT count(*) FROM public.notices));")) };
  writeFileSync(path.join(outputDirectory, `campuscore-stage5a-${database}.json`), JSON.stringify(report, null, 2), { mode: 0o600 });
  console.log(`LIVE RESULTS: passed=${results.filter((result) => result.status === 'PASS').length}, failed=${results.filter((result) => result.status === 'FAIL').length}, skipped=0.`);
  console.log(`Retained database ${database}: ${JSON.stringify(report.retainedRecords)}`);
  if (results.some((result) => result.status === 'FAIL')) process.exitCode = 1;
} catch (error) {
  console.error(redact(error.stack || error)); process.exitCode = 1;
} finally {
  await browser?.close();
  for (const child of children.reverse()) {
    if (child.exitCode === null && child.signalCode === null) await new Promise((resolve) => { child.once('exit', resolve); child.kill('SIGTERM'); });
  }
  if (smtp) await new Promise((resolve) => smtp.close(resolve));
  // Diagnostics are redacted and kept outside the repository. No database cleanup is performed.
  writeFileSync(path.join(outputDirectory, `campuscore-stage5a-${database}-backend.log`), redact(backendLog), { mode: 0o600 });
  writeFileSync(path.join(outputDirectory, `campuscore-stage5a-${database}-frontend.log`), redact(frontendLog), { mode: 0o600 });
}
