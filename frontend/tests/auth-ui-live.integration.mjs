// Explicitly enabled production Next -> Spring -> fresh PostgreSQL -> actual Chromium.
// No intercepted HTTP, fake backend, forged session or simulated recovery delivery.
import { before, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { randomBytes, randomUUID, createHash } from 'node:crypto';
import { createServer } from 'node:net';
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { setTimeout as pause } from 'node:timers/promises';
import path from 'node:path';
import { chromium } from 'playwright';

assert.equal(process.env.AUTH59_LIVE_TESTS, 'true', 'Enable AUTH59_LIVE_TESTS=true explicitly');
const baseline = process.env.AUTH59_BASELINE === 'true';
const output = path.resolve(process.env.AUTH59_ARTIFACTS || '../evidence/auth-ui');
mkdirSync(output, { recursive: true });
const pgName = `campuscore-auth59-${randomUUID().slice(0, 8)}`;
const database = 'campuscore_auth59_test';
const key = randomBytes(64).toString('base64');
const secrets = new Set([key]), actors = new Map(), children = [], observations = [], pageErrors = [];
const sizes = [[1920, 1080], [1440, 900], [1024, 768], [768, 1024], [390, 844], [375, 820], [320, 640]];
const roles = ['SYSTEM_ADMIN', 'FACULTY_ADMIN', 'MAIN_REP', 'SUB_REP', 'STUDENT'];
let browser, origin, api, pgStarted = false, springLog = '', nextLog = '', faculty;
const quote = value => `'${String(value).replaceAll("'", "''")}'`;
const redact = value => {
  let result = String(value);
  for (const secret of secrets) result = result.replaceAll(secret, '[REDACTED]');
  return result.replace(/eyJ[\w-]+\.[\w-]+\.[\w-]+/g, '[REDACTED JWT]');
};
function docker(args, input) {
  const r = spawnSync('docker', args, { encoding: 'utf8', input, timeout: 120000 });
  assert.equal(r.status, 0, redact(r.stderr));
  return r.stdout.trim();
}
function sql(statement) {
  return docker(['exec', '-i', pgName, 'psql', '-X', '-U', 'auth59', '-d', database, '-At', '-v', 'ON_ERROR_STOP=1'], statement);
}
async function port() {
  const s = createServer(); await new Promise(resolve => s.listen(0, '127.0.0.1', resolve));
  const value = s.address().port; await new Promise(resolve => s.close(resolve)); return value;
}
function start(command, args, cwd, env, log) {
  const child = spawn(command, args, { cwd, env: { ...process.env, ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
  children.push(child);
  child.stdout.on('data', data => log(data.toString())); child.stderr.on('data', data => log(data.toString()));
  return child;
}
async function ready(url, child, status) {
  for (let i = 0; i < 300; i++) {
    assert.equal(child.exitCode, null, 'Service exited; inspect redacted logs');
    try { if ((await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(1000) })).status === status) return; } catch { /* startup */ }
    await pause(200);
  }
  throw Error('Service startup timeout');
}
async function spring(route, body, actor, status = 200) {
  const r = await fetch(api + '/api/v1' + route, { method: body ? 'POST' : 'GET', headers: { 'Content-Type': 'application/json', ...(actor ? { Authorization: `Bearer ${actor.token}` } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
  assert.equal(r.status, status, `Spring ${route}: ${redact(await r.clone().text())}`); return r.json();
}
function invitation(role = 'STUDENT', expired = false, facultyId = faculty?.id) {
  const token = randomUUID(), email = `auth59-${randomUUID().slice(0, 8)}@example.test`;
  secrets.add(token);
  sql(`INSERT INTO magic_link_tokens(token_hash,email,assigned_role,faculty_id,expires_at) VALUES (${quote(createHash('sha256').update(token).digest('hex'))},${quote(email)},${quote(role)},${facultyId ? quote(facultyId) + '::uuid' : 'NULL'},now() ${expired ? '-' : '+'} interval '1 hour')`);
  return { token, email };
}
async function context(width = 390, height = 844) {
  const ctx = await browser.newContext({ viewport: { width, height }, hasTouch: width < 640 });
  const page = await ctx.newPage(); page.setDefaultTimeout(15000);
  page.on('pageerror', error => pageErrors.push(redact(error.message)));
  return { page, ctx };
}
async function capture(page, name, fullPage = true) {
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: path.join(output, name + '.png'), fullPage });
}
async function fits(page) {
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'No page-level horizontal overflow');
}
async function labels(page, expected) {
  const fields = page.locator('input'); assert.equal(await fields.count(), expected);
  assert.equal(await fields.evaluateAll(elements => elements.filter(el => el.labels?.length).length), expected);
  for (const field of await fields.all()) {
    const id = await field.getAttribute('id');
    await page.locator(`label[for="${id}"]`).click();
    assert.ok(await field.evaluate(el => el === document.activeElement), 'Visible label focuses control');
    assert.ok(await field.getAttribute('autocomplete'), 'Appropriate autocomplete supplied');
  }
}
async function contrast(page, state) {
  const results = await page.evaluate(() => {
    const parse = value => {
      const n = value.match(/[\d.]+/g)?.map(Number) || [0, 0, 0, 0];
      return [n[0], n[1], n[2], n[3] ?? 1];
    };
    const blend = (fg, bg) => fg.slice(0, 3).map((v, i) => v * fg[3] + bg[i] * (1 - fg[3]));
    const background = el => {
      let chain = [], bg = [255, 255, 255];
      for (let p = el; p; p = p.parentElement) chain.unshift(p);
      for (const p of chain) bg = blend(parse(getComputedStyle(p).backgroundColor), bg);
      // The absolutely positioned password toggle is painted over its sibling input.
      const underlay = el.tagName === 'BUTTON' && getComputedStyle(el).position === 'absolute' ? el.parentElement?.querySelector('input') : null;
      if (underlay) {
        bg = blend(parse(getComputedStyle(underlay).backgroundColor), bg);
        bg = blend(parse(getComputedStyle(el).backgroundColor), bg);
      }
      return bg;
    };
    const luminance = rgb => rgb.slice(0, 3).map(v => v / 255).map(v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4).reduce((sum, v, i) => sum + v * [.2126, .7152, .0722][i], 0);
    const ratio = (a, b) => (Math.max(luminance(a), luminance(b)) + .05) / (Math.min(luminance(a), luminance(b)) + .05);
    return [...document.querySelectorAll('h1,h2,p,label,button,a,input,header span,[role=alert],[role=status]')].filter(el => !el.closest('svg,[aria-hidden=true]') && el.getClientRects().length && (el.textContent.trim() || el.tagName === 'INPUT')).flatMap(el => {
      const style = getComputedStyle(el), bg = background(el), color = blend(parse(style.color), bg);
      const name = el.tagName === 'INPUT' ? (el.id || el.getAttribute('placeholder')) : el.textContent.trim().slice(0, 70);
      const rows = [{ name, kind: 'text', ratio: ratio(color, bg) }];
      if (el.tagName === 'INPUT') {
        rows.push({ name, kind: 'border', ratio: ratio(blend(parse(style.borderTopColor), bg), bg) });
        if (el.hasAttribute('placeholder')) rows.push({ name, kind: 'placeholder', ratio: ratio(blend(parse(getComputedStyle(el, '::placeholder').color), bg), bg) });
      }
      return rows;
    });
  });
  observations.push({ state, contrast: results });
  if (!baseline) for (const r of results) assert.ok(r.ratio >= (r.kind === 'border' ? 3 : 4.5), `${state}: ${r.name} ${r.kind} contrast ${r.ratio.toFixed(2)}`);
}
async function register(page, invite) {
  await page.goto(origin + '/register?token=' + encodeURIComponent(invite.token));
  await page.waitForURL('**/auth/activate');
  await page.waitForFunction(() => !document.querySelector('button[type=submit]').disabled);
  assert.equal(new URL(page.url()).search, '', 'Invitation token removed from address');
}
async function fillActivation(page, password) {
  await page.getByPlaceholder('Jane', { exact: true }).fill('UI');
  await page.getByPlaceholder('Doe', { exact: true }).fill('Tester');
  await page.locator('input[type=password]').nth(0).fill(password);
  await page.locator('input[type=password]').nth(1).fill(password);
}
async function expectFocus(page, id) {
  await page.waitForFunction(value => document.activeElement?.id === value, id);
}
async function latency(ctx, page, ms) {
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('Network.enable');
  await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: ms, downloadThroughput: 256000, uploadThroughput: 256000 });
  return cdp;
}

before(async () => {
  docker(['run', '-d', '--name', pgName, '-e', 'POSTGRES_HOST_AUTH_METHOD=trust', '-e', 'POSTGRES_USER=auth59', '-e', 'POSTGRES_DB=' + database, '-p', '127.0.0.1::5432', 'postgres:17']); pgStarted = true;
  for (let i = 0; i < 100; i++) { if (spawnSync('docker', ['exec', pgName, 'pg_isready', '-U', 'auth59', '-d', database]).status === 0) break; await pause(100); }
  const pgPort = docker(['port', pgName, '5432/tcp']).split(':').at(-1);
  const backendPort = await port(), nextPort = await port();
  api = `http://127.0.0.1:${backendPort}`; origin = `http://localhost:${nextPort}`;
  const backend = start(process.env.AUTH59_JAVA || 'java', ['-jar', path.resolve(process.env.AUTH59_JAR || '../backend/target/backend-0.0.1-SNAPSHOT.jar'), '--server.address=127.0.0.1', `--server.port=${backendPort}`, '--spring.flyway.clean-disabled=true', '--spring.flyway.baseline-on-migrate=false'], path.resolve('../backend'), {
    DB_URL: `jdbc:postgresql://127.0.0.1:${pgPort}/${database}`, DB_USERNAME: 'auth59', DB_PASSWORD: '', JWT_SECRET_KEY: key, MAIL_HOST: '127.0.0.1', MAIL_PORT: '1', STORAGE_DIRECTORY: path.join(output, 'receipts'),
  }, text => { springLog += text; });
  await ready(api + '/api/v1/session', backend, 401);
  const next = start(process.execPath, ['node_modules/next/dist/bin/next', 'start', '-H', '127.0.0.1', '-p', String(nextPort)], process.cwd(), { JWT_SECRET: key, BACKEND_URL: api, BACKEND_API_URL: api, NEXT_TELEMETRY_DISABLED: '1' }, text => { nextLog += text; });
  await ready(origin + '/auth/login', next, 200);
  const migrations = sql('SELECT version FROM flyway_schema_history WHERE success ORDER BY installed_rank').split(/\r?\n/);
  assert.deepEqual(migrations, ['1', '2', '3', '4', '5', '6', '6.5', '7', '8', '9', '10', '11']);
  for (const role of roles) {
    const invite = invitation(role), password = randomBytes(24).toString('base64url'); secrets.add(password);
    await spring('/auth/magic-link/redeem', { token: invite.token, firstName: 'Auth', lastName: role, password });
    const login = await spring('/auth/login', { email: invite.email, password }); secrets.add(login.accessToken); secrets.add(login.refreshToken);
    actors.set(role, { ...invite, password, token: login.accessToken });
    if (role === 'SYSTEM_ADMIN') faculty = await spring('/faculties', { name: 'Auth59 Computing' }, actors.get(role), 201);
  }
  const admin = actors.get('SYSTEM_ADMIN');
  const degree = await spring('/degrees', { name: 'Auth59 Degree', facultyId: faculty.id }, admin, 201), batch = randomUUID();
  sql(`INSERT INTO batches(id,name,year,degree_id) VALUES (${quote(batch)},'Auth59 batch','2027',${quote(degree.id)})`);
  for (const role of ['MAIN_REP', 'SUB_REP', 'STUDENT']) sql(`UPDATE users SET degree_id=${quote(degree.id)},batch_id=${quote(batch)} WHERE email=${quote(actors.get(role).email)}`);
  browser = await chromium.launch({ headless: true, executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH || '/usr/bin/chromium' });
  const files = ['src/app/auth/layout.tsx', 'src/app/auth/login/page.tsx', 'src/app/auth/activate/page.tsx', 'src/app/auth/forgot-password/page.tsx', 'src/app/auth/check-inbox/page.tsx', ...(!baseline ? ['src/components/auth/AuthFormControls.tsx', 'src/components/auth/RecoveryUnavailable.tsx', 'tests/auth-ui-live.integration.mjs'] : [])];
  writeFileSync(path.join(output, 'environment.json'), JSON.stringify({ baseline, browser: browser.version(), pgName, database, pgPort, origin, api, migrations, sourceHashes: Object.fromEntries(files.map(f => [f, createHash('sha256').update(readFileSync(f)).digest('hex')])) }, null, 2));
}, { timeout: 180000 });

after(async () => {
  await browser?.close();
  for (const child of children.reverse()) if (child.exitCode === null && child.signalCode === null) await new Promise(resolve => { child.once('exit', resolve); child.kill('SIGTERM'); });
  if (pgStarted) docker(['rm', '-f', '-v', pgName]); // Only this uniquely named disposable container/volume.
  writeFileSync(path.join(output, 'spring.log'), redact(springLog)); writeFileSync(path.join(output, 'next.log'), redact(nextLog));
  writeFileSync(path.join(output, 'observations.json'), JSON.stringify(observations, null, 2));
});

for (const [width, height] of sizes) test(`${width}x${height}: initial login, labels, invalid login, activation success/expiry, recovery and contrast`, async () => {
  const { page, ctx } = await context(width, height);
  try {
    await page.goto(origin + '/auth/login');
    await page.evaluate(() => document.fonts.ready);
    const email = page.getByPlaceholder('name@uom.lk'), password = page.locator('input[type=password]'), submit = page.getByRole('button', { name: 'Sign In', exact: true });
    const boxes = { email: await email.boundingBox(), password: await password.boundingBox(), submit: await submit.boundingBox() };
    observations.push({ width, height, initial: boxes, baseline });
    if (baseline) assert.equal(await page.locator('input').evaluateAll(fields => fields.filter(f => f.labels?.length).length), 0);
    else {
      await fits(page);
      assert.equal(await email.getAttribute('autocomplete'), 'username'); assert.equal(await password.getAttribute('autocomplete'), 'current-password');
      if ([375, 390].includes(width)) for (const box of Object.values(boxes)) assert.ok(box.y >= 0 && box.y + box.height <= height, 'Email, password and submit visible together initially');
      if (width === 320) assert.ok(boxes.email.y < 440, 'First field appears early on the smallest phone');
      if (width >= 1024) assert.ok(await page.locator('header[aria-label="CampusCore"]').evaluate(el => Math.abs(el.getBoundingClientRect().width / innerWidth - .55) < .01), 'Desktop 55/45 split preserved');
    }
    await page.evaluate(() => scrollTo(0, 0));
    await capture(page, `login-initial-${width}`, false); await capture(page, `login-full-${width}`); await contrast(page, `login-${width}`);
    if (!baseline) await labels(page, 2);
    const toggle = page.getByRole('button', { name: baseline ? 'Show' : 'Show password', exact: true });
    await toggle.click();
    if (!baseline) { assert.equal(await page.getByRole('button', { name: 'Hide password', exact: true }).getAttribute('aria-pressed'), 'true'); assert.equal(await page.locator('#login-password').getAttribute('type'), 'text'); }
    await page.getByRole('button', { name: baseline ? 'Hide' : 'Hide password', exact: true }).click();
    await email.fill(actors.get('STUDENT').email); await password.fill('incorrect-auth59-password');
    await submit.click();
    await page.getByText('Invalid email or password', { exact: true }).waitFor();
    if (!baseline) { await expectFocus(page, 'login-error'); assert.equal(await password.getAttribute('aria-invalid'), 'true'); }
    await capture(page, `login-error-${width}`); await contrast(page, `login-error-${width}`);

    const active = invitation(); await register(page, active);
    if (!baseline) { await fits(page); }
    else assert.equal(await page.locator('input').evaluateAll(fields => fields.filter(f => f.labels?.length).length), 0);
    await page.evaluate(() => scrollTo(0, 0));
    await capture(page, `activation-ready-${width}`); await contrast(page, `activation-${width}`);
    if (!baseline) await labels(page, 4);
    const chosenPassword = randomBytes(24).toString('base64url'); secrets.add(chosenPassword);
    await fillActivation(page, chosenPassword); await page.getByRole('button', { name: 'Activate Account', exact: true }).click();
    await page.waitForURL('**/auth/login?activated=true');
    if (!baseline) { await page.getByRole('status').getByText('Account activated. Sign in with your university email and password.', { exact: true }).waitFor(); assert.ok(await page.getByRole('status').evaluate(el => el === document.activeElement)); }
    assert.ok(!(await ctx.cookies()).some(cookie => cookie.name === 'campuscore_token'), 'Activation does not create an authenticated session');
    await capture(page, `activation-success-${width}`, false); await contrast(page, `activation-success-${width}`);
    const expired = invitation('STUDENT', true); await register(page, expired); await fillActivation(page, chosenPassword);
    await page.getByRole('button', { name: 'Activate Account', exact: true }).click();
    await page.getByText('Invalid, expired, or previously used invitation', { exact: true }).waitFor();
    if (!baseline) await expectFocus(page, 'activation-error');
    await capture(page, `activation-expired-${width}`); await contrast(page, `activation-expired-${width}`);

    const writes = []; page.on('request', req => { if (req.method() === 'POST') writes.push(new URL(req.url()).pathname); });
    await page.goto(origin + '/auth/forgot-password'); await capture(page, `recovery-${width}`); await contrast(page, `recovery-${width}`);
    if (baseline) {
      await page.getByRole('textbox').fill('unsent@example.test'); await page.getByRole('button', { name: 'Send Reset Link', exact: true }).click();
      await page.waitForURL('**/auth/check-inbox'); await page.getByRole('heading', { name: 'Check your inbox', exact: true }).waitFor();
    } else {
      await page.getByRole('heading', { name: 'Password recovery is unavailable', exact: true }).waitFor(); assert.equal(await page.locator('form,input').count(), 0); await fits(page);
      await page.goto(origin + '/auth/check-inbox'); await page.getByRole('heading', { name: 'Password recovery is unavailable', exact: true }).waitFor(); assert.equal(await page.getByText('Check your inbox', { exact: true }).count(), 0);
    }
    await capture(page, `check-inbox-${width}`); await contrast(page, `check-inbox-${width}`);
    assert.deepEqual(writes, [], 'Recovery does not issue or claim an email delivery');
  } finally { await ctx.close(); }
});

if (!baseline) {
  test('Keyboard-only sign-in preserves all five role destinations and private secure cookies', async () => {
    for (const role of roles) {
      const { page, ctx } = await context();
      try {
        await page.goto(origin + '/auth/login');
        await page.keyboard.press('Tab'); await expectFocus(page, 'login-identifier');
        await page.keyboard.type(actors.get(role).email); await page.keyboard.press('Tab'); await expectFocus(page, 'login-password');
        assert.ok(await page.locator('#login-password').evaluate(el => getComputedStyle(el).outlineStyle === 'solid' && parseFloat(getComputedStyle(el).outlineWidth) >= 2), 'Visible keyboard focus');
        await page.keyboard.type(actors.get(role).password); await page.keyboard.press('Tab');
        assert.equal(await page.locator(':focus').getAttribute('aria-label'), 'Show password');
        await page.keyboard.press('Tab'); assert.equal(await page.locator(':focus').textContent(), 'Sign In'); await page.keyboard.press('Enter');
        await page.waitForURL(role === 'SYSTEM_ADMIN' ? '**/admin/academic' : '**/dashboard');
        for (const name of ['campuscore_token', 'campuscore_refresh']) { const cookie = (await ctx.cookies()).find(c => c.name === name); assert.ok(cookie?.httpOnly && cookie.secure); }
      } finally { await ctx.close(); }
    }
  });

  test('Real pending sign-in disables duplicate submission and announces progress', async () => {
    const { page, ctx } = await context(320, 640);
    try {
      await page.goto(origin + '/auth/login'); await page.getByLabel('University Email', { exact: true }).fill(actors.get('STUDENT').email); await page.getByLabel('Password', { exact: true }).fill('incorrect-auth59-password');
      let writes = 0; page.on('request', r => { if (r.url().endsWith('/api/auth/login') && r.method() === 'POST') writes++; });
      await latency(ctx, page, 1500); await page.getByRole('button', { name: 'Sign In', exact: true }).click();
      const pending = page.getByRole('button', { name: 'Signing in...', exact: true }); await pending.waitFor(); assert.equal(await pending.isDisabled(), true);
      assert.equal(await page.locator('form').getAttribute('aria-busy'), 'true'); await page.getByRole('status').getByText('Signing in...', { exact: true }).waitFor();
      await page.keyboard.press('Enter'); await capture(page, 'login-pending-320'); await contrast(page, 'login-pending');
      await page.getByRole('alert').getByText('Invalid email or password', { exact: true }).waitFor(); await expectFocus(page, 'login-error'); assert.equal(writes, 1);
    } finally { await ctx.close(); }
  });

  test('Activation validates names/passwords, retains the 72-byte limit and rejects used invitations', async () => {
    const { page, ctx } = await context(375, 820);
    try {
      const invite = invitation(); await register(page, invite);
      await page.getByRole('button', { name: 'Activate Account', exact: true }).click(); await page.getByRole('alert').getByText('All fields are required.').waitFor(); await expectFocus(page, 'activation-error');
      assert.equal(await page.getByLabel('First Name', { exact: true }).getAttribute('aria-invalid'), 'true');
      await fillActivation(page, 'short'); await page.getByRole('button', { name: 'Activate Account', exact: true }).click(); await page.getByRole('alert').getByText('Password must be at least 8 characters long.').waitFor();
      await fillActivation(page, '😀'.repeat(19)); await page.getByRole('button', { name: 'Activate Account', exact: true }).click(); await page.getByRole('alert').getByText('Password is too long. Please use a shorter password.').waitFor();
      const password = randomBytes(24).toString('base64url'); secrets.add(password); await fillActivation(page, password); await page.getByLabel('Confirm Password', { exact: true }).fill('mismatch');
      await page.getByRole('button', { name: 'Activate Account', exact: true }).click(); await page.getByRole('alert').getByText('Passwords do not match.').waitFor(); await expectFocus(page, 'activation-error');
      await contrast(page, 'activation-mismatch'); await capture(page, 'activation-validation-375');
      const toggle = page.getByRole('button', { name: 'Show passwords', exact: true }); await toggle.click(); assert.equal(await page.getByRole('button', { name: 'Hide passwords', exact: true }).getAttribute('aria-pressed'), 'true');
      assert.equal(await page.locator('input[type=password]').count(), 0); await page.getByRole('button', { name: 'Hide passwords', exact: true }).click();
      await page.getByLabel('Confirm Password', { exact: true }).fill(password); await latency(ctx, page, 1500);
      await page.getByRole('button', { name: 'Activate Account', exact: true }).click(); const pending = page.getByRole('button', { name: 'Activating...', exact: true }); await pending.waitFor(); assert.equal(await pending.isDisabled(), true);
      await page.getByRole('status').getByText('Activating your account...', { exact: true }).waitFor(); await capture(page, 'activation-pending-375'); await contrast(page, 'activation-pending');
      await page.waitForURL('**/auth/login?activated=true'); await page.getByRole('status').getByText('Account activated. Sign in with your university email and password.', { exact: true }).waitFor();
      await page.keyboard.press('Tab'); await expectFocus(page, 'login-identifier'); await page.keyboard.type(invite.email); await page.keyboard.press('Tab'); await page.keyboard.type(password); await page.keyboard.press('Tab'); await page.keyboard.press('Tab'); await page.keyboard.press('Enter'); await page.waitForURL('**/dashboard');
      await ctx.clearCookies(); await register(page, invite); await fillActivation(page, password); await page.getByRole('button', { name: 'Activate Account', exact: true }).click(); await page.getByRole('alert').getByText('Invalid, expired, or previously used invitation').waitFor(); await expectFocus(page, 'activation-error');
    } finally { await ctx.close(); }
  });

  test('Missing invitation and unconfirmed logout have visible focused feedback', async () => {
    const { page, ctx } = await context(320, 640);
    try {
      await page.goto(origin + '/auth/activate'); await page.getByRole('alert').getByText('Unable to load invitation. Please reopen your invitation email.').waitFor(); await expectFocus(page, 'activation-error');
      assert.equal(await page.getByRole('button', { name: 'Activate Account', exact: true }).isDisabled(), true); await fits(page); await contrast(page, 'missing-invitation'); await capture(page, 'activation-missing-320');
      await page.getByRole('link', { name: 'Back to Sign In', exact: true }).click(); await page.waitForURL('**/auth/login');
      await page.goto(origin + '/auth/login?logout=unconfirmed'); await page.getByRole('alert').getByText('Signed out on this device. Server session revocation could not be confirmed.').waitFor(); await expectFocus(page, 'login-error'); await contrast(page, 'unconfirmed-logout');
    } finally { await ctx.close(); }
  });
  test('No uncaught Chromium errors', () => assert.deepEqual(pageErrors, []));
}
