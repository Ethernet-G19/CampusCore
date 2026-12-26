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

test('resolveZonedLocalOccurrences and zonedLocalToUtcIso handle Fall-back DST repeated hours', () => {
  const { resolveZonedLocalOccurrences, zonedLocalToUtcIso, utcIsoToZonedLocal } = load('src/lib/timezone.ts');
  // America/New_York falls back on 2027-11-07 at 02:00 (01:00-01:59 occurs twice: EDT -04:00 and EST -05:00)
  const occurrences = resolveZonedLocalOccurrences('2027-11-07T01:30', 'America/New_York');
  assert.deepEqual(occurrences, ['2027-11-07T05:30:00.000Z', '2027-11-07T06:30:00.000Z']);
  assert.equal(zonedLocalToUtcIso('2027-11-07T01:30', 'America/New_York', 'earlier'), '2027-11-07T05:30:00.000Z');
  assert.equal(zonedLocalToUtcIso('2027-11-07T01:30', 'America/New_York', 'later'), '2027-11-07T06:30:00.000Z');
  assert.equal(utcIsoToZonedLocal('2027-11-07T06:30:00Z', 'America/New_York'), '2027-11-07T01:30');
});

test('formatSlotWindow displays end date when interval crosses midnight or spans multiple days', () => {
  const { formatSlotWindow } = load('src/lib/timezone.ts');
  // 2027-02-03 09:30 Asia/Colombo (04:00Z) -> 2027-02-04 10:00 Asia/Colombo (04:30Z)
  const formatted = formatSlotWindow('2027-02-03T04:00:00Z', '2027-02-04T04:30:00Z', 'Asia/Colombo');
  assert.match(formatted, /Feb 3.*09:30/);
  assert.match(formatted, /Feb 4.*10:00/);
});

test('SlotMatcherView defines 30m default, 15/30/45/60/90/120 presets, and min=15 without step lock', () => {
  const source = readFileSync(path.resolve('src/components/slot-matcher/SlotMatcherView.tsx'), 'utf8');
  assert.match(source, /DURATION_PRESETS\s*=\s*\[15,\s*30,\s*45,\s*60,\s*90,\s*120\]/);
  assert.match(source, /useState<number>\(30\)/);
  assert.match(source, /min=\{15\}/);
  assert.match(source, /max=\{1440\}/);
  assert.doesNotMatch(source, /step=\{30\}/);
});

test('POST /api/slot-matcher/search rejects malformed minDurationMinutes with 400 and forwards valid bounds', async () => {
  const token = await signRepToken();
  const route = load('src/app/api/slot-matcher/search/route.ts');

  for (const badDuration of [30.75, '', 'abc', '30', 14, 1441]) {
    const badReq = new NextRequest('https://campus.test/api/slot-matcher/search', {
      method: 'POST',
      headers: {
        origin: 'https://campus.test',
        host: 'campus.test',
        cookie: `campuscore_token=${token}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        from: '2026-11-20T03:30:00Z',
        to: '2026-11-20T07:30:00Z',
        minDurationMinutes: badDuration,
        zoneId: 'Asia/Colombo',
      }),
    });
    const res = await route.POST(badReq);
    assert.equal(res.status, 400, `Expected 400 for minDurationMinutes=${JSON.stringify(badDuration)}`);
  }

  let capturedFetchCalls = 0;
  globalThis.fetch = async () => {
    capturedFetchCalls += 1;
    return new Response(
      JSON.stringify({ freeSlots: [], minDurationMinutes: 30, participantCount: 3 }),
      { status: 200, headers: { 'content-type': 'application/json' } }
    );
  };

  for (const validBody of [
    { from: '2026-11-20T03:30:00Z', to: '2026-11-20T07:30:00Z', zoneId: 'Asia/Colombo' },
    { from: '2026-11-20T03:30:00Z', to: '2026-11-20T07:30:00Z', minDurationMinutes: 15, zoneId: 'Asia/Colombo' },
    { from: '2026-11-20T03:30:00Z', to: '2026-11-20T07:30:00Z', minDurationMinutes: 29, zoneId: 'Asia/Colombo' },
    { from: '2026-11-20T03:30:00Z', to: '2026-11-20T07:30:00Z', minDurationMinutes: 30, zoneId: 'Asia/Colombo' },
    { from: '2026-11-20T03:30:00Z', to: '2026-11-20T07:30:00Z', minDurationMinutes: 31, zoneId: 'Asia/Colombo' },
    { from: '2026-11-20T03:30:00Z', to: '2026-11-22T03:30:00Z', minDurationMinutes: 1440, zoneId: 'Asia/Colombo' },
  ]) {
    const okReq = new NextRequest('https://campus.test/api/slot-matcher/search', {
      method: 'POST',
      headers: {
        origin: 'https://campus.test',
        host: 'campus.test',
        cookie: `campuscore_token=${token}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify(validBody),
    });
    const res = await route.POST(okReq);
    assert.equal(res.status, 200);
  }
  assert.equal(capturedFetchCalls, 6);
});

test('GET/PUT /api/slot-matcher/consent validates boolean consented and forwards authenticated requests', async () => {
  const token = await signRepToken();
  const route = load('src/app/api/slot-matcher/consent/route.ts');

  const badReq = new NextRequest('https://campus.test/api/slot-matcher/consent', {
    method: 'PUT',
    headers: {
      origin: 'https://campus.test',
      host: 'campus.test',
      cookie: `campuscore_token=${token}`,
      'content-type': 'application/json',
    },
    body: JSON.stringify({ consented: 'yes' }),
  });
  const badRes = await route.PUT(badReq);
  assert.equal(badRes.status, 400);

  let lastMethod = '';
  globalThis.fetch = async (_url, init) => {
    lastMethod = init?.method ?? '';
    return new Response(JSON.stringify({ consented: true, updatedAt: '2026-12-25T09:00:00Z' }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  };

  const getReq = new NextRequest('https://campus.test/api/slot-matcher/consent', {
    method: 'GET',
    headers: {
      origin: 'https://campus.test',
      host: 'campus.test',
      cookie: `campuscore_token=${token}`,
    },
  });
  const getRes = await route.GET(getReq);
  assert.equal(getRes.status, 200);
  assert.equal(lastMethod, 'GET');

  const putReq = new NextRequest('https://campus.test/api/slot-matcher/consent', {
    method: 'PUT',
    headers: {
      origin: 'https://campus.test',
      host: 'campus.test',
      cookie: `campuscore_token=${token}`,
      'content-type': 'application/json',
    },
    body: JSON.stringify({ consented: true }),
  });
  const putRes = await route.PUT(putReq);
  assert.equal(putRes.status, 200);
  assert.equal(lastMethod, 'PUT');
});

test('SlotMatcherView invalidates in-flight searches and guards consent reads against newer mutations', () => {
  const source = readFileSync(path.resolve('src/components/slot-matcher/SlotMatcherView.tsx'), 'utf8');
  assert.match(source, /searchSeqRef\s*=\s*useRef<number>\(0\)/);
  assert.match(source, /slotsSeqRef\s*=\s*useRef<number>\(0\)/);
  assert.match(source, /consentSeqRef\s*=\s*useRef<number>\(0\)/);
  assert.match(source, /pendingConsentWritesRef\s*=\s*useRef<number>\(0\)/);
  assert.match(source, /pendingConsentWritesRef\.current === 0 && consentReadSeq === consentSeqRef\.current/);
  assert.match(source, /consentSeqRef\.current\s*\+=\s*1[\s\S]*searchSeqRef\.current\s*\+=\s*1[\s\S]*setConsented\(updated\.consented\)/);
  assert.match(source, /searchSeqRef\.current\s*\+=\s*1[\s\S]*updateSlotMatcherConsent[\s\S]*setMatchResult\(null\)/);
  assert.match(source, /if\s*\(searchSeq\s*!==\s*searchSeqRef\.current\)\s*\{\s*return;\s*\}/);
});
