import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ts = require('typescript');
const originalFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = originalFetch; });

// Same TS execution convention as notice.test.mjs.
function modules() {
  const cache = new Map();
  function load(relativePath) {
    const filename = path.resolve(relativePath);
    if (cache.has(filename)) return cache.get(filename).exports;
    const module = { exports: {} };
    cache.set(filename, module);
    const code = ts.transpileModule(readFileSync(filename, 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
    }).outputText;
    new Function('require', 'module', 'exports', code)((name) => {
      if (name.startsWith('@/')) return load(path.resolve('src', name.slice(2)) + '.ts');
      if (name.startsWith('.')) return load(path.resolve(path.dirname(filename), name) + '.ts');
      return require(name);
    }, module, module.exports);
    return module.exports;
  }
  return load;
}

const pollId = '11111111-1111-4111-8111-111111111111';

test('a notice 401 and a poll 401 at the same time cause exactly one refresh call', async () => {
  let refreshCalls = 0;
  const seen = new Map();
  globalThis.fetch = async (url) => {
    const target = String(url);
    if (target === '/api/auth/refresh') {
      refreshCalls += 1;
      await new Promise((resolve) => setTimeout(resolve, 30));
      return new Response('{}', { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    const count = (seen.get(target) || 0) + 1;
    seen.set(target, count);
    if (count === 1) return new Response('{}', { status: 401, headers: { 'Content-Type': 'application/json' } });
    return new Response('[]', { status: 200, headers: { 'Content-Type': 'application/json' } });
  };

  const load = modules();
  const noticeService = load('src/services/noticeService.ts');
  const pollService = load('src/services/pollService.ts');

  // The retried responses may fail contract parsing (502); only the refresh count matters here.
  await Promise.allSettled([noticeService.getNotices(), pollService.getPollResults(pollId)]);

  assert.equal(refreshCalls, 1, 'both services must share one refresh');
  assert.equal(seen.get('/api/notices'), 2, 'the notice request is retried once');
  assert.equal(seen.get(`/api/polls/${pollId}/results`), 2, 'the poll request is retried once');
});

test('neither service keeps its own refresh state', () => {
  for (const file of ['src/services/noticeService.ts', 'src/services/pollService.ts']) {
    const source = readFileSync(path.resolve(file), 'utf8');
    assert.ok(!source.includes('refreshInFlight'), `${file} must not define its own refreshInFlight`);
    assert.ok(source.includes("from './refresh-client'"), `${file} must use the shared refresh client`);
  }
});
test('expired Ledger and Noticeboard requests share one renewal and both recover', async () => {
  const load = modules();
  const { getNotices } = load('src/services/noticeService.ts');
  const { getLedgerSummary } = load('src/services/ledgerService.ts');
  const summary = { totalIncome: '25.00', totalExpenses: '0.00', netBalance: '25.00' };
  const seen = new Map();
  let refreshCalls = 0;
  let releaseExpired;
  const expired = new Promise(resolve => { releaseExpired = resolve; });
  globalThis.fetch = async (url, options) => {
    assert.equal(options.credentials, 'same-origin');
    assert.equal(options.cache, 'no-store');
    if (url === '/api/auth/refresh') {
      assert.equal(options.method, 'POST');
      refreshCalls++;
      return new Response(null, { status: 204 });
    }
    const target = String(url).split('?')[0];
    assert.ok(['/api/notices', '/api/ledger/summary'].includes(target));
    const count = (seen.get(target) ?? 0) + 1;
    seen.set(target, count);
    if (count === 1) {
      if (seen.size === 2) releaseExpired();
      await expired;
      return new Response(null, { status: 401 });
    }
    return Response.json(target === '/api/notices' ? [] : summary);
  };

  const results = await Promise.all([
    getNotices(),
    getLedgerSummary({ scope: 'FACULTY', facultyId: pollId }),
  ]);
  assert.deepEqual(results, [[], summary]);
  assert.equal(refreshCalls, 1);
  assert.deepEqual([...seen.values()], [2, 2]);
});
