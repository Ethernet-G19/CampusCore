// Production Next UI and Chromium. External Spring HTTP is a controlled fixture;
// real Spring/PostgreSQL authorization and concurrency are tested by SlotMatcherPostgresIntegrationTest.
import { before, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import { setTimeout as pause } from 'node:timers/promises';
import { SignJWT, jwtVerify } from 'jose';

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
const key = randomBytes(64);
const accounts = new Map();
const batchId = randomUUID();
let backend, next, browser, origin;
let serverLog = '';

function signal() {
  let resolve;
  const promise = new Promise((done) => { resolve = done; });
  return { promise, resolve };
}

const listening = (server) => new Promise((resolve, reject) => {
  server.once('error', reject);
  server.listen(0, '127.0.0.1', () => resolve(server.address().port));
});

before(async () => {
  backend = createServer(async (req, res) => {
    const reply = (status, data) => {
      res.writeHead(status, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(data));
    };
    try {
      const { payload } = await jwtVerify((req.headers.authorization || '').replace(/^Bearer /, ''), key);
      const actor = accounts.get(payload.sub);
      if (!actor) return reply(401, {});
      const url = new URL(req.url, 'http://fixture.test');

      if (url.pathname === '/api/v1/session') {
        return reply(200, {
          displayName: 'Slot Tester',
          role: actor.role,
          facultyId: randomUUID(),
          facultyName: 'Computing',
        });
      }

      if (url.pathname === '/api/v1/slot-matcher/my-slots' && req.method === 'GET') {
        return reply(200, actor.slots);
      }

      if (url.pathname === '/api/v1/slot-matcher/consent' && req.method === 'GET') {
        const idx = actor.getConsentCalls++;
        if (idx === actor.holdGetAtCall) {
          const snapshot = { consented: actor.consented, updatedAt: actor.updatedAt };
          actor.getGate.arrived.resolve();
          await actor.getGate.release.promise;
          return reply(200, snapshot);
        }
        return reply(200, { consented: actor.consented, updatedAt: actor.updatedAt });
      }

      if (url.pathname === '/api/v1/slot-matcher/consent' && req.method === 'PUT') {
        let raw = '';
        for await (const chunk of req) raw += chunk;
        const body = JSON.parse(raw);
        actor.putBodies.push(body);
        if (actor.holdPutOnce) {
          actor.holdPutOnce = false;
          actor.putGate.arrived.resolve();
          await actor.putGate.release.promise;
        }
        if (actor.failNextPut) {
          actor.failNextPut = false;
          return reply(500, { message: 'Temporary consent error' });
        }
        actor.consented = Boolean(body.consented);
        actor.updatedAt = new Date().toISOString();
        return reply(200, { consented: actor.consented, updatedAt: actor.updatedAt });
      }

      if (url.pathname === '/api/v1/slot-matcher/search' && req.method === 'POST') {
        let raw = '';
        for await (const chunk of req) raw += chunk;
        const body = JSON.parse(raw);
        if (actor.holdSearchOnce) {
          actor.holdSearchOnce = false;
          actor.searchGate.arrived.resolve();
          await actor.searchGate.release.promise;
        }
        return reply(200, {
          batchId,
          windowStart: body.from,
          windowEnd: body.to,
          zoneId: body.zoneId || 'Asia/Colombo',
          minDurationMinutes: body.minDurationMinutes ?? 30,
          participantCount: 3,
          statusNote: 'Aggregated common free windows across active batch participants.',
          freeSlots: [
            { startTime: '2026-11-20T03:30:00Z', endTime: '2026-11-20T04:00:00Z', durationMinutes: 30 },
            { startTime: '2026-11-20T05:30:00Z', endTime: '2026-11-20T06:15:00Z', durationMinutes: 45 },
          ],
        });
      }

      return reply(404, {});
    } catch {
      return reply(401, {});
    }
  });

  const backendPort = await listening(backend);
  const reserve = createServer();
  const port = await listening(reserve);
  await new Promise((resolve) => reserve.close(resolve));
  origin = `http://127.0.0.1:${port}`;

  next = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '-H', '127.0.0.1', '-p', String(port)], {
    env: { ...process.env, BACKEND_URL: `http://127.0.0.1:${backendPort}`, JWT_SECRET: key.toString('base64'), NEXT_TELEMETRY_DISABLED: '1' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  next.stdout.on('data', (chunk) => { serverLog += chunk; });
  next.stderr.on('data', (chunk) => { serverLog += chunk; });

  let ready = false;
  for (let i = 0; i < 100; i++) {
    try { ready = (await fetch(origin + '/dashboard/slot-matcher', { redirect: 'manual' })).status === 307; } catch { /* starting */ }
    if (ready) break;
    if (next.exitCode !== null) throw Error('Next failed: ' + serverLog);
    await pause(100);
  }
  assert.ok(ready, 'Build the production UI before running browser tests');
  browser = await chromium.launch({
    headless: true,
    ...(process.env.PLAYWRIGHT_EXECUTABLE_PATH ? { executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH } : {}),
  });
});

after(async () => {
  await browser?.close();
  if (next && next.exitCode === null) await new Promise((resolve) => { next.once('exit', resolve); next.kill('SIGTERM'); });
  if (backend) await new Promise((resolve) => backend.close(resolve));
});

async function openSlotMatcher(t, initialConsented) {
  const actor = {
    id: randomUUID(),
    role: 'STUDENT',
    consented: initialConsented,
    updatedAt: initialConsented ? '2026-12-26T08:00:00Z' : null,
    slots: [],
    getConsentCalls: 0,
    holdGetAtCall: -1,
    holdPutOnce: false,
    holdSearchOnce: false,
    failNextPut: false,
    putBodies: [],
    getGate: { arrived: signal(), release: signal() },
    putGate: { arrived: signal(), release: signal() },
    searchGate: { arrived: signal(), release: signal() },
  };
  accounts.set(actor.id, actor);
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, timezoneId: 'Asia/Colombo' });
  const token = await new SignJWT({ role: 'ROLE_STUDENT' })
    .setProtectedHeader({ alg: 'HS512' })
    .setSubject(actor.id)
    .setExpirationTime('1h')
    .sign(key);
  await context.addCookies([{ name: 'campuscore_token', value: token, url: origin, httpOnly: true, sameSite: 'Lax' }]);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  t.after(async () => {
    await context.close();
    accounts.delete(actor.id);
    assert.deepEqual(errors, []);
  });
  await page.goto(origin + '/dashboard/slot-matcher');
  await page.getByText(initialConsented ? 'Opted In' : 'Not Participating', { exact: true }).waitFor({ state: 'visible' });
  const toggleBtn = page.getByRole('button', { name: initialConsented ? 'Withdraw Participation' : 'Enable Participation', exact: true });
  await toggleBtn.waitFor({ state: 'visible' });
  await page.getByRole('button', { name: 'Refresh Availability', exact: true }).waitFor({ state: 'visible' });
  while (await toggleBtn.isDisabled()) {
    await pause(25);
  }
  return { page, actor };
}

test('pending Refresh Availability during withdrawal cannot revert displayed consent or next action', async (t) => {
  const { page, actor } = await openSlotMatcher(t, true);

  actor.holdPutOnce = true;
  actor.holdGetAtCall = 1; // initial mount was 0; Refresh click is call 1

  await page.getByRole('button', { name: 'Withdraw Participation', exact: true }).click();
  await actor.putGate.arrived.promise;

  await page.getByRole('button', { name: 'Refresh Availability', exact: true }).click();
  await actor.getGate.arrived.promise;

  // Release PUT (withdrawal completes -> consented: false) BEFORE releasing earlier GET (consented: true)
  actor.putGate.release.resolve();
  await page.getByText('Not Participating', { exact: true }).waitFor({ state: 'visible' });

  actor.getGate.release.resolve();
  await page.getByRole('button', { name: 'Refresh Availability', exact: true }).waitFor({ state: 'visible' });

  // Earlier GET must not flip UI back to Opted In; next click must send consented: true
  await page.getByText('Not Participating', { exact: true }).waitFor({ state: 'visible' });
  const enableBtn = page.getByRole('button', { name: 'Enable Participation', exact: true });
  await enableBtn.waitFor({ state: 'visible' });
  await enableBtn.click();
  await page.getByText('Opted In', { exact: true }).waitFor({ state: 'visible' });
  assert.deepEqual(actor.putBodies, [{ consented: false }, { consented: true }]);
});

test('pending Refresh Availability during opt-in cannot revert displayed consent or next action', async (t) => {
  const { page, actor } = await openSlotMatcher(t, false);

  actor.holdPutOnce = true;
  actor.holdGetAtCall = 1;

  await page.getByRole('button', { name: 'Enable Participation', exact: true }).click();
  await actor.putGate.arrived.promise;

  await page.getByRole('button', { name: 'Refresh Availability', exact: true }).click();
  await actor.getGate.arrived.promise;

  actor.putGate.release.resolve();
  await page.getByText('Opted In', { exact: true }).waitFor({ state: 'visible' });

  actor.getGate.release.resolve();
  await page.getByRole('button', { name: 'Refresh Availability', exact: true }).waitFor({ state: 'visible' });

  await page.getByText('Opted In', { exact: true }).waitFor({ state: 'visible' });
  const withdrawBtn = page.getByRole('button', { name: 'Withdraw Participation', exact: true });
  await withdrawBtn.waitFor({ state: 'visible' });
  await withdrawBtn.click();
  await page.getByText('Not Participating', { exact: true }).waitFor({ state: 'visible' });
  assert.deepEqual(actor.putBodies, [{ consented: true }, { consented: false }]);
});

test('failed consent write preserves state and completed results; in-flight search after withdrawal is discarded', async (t) => {
  const { page, actor } = await openSlotMatcher(t, true);

  await page.getByRole('button', { name: 'Search Free Slots', exact: true }).click();
  await page.getByText('2 free slots', { exact: true }).waitFor({ state: 'visible' });

  // Failed consent write must preserve Opted In, Withdraw button, and completed results
  actor.failNextPut = true;
  await page.getByRole('button', { name: 'Withdraw Participation', exact: true }).click();
  await page.getByText('Opted In', { exact: true }).waitFor({ state: 'visible' });
  await page.getByText('2 free slots', { exact: true }).waitFor({ state: 'visible' });

  // In-flight search resolving after successful withdrawal must be discarded
  actor.holdSearchOnce = true;
  await page.getByRole('button', { name: 'Search Free Slots', exact: true }).click();
  await actor.searchGate.arrived.promise;
  await page.getByRole('button', { name: 'Withdraw Participation', exact: true }).click();
  await page.getByText('Not Participating', { exact: true }).waitFor({ state: 'visible' });
  actor.searchGate.release.resolve();
  await pause(150);
  await page.getByText('No search run yet', { exact: true }).waitFor({ state: 'visible' });
  assert.equal(await page.getByText('2 free slots', { exact: true }).count(), 0);
});
