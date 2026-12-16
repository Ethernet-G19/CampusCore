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
process.env.NODE_ENV = 'production';
const originalFetch = globalThis.fetch;
const cookieJar = new Map();
afterEach(() => { globalThis.fetch = originalFetch; cookieJar.clear(); process.env.JWT_SECRET = key.toString('base64'); });

// Execute the real TypeScript handlers with only external HTTP and request cookies replaced.
function load(relativePath) {
  const cache = new Map();
  function moduleAt(filename) {
    if (cache.has(filename)) return cache.get(filename).exports;
    const module = { exports: {} };
    cache.set(filename, module);
    const code = ts.transpileModule(readFileSync(filename, 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
    }).outputText;
    new Function('require', 'module', 'exports', code)((name) => {
      if (name === 'next/headers') return { cookies: () => ({ get: (key) => cookieJar.has(key) ? { value: cookieJar.get(key) } : undefined }) };
      if (name.startsWith('.')) return moduleAt(path.resolve(path.dirname(filename), name) + '.ts');
      if (name.startsWith('@/')) return moduleAt(path.resolve('src', name.slice(2)) + '.ts');
      return require(name);
    }, module, module.exports);
    return module.exports;
  }
  return moduleAt(path.resolve(relativePath));
}
const request = (body) => new Request('https://campus.test/api/auth', {
  method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
});
async function sign(overrides = {}, { expiry = true, subject = true, role = true, signingKey = key } = {}) {
  const claims = { ...(role ? { role: 'ROLE_SYSTEM_ADMIN' } : {}), ...overrides };
  let jwt = new SignJWT(claims).setProtectedHeader({ alg: 'HS512' });
  if (subject) jwt = jwt.setSubject('admin@example.test');
  if (expiry) jwt = jwt.setExpirationTime('2h');
  return jwt.sign(signingKey);
}
async function guard(token, route = '/admin/academic') {
  const headers = token ? { cookie: `campuscore_token=${token}` } : {};
  return load('src/middleware.ts').middleware(new NextRequest(`https://campus.test${route}`, { headers }));
}
for (const route of ['/admin/academic', '/admin/academic/nested', '/dashboard']) {
  test(`unauthenticated ${route} redirects to login`, async () => {
    const response = await guard(null, route);
    assert.equal(response.status, 307);
    assert.equal(new URL(response.headers.get('location')).pathname, '/auth/login');
  });
}
for (const [name, token] of [
  ['malformed', () => 'bad-token'],
  ['forged', () => sign({}, { signingKey: randomBytes(64) })],
  ['expired', async () => new SignJWT({ role: 'ROLE_SYSTEM_ADMIN' }).setProtectedHeader({ alg: 'HS512' }).setSubject('admin').setExpirationTime(1).sign(key)],
  ['missing expiry', () => sign({}, { expiry: false })],
  ['missing identity', () => sign({}, { subject: false })],
  ['missing role', () => sign({}, { role: false })],
  ['unknown role', () => sign({ role: 'SUPERUSER' })],
]) {
  test(`${name} token cannot unlock admin routes`, async () => {
    const response = await guard(await token());
    assert.equal(new URL(response.headers.get('location')).pathname, '/auth/login');
    assert.equal(response.cookies.get('campuscore_token').value, '');
  });
}
test('backend-prefixed System Admin JWT unlocks protected routes', async () => {
  for (const route of ['/admin/academic', '/dashboard']) assert.equal((await guard(await sign(), route)).status, 200);
});
test('Student cannot enter admin dashboard but can enter generic dashboard', async () => {
  const token = await sign({ role: 'ROLE_STUDENT' });
  assert.equal(new URL((await guard(token)).headers.get('location')).pathname, '/dashboard');
  assert.equal((await guard(token, '/dashboard')).status, 200);
});
test('missing signing configuration fails closed', async () => {
  const token = await sign(); delete process.env.JWT_SECRET;
  assert.equal(new URL((await guard(token)).headers.get('location')).pathname, '/auth/login');
});
test('invalid credentials are forwarded and do not create a cookie', async () => {
  globalThis.fetch = async (_url, options) => {
    assert.deepEqual(JSON.parse(options.body), { email: 'admin@example.test', password: 'wrong' });
    return Response.json({}, { status: 401 });
  };
  const response = await load('src/app/api/auth/login/route.ts').POST(request({ identifier: 'admin@example.test', password: 'wrong' }));
  assert.equal(response.status, 401); assert.equal(response.headers.get('set-cookie'), null);
});
test('verified login creates secure cookies and returns normalized role without exposing tokens', async () => {
  const token = await sign();
  globalThis.fetch = async () => Response.json({ accessToken: token, refreshToken: 'test-refresh', refreshTokenExpiresAt: Math.floor(Date.now()/1000)+604800 });
  const response = await load('src/app/api/auth/login/route.ts').POST(request({ identifier: 'admin@example.test', password: 'provided-to-backend' }));
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { success: true, role: 'SYSTEM_ADMIN' });
  const cookie = response.cookies.get('campuscore_token');
  assert.equal(cookie.value, token); assert.equal(cookie.httpOnly, true); assert.equal(cookie.secure, true);
  assert(cookie.expires instanceof Date);
});
test('login refuses backend tokens without required expiry', async () => {
  globalThis.fetch = async () => Response.json({ accessToken: await sign({}, { expiry: false }) });
  const response = await load('src/app/api/auth/login/route.ts').POST(request({ identifier: 'admin', password: 'password' }));
  assert.equal(response.status, 502); assert.equal(response.headers.get('set-cookie'), null);
});
test('invitation capture sets only an HttpOnly registration cookie', async () => {
  const response = await load('src/app/api/auth/invitation/route.ts').POST(request({ token: 'opaque-registration-token' }));
  const cookie = response.cookies.get('campuscore_invitation');
  assert.equal(cookie.httpOnly, true); assert.equal(cookie.secure, true); assert.equal(cookie.path, '/api/auth');
  assert.equal(response.cookies.get('campuscore_token'), undefined);
  assert.deepEqual(await response.json(), { ready: true });
});
test('activation uses the private invitation cookie and never turns it into an access session', async () => {
  cookieJar.set('campuscore_invitation', 'invitation-from-email');
  globalThis.fetch = async (url, options) => {
    assert(url.endsWith('/api/v1/auth/magic-link/redeem'));
    assert.equal(JSON.parse(options.body).token, 'invitation-from-email');
    return Response.json({ accessToken: 'ignored-registration-response', refreshToken: 'ignored' });
  };
  const response = await load('src/app/api/auth/activate/route.ts').POST(request({ token: 'untrusted-body-token', firstName: 'Test', lastName: 'User', password: 'password123' }));
  assert.equal(response.status, 200);
  assert.equal(response.cookies.get('campuscore_invitation').maxAge, 0);
  assert.equal(response.cookies.get('campuscore_token'), undefined);
});
test('invalid or used invitation produces an activation error', async () => {
  cookieJar.set('campuscore_invitation', 'used-token');
  globalThis.fetch = async () => Response.json({}, { status: 400 });
  const response = await load('src/app/api/auth/activate/route.ts').POST(request({ firstName: 'Test', lastName: 'User', password: 'password123' }));
  assert.equal(response.status, 400); assert.equal(response.cookies.get('campuscore_token'), undefined);
});
test('backend registration link reaches frontend activation', async () => {
  const response = await load('src/app/register/route.ts').GET(new NextRequest('https://campus.test/register?token=email-token'));
  assert.equal(response.headers.get('location'), 'https://campus.test/auth/activate');
  assert.equal(response.cookies.get('campuscore_invitation').value, 'email-token');
  assert.equal(response.headers.get('referrer-policy'), 'no-referrer');
});

for (const status of [401, 403, 404]) {
  test(`login hides account existence for backend ${status}`, async () => {
    globalThis.fetch = async () => Response.json({}, { status });
    const response = await load('src/app/api/auth/login/route.ts').POST(request({ identifier: 'unknown@example.test', password: 'password' }));
    assert.equal(response.status, 401);
    assert.deepEqual(await response.json(), { error: 'Invalid email or password' });
    assert.equal(response.headers.get('set-cookie'), null);
  });
}
for (const bad of [null, {}, { accessToken: 42 }, { accessToken: 'forged', refreshToken: 'x' }]) {
  test(`login rejects unexpected backend data ${JSON.stringify(bad)}`, async () => {
    globalThis.fetch = async () => Response.json(bad);
    const response = await load('src/app/api/auth/login/route.ts').POST(request({ identifier: 'admin@example.test', password: 'password' }));
    assert.equal(response.status, 502); assert.equal(response.headers.get('set-cookie'), null);
  });
}
test('refresh rotates both cookies using backend expiration', async () => {
  const token = await sign(); const expires = Math.floor(Date.now()/1000)+3600;
  globalThis.fetch = async (url, options) => {
    assert(url.endsWith('/api/v1/auth/refresh'));
    assert.equal(JSON.parse(options.body).refreshToken, 'old-refresh');
    return Response.json({ accessToken: token, refreshToken: 'rotated-refresh', refreshTokenExpiresAt: expires });
  };
  const response = await load('src/app/api/auth/refresh/route.ts').POST(new NextRequest('https://campus.test/api/auth/refresh', { headers: { cookie: 'campuscore_refresh=old-refresh' } }));
  assert.equal(response.status, 200);
  assert.equal(response.cookies.get('campuscore_refresh').value, 'rotated-refresh');
  assert.equal(response.cookies.get('campuscore_refresh').expires.getTime(), expires*1000);
});
test('revoked refresh clears both session cookies', async () => {
  globalThis.fetch = async () => Response.json({}, { status: 401 });
  const response = await load('src/app/api/auth/refresh/route.ts').POST(new NextRequest('https://campus.test/api/auth/refresh', { headers: { cookie: 'campuscore_refresh=revoked' } }));
  assert.equal(response.status, 401);
  assert.equal(response.cookies.get('campuscore_token').value, '');
  assert.equal(response.cookies.get('campuscore_refresh').value, '');
});
test('logout revokes backend refresh token and clears cookies', async () => {
  cookieJar.set('campuscore_refresh', 'active-refresh');
  globalThis.fetch = async (url, options) => {
    assert(url.endsWith('/api/v1/auth/logout'));
    assert.equal(JSON.parse(options.body).refreshToken, 'active-refresh');
    return new Response(null, { status: 204 });
  };
  const response = await load('src/app/api/auth/logout/route.ts').POST();
  assert.equal(response.status, 200);
  assert.equal(response.cookies.get('campuscore_token').value, '');
  assert.equal(response.cookies.get('campuscore_refresh').value, '');
});
test('logout reports failed revocation without keeping local cookies', async () => {
  cookieJar.set('campuscore_refresh', 'active-refresh');
  globalThis.fetch = async () => { throw Error('offline'); };
  const response = await load('src/app/api/auth/logout/route.ts').POST();
  assert.equal(response.status, 503); assert.equal(response.cookies.get('campuscore_refresh').value, '');
});
test('expired access with refresh cookie routes through server refresh', async () => {
  const response = await load('src/middleware.ts').middleware(new NextRequest('https://campus.test/admin/academic', { headers: { cookie: 'campuscore_refresh=refresh' } }));
  assert.equal(new URL(response.headers.get('location')).pathname, '/auth/refresh');
});

for (const headers of [{ 'next-router-prefetch': '1' }, { purpose: 'prefetch' }, { 'sec-purpose': 'prefetch;prerender' }]) {
  for (const access of ['', 'campuscore_token=invalid; ']) test(`unauthenticated prefetch ${Object.keys(headers)[0]} ${access ? 'invalid' : 'missing'} access has no refresh side effects`, async () => {
    globalThis.fetch = () => assert.fail('Prefetch must not contact authentication service');
    const response = await load('src/middleware.ts').middleware(new NextRequest('https://campus.test/dashboard/bookings', {
      headers: { ...headers, cookie: access + 'campuscore_refresh=private-test-placeholder' },
    }));
    assert.equal(response.status, 401); assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.equal(response.headers.get('set-cookie'), null); assert.equal(response.headers.get('location'), null);
  });
}
test('authenticated prefetch still enforces admin authority', async () => {
  const token = await sign({ role: 'ROLE_STUDENT' });
  const response = await load('src/middleware.ts').middleware(new NextRequest('https://campus.test/admin/academic', {
    headers: { 'next-router-prefetch': '1', cookie: `campuscore_token=${token}` },
  }));
  assert.equal(response.status, 307); assert.equal(new URL(response.headers.get('location')).pathname, '/dashboard');
});

for (const headers of [{ 'next-router-prefetch': '1' }, { purpose: 'prefetch' }, { 'sec-purpose': 'prefetch;prerender' }]) test(`redirected prefetch ${Object.keys(headers)[0]} cannot consume or clear refresh cookies`, async () => {
  globalThis.fetch = () => assert.fail('Redirected prefetch must not rotate the refresh token');
  const response = await load('src/app/auth/refresh/route.ts').GET(new NextRequest('https://campus.test/auth/refresh?next=/dashboard', {
    headers: { ...headers, cookie: 'campuscore_refresh=private-test-placeholder' },
  }));
  assert.equal(response.status, 401); assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.equal(response.headers.get('set-cookie'), null); assert.equal(response.headers.get('location'), null);
});
