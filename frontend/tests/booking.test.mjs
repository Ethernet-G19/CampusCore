import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { randomBytes, randomUUID } from 'node:crypto';
import { SignJWT } from 'jose';

const require = createRequire(import.meta.url);
const ts = require('typescript'); const { NextRequest } = require('next/server');
const key = randomBytes(64); const originalFetch = globalThis.fetch;
process.env.JWT_SECRET = key.toString('base64'); process.env.BACKEND_URL = 'http://booking-backend.test:8080';
afterEach(() => { globalThis.fetch = originalFetch; delete globalThis[Symbol.for('campuscore.refresh-client.v1')]; });
function modules() {
  const cache = new Map();
  function load(name) {
    const filename = path.resolve(name);
    if (cache.has(filename)) return cache.get(filename).exports;
    const module = { exports: {} }; cache.set(filename, module);
    const code = ts.transpileModule(readFileSync(filename, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText;
    new Function('require', 'module', 'exports', code)((name) => {
      if (name.startsWith('@/')) return load(path.resolve('src', name.slice(2)) + '.ts');
      if (name.startsWith('.')) return load(path.resolve(path.dirname(filename), name) + '.ts');
      return require(name);
    }, module, module.exports);
    return module.exports;
  }
  return load;
}
const facultyId = randomUUID(); const facilityId = randomUUID(); const bookingId = randomUUID();
const startTime = new Date(Date.now() + 3 * 86400000).toISOString();
const endTime = new Date(Date.parse(startTime) + 3600000).toISOString();
const facility = { id: facilityId, name: 'Study room', location: 'Block A', description: null, capacity: 12, facultyId, facultyName: 'Computing', active: true };
const input = { facilityId, startTime, endTime, purpose: 'Study group' };
const booking = { ...input, id: bookingId, facilityName: facility.name, facultyId, requesterId: randomUUID(), reviewerId: null, status: 'PENDING', createdAt: new Date().toISOString(), reviewedAt: null };
const session = { displayName: 'Current user', role: 'FACULTY_ADMIN', facultyId, facultyName: 'Computing' };
const date = startTime.slice(0, 10);
const availability = { facilityId, date, zone: 'UTC', busyRanges: [{ startTime, endTime }] };
const approved = { ...booking, status: 'APPROVED', reviewerId: randomUUID(), reviewedAt: new Date().toISOString() };
const credential = (role = 'STUDENT', expiration = '1h', signingKey = key) => new SignJWT({ role: `ROLE_${role}` })
  .setProtectedHeader({ alg: 'HS512' }).setSubject('booking@test.invalid').setExpirationTime(expiration).sign(signingKey);
function request(token, { method = 'GET', body = input, origin = 'https://campus.test', headers = {}, query = '' } = {}) {
  return new NextRequest(`https://campus.test/api/bookings${query}`, { method,
    headers: { ...(token ? { cookie: `campuscore_token=${token}; unrelated=never-forward` } : {}),
      ...(method !== 'GET' ? { origin, 'Content-Type': 'application/json' } : {}), ...headers },
    ...(method !== 'GET' ? { body: JSON.stringify(body) } : {}) });
}
function privateResponse(response) {
  assert.equal(response.headers.get('cache-control'), 'no-store'); assert.equal(response.headers.get('referrer-policy'), 'no-referrer');
  assert.equal(response.headers.get('set-cookie'), null); assert.equal(response.headers.get('authorization'), null);
}
for (const role of ['SYSTEM_ADMIN', 'FACULTY_ADMIN', 'MAIN_REP', 'SUB_REP', 'STUDENT']) test(`${role}: cookie-only authenticated catalogue with safe projection`, async () => {
  const token = await credential(role);
  globalThis.fetch = async (url, options) => {
    assert.equal(url, process.env.BACKEND_URL + '/api/v1/facilities'); assert.equal(options.headers.Authorization, `Bearer ${token}`);
    assert.equal(options.headers.Cookie, undefined); assert.equal(options.cache, 'no-store'); assert.equal(options.redirect, 'manual');
    return Response.json([{ ...facility, password: 'PRIVATE', accessToken: 'PRIVATE' }], { headers: { 'Set-Cookie': 'PRIVATE', Authorization: 'PRIVATE' } });
  };
  const response = await modules()('src/app/api/facilities/route.ts').GET(request(token, { headers: { Authorization: 'untrusted browser header' } }));
  assert.equal(response.status, 200); assert.deepEqual(await response.json(), [facility]); privateResponse(response);
});
for (const kind of ['missing', 'malformed', 'expired', 'wrong signature']) test(`rejects ${kind} credential without calling Spring`, async () => {
  const token = kind === 'missing' ? null : kind === 'malformed' ? 'invalid' : await credential('STUDENT', kind === 'expired' ? '-1h' : '1h', kind === 'wrong signature' ? randomBytes(64) : key);
  globalThis.fetch = () => assert.fail('No backend call permitted');
  assert.equal((await modules()('src/lib/booking-proxy.ts').proxyBooking(request(token), 'catalogue')).status, 401);
});
for (const operation of ['request', 'createFacility', 'updateFacility', 'action']) {
  for (const kind of ['cross origin', 'missing origin', 'forged forwarded host', 'cross site']) test(`${operation} rejects ${kind}`, async () => {
    globalThis.fetch = () => assert.fail('CSRF must not reach backend');
    const headers = kind === 'cross site' ? { 'sec-fetch-site': 'cross-site' } : kind === 'forged forwarded host' ? { 'x-forwarded-host': 'attacker.test', host: 'campus.test' } : {};
    const req = request(await credential(), { method: 'POST', headers, origin: kind === 'cross origin' || kind === 'forged forwarded host' ? 'https://attacker.test' : 'https://campus.test' });
    if (kind === 'missing origin') req.headers.delete('origin');
    assert.equal((await modules()('src/lib/booking-proxy.ts').proxyBooking(req, operation, { id: facilityId, action: 'cancel' })).status, 403);
  });
}
const cases = [
  ['catalogue', 'GET', 'facilities', [facility], null, {}], ['createFacility', 'POST', 'facilities', facility, { ...facility, extra: 'strip' }, {}],
  ['updateFacility', 'PATCH', `facilities/${facilityId}`, facility, { capacity: 20, facultyId: randomUUID(), status: 'APPROVED' }, { id: facilityId }],
  ['availability', 'GET', `facilities/${facilityId}/availability?date=${date}&zone=UTC`, availability, null, { id: facilityId }],
  ['request', 'POST', 'bookings', booking, { ...input, requesterId: randomUUID(), status: 'APPROVED' }, {}],
  ['mine', 'GET', 'bookings/me', [booking], null, {}], ['pending', 'GET', 'bookings/pending', [booking], null, {}],
  ['context', 'GET', 'session', session, null, {}],
  ...['approve', 'reject', 'cancel'].map((action) => ['action', 'PATCH', `bookings/${bookingId}/${action}`, booking, { status: 'FORGED' }, { id: bookingId, action }]),
];
for (const [operation, method, endpoint, result, body, params] of cases) test(`fixed endpoint: ${method} ${endpoint}`, async () => {
  globalThis.fetch = async (url, options) => {
    assert.equal(url, process.env.BACKEND_URL + '/api/v1/' + endpoint); assert.equal(options.method, method);
    if (operation === 'request') assert.deepEqual(JSON.parse(options.body), input);
    if (operation === 'updateFacility') assert.deepEqual(JSON.parse(options.body), { capacity: 20 });
    if (operation === 'action') assert.equal(options.body, undefined);
    return Response.json(result, { status: ['request', 'createFacility'].includes(operation) ? 201 : 200 });
  };
  const response = await modules()('src/lib/booking-proxy.ts').proxyBooking(request(await credential(), { method, body, query: operation === 'availability' ? `?date=${date}&zone=UTC&facultyId=untrusted` : '?url=https://attacker.test' }), operation, params);
  assert.equal(response.status, ['request', 'createFacility'].includes(operation) ? 201 : 200); assert.deepEqual(await response.json(), result); privateResponse(response);
});
for (const query of ['', '?date=2026-02-30', `?date=${date}&date=${date}`, `?date=${date}&zone=invalid/zone`, `?date=${date}&zone=UTC&zone=UTC`]) test(`rejects ambiguous or invalid availability ${query}`, async () => {
  globalThis.fetch = () => assert.fail('Invalid query must not reach backend');
  assert.equal((await modules()('src/lib/booking-proxy.ts').proxyBooking(request(await credential(), { query }), 'availability', { id: facilityId })).status, 400);
});
for (const id of ['../auth', 'not-a-uuid', 'https://attacker.test', `${facilityId}/approve`]) test(`rejects path injection ${id}`, async () => {
  globalThis.fetch = () => assert.fail('Invalid identifier must not be forwarded');
  assert.equal((await modules()('src/lib/booking-proxy.ts').proxyBooking(request(await credential(), { method: 'PATCH' }), 'action', { id, action: 'cancel' })).status, 400);
});
test('catch-all routes accept only documented path shapes', async () => {
  const load = modules(); globalThis.fetch = () => assert.fail('Unknown path must not be forwarded');
  const route = load('src/app/api/bookings/[...path]/route.ts');
  assert.equal((await route.GET(request(null), { params: { path: ['context', 'extra'] } })).status, 404);
  assert.equal((await route.PATCH(request(null), { params: { path: ['one'] } })).status, 404);
  assert.equal((await load('src/app/api/facilities/[...path]/route.ts').GET(request(null), { params: { path: ['unknown'] } })).status, 404);
});
for (const body of [{ ...input, purpose: ' ' }, { ...input, startTime: endTime, endTime: startTime }, { ...input, endTime: startTime }, { ...input, startTime: '2000-01-01T00:00:00Z' }, {}]) test(`invalid booking input ${JSON.stringify(body)}`, async () => {
  globalThis.fetch = () => assert.fail('Invalid body must not reach backend');
  assert.equal((await modules()('src/lib/booking-proxy.ts').proxyBooking(request(await credential(), { method: 'POST', body }), 'request')).status, 400);
});
test('bad JSON and media type are rejected locally', async () => {
  const proxy = modules()('src/lib/booking-proxy.ts').proxyBooking; const token = await credential();
  globalThis.fetch = () => assert.fail('Invalid body must not be forwarded');
  const req = new NextRequest('https://campus.test/api/bookings', { method: 'POST', body: '{', headers: { cookie: `campuscore_token=${token}`, origin: 'https://campus.test', 'content-type': 'application/json' } });
  assert.equal((await proxy(req, 'request')).status, 400);
  assert.equal((await proxy(request(token, { method: 'POST', headers: { 'content-type': 'text/plain' } }), 'request')).status, 415);
});
for (const status of [400, 401, 403, 404, 409, 429, 500]) test(`backend ${status} is safely bounded`, async () => {
  globalThis.fetch = async () => Response.json({ message: 'PRIVATE SQL credentials', accessToken: 'PRIVATE', details: ['PRIVATE'] }, { status });
  const response = await modules()('src/lib/booking-proxy.ts').proxyBooking(request(await credential()), 'catalogue');
  assert.equal(response.status, status === 500 ? 503 : status); assert.ok(!JSON.stringify(await response.json()).includes('PRIVATE')); privateResponse(response);
});
test('genuine conflict message survives without SQL detail', async () => {
  const message = 'The facility already has an approved booking in this time range';
  globalThis.fetch = async () => Response.json({ message, details: ['PRIVATE SQL'] }, { status: 409 });
  const response = await modules()('src/lib/booking-proxy.ts').proxyBooking(request(await credential(), { method: 'PATCH' }), 'action', { id: bookingId, action: 'approve' });
  assert.equal(response.status, 409); assert.equal((await response.json()).message, message);
});
for (const result of [{ ...booking, status: 'OTHER' }, { ...booking, endTime: startTime }, { ...booking, requesterId: 'invalid' }, approved && { ...approved, reviewedAt: null }]) test(`malformed upstream booking is rejected ${JSON.stringify(result)}`, async () => {
  globalThis.fetch = async () => Response.json([result]);
  assert.equal((await modules()('src/lib/booking-proxy.ts').proxyBooking(request(await credential()), 'mine')).status, 502);
});
test('redirects, wrong success statuses and network failure are not relayed', async () => {
  const proxy = modules()('src/lib/booking-proxy.ts').proxyBooking; const token = await credential();
  globalThis.fetch = async () => new Response(null, { status: 302, headers: { Location: 'https://attacker.test' } });
  assert.equal((await proxy(request(token), 'catalogue')).status, 502);
  globalThis.fetch = async () => Response.json([facility], { status: 201 });
  assert.equal((await proxy(request(token), 'catalogue')).status, 502);
  globalThis.fetch = async () => { throw Error('PRIVATE network details'); };
  assert.equal((await proxy(request(token), 'catalogue')).status, 503);
});
test('mismatched availability cannot replace the selected facility or date', async () => {
  globalThis.fetch = async () => Response.json({ ...availability, facilityId: randomUUID() });
  assert.equal((await modules()('src/lib/booking-proxy.ts').proxyBooking(request(await credential(), { query: `?date=${date}` }), 'availability', { id: facilityId })).status, 502);
});
test('response contracts remove nested and top-level credential properties', () => {
  const c = modules()('src/lib/booking-contract.ts');
  assert.deepEqual(c.parseBooking({ ...booking, accessToken: 'PRIVATE', requester: { password: 'PRIVATE' } }), booking);
  assert.deepEqual(c.parseAvailability({ ...availability, password: 'PRIVATE', busyRanges: [{ startTime, endTime, purpose: 'PRIVATE', accessToken: 'PRIVATE' }] }), availability);
});
test('microsecond positive intervals survive response validation', () => {
  const c = modules()('src/lib/booking-contract.ts'); const base = startTime.replace(/\.\d+Z$/, '');
  assert.ok(c.parseBooking({ ...booking, startTime: `${base}.000001Z`, endTime: `${base}.000002Z` }));
});
test('local time input rejects nonexistent DST times and round-trips valid local time', () => {
  const old = process.env.TZ; process.env.TZ = 'America/New_York';
  try {
    const c = modules()('src/lib/booking-contract.ts'); const year = new Date().getFullYear() + 1;
    const first = new Date(Date.UTC(year, 2, 1)); const day = 1 + (7 - first.getUTCDay()) % 7 + 7;
    const date = `${year}-03-${String(day).padStart(2, '0')}`;
    assert.equal(c.localBookingInput(facilityId, `${date}T02:30`, `${date}T04:30`, 'Study'), null);
    const input = c.localBookingInput(facilityId, `${date}T03:30`, `${date}T04:30`, 'Study');
    assert.ok(input); assert.equal(c.localDateTimeInput(new Date(input.startTime)), `${date}T03:30`);
  } finally { if (old === undefined) delete process.env.TZ; else process.env.TZ = old; }
});
for (const role of ['SYSTEM_ADMIN', 'FACULTY_ADMIN', 'MAIN_REP', 'SUB_REP', 'STUDENT']) test(`live context controls ${role} review affordance`, () => {
  const c = modules()('src/lib/booking-contract.ts'); assert.equal(c.canReviewBookings({ ...session, role }), ['SYSTEM_ADMIN', 'FACULTY_ADMIN', 'MAIN_REP'].includes(role));
  assert.equal(c.canReviewBookings({ ...session, role: 'FACULTY_ADMIN', facultyId: null, facultyName: null }), false);
});
test('service renews once, retries once, and never supplies a browser Bearer header', async () => {
  const svc = modules()('src/services/bookingService.ts'); const calls = [];
  globalThis.fetch = async (url, options) => {
    calls.push(url); assert.equal(options.credentials, 'same-origin'); assert.equal(options.headers?.Authorization, undefined);
    if (url === '/api/auth/refresh') return Response.json({ success: true });
    return calls.length === 1 ? Response.json({}, { status: 401 }) : Response.json([facility]);
  };
  assert.deepEqual(await svc.getFacilities(), [facility]); assert.deepEqual(calls, ['/api/facilities', '/api/auth/refresh', '/api/facilities']);
});
test('concurrent late 401 reuses completed cookie renewal', async () => {
  const svc = modules()('src/services/bookingService.ts'); let renewals = 0; let facilityCalls = 0; let mineCalls = 0; let release;
  const late = new Promise((resolve) => { release = resolve; });
  globalThis.fetch = async (url) => {
    if (url === '/api/auth/refresh') { renewals++; return Response.json({ success: true }); }
    if (url === '/api/facilities') return ++facilityCalls === 1 ? Response.json({}, { status: 401 }) : Response.json([facility]);
    return ++mineCalls === 1 ? late : Response.json([booking]);
  };
  const a = svc.getFacilities(); const b = svc.getMyBookings(); await a;
  release(Response.json({}, { status: 401 })); await b; assert.equal(renewals, 1);
});
for (const status of [403, 409]) test(`service does not refresh or retry ${status}`, async () => {
  const svc = modules()('src/services/bookingService.ts'); let calls = 0;
  globalThis.fetch = async () => { calls++; return Response.json({ message: 'Denied' }, { status }); };
  await assert.rejects(svc.changeBooking(bookingId, 'approve'), (error) => error.status === status); assert.equal(calls, 1);
});
test('service stops after one retry of a persistent 401', async () => {
  const svc = modules()('src/services/bookingService.ts'); let calls = 0;
  globalThis.fetch = async (url) => { calls++; return Response.json({}, { status: url === '/api/auth/refresh' ? 200 : 401 }); };
  await assert.rejects(svc.getFacilities(), (error) => error.status === 401); assert.equal(calls, 3);
});
test('uncertain mutation network failure is never automatically retried', async () => {
  const svc = modules()('src/services/bookingService.ts'); let calls = 0;
  globalThis.fetch = async () => { calls++; throw Error('network'); };
  await assert.rejects(svc.requestBooking(input)); assert.equal(calls, 1);
});

for (const [offset, expired] of [[-1, true], [0, true], [1, false]]) test(`pending expiry boundary ${offset}ms`, () => {
  const c = modules()('src/lib/booking-contract.ts'); const now = Date.now();
  assert.equal(c.isExpiredPendingBooking({ ...booking, startTime: new Date(now + offset).toISOString() }, now), expired);
  assert.equal(c.isExpiredPendingBooking({ ...approved, startTime: new Date(now - 1).toISOString() }, now), false);
});
for (const status of [400, 401, 403, 404, 409, 415]) test(`deterministic ${status} failure does not suggest retry`, () => {
  const load = modules(); const { ApiError } = load('src/services/api.ts'); const feedback = load('src/lib/booking-feedback.ts');
  const result = feedback.bookingFailureFeedback(new ApiError(status, 'Validation', 'Start time must be in the future'));
  assert.equal(feedback.canRetryBookingFailure(result), false); assert.equal(result.message, 'Start time must be in the future');
});
test('uncertain mutation feedback asks to check saved state before retrying', () => {
  const load = modules(); const { ApiError } = load('src/services/api.ts'); const feedback = load('src/lib/booking-feedback.ts');
  const result = feedback.bookingFailureFeedback(new ApiError(0, 'Connection', 'Please retry.'), true);
  assert.match(result.message, /check whether the change was saved/); assert.doesNotMatch(result.message, /retry/i);
  assert.equal(feedback.canRetryBookingFailure({ status: 503, message: 'Unavailable' }), true);
});
test('review response projects only the requester display name', async () => {
  globalThis.fetch = async () => Response.json([{ ...booking, requesterName: 'Amal Perera', email: 'PRIVATE', requester: { password: 'PRIVATE' } }]);
  const response = await modules()('src/lib/booking-proxy.ts').proxyBooking(request(await credential('FACULTY_ADMIN')), 'pending');
  assert.deepEqual(await response.json(), [{ ...booking, requesterName: 'Amal Perera' }]);
});
test('personal response strips an unsolicited requester name', async () => {
  globalThis.fetch = async () => Response.json([{ ...booking, requesterName: 'PRIVATE NAME' }]);
  const response = await modules()('src/lib/booking-proxy.ts').proxyBooking(request(await credential()), 'mine');
  assert.deepEqual(await response.json(), [booking]);
});
for (const requesterName of ['', ' '.repeat(5), 'x'.repeat(512), { email: 'PRIVATE' }]) test(`rejects invalid review display name ${typeof requesterName}`, () => {
  assert.equal(modules()('src/lib/booking-contract.ts').parseBooking({ ...booking, requesterName }), null);
});
