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
const originalSecret = process.env.JWT_SECRET;
const originalBackend = process.env.BACKEND_URL;
process.env.JWT_SECRET = signingKey.toString('base64');
process.env.BACKEND_URL = 'http://academic-backend.test:8080';
afterEach(() => {
  globalThis.fetch = originalFetch;
  process.env.JWT_SECRET = signingKey.toString('base64');
});
process.on('exit', () => {
  if (originalSecret === undefined) delete process.env.JWT_SECRET; else process.env.JWT_SECRET = originalSecret;
  if (originalBackend === undefined) delete process.env.BACKEND_URL; else process.env.BACKEND_URL = originalBackend;
});

// Same TS execution convention as auth.test.mjs. JWT verification and all handlers are real;
// only external HTTP is substituted. Signed credentials use a random test-only key and identity.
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

async function credential(role = 'STUDENT', expiration = '5m', key = signingKey) {
  return new SignJWT({ role: `ROLE_${role}` }).setProtectedHeader({ alg: 'HS512' })
    .setSubject(`${randomUUID()}@noticeboard.test`).setExpirationTime(expiration).sign(key);
}


const facultyId = randomUUID(), degreeId = randomUUID(), batchId = randomUUID();
const records = {
  faculties: { id: facultyId, name: 'Computing' },
  degrees: { id: degreeId, name: 'Software Engineering', facultyId, facultyName: 'Computing' },
  batches: { id: batchId, name: '2026 Intake', year: '2026', batchNumber: null, degreeId, degreeName: 'Software Engineering' },
};
const bodies = { faculties: { name: 'Computing' }, degrees: { name: 'Software Engineering', facultyId },
  batches: { name: '2026 Intake', year: '2026', degreeId } };
function request(token, path, method = 'GET', body, extra = {}) {
  return new NextRequest(`https://campus.test/api/academic/${path}`, { method,
    headers: { ...(token ? { Cookie: `campuscore_token=${token}` } : {}),
      ...(method !== 'GET' ? { Origin: 'https://campus.test', 'Content-Type': 'application/json' } : {}), ...extra },
    ...(body ? { body: JSON.stringify(body) } : {}) });
}
async function proxy(req, path) {
  const route = modules()('src/app/api/academic/[...path]/route.ts');
  return route[req.method](req, { params: { path: path.split('?')[0].split('/') } });
}
for (const entity of Object.keys(records)) {
  test(`${entity} GET forwards verified cookie as Bearer and strips extra fields`, async () => {
    const token = await credential('SYSTEM_ADMIN');
    globalThis.fetch = async (url, options) => {
      assert.equal(url, `http://academic-backend.test:8080/api/v1/${entity}`);
      assert.equal(options.headers.Authorization, `Bearer ${token}`);
      assert.equal(options.headers.Cookie, undefined); assert.equal(options.redirect, 'manual');
      return Response.json([{ ...records[entity], secret: 'must-not-leak' }], { headers: { 'Set-Cookie': 'backend-secret' } });
    };
    const response = await proxy(request(token, entity), entity);
    assert.equal(response.status, 200); assert.deepEqual(await response.json(), [records[entity]]);
    assert.equal(response.headers.get('set-cookie'), null); assert.equal(response.headers.get('cache-control'), 'no-store');
  });
  for (const method of ['POST', 'PUT']) {
    test(`${entity} ${method} forwards only validated DTO`, async () => {
      const token = await credential('SYSTEM_ADMIN'); const path = method === 'POST' ? entity : `${entity}/${records[entity].id}`;
      globalThis.fetch = async (url, options) => {
        assert.equal(url, `http://academic-backend.test:8080/api/v1/${path}`);
        assert.deepEqual(JSON.parse(options.body), bodies[entity]);
        return Response.json(records[entity], { status: method === 'POST' ? 201 : 200 });
      };
      const response = await proxy(request(token, path, method, bodies[entity]), path);
      assert.equal(response.status, method === 'POST' ? 201 : 200);
    });
  }
  test(`${entity} DELETE preserves backend 204`, async () => {
    globalThis.fetch = async () => new Response(null, { status: 204 });
    const path = `${entity}/${records[entity].id}`;
    assert.equal((await proxy(request(await credential(), path, 'DELETE'), path)).status, 204);
  });
}
for (const [path, entity] of [[`faculties/${facultyId}/degrees`, 'degrees'], [`degrees/${degreeId}/batches`, 'batches']]) {
  test(`nested GET ${entity} works`, async () => {
    globalThis.fetch = async () => Response.json([records[entity]]);
    const response = await proxy(request(await credential(), path), path);
    assert.deepEqual(await response.json(), [records[entity]]);
  });
}
for (const [name, token] of [['missing', () => null], ['forged', () => credential('SYSTEM_ADMIN', '5m', randomBytes(64))], ['expired', () => credential('SYSTEM_ADMIN', -1)]]) {
  test(`${name} session cannot contact academic backend`, async () => {
    globalThis.fetch = async () => assert.fail('Unauthorized backend call');
    assert.equal((await proxy(request(await token(), 'faculties'), 'faculties')).status, 401);
  });
}
for (const path of ['auth/login', '../auth/login', 'faculties/bad-id', `batches/${batchId}/users`]) {
  test(`unsupported path ${path} is rejected`, async () => {
    globalThis.fetch = async () => assert.fail('Unsupported upstream call');
    assert.equal((await proxy(request(await credential(), path), path)).status, 404);
  });
}
test('filters accept one UUID and reject arbitrary query injection', async () => {
  const token = await credential();
  globalThis.fetch = async url => { assert.equal(new URL(url).searchParams.get('facultyId'), facultyId); return Response.json([]); };
  assert.equal((await proxy(request(token, `degrees?facultyId=${facultyId}`), 'degrees')).status, 200);
  for (const query of ['facultyId=ALL', `facultyId=${facultyId}&facultyId=${facultyId}`, 'target=http://example.test']) {
    globalThis.fetch = async () => assert.fail('Invalid filter contacted backend');
    assert.equal((await proxy(request(token, `degrees?${query}`), 'degrees')).status, 400);
  }
});
test('cross-origin mutations and untrusted DTO fields are rejected', async () => {
  const token = await credential(); globalThis.fetch = async () => assert.fail('Invalid mutation contacted backend');
  assert.equal((await proxy(request(token, 'faculties', 'POST', bodies.faculties, { Origin: 'https://attacker.test' }), 'faculties')).status, 403);
  assert.equal((await proxy(request(token, 'faculties', 'POST', { ...bodies.faculties, role: 'SYSTEM_ADMIN' }), 'faculties')).status, 400);
  assert.equal((await proxy(request(token, 'batches', 'POST', { ...bodies.batches, year: 'bad' }), 'batches')).status, 400);
});

test('numbered batches retain cohort numbers across writes and every read path', async () => {
  const token = await credential('SYSTEM_ADMIN');
  let saved = { ...records.batches, batchNumber: null };
  globalThis.fetch = async (url, options) => {
    const upstream = new URL(url);
    if (options.method === 'POST' || options.method === 'PUT') {
      const payload = JSON.parse(options.body);
      if (Object.hasOwn(payload, 'batchNumber')) saved.batchNumber = payload.batchNumber;
      return Response.json(saved, { status: options.method === 'POST' ? 201 : 200 });
    }
    assert.match(upstream.pathname, /\/api\/v1\/(batches|degrees\/[^/]+\/batches)/);
    return Response.json(upstream.pathname.endsWith(`/${batchId}`) ? saved : [saved]);
  };
  const write = async (method, value, present = true) => {
    const path = method === 'POST' ? 'batches' : `batches/${batchId}`;
    const payload = { ...bodies.batches, ...(present ? { batchNumber: value } : {}) };
    const response = await proxy(request(token, path, method, payload), path);
    return { status: response.status, body: await response.json() };
  };
  assert.deepEqual(await write('POST', 'B26'), { status: 201, body: { ...records.batches, batchNumber: 'B26' } });
  for (const path of ['batches', `batches/${batchId}`, `batches?degreeId=${degreeId}`, `degrees/${degreeId}/batches`]) {
    const response = await proxy(request(token, path), path);
    const body = await response.json();
    assert.equal(response.status, 200);
    assert.equal((Array.isArray(body) ? body[0] : body).batchNumber, 'B26', path);
  }
  assert.equal((await write('PUT', 'B27')).body.batchNumber, 'B27');
  assert.equal((await write('PUT', undefined, false)).body.batchNumber, 'B27');
  assert.equal((await write('PUT', null)).body.batchNumber, null);
  for (const invalid of [26, true, {}, []]) {
    assert.equal((await write('PUT', invalid)).status, 400);
  }
  assert.equal((await proxy(request(token, 'batches', 'POST', { ...bodies.batches, batchNumber: 'B26', secret: 'bad' }), 'batches')).status, 400);
});
test('batch number strings are forwarded unchanged for Spring to validate', async () => {
  const token = await credential('SYSTEM_ADMIN');
  let sent;
  globalThis.fetch = async (_url, options) => {
    sent = JSON.parse(options.body);
    return Response.json({ message: 'private detail' }, { status: 400 });
  };
  for (const method of ['POST', 'PUT']) {
    const path = method === 'POST' ? 'batches' : `batches/${batchId}`;
    for (const value of ['\u001c', '\u001cb26\u001f', 'C26', 'B1234567']) {
      sent = undefined;
      const response = await proxy(request(token, path, method, { ...bodies.batches, batchNumber: value }), path);
      assert.equal(sent.batchNumber, value);
      assert.equal(response.status, 400);
      assert(!(await response.text()).includes('private'));
    }
  }
});

for (const status of [401, 403, 404, 409, 500]) {
  test(`backend ${status} is preserved or safely mapped without diagnostics`, async () => {
    globalThis.fetch = async () => Response.json({ message: 'private SQL and credentials' }, { status });
    const response = await proxy(request(await credential('STUDENT'), 'faculties'), 'faculties');
    assert.equal(response.status, status === 500 ? 502 : status);
    assert(!(await response.text()).includes('private'));
  });
}
test('redirects and malformed backend success responses fail closed', async () => {
  const token = await credential();
  for (const bad of [new Response(null, { status: 302, headers: { Location: 'https://attacker.test' } }), Response.json({ token: 'private' }), new Response('not-json')]) {
    globalThis.fetch = async () => bad;
    assert.equal((await proxy(request(token, 'faculties'), 'faculties')).status, 502);
  }
});
test('browser academic requests use same-origin cookies and no readable token', async () => {
  const { request: call } = modules()('src/services/api.ts');
  globalThis.fetch = async (url, options) => {
    assert.equal(url, '/api/academic/faculties'); assert.equal(options.credentials, 'same-origin');
    assert.equal(new Headers(options.headers).get('Authorization'), null);
    return Response.json([records.faculties]);
  };
  assert.deepEqual(await call('/faculties'), [records.faculties]);
});
test('academic and notice requests share one concurrent refresh', async () => {
  const load = modules(); const { request: call } = load('src/services/api.ts'); const notices = load('src/services/noticeService.ts');
  let refreshes = 0, renewed = false;
  globalThis.fetch = async url => {
    if (url === '/api/auth/refresh') { refreshes++; await new Promise(resolve => setTimeout(resolve, 10)); renewed = true; return Response.json({ success: true }); }
    if (!renewed) return Response.json({}, { status: 401 });
    return Response.json(url.startsWith('/api/academic') ? [records.faculties] : []);
  };
  const [faculties, feed] = await Promise.all([call('/faculties'), notices.getNotices()]);
  assert.deepEqual(faculties, [records.faculties]); assert.deepEqual(feed, []); assert.equal(refreshes, 1);
});
for (const status of [401, 503]) {
  test(`failed refresh ${status} does not retry academic mutation`, async () => {
    let writes=0;
    globalThis.fetch = async url => {
      if (url === '/api/auth/refresh') return Response.json({}, { status });
      writes++; return Response.json({}, { status: 401 });
    };
    await assert.rejects(modules()('src/services/api.ts').request('/faculties', { method: 'POST', body: JSON.stringify(bodies.faculties) }), { status });
    assert.equal(writes, 1);
  });
}
test('forbidden responses never refresh and repeated 401 retries only once', async () => {
  for (const status of [403, 401]) {
    let requests=0, refreshes=0;
    globalThis.fetch = async url => { if (url === '/api/auth/refresh') { refreshes++; return Response.json({}); } requests++; return Response.json({}, { status }); };
    await assert.rejects(modules()('src/services/api.ts').request('/faculties'), { status });
    assert.equal(requests, status===401 ? 2 : 1); assert.equal(refreshes, status===401 ? 1 : 0);
  }
});

async function invitation(token, body = { facultyId, email: 'recipient@example.test' }, origin = 'https://campus.test') {
  return modules()('src/app/api/admin/faculty-invitations/route.ts').POST(new NextRequest('https://campus.test/api/admin/faculty-invitations', {
    method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json', ...(token ? { Cookie: `campuscore_token=${token}` } : {}) }, body: JSON.stringify(body),
  }));
}
test('faculty invitation reaches the real backend endpoint with a fixed role and faculty ID', async () => {
  const token = await credential('SYSTEM_ADMIN');
  globalThis.fetch = async (url, options) => {
    assert.equal(url, 'http://academic-backend.test:8080/api/v1/admin/appoint-faculty-admin');
    assert.equal(options.headers.Authorization, `Bearer ${token}`);
    assert.deepEqual(JSON.parse(options.body), { facultyId, email: 'recipient@example.test', role: 'FACULTY_ADMIN' });
    return Response.json({ status: 'success', message: 'Invitation sent' });
  };
  const response = await invitation(token); assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { success: true });
});
for (const role of ['FACULTY_ADMIN', 'MAIN_REP', 'SUB_REP', 'STUDENT']) {
  test(`${role} cannot use the System Admin invitation endpoint`, async () => {
    globalThis.fetch = async () => assert.fail('Unauthorized mail dispatch');
    assert.equal((await invitation(await credential(role))).status, 403);
  });
}
test('unauthenticated, cross-origin, and role-spoofed invitations never reach mail dispatch', async () => {
  globalThis.fetch = async () => assert.fail('Invalid mail dispatch');
  assert.equal((await invitation(null)).status, 401);
  const token = await credential('SYSTEM_ADMIN');
  assert.equal((await invitation(token, undefined, 'https://attacker.test')).status, 403);
  assert.equal((await invitation(token, { facultyId, email: 'recipient@example.test', role: 'SYSTEM_ADMIN' })).status, 400);
});
test('SMTP failures and unexpected successes never become successful invitations', async () => {
  const token = await credential('SYSTEM_ADMIN');
  globalThis.fetch = async () => Response.json({ message: 'private SMTP password' }, { status: 500 });
  let response = await invitation(token); assert.equal(response.status, 502); assert(!(await response.text()).includes('private'));
  globalThis.fetch = async () => Response.json({ wrong: 'response' });
  response = await invitation(token); assert.equal(response.status, 502);
});
test('invitation service waits for backend acknowledgement and refuses mock faculties', async () => {
  const original = process.env.NEXT_PUBLIC_ACADEMIC_MOCK_MODE;
  try {
    process.env.NEXT_PUBLIC_ACADEMIC_MOCK_MODE = 'false';
    const service = modules()('src/services/academicService.ts');
    globalThis.fetch = async (url, options) => {
      assert.equal(url, '/api/admin/faculty-invitations');
      assert.deepEqual(JSON.parse(options.body), { facultyId, email: 'recipient@example.test' });
      return Response.json({ message: 'Email dispatch failed' }, { status: 502 });
    };
    await assert.rejects(service.dispatchInvitation(facultyId, 'recipient@example.test', 'Computing'), { status: 502 });
    globalThis.fetch = async () => Response.json({ success: true });
    const sent = await service.dispatchInvitation(facultyId, 'recipient@example.test', 'Computing');
    assert.equal(sent.facultyName, 'Computing'); assert.equal(sent.inviteeEmail, 'recipient@example.test');
    process.env.NEXT_PUBLIC_ACADEMIC_MOCK_MODE = 'true';
    globalThis.fetch = async () => assert.fail('Mock faculty must not send real email');
    await assert.rejects(modules()('src/services/academicService.ts').dispatchInvitation(facultyId, 'recipient@example.test', 'Mock'), { status: 400 });
  } finally {
    if (original === undefined) delete process.env.NEXT_PUBLIC_ACADEMIC_MOCK_MODE; else process.env.NEXT_PUBLIC_ACADEMIC_MOCK_MODE = original;
  }
});
