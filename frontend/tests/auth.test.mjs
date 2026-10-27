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
  globalThis.fetch = async () => Response.json({ accessToken: token, refreshToken: 'test-refresh' });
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
test('backend registration link reaches frontend activation', () => {
  const response = load('src/app/register/route.ts').GET(new NextRequest('https://campus.test/register?token=email-token'));
  assert.equal(response.headers.get('location'), 'https://campus.test/auth/activate?token=email-token');
});
