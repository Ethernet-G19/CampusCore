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
process.env.BACKEND_URL = 'http://notice-backend.test:8080';
afterEach(() => {
  globalThis.fetch = originalFetch; delete globalThis[Symbol.for('campuscore.refresh-client.v1')];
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

const facultyId = randomUUID();
const notice = {
  id: randomUUID(), title: 'Examination dates', content: 'Please check the timetable.',
  category: 'ACADEMIC', audience: 'GENERAL', facultyId: null, facultyName: null,
  authorId: randomUUID(), authorName: 'Test Publisher', createdAt: '2026-10-28T12:00:00.123456Z',
};
const facultyNotice = { ...notice, audience: 'FACULTY', facultyId, facultyName: 'Computing' };
const payload = { title: notice.title, content: notice.content, category: notice.category, audience: 'GENERAL', facultyId: null };

function request(token, { method = 'GET', query = '', body = payload, origin = 'https://campus.test', headers = {}, cookies = '' } = {}) {
  return new NextRequest(`https://campus.test/api/notices${query}`, {
    method,
    headers: { ...(token ? { cookie: `campuscore_token=${token}${cookies ? '; ' + cookies : ''}` } : cookies ? { cookie: cookies } : {}),
      ...(method === 'POST' ? { 'Content-Type': 'application/json', ...(origin !== undefined ? { Origin: origin } : {}) } : {}), ...headers },
    ...(method === 'POST' ? { body: JSON.stringify(body) } : {}),
  });
}

function privateResponse(response) {
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.equal(response.headers.get('referrer-policy'), 'no-referrer');
  assert.equal(response.headers.get('set-cookie'), null);
  assert.equal(response.headers.get('authorization'), null);
}

test('POST accepts the browser destination Host when Next normalizes its internal URL', async () => {
  globalThis.fetch = async () => Response.json(notice, { status: 201 });
  const response = await modules()('src/app/api/notices/route.ts').POST(request(await credential('SYSTEM_ADMIN'), {
    method: 'POST', origin: 'https://127.0.0.1:3000', headers: { Host: '127.0.0.1:3000' },
  }));
  assert.equal(response.status, 201);
});

for (const [name, origin, headers] of [
  ['cross-origin host', 'https://attacker.test', { Host: 'campus.test' }],
  ['different protocol', 'http://campus.test', { Host: 'campus.test' }],
  ['forged forwarded host', 'https://attacker.test', { Host: 'campus.test', 'X-Forwarded-Host': 'attacker.test' }],
  ['cross-site metadata', 'https://campus.test', { Host: 'campus.test', 'Sec-Fetch-Site': 'cross-site' }],
]) test(`POST still rejects ${name}`, async () => {
  globalThis.fetch = () => { assert.fail('Rejected request must not reach Spring'); };
  const response = await modules()('src/app/api/notices/route.ts').POST(request(await credential('SYSTEM_ADMIN'), {
    method: 'POST', origin, headers,
  }));
  assert.equal(response.status, 403);
});

for (const role of ['SYSTEM_ADMIN', 'FACULTY_ADMIN', 'MAIN_REP', 'SUB_REP', 'STUDENT']) {
  test(`${role}: authenticated GET verifies the cookie and forwards only its Bearer token`, async () => {
    const token = await credential(role);
    globalThis.fetch = async (url, options) => {
      assert.equal(url, `${process.env.BACKEND_URL}/api/v1/notices`);
      assert.equal(options.method, 'GET');
      assert.equal(options.headers.Authorization, `Bearer ${token}`);
      assert.equal(options.headers.Cookie, undefined);
      assert.equal(options.cache, 'no-store');
      assert.equal(options.redirect, 'manual');
      return Response.json([notice]);
    };
    const response = await modules()('src/app/api/notices/route.ts').GET(request(token, {
      headers: { Authorization: 'Untrusted incoming header' },
    }));
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), [notice]);
    privateResponse(response);
  });
}

for (const category of ['ACADEMIC', 'CAMPUS_LIFE']) {
  test(`GET forwards ${category} and does not forward arbitrary query parameters`, async () => {
    globalThis.fetch = async (url) => {
      assert.equal(url, `${process.env.BACKEND_URL}/api/v1/notices?category=${category}`);
      return Response.json([]);
    };
    const response = await modules()('src/app/api/notices/route.ts').GET(request(await credential(), {
      query: `?category=${category}&facultyId=${randomUUID()}&url=https://untrusted.test`,
    }));
    assert.equal(response.status, 200);
  });
}

for (const query of ['?category=OTHER', '?category=', '?category=ACADEMIC&category=CAMPUS_LIFE']) {
  test(`GET rejects invalid or ambiguous category: ${query}`, async () => {
    globalThis.fetch = async () => assert.fail('Invalid filter must not reach Spring');
    const response = await modules()('src/app/api/notices/route.ts').GET(request(await credential(), { query }));
    assert.equal(response.status, 400);
  });
}

for (const [body, dto] of [[payload, notice], [{ ...payload, audience: 'FACULTY', facultyId }, facultyNotice]]) {
  test(`POST forwards validated ${body.audience} request and returns the actual response DTO`, async () => {
    const token = await credential('SYSTEM_ADMIN');
    globalThis.fetch = async (url, options) => {
      assert.equal(url, `${process.env.BACKEND_URL}/api/v1/notices`);
      assert.equal(options.method, 'POST');
      assert.equal(options.headers.Authorization, `Bearer ${token}`);
      assert.equal(options.headers['Content-Type'], 'application/json');
      assert.deepEqual(JSON.parse(options.body), body);
      return Response.json(dto, { status: 201 });
    };
    const response = await modules()('src/app/api/notices/route.ts').POST(request(token, { method: 'POST', body }));
    assert.equal(response.status, 201);
    assert.deepEqual(await response.json(), dto);
    privateResponse(response);
  });
}

test('response allowlist strips tokens, backend cookies and extra entity properties', async () => {
  const token = await credential();
  globalThis.fetch = async () => Response.json([{ ...notice, accessToken: token, refreshToken: 'private',
    author: { password: 'private' } }], { headers: { 'Set-Cookie': 'backend-secret=private', Authorization: token } });
  const response = await modules()('src/app/api/notices/route.ts').GET(request(token));
  const body = await response.text();
  assert.deepEqual(JSON.parse(body), [notice]);
  assert(!body.includes(token));
  assert(!body.includes('private'));
  privateResponse(response);
});

for (const [name, makeToken] of [
  ['missing', () => null],
  ['expired', () => credential('STUDENT', 1)],
  ['wrong signature', () => credential('STUDENT', '5m', randomBytes(64))],
]) {
  test(`${name} session returns 401 without contacting Spring or destroying the refresh cookie`, async () => {
    globalThis.fetch = async () => assert.fail('Unverified credentials must never be forwarded');
    const response = await modules()('src/app/api/notices/route.ts').GET(request(await makeToken(), {
      cookies: 'campuscore_refresh=existing-refresh',
    }));
    assert.equal(response.status, 401);
    privateResponse(response);
  });
}

test('missing signing configuration fails closed', async () => {
  const token = await credential();
  delete process.env.JWT_SECRET;
  globalThis.fetch = async () => assert.fail('Signing configuration is required');
  assert.equal((await modules()('src/app/api/notices/route.ts').GET(request(token))).status, 401);
});

for (const origin of ['https://attacker.test', 'https://sub.campus.test', 'null', 'https://campus.test.attacker.test', '']) {
  test(`POST rejects invalid or missing Origin: ${origin || '(missing)'}`, async () => {
    globalThis.fetch = async () => assert.fail('Cross-site request must not be forwarded');
    const response = await modules()('src/app/api/notices/route.ts').POST(request(await credential(), {
      method: 'POST', headers: { Origin: origin },
    }));
    assert.equal(response.status, 403);
    privateResponse(response);
  });
}

test('POST rejects contradictory cross-site Fetch Metadata', async () => {
  globalThis.fetch = async () => assert.fail('Cross-site request must not be forwarded');
  const response = await modules()('src/app/api/notices/route.ts').POST(request(await credential(), {
    method: 'POST', headers: { 'Sec-Fetch-Site': 'cross-site' },
  }));
  assert.equal(response.status, 403);
});

for (const [name, body] of [
  ['missing title', { ...payload, title: null }], ['blank content', { ...payload, content: ' ' }],
  ['long title', { ...payload, title: 'x'.repeat(256) }], ['unknown category', { ...payload, category: 'OTHER' }],
  ['null audience', { ...payload, audience: null }], ['GENERAL with faculty', { ...payload, facultyId }],
  ['FACULTY without faculty', { ...payload, audience: 'FACULTY' }],
  ['invalid UUID', { ...payload, audience: 'FACULTY', facultyId: 'invalid' }],
  ['spoofed author', { ...payload, authorId: randomUUID() }], ['spoofed timestamp', { ...payload, createdAt: notice.createdAt }],
  ['array body', []], ['null body', null],
]) {
  test(`POST rejects ${name} before forwarding`, async () => {
    globalThis.fetch = async () => assert.fail('Invalid request must not reach Spring');
    const response = await modules()('src/app/api/notices/route.ts').POST(request(await credential(), { method: 'POST', body }));
    assert.equal(response.status, 400);
  });
}

test('POST rejects malformed JSON and unsupported content type', async () => {
  const token = await credential();
  globalThis.fetch = async () => assert.fail('Invalid body must not reach Spring');
  const route = modules()('src/app/api/notices/route.ts');
  assert.equal((await route.POST(new NextRequest('https://campus.test/api/notices', {
    method: 'POST', headers: { Cookie: `campuscore_token=${token}`, Origin: 'https://campus.test', 'Content-Type': 'application/json' }, body: '{',
  }))).status, 400);
  assert.equal((await route.POST(request(token, { method: 'POST', headers: { 'Content-Type': 'text/plain' } }))).status, 415);
});

for (const status of [400, 401, 403, 404, 409, 429, 500, 502, 503]) {
  test(`preserves backend ${status} but removes unknown error messages, secrets and traces`, async () => {
    globalThis.fetch = async () => Response.json({ message: 'private backend credential',
      trace: 'private stack', accessToken: 'private token', details: ['private detail'] }, { status });
    const response = await modules()('src/app/api/notices/route.ts').GET(request(await credential()));
    assert.equal(response.status, status);
    assert(!(await response.text()).includes('private'));
    privateResponse(response);
  });
}

test('preserves known public backend validation details and unknown faculty status', async () => {
  const route = modules()('src/app/api/notices/route.ts');
  globalThis.fetch = async () => Response.json({ message: 'Validation failed for one or more fields',
    details: ['title: Title is required', 'private diagnostic'] }, { status: 400 });
  assert.deepEqual((await (await route.GET(request(await credential()))).json()).details, ['title: Title is required']);
  const message = `Faculty not found with ID: ${facultyId}`;
  globalThis.fetch = async () => Response.json({ message }, { status: 404 });
  const response = await route.POST(request(await credential('SYSTEM_ADMIN'), {
    method: 'POST', body: { ...payload, audience: 'FACULTY', facultyId },
  }));
  assert.equal(response.status, 404);
  assert.equal((await response.json()).message, message);
});

test('student and representatives receive backend 403; the proxy does not elevate their role', async () => {
  const route = modules()('src/app/api/notices/route.ts');
  for (const role of ['STUDENT', 'MAIN_REP', 'SUB_REP']) {
    const token = await credential(role);
    globalThis.fetch = async (_url, options) => {
      assert.equal(options.headers.Authorization, `Bearer ${token}`);
      return Response.json({ message: 'Your role is read-only for notices.' }, { status: 403 });
    };
    assert.equal((await route.POST(request(token, { method: 'POST' }))).status, 403);
  }
});

for (const [name, result] of [
  ['HTML success', () => new Response('<html>private diagnostics</html>')],
  ['invalid DTO', () => Response.json([{ ...notice, category: 'OTHER' }])],
  ['redirect', () => new Response(null, { status: 307, headers: { Location: 'https://attacker.test' } })],
]) {
  test(`${name} becomes a safe 502`, async () => {
    globalThis.fetch = async () => result();
    const response = await modules()('src/app/api/notices/route.ts').GET(request(await credential()));
    assert.equal(response.status, 502);
    assert(!(await response.text()).includes('private'));
    assert.equal(response.headers.get('location'), null);
  });
}

test('backend connection failure returns a generic 503', async () => {
  globalThis.fetch = async () => { throw new Error('private host and credential information'); };
  const response = await modules()('src/app/api/notices/route.ts').GET(request(await credential()));
  assert.equal(response.status, 503);
  assert(!(await response.text()).includes('private'));
});

test('notice service calls only same-origin endpoints and uses the existing ApiError class', async () => {
  const load = modules();
  const service = load('src/services/noticeService.ts');
  const { ApiError } = load('src/services/api.ts');
  globalThis.fetch = async (url, options) => {
    assert.equal(url, '/api/notices?category=CAMPUS_LIFE');
    assert.equal(options.credentials, 'same-origin');
    assert.equal(options.cache, 'no-store');
    assert.equal(options.headers?.Authorization, undefined);
    return Response.json([notice]);
  };
  assert.deepEqual(await service.getNotices('CAMPUS_LIFE'), [notice]);
  let calls = 0;
  globalThis.fetch = async () => { calls++; return Response.json({ error: 'Forbidden', message: 'Read only', details: ['Public detail'] }, { status: 403 }); };
  await assert.rejects(service.createNotice(payload), (error) => error instanceof ApiError && error.status === 403
    && error.message === 'Read only' && error.details[0] === 'Public detail');
  assert.equal(calls, 1);
});

test('notice service sends the expected POST DTO and rejects author spoofing', async () => {
  const service = modules()('src/services/noticeService.ts');
  globalThis.fetch = async (url, options) => {
    assert.equal(url, '/api/notices'); assert.equal(options.method, 'POST');
    assert.deepEqual(JSON.parse(options.body), payload);
    return Response.json(notice, { status: 201 });
  };
  assert.deepEqual(await service.createNotice(payload), notice);
  globalThis.fetch = async () => assert.fail('Do not send untrusted author fields');
  await assert.rejects(service.createNotice({ ...payload, authorId: randomUUID() }), { status: 400 });
});

test('notice service handles invalid data and network failure safely', async () => {
  const service = modules()('src/services/noticeService.ts');
  globalThis.fetch = async () => Response.json({ wrong: 'response' });
  await assert.rejects(service.getNotices(), { status: 502 });
  await assert.rejects(service.getNotices('OTHER'), { status: 400 });
  globalThis.fetch = async () => { throw new Error('private network detail'); };
  await assert.rejects(service.getNotices(), (error) => error.status === 0 && !error.message.includes('private'));
});

for (const [initial, method] of ['missing', 'expired'].flatMap((initial) => ['GET', 'POST'].map((method) => [initial, method]))) {
  test(`${initial} access session ${method} uses the actual refresh handler, HttpOnly cookies and one retry`, async () => {
    const load = modules();
    const service = load('src/services/noticeService.ts');
    const route = load('src/app/api/notices/route.ts');
    const refreshRoute = load('src/app/api/auth/refresh/route.ts');
    let access = initial === 'expired' ? await credential('SYSTEM_ADMIN', 1) : undefined;
    const renewedAccess = await credential('SYSTEM_ADMIN');
    let refresh = randomUUID();
    let refreshCalls = 0;
    let noticeCalls = 0;
    globalThis.fetch = async (url, options) => {
      if (url === '/api/notices') {
        noticeCalls++;
        return route[method](request(access, { method, cookies: `campuscore_refresh=${refresh}` }));
      }
      if (url === '/api/auth/refresh') {
        const response = await refreshRoute.POST(new NextRequest('https://campus.test/api/auth/refresh', {
          method: 'POST', headers: { Cookie: `campuscore_refresh=${refresh}` },
        }));
        access = response.cookies.get('campuscore_token').value;
        refresh = response.cookies.get('campuscore_refresh').value;
        assert.equal(response.cookies.get('campuscore_token').httpOnly, true);
        assert.equal(response.cookies.get('campuscore_refresh').httpOnly, true);
        const browserBody = await response.clone().text();
        assert(!browserBody.includes(renewedAccess));
        assert(!browserBody.includes(refresh));
        return response;
      }
      if (url.endsWith('/api/v1/auth/refresh')) {
        refreshCalls++;
        assert.equal(JSON.parse(options.body).refreshToken, refresh);
        return Response.json({ accessToken: renewedAccess, refreshToken: randomUUID(),
          refreshTokenExpiresAt: Math.floor(Date.now() / 1000) + 3600 });
      }
      assert.equal(url, `${process.env.BACKEND_URL}/api/v1/notices`);
      assert.equal(options.headers.Authorization, `Bearer ${renewedAccess}`);
      assert.equal(options.method, method);
      if (method === 'POST') assert.deepEqual(JSON.parse(options.body), payload);
      return Response.json(method === 'GET' ? [notice] : notice, { status: method === 'GET' ? 200 : 201 });
    };
    assert.deepEqual(await (method === 'GET' ? service.getNotices() : service.createNotice(payload)),
      method === 'GET' ? [notice] : notice);
    assert.equal(refreshCalls, 1);
    assert.equal(noticeCalls, 2);
  });
}

test('concurrent expired requests share one refresh and retry only once', async () => {
  const service = modules()('src/services/noticeService.ts');
  let renewed = false;
  let calls = 0;
  globalThis.fetch = async (url) => {
    if (url === '/api/auth/refresh') {
      calls++;
      await new Promise((resolve) => setTimeout(resolve, 5));
      renewed = true;
      return Response.json({ success: true });
    }
    return renewed ? Response.json([notice]) : Response.json({}, { status: 401 });
  };
  assert.deepEqual(await Promise.all([service.getNotices(), service.getNotices()]), [[notice], [notice]]);
  assert.equal(calls, 1);
});

for (const status of [401, 503]) {
  test(`failed refresh ${status} is returned without retrying publication`, async () => {
    const service = modules()('src/services/noticeService.ts');
    let noticeCalls = 0;
    globalThis.fetch = async (url) => {
      if (url === '/api/auth/refresh') return Response.json({ error: 'private detail' }, { status });
      noticeCalls++; return Response.json({}, { status: 401 });
    };
    await assert.rejects(service.createNotice(payload), (error) => error.status === status && !error.message.includes('private'));
    assert.equal(noticeCalls, 1);
  });
}

test('a second 401 does not create an infinite refresh loop', async () => {
  const service = modules()('src/services/noticeService.ts');
  let refreshes = 0;
  globalThis.fetch = async (url) => {
    if (url === '/api/auth/refresh') { refreshes++; return Response.json({ success: true }); }
    return Response.json({}, { status: 401 });
  };
  await assert.rejects(service.getNotices(), { status: 401 });
  assert.equal(refreshes, 1);
});

test('TypeScript DTO fields and enum unions match the actual Java contracts', () => {
  const types = ts.createSourceFile('notice.ts', readFileSync('src/types/notice.ts', 'utf8'), ts.ScriptTarget.Latest, true);
  for (const name of ['NoticeRequestDto', 'NoticeResponseDto']) {
    const declaration = types.statements.find((node) => ts.isInterfaceDeclaration(node) && node.name.text === name);
    const java = readFileSync(`../backend/src/main/java/com/campuscore/backend/dto/${name}.java`, 'utf8');
    const fields = Array.from(java.matchAll(/^\s*private \w+ (\w+);/gm), (match) => match[1]).sort();
    assert.deepEqual(declaration.members.map((member) => member.name.getText(types)).sort(), fields);
  }
  for (const name of ['NoticeCategory', 'NoticeAudience']) {
    const declaration = types.statements.find((node) => ts.isTypeAliasDeclaration(node) && node.name.text === name);
    const java = readFileSync(`../backend/src/main/java/com/campuscore/backend/enums/${name}.java`, 'utf8');
    const members = java.match(/\{([^}]+)\}/s)[1].split(',').map((member) => member.trim()).sort();
    assert.deepEqual(declaration.type.types.map((type) => type.literal.text).sort(), members);
  }
});
