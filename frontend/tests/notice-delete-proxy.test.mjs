import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { randomBytes, randomUUID } from 'node:crypto';
import { SignJWT } from 'jose';

const require = createRequire(import.meta.url);
const ts = require('typescript');
const { NextRequest } = require('next/server');
const signingKey = randomBytes(64);
const originalFetch = globalThis.fetch;
process.env.JWT_SECRET = signingKey.toString('base64');
process.env.BACKEND_URL = 'http://notice-backend.test:8080';
afterEach(() => { globalThis.fetch = originalFetch; });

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

async function credential() {
  return new SignJWT({ role: 'ROLE_STUDENT' }).setProtectedHeader({ alg: 'HS512' })
    .setSubject(`${randomUUID()}@notice.test`).setExpirationTime('5m').sign(signingKey);
}

const noticeId = randomUUID();

function req(token, { origin = 'https://campus.test', headers = {} } = {}) {
  return new NextRequest(`https://campus.test/api/notices/${noticeId}`, {
    method: 'DELETE',
    headers: { ...(token ? { cookie: `campuscore_token=${token}` } : {}), Host: 'campus.test',
      ...(origin ? { Origin: origin } : {}), ...headers },
  });
}
const route = () => modules()('src/app/api/notices/[noticeId]/route.ts');
const call = (request, id = noticeId) => route().DELETE(request, { params: { noticeId: id } });
const noFetch = () => { globalThis.fetch = () => assert.fail('Must not reach Spring'); };

test('the route exports DELETE only', () => {
  const r = route();
  assert.equal(typeof r.DELETE, 'function');
  assert.equal(r.GET, undefined);
  assert.equal(r.POST, undefined);
  assert.equal(r.PATCH, undefined);
});

test('no session returns 401 and never reaches Spring', async () => {
  noFetch();
  assert.equal((await call(req(null))).status, 401);
});

test('cross-origin, missing-origin and cross-site deletes are rejected before Spring', async () => {
  const token = await credential();
  noFetch();
  assert.equal((await call(req(token, { origin: 'https://attacker.test' }))).status, 403);
  assert.equal((await call(req(token, { origin: null }))).status, 403);
  assert.equal((await call(req(token, { headers: { 'Sec-Fetch-Site': 'cross-site' } }))).status, 403);
});

test('a bad notice id is 404 before Spring', async () => {
  const token = await credential();
  noFetch();
  for (const id of ['../admin', 'context', 'x', '']) {
    assert.equal((await call(req(token), id)).status, 404);
  }
});

test('delete forwards the Bearer token, sends no body and answers 204 with no body', async () => {
  const token = await credential();
  globalThis.fetch = async (url, options) => {
    assert.equal(url, `${process.env.BACKEND_URL}/api/v1/notices/${noticeId}`);
    assert.equal(options.method, 'DELETE');
    assert.equal(options.headers.Authorization, `Bearer ${token}`);
    assert.equal(options.body, undefined);
    return new Response(null, { status: 204 });
  };
  const response = await call(req(token));
  assert.equal(response.status, 204);
  assert.equal(await response.text(), '');
  assert.equal(response.headers.get('cache-control'), 'no-store');
});

test('only known public error messages cross the boundary', async () => {
  const token = await credential();
  const cases = [
    [404, 'Notice not found', 'Notice not found'],
    [403, 'Reps can only delete batch notices.', 'Reps can only delete batch notices.'],
    [403, 'Only Main Reps and Sub Reps can delete notices.', 'Only Main Reps and Sub Reps can delete notices.'],
    [403, 'org.example.InternalDetail at line 5', 'You are not allowed to delete this notice'],
    [404, 'secret table notices missing', 'Notice not found'],
  ];
  for (const [status, message, expected] of cases) {
    globalThis.fetch = async () => Response.json({ message, trace: 'secret-trace' }, { status });
    const response = await call(req(token));
    assert.equal(response.status, status);
    const text = await response.text();
    assert.equal(JSON.parse(text).message, expected);
    assert(!text.includes('secret'));
  }
});

test('backend failures are hidden or mapped safely', async () => {
  const token = await credential();

  globalThis.fetch = async () => Response.json({ message: 'NullPointerException secret' }, { status: 500 });
  let response = await call(req(token));
  assert.equal(response.status, 500);
  assert(!(await response.text()).includes('secret'));

  globalThis.fetch = async () => new Response(null, { status: 302, headers: { location: 'http://evil.test' } });
  assert.equal((await call(req(token))).status, 502);

  globalThis.fetch = async () => { throw new Error('backend down'); };
  assert.equal((await call(req(token))).status, 503);

  globalThis.fetch = async () => Response.json({}, { status: 200 });
  assert.equal((await call(req(token))).status, 502);

  globalThis.fetch = async () => new Response(null, { status: 401 });
  response = await call(req(token));
  assert.equal(response.status, 401);
  assert.equal((await response.json()).message, 'Please sign in again');
});

test('deleteNotice sends DELETE, treats 204 as success and refuses a bad id without sending', async () => {
  const { deleteNotice } = modules()('src/services/noticeService.ts');
  const calls = [];
  globalThis.fetch = async (url, options) => { calls.push([url, options.method]); return new Response(null, { status: 204 }); };

  await deleteNotice(noticeId);
  assert.deepEqual(calls, [[`/api/notices/${noticeId}`, 'DELETE']]);

  await assert.rejects(() => deleteNotice('../admin'));
  assert.equal(calls.length, 1);
});

test('deleteNotice renews the session once after a 401 and then succeeds', async () => {
  const { deleteNotice } = modules()('src/services/noticeService.ts');
  const calls = [];
  let attempts = 0;
  globalThis.fetch = async (url, options) => {
    calls.push(`${options.method} ${url}`);
    if (url === '/api/auth/refresh') return new Response(null, { status: 200 });
    attempts += 1;
    return attempts === 1 ? Response.json({ message: 'expired' }, { status: 401 }) : new Response(null, { status: 204 });
  };

  await deleteNotice(noticeId);

  assert.deepEqual(calls, [`DELETE /api/notices/${noticeId}`, 'POST /api/auth/refresh', `DELETE /api/notices/${noticeId}`]);
});

test('deleteNotice never refreshes or retries after a 403', async () => {
  const { deleteNotice } = modules()('src/services/noticeService.ts');
  const calls = [];
  globalThis.fetch = async (url, options) => {
    calls.push(`${options.method} ${url}`);
    return Response.json({ error: 'Forbidden', message: 'Reps can only delete batch notices.' }, { status: 403 });
  };

  await assert.rejects(() => deleteNotice(noticeId), /Reps can only delete batch notices/);

  assert.deepEqual(calls, [`DELETE /api/notices/${noticeId}`]);
});