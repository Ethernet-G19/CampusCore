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
const originalAbortSignalTimeout = AbortSignal.timeout;
const originalSecret = process.env.JWT_SECRET;
const originalBackend = process.env.BACKEND_URL;
process.env.JWT_SECRET = signingKey.toString('base64');
process.env.BACKEND_URL = 'http://onboarding-backend.test:8080';

afterEach(() => {
  globalThis.fetch = originalFetch;
  AbortSignal.timeout = originalAbortSignalTimeout;
  process.env.JWT_SECRET = signingKey.toString('base64');
});
process.on('exit', () => {
  if (originalSecret === undefined) delete process.env.JWT_SECRET;
  else process.env.JWT_SECRET = originalSecret;
  if (originalBackend === undefined) delete process.env.BACKEND_URL;
  else process.env.BACKEND_URL = originalBackend;
});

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
    new Function('require', 'module', 'exports', code)(
      (name) => {
        if (name.startsWith('@/')) return load(path.resolve('src', name.slice(2)) + '.ts');
        if (name.startsWith('.')) return load(path.resolve(path.dirname(filename), name) + '.ts');
        return require(name);
      },
      module,
      module.exports
    );
    return module.exports;
  }
  return load;
}

async function credential(role = 'MAIN_REP', expiration = '5m', key = signingKey) {
  return new SignJWT({ role: `ROLE_${role}` })
    .setProtectedHeader({ alg: 'HS512' })
    .setSubject(`${randomUUID()}@uom.lk`)
    .setExpirationTime(expiration)
    .sign(key);
}

const facultyA = { id: randomUUID(), name: 'Engineering' };
const facultyB = { id: randomUUID(), name: 'Science' };
const degreeA = { id: randomUUID(), name: 'CSE', facultyId: facultyA.id, facultyName: 'Engineering' };
const degreeB = { id: randomUUID(), name: 'Physics', facultyId: facultyB.id, facultyName: 'Science' };
const batchA = { id: randomUUID(), name: 'Batch 24', year: '2024', degreeId: degreeA.id, degreeName: 'CSE' };
const batchA2 = { id: randomUUID(), name: 'Batch 25', year: '2025', degreeId: degreeA.id, degreeName: 'CSE' };
const batchB = { id: randomUUID(), name: 'Batch 24', year: '2024', degreeId: degreeB.id, degreeName: 'Physics' };
const userId = randomUUID();

test('parseBulkEmailText splits CSV/newlines, trims, lowercases, and flags invalid & duplicates', () => {
  const { parseBulkEmailText } = modules()('src/lib/onboarding-contract.ts');
  const parsed = parseBulkEmailText('email\n Alice@UOM.LK, bad-email; alice@uom.lk\nbob@cse.uom.lk');
  assert.equal(parsed.length, 4);
  assert.deepEqual(
    parsed.map((entry) => [entry.normalized, entry.validSyntax, entry.duplicateInInput]),
    [
      ['alice@uom.lk', true, false],
      ['bad-email', false, false],
      ['alice@uom.lk', true, true],
      ['bob@cse.uom.lk', true, false],
    ]
  );
});

test('pending invitation actions are limited to roles each actor can invite', () => {
  const { canManagePendingInvitation } = modules()('src/lib/onboarding-contract.ts');
  assert.equal(canManagePendingInvitation('MAIN_REP', 'STUDENT'), true);
  assert.equal(canManagePendingInvitation('MAIN_REP', 'SUB_REP'), true);
  assert.equal(canManagePendingInvitation('MAIN_REP', 'MAIN_REP'), false);
  assert.equal(canManagePendingInvitation('FACULTY_ADMIN', 'MAIN_REP'), true);
  assert.equal(canManagePendingInvitation('FACULTY_ADMIN', 'STUDENT'), true);
  assert.equal(canManagePendingInvitation('FACULTY_ADMIN', 'FACULTY_ADMIN'), false);
  assert.equal(canManagePendingInvitation('SYSTEM_ADMIN', 'FACULTY_ADMIN'), true);
  assert.equal(canManagePendingInvitation('STUDENT', 'STUDENT'), false);
  assert.equal(canManagePendingInvitation('SUB_REP', 'STUDENT'), false);
});

test('onboarding context scopes faculties/degrees for MAIN_REP and denies management for STUDENT/SUB_REP', async () => {
  const load = modules();
  const route = load('src/app/api/admin/onboarding/context/route.ts');

  const studentToken = await credential('STUDENT');
  globalThis.fetch = async (url) => {
    assert.equal(url, 'http://onboarding-backend.test:8080/api/v1/session');
    return Response.json({
      displayName: 'Student User',
      role: 'STUDENT',
      facultyId: facultyA.id,
      facultyName: 'Engineering',
      batchId: null,
      password: 'must-not-propagate',
    });
  };
  const studentRes = await route.GET(
    new NextRequest('https://campus.test/api/admin/onboarding/context', {
      headers: { Cookie: `campuscore_token=${studentToken}` },
    })
  );
  assert.equal(studentRes.status, 200);
  const studentJson = await studentRes.json();
  assert.equal(studentJson.canManageOnboarding, false);
  assert.deepEqual(studentJson.faculties, []);

  const repToken = await credential('MAIN_REP');
  globalThis.fetch = async (url) => {
    if (url.endsWith('/api/v1/session')) {
      return Response.json({
        displayName: 'Main Rep',
        role: 'MAIN_REP',
        facultyId: facultyA.id,
        facultyName: 'Engineering',
        batchId: batchA.id,
      });
    }
    if (url.endsWith('/api/v1/faculties')) return Response.json([facultyA, facultyB]);
    if (url.includes('/api/v1/degrees')) return Response.json([degreeA, degreeB]);
    if (url.endsWith('/api/v1/batches')) return Response.json([batchA, batchA2, batchB]);
    return Response.json({}, { status: 404 });
  };
  const repRes = await route.GET(
    new NextRequest('https://campus.test/api/admin/onboarding/context', {
      headers: { Cookie: `campuscore_token=${repToken}` },
    })
  );
  assert.equal(repRes.status, 200);
  const repJson = await repRes.json();
  assert.equal(repJson.canManageOnboarding, true);
  assert.deepEqual(repJson.faculties, [facultyA]);
  assert.deepEqual(repJson.degrees, [degreeA]);
  assert.deepEqual(repJson.batches, [batchA]);

  globalThis.fetch = async (url) =>
    url.endsWith('/api/v1/session')
      ? Response.json({
          displayName: 'Unassigned Main Rep',
          role: 'MAIN_REP',
          facultyId: facultyA.id,
          facultyName: 'Engineering',
          batchId: null,
        })
      : assert.fail('Missing batch scope must not load management options');
  const unassignedRes = await route.GET(
    new NextRequest('https://campus.test/api/admin/onboarding/context', {
      headers: { Cookie: `campuscore_token=${repToken}` },
    })
  );
  const unassignedJson = await unassignedRes.json();
  assert.equal(unassignedJson.canManageOnboarding, false);
  assert.deepEqual(unassignedJson.batches, []);
});

test('bulk invite proxy enforces same-origin, role RBAC, strict schema, and forwards partial results & 429', async () => {
  const route = modules()('src/app/api/admin/onboarding/bulk-invite/route.ts');
  const makeReq = (token, body, headers = {}) =>
    new NextRequest('https://campus.test/api/admin/onboarding/bulk-invite', {
      method: 'POST',
      headers: {
        Origin: 'https://campus.test',
        'Content-Type': 'application/json',
        ...(token ? { Cookie: `campuscore_token=${token}` } : {}),
        ...headers,
      },
      body: JSON.stringify(body),
    });

  globalThis.fetch = async () => assert.fail('Invalid request must not contact backend');
  const validPayload = { facultyId: facultyA.id, batchId: batchA.id, emails: ['a@uom.lk'] };

  assert.equal((await route.POST(makeReq(null, validPayload))).status, 401);
  assert.equal((await route.POST(makeReq(await credential('STUDENT'), validPayload))).status, 403);
  assert.equal((await route.POST(makeReq(await credential('SUB_REP'), validPayload))).status, 403);
  assert.equal((await route.POST(makeReq(await credential('MAIN_REP'), {
    ...validPayload,
    emails: Array.from({ length: 51 }, (_, index) => `student${index}@uom.lk`),
  }))).status, 400);
  assert.equal(
    (await route.POST(makeReq(await credential('MAIN_REP'), validPayload, { Origin: 'https://evil.test' }))).status,
    403
  );
  assert.equal(
    (await route.POST(makeReq(await credential('MAIN_REP'), { ...validPayload, role: 'SYSTEM_ADMIN' }))).status,
    400
  );

  const repToken = await credential('MAIN_REP');
  assert.equal(route.maxDuration, 120);
  globalThis.fetch = async () =>
    Response.json({ message: 'Rate limit exceeded' }, { status: 429 });
  assert.equal((await route.POST(makeReq(repToken, validPayload))).status, 429);

  let upstreamTimeout;
  AbortSignal.timeout = (milliseconds) => {
    upstreamTimeout = milliseconds;
    return originalAbortSignalTimeout(milliseconds);
  };
  globalThis.fetch = async (url, options) => {
    assert.equal(url, 'http://onboarding-backend.test:8080/api/v1/admin/invite-students/bulk');
    assert.equal(options.headers.Authorization, `Bearer ${repToken}`);
    assert.equal(upstreamTimeout, 110000);
    return Response.json({
      facultyId: facultyA.id,
      batchId: batchA.id,
      totalRequested: 2,
      sentCount: 1,
      skippedCount: 0,
      failedCount: 1,
      extraSecret: 'stripped',
      results: [
        { row: 1, email: 'a@uom.lk', status: 'SENT', message: 'Sent' },
        { row: 2, email: 'bad', status: 'FAILED_INVALID_EMAIL', message: 'Invalid' },
      ],
    });
  };
  const okRes = await route.POST(makeReq(repToken, { ...validPayload, emails: ['a@uom.lk', 'bad'] }));
  assert.equal(okRes.status, 200);
  const okBody = await okRes.json();
  assert.equal(okBody.sentCount, 1);
  assert.equal(okBody.extraSecret, undefined);
});

test('pending invitation proxy validates roles and forwards resend/cancel actions', async () => {
  const route = modules()('src/app/api/admin/onboarding/invitation/route.ts');
  const makeReq = (token, body, headers = {}) =>
    new NextRequest('https://campus.test/api/admin/onboarding/invitation', {
      method: 'POST',
      headers: {
        Origin: 'https://campus.test',
        'Content-Type': 'application/json',
        ...(token ? { Cookie: `campuscore_token=${token}` } : {}),
        ...headers,
      },
      body: JSON.stringify(body),
    });

  globalThis.fetch = async () => assert.fail('Invalid invitation action must not contact backend');
  const validPayload = { action: 'resend', email: 'pending@uom.lk' };
  assert.equal((await route.POST(makeReq(null, validPayload))).status, 401);
  assert.equal((await route.POST(makeReq(await credential('STUDENT'), validPayload))).status, 403);
  assert.equal((await route.POST(makeReq(await credential('MAIN_REP'), {
    ...validPayload,
    action: 'delete',
  }))).status, 400);
  assert.equal((await route.POST(makeReq(await credential('MAIN_REP'), {
    ...validPayload,
    email: 'invalid',
  }))).status, 400);
  assert.equal(
    (await route.POST(makeReq(await credential('MAIN_REP'), validPayload, { Origin: 'https://evil.test' }))).status,
    403
  );

  const repToken = await credential('MAIN_REP');
  for (const action of ['resend', 'cancel']) {
    globalThis.fetch = async (url, options) => {
      assert.equal(url, `http://onboarding-backend.test:8080/api/v1/admin/invitations/${action}`);
      assert.equal(options.headers.Authorization, `Bearer ${repToken}`);
      assert.deepEqual(JSON.parse(options.body), { email: 'pending@uom.lk' });
      return Response.json({ status: 'success', message: 'ok', extraSecret: 'stripped' });
    };
    const response = await route.POST(makeReq(repToken, { ...validPayload, action }));
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.status, 'success');
    assert.equal(body.extraSecret, undefined);
  }
});

test('roster proxy validates query filters, blocks unauthorized roles, and strips extra fields', async () => {
  const route = modules()('src/app/api/admin/roster/route.ts');
  const makeReq = (token, query = '') =>
    new NextRequest(`https://campus.test/api/admin/roster${query}`, {
      headers: token ? { Cookie: `campuscore_token=${token}` } : {},
    });

  globalThis.fetch = async () => assert.fail('Unauthorized roster call must not reach backend');
  assert.equal((await route.GET(makeReq(null))).status, 401);
  assert.equal((await route.GET(makeReq(await credential('SUB_REP')))).status, 403);
  assert.equal((await route.GET(makeReq(await credential('MAIN_REP'), '?batchId=not-uuid'))).status, 400);
  assert.equal((await route.GET(makeReq(await credential('MAIN_REP'), '?unknown=1'))).status, 400);
  for (const invalid of ['?page=-1', '?page=1.5', '?page=9007199254740992', '?size=0', '?size=101',
    '?page=0&page=1', `?search=${'x'.repeat(201)}`]) {
    assert.equal((await route.GET(makeReq(await credential('MAIN_REP'), invalid))).status, 400, invalid);
  }

  const repToken = await credential('MAIN_REP');
  globalThis.fetch = async (url, options) => {
    assert.equal(
      url,
      `http://onboarding-backend.test:8080/api/v1/admin/roster?batchId=${batchA.id}&status=PENDING&page=2&size=10&search=pending%40uom.lk`
    );
    assert.equal(options.headers.Authorization, `Bearer ${repToken}`);
    return Response.json({
      items: [{
        userId: null,
        email: 'pending@uom.lk',
        firstName: null,
        lastName: null,
        role: 'STUDENT',
        activationStatus: 'PENDING',
        facultyId: facultyA.id,
        facultyName: 'Engineering',
        degreeId: degreeA.id,
        degreeName: 'CSE',
        batchId: batchA.id,
        batchName: 'Batch 24',
        batchYear: '2024',
        invitedAt: '2026-11-28T10:00:00Z',
        invitationExpiresAt: '2026-11-30T10:00:00Z',
        tokenHash: 'must-never-leak',
      }],
      page: 2,
      size: 10,
      totalElements: 21,
      totalPages: 3,
      hasNext: false,
      hasPrevious: true,
    });
  };
  const res = await route.GET(makeReq(repToken,
    `?batchId=${batchA.id}&status=PENDING&page=2&size=10&search=pending%40uom.lk`));
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.items.length, 1);
  assert.equal(body.items[0].activationStatus, 'PENDING');
  assert.equal(body.items[0].tokenHash, undefined);
  assert.equal(body.page, 2);
  assert.equal(body.totalPages, 3);
  assert.equal(body.hasNext, false);

  globalThis.fetch = async (url) => {
    assert.equal(url, 'http://onboarding-backend.test:8080/api/v1/admin/roster?page=0&size=20&search=unknown');
    return Response.json({ items: [], page: 0, size: 20, totalElements: 0, totalPages: 0, hasNext: false, hasPrevious: false });
  };
  const noMatches = await route.GET(makeReq(repToken, '?page=0&size=20&search=unknown'));
  assert.equal(noMatches.status, 200);
  assert.deepEqual(await noMatches.json(), {
    items: [], page: 0, size: 20, totalElements: 0, totalPages: 0, hasNext: false, hasPrevious: false,
  });

  for (const page of [1, 2147483647]) {
    globalThis.fetch = async () => Response.json({ items: [], page, size: 20,
      totalElements: 20, totalPages: 1, hasNext: false, hasPrevious: true });
    const empty = await route.GET(makeReq(repToken, `?page=${page}&size=20`));
    assert.equal(empty.status, 200);
    assert.deepEqual(await empty.json(), { items: [], page, size: 20,
      totalElements: 20, totalPages: 1, hasNext: false, hasPrevious: true });
  }
});

test('sub-rep promotion/demotion proxy validates UUID, action, origin, and role RBAC', async () => {
  const route = modules()('src/app/api/admin/reps/[userId]/[action]/route.ts');
  const call = (token, id = userId, action = 'promote', origin = 'https://campus.test') =>
    route.POST(
      new NextRequest(`https://campus.test/api/admin/reps/${id}/${action}`, {
        method: 'POST',
        headers: {
          Origin: origin,
          ...(token ? { Cookie: `campuscore_token=${token}` } : {}),
        },
      }),
      { params: { userId: id, action } }
    );

  globalThis.fetch = async () => assert.fail('Invalid rep call must not reach backend');
  const repToken = await credential('MAIN_REP');
  assert.equal((await call(repToken, 'bad-id', 'promote')).status, 404);
  assert.equal((await call(repToken, userId, 'make-admin')).status, 404);
  assert.equal((await call(repToken, userId, 'promote', 'https://attacker.test')).status, 403);
  assert.equal((await call(await credential('STUDENT'), userId, 'promote')).status, 403);

  globalThis.fetch = async (url, options) => {
    assert.equal(url, `http://onboarding-backend.test:8080/api/v1/admin/users/${userId}/promote-sub-rep`);
    assert.equal(options.headers.Authorization, `Bearer ${repToken}`);
    return Response.json({
      userId,
      email: 'student@uom.lk',
      firstName: 'A',
      lastName: 'B',
      role: 'SUB_REP',
      facultyId: facultyA.id,
      facultyName: 'Engineering',
      degreeId: degreeA.id,
      degreeName: 'CSE',
      batchId: batchA.id,
      batchName: 'Batch 24',
    });
  };
  const res = await call(repToken, userId, 'promote');
  assert.equal(res.status, 200);
  assert.equal((await res.json()).role, 'SUB_REP');
});

test('onboardingService uses same-origin cookies, refreshes once on 401, and never retries 403', async () => {
  const service = modules()('src/services/onboardingService.ts');
  let refreshed = false;
  let rosterCalls = 0;
  const noMatches = { items: [], page: 0, size: 20, totalElements: 0, totalPages: 0, hasNext: false, hasPrevious: false };

  globalThis.fetch = async (url, options) => {
    assert.equal(options.credentials, 'same-origin');
    assert.equal(new Headers(options.headers).get('Authorization'), null);
    if (url === '/api/auth/refresh') {
      refreshed = true;
      return Response.json({ success: true });
    }
    assert.equal(url, '/api/admin/roster?page=0&size=20&search=no+such+member');
    rosterCalls++;
    if (!refreshed) return Response.json({}, { status: 401 });
    return Response.json(noMatches);
  };

  const list = await service.getRoster({ page: 0, size: 20, search: ' no such member ' });
  assert.deepEqual(list, noMatches);
  assert.equal(refreshed, true);
  assert.equal(rosterCalls, 2);

  let refreshCount = 0;
  globalThis.fetch = async (url) => {
    if (url === '/api/auth/refresh') {
      refreshCount++;
      return Response.json({ success: true });
    }
    return Response.json({ error: 'Forbidden', message: 'Cross-batch denied' }, { status: 403 });
  };
  await assert.rejects(service.promoteToSubRep(userId), { status: 403 });
  assert.equal(refreshCount, 0);
});

test('onboarding uses the Workspace shell and exposes /admin/users as a role-gated alias', () => {
  const onboarding = readFileSync(path.resolve('src/components/onboarding/OnboardingWorkspace.tsx'), 'utf8');
  const page = readFileSync(path.resolve('src/app/dashboard/onboarding/page.tsx'), 'utf8');
  const alias = readFileSync(path.resolve('src/app/admin/users/page.tsx'), 'utf8');
  const middleware = readFileSync(path.resolve('src/middleware.ts'), 'utf8');
  assert.equal(onboarding.includes('Standalone navigation shell'), false);
  assert.equal(onboarding.includes('<aside'), false);
  assert.equal(onboarding.includes('<main'), false);
  assert.equal(page.includes('OnboardingWorkspace'), true);
  assert.equal(alias.includes("redirect('/dashboard/onboarding')"), true);
  assert.equal(middleware.includes("request.nextUrl.pathname === '/admin/users'"), true);
  assert.equal(middleware.includes("['SYSTEM_ADMIN', 'FACULTY_ADMIN', 'MAIN_REP']"), true);
});

test('roster ignores stale responses and onboarding content has responsive 320/375/1440-safe layouts', () => {
  const roster = readFileSync(path.resolve('src/components/onboarding/StudentRosterPanel.tsx'), 'utf8');
  const workspace = readFileSync(path.resolve('src/components/onboarding/OnboardingWorkspace.tsx'), 'utf8');
  assert.equal(roster.includes('const requestId = ++latestRequest.current'), true);
  assert.equal(roster.includes('requestId === latestRequest.current'), true);
  assert.equal(roster.includes('aria-label="Search roster"'), true);
  assert.equal(roster.includes('sm:grid-cols-2'), true);
  assert.equal(roster.includes('lg:grid-cols-5'), true);
  assert.equal(workspace.includes('sm:text-4xl'), true);
  assert.equal(workspace.includes('max-w-7xl'), true);
});
