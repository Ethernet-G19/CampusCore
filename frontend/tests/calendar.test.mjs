import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { randomBytes } from 'node:crypto';
import { SignJWT } from 'jose';

const require = createRequire(import.meta.url);
const ts = require('typescript');
const { NextRequest } = require('next/server');
const key = randomBytes(64);
process.env.JWT_SECRET = key.toString('base64');
const originalFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = originalFetch;
  process.env.JWT_SECRET = key.toString('base64');
});

function load(relativePath) {
  const cache = new Map();
  function moduleAt(filename) {
    if (cache.has(filename)) return cache.get(filename).exports;
    const module = { exports: {} };
    cache.set(filename, module);
    const code = ts.transpileModule(readFileSync(filename, 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
    }).outputText;
    new Function('require', 'module', 'exports', code)(
      (name) => {
        if (name.startsWith('.')) return moduleAt(path.resolve(path.dirname(filename), name) + '.ts');
        if (name.startsWith('@/')) return moduleAt(path.resolve('src', name.slice(2)) + '.ts');
        return require(name);
      },
      module,
      module.exports
    );
    return module.exports;
  }
  return moduleAt(path.resolve(relativePath));
}

async function signRepToken() {
  return new SignJWT({ role: 'ROLE_MAIN_REP' })
    .setProtectedHeader({ alg: 'HS512' })
    .setSubject('rep@example.test')
    .setExpirationTime('2h')
    .sign(key);
}

test('normalizeBackendOrigin strips trailing slashes and /api/v1 suffix', () => {
  const { normalizeBackendOrigin } = load('src/lib/session.ts');
  assert.equal(normalizeBackendOrigin('http://localhost:8080'), 'http://localhost:8080');
  assert.equal(normalizeBackendOrigin('http://localhost:8080/'), 'http://localhost:8080');
  assert.equal(normalizeBackendOrigin('http://localhost:8080/api/v1'), 'http://localhost:8080');
  assert.equal(normalizeBackendOrigin('http://localhost:8080/api/v1/'), 'http://localhost:8080');
});

test('zonedLocalToUtcIso and utcIsoToZonedLocal convert Asia/Colombo accurately regardless of browser TZ', () => {
  const { zonedLocalToUtcIso, utcIsoToZonedLocal } = load('src/lib/timezone.ts');
  const utcIso = zonedLocalToUtcIso('2026-12-01T09:00', 'Asia/Colombo');
  assert.equal(utcIso, '2026-12-01T03:30:00.000Z');
  assert.equal(utcIsoToZonedLocal(utcIso, 'Asia/Colombo'), '2026-12-01T09:00');
});

test('eachZonedDayKeyInRange spans overnight and multi-day events in target timezone', () => {
  const { eachZonedDayKeyInRange } = load('src/lib/timezone.ts');
  // 2026-12-01 22:00 Asia/Colombo (16:30Z) to 2026-12-03 02:00 Asia/Colombo (2026-12-02T20:30Z)
  const days = eachZonedDayKeyInRange('2026-12-01T16:30:00Z', '2026-12-02T20:30:00Z', 'Asia/Colombo');
  assert.deepEqual(days, ['2026-12-01', '2026-12-02', '2026-12-03']);
});

test('PUT /api/calendar/events/[id] enforces application/json content-type and forwards valid updates', async () => {
  const token = await signRepToken();
  const eventId = '11111111-1111-1111-1111-111111111111';
  const route = load('src/app/api/calendar/events/[id]/route.ts');

  const badTypeReq = new NextRequest(`https://campus.test/api/calendar/events/${eventId}`, {
    method: 'PUT',
    headers: {
      origin: 'https://campus.test',
      host: 'campus.test',
      cookie: `campuscore_token=${token}`,
      'content-type': 'text/plain',
    },
    body: '{}',
  });
  const badRes = await route.PUT(badTypeReq, { params: Promise.resolve({ id: eventId }) });
  assert.equal(badRes.status, 415);

  globalThis.fetch = async (url, init) => {
    assert(String(url).endsWith(`/api/v1/calendar/events/${eventId}`));
    assert.equal(init.method, 'PUT');
    return Response.json({ id: eventId, title: 'Updated' }, { status: 200 });
  };

  const goodReq = new NextRequest(`https://campus.test/api/calendar/events/${eventId}`, {
    method: 'PUT',
    headers: {
      origin: 'https://campus.test',
      host: 'campus.test',
      cookie: `campuscore_token=${token}`,
      'content-type': 'application/json',
    },
    body: JSON.stringify({ title: 'Updated' }),
  });
  const goodRes = await route.PUT(goodReq, { params: Promise.resolve({ id: eventId }) });
  assert.equal(goodRes.status, 200);
});

test('zonedLocalToUtcIso rejects nonexistent local times during DST spring-forward gap', () => {
  const { zonedLocalToUtcIso } = load('src/lib/timezone.ts');
  // America/New_York springs forward on 2026-03-08 from 01:59 to 03:00
  assert.equal(zonedLocalToUtcIso('2026-03-08T02:30', 'America/New_York'), null);
  assert.equal(zonedLocalToUtcIso('2026-03-08T03:30', 'America/New_York'), '2026-03-08T07:30:00.000Z');
});

test('getZonedFetchRange and getZonedWeekKeys keep Monday 00:30 Asia/Colombo in Monday-start Week view', () => {
  const { getZonedFetchRange, getZonedWeekKeys, zonedDateKey } = load('src/lib/timezone.ts');
  // 2026-12-20T19:00:00Z is Monday 2026-12-21T00:30+05:30 in Asia/Colombo
  const mondayColomboKey = zonedDateKey('2026-12-20T19:00:00Z', 'Asia/Colombo');
  assert.equal(mondayColomboKey, '2026-12-21');

  const weekKeys = getZonedWeekKeys(mondayColomboKey);
  assert.equal(weekKeys[0], '2026-12-21');
  assert.equal(weekKeys[6], '2026-12-27');

  const range = getZonedFetchRange(mondayColomboKey, 'WEEK', 'Asia/Colombo');
  assert.equal(range.from, '2026-12-20T18:30:00.000Z');
  assert.equal(range.to, '2026-12-27T18:29:59.999Z');
});
