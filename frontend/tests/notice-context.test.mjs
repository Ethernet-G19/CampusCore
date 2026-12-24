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
const key = randomBytes(64);
process.env.JWT_SECRET = key.toString('base64');
const originalFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = originalFetch; delete globalThis[Symbol.for('campuscore.refresh-client.v1')]; });

function load(relativePath) {
  const cache = new Map();
  function moduleAt(filename) {
    if (cache.has(filename)) return cache.get(filename).exports;
    const module = { exports: {} }; cache.set(filename, module);
    const code = ts.transpileModule(readFileSync(filename, 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
    }).outputText;
    new Function('require', 'module', 'exports', code)((name) => {
      if (name.startsWith('.')) return moduleAt(path.resolve(path.dirname(filename), name) + '.ts');
      if (name.startsWith('@/')) return moduleAt(path.resolve('src', name.slice(2)) + '.ts');
      return require(name);
    }, module, module.exports);
    return module.exports;
  }
  return moduleAt(path.resolve(relativePath));
}
const faculty = { id: randomUUID(), name: 'Real API faculty' };
const session = (role = 'STUDENT') => ({ displayName: 'Current User', role, facultyId: faculty.id, facultyName: faculty.name });
async function signed(role = 'STUDENT') {
  return new SignJWT({ role: `ROLE_${role}` }).setSubject(randomUUID()).setProtectedHeader({ alg: 'HS512' }).setExpirationTime('1h').sign(key);
}
const request = (token) => new NextRequest('https://campus.test/api/notices/context', {
  headers: token ? { cookie: `campuscore_token=${token}` } : {},
});
const route = () => load('src/app/api/notices/context/route.ts');

for (const role of ['SYSTEM_ADMIN', 'FACULTY_ADMIN', 'MAIN_REP', 'SUB_REP', 'STUDENT']) {
  test(`context for ${role} forwards only the verified cookie and public fields`, async () => {
    const token = await signed(role);
    const calls = [];
    globalThis.fetch = async (url, options) => {
      calls.push(url);
      assert.equal(options.headers.Authorization, `Bearer ${token}`);
      assert.equal(options.cache, 'no-store'); assert.equal(options.redirect, 'manual');
      return Response.json(url.endsWith('/session') ? { ...session(role), password: 'must-not-escape', accessToken: 'must-not-escape' }
        : [{ ...faculty, internal: 'must-not-escape' }]);
    };
    const response = await route().GET(request(token));
    assert.equal(response.status, 200);
    assert.match(response.headers.get('Cache-Control'), /no-store/);
    assert.deepEqual(await response.json(), { ...session(role), faculties: role === 'SYSTEM_ADMIN' ? [faculty] : [] });
    assert.equal(calls.length, role === 'SYSTEM_ADMIN' ? 2 : 1);
  });
}
test('missing and forged cookies fail before backend access', async () => {
  globalThis.fetch = () => { assert.fail('Backend must not be called'); };
  for (const token of [null, 'forged']) assert.equal((await route().GET(request(token))).status, 401);
});
test('live backend role overrides older JWT role and never loads other faculties for Faculty Admin', async () => {
  const calls = [];
  globalThis.fetch = async (url) => { calls.push(url); return Response.json(session('FACULTY_ADMIN')); };
  const response = await route().GET(request(await signed('SYSTEM_ADMIN')));
  assert.deepEqual(await response.json(), { ...session('FACULTY_ADMIN'), faculties: [] });
  assert.equal(calls.length, 1);
});
test('a user with no faculty has explicit null context', async () => {
  globalThis.fetch = async () => Response.json({ ...session(), facultyId: null, facultyName: null });
  assert.deepEqual(await (await route().GET(request(await signed()))).json(), {
    ...session(), facultyId: null, facultyName: null, faculties: [],
  });
});
for (const [name, data] of [
  ['invalid role', { ...session(), role: 'SUPERUSER' }],
  ['missing faculty ID', { ...session(), facultyId: undefined }],
  ['invalid faculty ID', { ...session(), facultyId: 'Faculty A' }],
  ['mismatched null faculty', { ...session(), facultyId: null }],
]) test(`${name} fails closed`, async () => {
  globalThis.fetch = async () => Response.json(data);
  assert.equal((await route().GET(request(await signed()))).status, 502);
});
for (const status of [401, 403, 302, 500]) test(`context backend ${status} is handled without leaking diagnostics`, async () => {
  globalThis.fetch = async () => Response.json({ message: 'private implementation diagnostic' }, { status });
  const response = await route().GET(request(await signed()));
  assert.equal(response.status, [401, 403].includes(status) ? status : 502);
  assert.ok(!(await response.text()).includes('private implementation'));
});
test('malformed faculty options fail closed', async () => {
  globalThis.fetch = async (url) => Response.json(url.endsWith('/session') ? session('SYSTEM_ADMIN') : [{ id: 'not-uuid', name: 'Faculty' }]);
  assert.equal((await route().GET(request(await signed('SYSTEM_ADMIN')))).status, 502);
});
test('connection failure is a safe 503', async () => {
  globalThis.fetch = async () => { throw Error('private backend address'); };
  const response = await route().GET(request(await signed()));
  assert.equal(response.status, 503); assert.ok(!(await response.text()).includes('private backend'));
});
test('browser context service uses the same-origin authenticated request path', async () => {
  globalThis.fetch = async (url, options) => {
    assert.equal(url, '/api/notices/context'); assert.equal(options.credentials, 'same-origin');
    return Response.json({ ...session(), faculties: [] });
  };
  assert.deepEqual(await load('src/services/noticeService.ts').getNoticeContext(), { ...session(), faculties: [] });
});
