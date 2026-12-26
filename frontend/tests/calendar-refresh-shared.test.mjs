import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ts = require('typescript');
const originalFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = originalFetch;
  delete globalThis[Symbol.for('campuscore.refresh-client.v1')];
});

function loadClients() {
  const cache = new Map();
  function load(file) {
    file = path.resolve(file);
    if (cache.has(file)) return cache.get(file).exports;
    const m = { exports: {} };
    cache.set(file, m);
    const code = ts.transpileModule(readFileSync(file, 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
    }).outputText;
    new Function('require', 'module', 'exports', code)(
      (name) =>
        name.startsWith('@/')
          ? load('src/' + name.slice(2) + '.ts')
          : name.startsWith('.')
          ? load(path.resolve(path.dirname(file), name) + '.ts')
          : require(name),
      m,
      m.exports
    );
    return m.exports;
  }
  return {
    calendar: load('src/services/calendarService.ts'),
    notices: load('src/services/noticeService.ts'),
  };
}

function okResponse(url) {
  if (url.includes('/api/notices/context')) {
    return Response.json({
      displayName: 'Test Student',
      role: 'STUDENT',
      facultyId: null,
      facultyName: null,
      faculties: [],
    });
  }
  if (url.includes('/api/calendar/context')) {
    return Response.json({
      displayName: 'Test Student',
      role: 'STUDENT',
      canCreateEvents: false,
      allowedScopes: [],
      facultyId: null,
      facultyName: null,
      degreeId: null,
      degreeName: null,
      batchId: null,
      batchName: null,
      faculties: [],
      degrees: [],
      batches: [],
    });
  }
  return Response.json([]);
}

test('simultaneous 401 responses across Calendar and Noticeboard coalesce into 1 refresh and all recover', async () => {
  const { calendar, notices } = loadClients();
  const seenUrls = new Set();
  let refreshCount = 0;

  globalThis.fetch = async (url, options) => {
    assert.equal(options.credentials, 'same-origin');
    assert.equal(options.cache, 'no-store');
    if (url === '/api/auth/refresh') {
      refreshCount += 1;
      await new Promise((resolve) => setTimeout(resolve, 10));
      return Response.json({});
    }
    if (!seenUrls.has(url)) {
      seenUrls.add(url);
      return Response.json({}, { status: 401 });
    }
    return okResponse(String(url));
  };

  const results = await Promise.allSettled([
    notices.getNoticeContext(),
    notices.getNotices(),
    calendar.getCalendarContext(),
    calendar.getCalendarEvents('2026-12-01T00:00:00Z', '2026-12-31T23:59:59Z'),
    calendar.getMyBusySlots(),
  ]);

  assert.equal(refreshCount, 1);
  assert.equal(results.filter((r) => r.status === 'rejected').length, 0);
});

test('searchFreeSlots defaults to 30, accepts presets/custom >= 15, and rejects invalid durations', async () => {
  const { calendar } = loadClients();
  let fetchCalled = false;

  globalThis.fetch = async (_url, options) => {
    fetchCalled = true;
    const body = JSON.parse(options.body);
    return Response.json({
      batchId: '33333333-3333-3333-3333-333333333333',
      windowStart: '2026-12-07T02:30:00Z',
      windowEnd: '2026-12-07T11:30:00Z',
      zoneId: 'Asia/Colombo',
      minDurationMinutes: body.minDurationMinutes,
      participantCount: 4,
      statusNote: 'Aggregated common free windows across active batch participants.',
      freeSlots: [],
    });
  };

  for (const invalid of [14, 1441, Number.NaN]) {
    fetchCalled = false;
    await assert.rejects(
      calendar.searchFreeSlots({
        from: '2026-12-07T02:30:00Z',
        to: '2026-12-07T11:30:00Z',
        minDurationMinutes: invalid,
        zoneId: 'Asia/Colombo',
      }),
      (err) => err.status === 400
    );
    assert.equal(fetchCalled, false);
  }

  // Omitted minDurationMinutes defaults to 30
  const defaulted = await calendar.searchFreeSlots({
    from: '2026-12-07T02:30:00Z',
    to: '2026-12-07T11:30:00Z',
    zoneId: 'Asia/Colombo',
  });
  assert.equal(fetchCalled, true);
  assert.equal(defaulted.minDurationMinutes, 30);

  // Presets (15, 30, 45, 60, 90, 120) and custom values (29, 31) are accepted
  for (const mins of [15, 29, 30, 31, 45, 60, 90, 120]) {
    fetchCalled = false;
    const ok = await calendar.searchFreeSlots({
      from: '2026-12-07T02:30:00Z',
      to: '2026-12-07T11:30:00Z',
      minDurationMinutes: mins,
      zoneId: 'Asia/Colombo',
    });
    assert.equal(fetchCalled, true);
    assert.equal(ok.minDurationMinutes, mins);
  }
});
