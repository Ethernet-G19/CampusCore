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
process.env.BACKEND_URL = 'http://poll-backend.test:8080';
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
    .setSubject(`${randomUUID()}@poll.test`).setExpirationTime('5m').sign(signingKey);
}

const pollId = randomUUID();
const optionId = randomUUID();
const results = {
  pollId, noticeId: randomUUID(), question: 'Who leads?', closesAt: '2026-12-01T10:00:00Z', closedAt: null,
  open: true, totalVotes: 1, myVoteOptionId: optionId,
  options: [{ id: optionId, text: 'A', votes: 1, percentage: 100 }],
};

function req(token, action, { method, origin = 'https://campus.test', body, headers = {} } = {}) {
  const post = method !== 'GET';
  return new NextRequest(`https://campus.test/api/polls/${pollId}/${action}`, {
    method,
    headers: { ...(token ? { cookie: `campuscore_token=${token}` } : {}), Host: 'campus.test',
      ...(post ? { Origin: origin } : {}),
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...headers },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
}
const route = (action) => modules()(`src/app/api/polls/[pollId]/${action}/route.ts`);
const call = (action, request, id = pollId) => {
  const r = route(action);
  const fn = r.POST || r.PATCH || r.GET;
  return fn(request, { params: { pollId: id } });
};
const noFetch = () => { globalThis.fetch = () => assert.fail('Must not reach Spring'); };

test('no session returns 401 and never reaches Spring', async () => {
  noFetch();
  assert.equal((await call('results', req(null, 'results', { method: 'GET' }))).status, 401);
  assert.equal((await call('votes', req(null, 'votes', { method: 'POST', body: { optionId } }))).status, 401);
});

test('vote forwards Bearer token and only optionId, returns allowlisted results', async () => {
  const token = await credential();
  globalThis.fetch = async (url, options) => {
    assert.equal(url, `${process.env.BACKEND_URL}/api/v1/polls/${pollId}/votes`);
    assert.equal(options.method, 'POST');
    assert.equal(options.headers.Authorization, `Bearer ${token}`);
    assert.deepEqual(JSON.parse(options.body), { optionId });
    return Response.json({ ...results, voterEmail: 'private@x.test', userId: randomUUID() });
  };
  const response = await call('votes', req(token, 'votes', { method: 'POST', body: { optionId } }));
  assert.equal(response.status, 200);
  const text = await response.text();
  assert.deepEqual(JSON.parse(text), results);
  assert(!text.includes('private'));
  assert.equal(response.headers.get('cache-control'), 'no-store');
});

test('cross-origin vote and close are rejected before Spring', async () => {
  const token = await credential();
  noFetch();
  assert.equal((await call('votes', req(token, 'votes', { method: 'POST', body: { optionId }, origin: 'https://attacker.test' }))).status, 403);
  assert.equal((await call('close', req(token, 'close', { method: 'PATCH', origin: 'https://attacker.test' }))).status, 403);
  assert.equal((await call('votes', req(token, 'votes', { method: 'POST', body: { optionId },
    headers: { 'Sec-Fetch-Site': 'cross-site' } }))).status, 403);
});

test('bad poll id is 404, bad body is 400, wrong content type is 415', async () => {
  const token = await credential();
  noFetch();
  assert.equal((await call('results', req(token, 'results', { method: 'GET' }), '../admin')).status, 404);
  for (const body of [{}, { optionId: 'x' }, { optionId, extra: 1 }, { optionId: null }, []]) {
    assert.equal((await call('votes', req(token, 'votes', { method: 'POST', body }))).status, 400);
  }
  assert.equal((await call('votes', req(token, 'votes', { method: 'POST', body: { optionId },
    headers: { 'Content-Type': 'text/plain' } }))).status, 415);
});

test('close and results use the right method and path', async () => {
  const token = await credential();
  globalThis.fetch = async (url, options) => {
    assert.equal(options.body, undefined);
    if (url.endsWith('/close')) { assert.equal(options.method, 'PATCH'); return Response.json({ ...results, open: false }); }
    assert.equal(options.method, 'GET'); assert.ok(url.endsWith('/results'));
    return Response.json(results);
  };
  assert.equal((await (await call('close', req(token, 'close', { method: 'PATCH' }))).json()).open, false);
  assert.equal((await call('results', req(token, 'results', { method: 'GET' }))).status, 200);
});

for (const [status, message, expected] of [
  [404, 'Poll not found', 'Poll not found'],
  [409, 'You have already voted in this poll', 'You have already voted in this poll'],
  [409, 'This poll is closed', 'This poll is closed'],
  [403, 'System administrators cannot vote', 'System administrators cannot vote'],
  [409, 'private stack trace', 'This action conflicts with the poll state'],
  [400, 'private detail', 'Invalid poll request'],
]) {
  test(`backend ${status} "${message}" becomes a safe message`, async () => {
    globalThis.fetch = async () => Response.json({ message, trace: 'private' }, { status });
    const response = await call('results', req(await credential(), 'results', { method: 'GET' }));
    assert.equal(response.status, status);
    const body = await response.json();
    assert.equal(body.message, expected);
    assert(!JSON.stringify(body).includes('private'));
  });
}

for (const [name, make] of [
  ['500', () => Response.json({ message: 'private' }, { status: 500 })],
  ['redirect', () => new Response(null, { status: 307, headers: { Location: 'https://attacker.test' } })],
  ['HTML success', () => new Response('<html>private</html>')],
  ['invalid DTO', () => Response.json({ ...results, totalVotes: -1 })],
]) {
  test(`${name} becomes a safe error`, async () => {
    globalThis.fetch = async () => make();
    const response = await call('results', req(await credential(), 'results', { method: 'GET' }));
    assert.ok([500, 502].includes(response.status), `status ${response.status}`);
    assert(!(await response.text()).includes('private'));
  });
}

test('connection failure is a generic 503', async () => {
  globalThis.fetch = async () => { throw new Error('private host'); };
  const response = await call('results', req(await credential(), 'results', { method: 'GET' }));
  assert.equal(response.status, 503);
  assert(!(await response.text()).includes('private'));
});