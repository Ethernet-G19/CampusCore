import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ts = require('typescript');
const source = readFileSync('src/lib/workspace.ts', 'utf8');
const output = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
const module = { exports: {} };
new Function('module', 'exports', output)(module, module.exports);
const { workspaceRoleLabels, workspaceInitials, canAccessAcademicAdmin, canAccessOnboarding } = module.exports;

test('all five CampusCore roles have distinct, accurate labels', () => {
  assert.deepEqual(Object.keys(workspaceRoleLabels).sort(),
    ['SYSTEM_ADMIN', 'FACULTY_ADMIN', 'MAIN_REP', 'SUB_REP', 'STUDENT'].sort());
  assert.equal(new Set(Object.values(workspaceRoleLabels)).size, 5);
});

test('academic administration links are restricted to System Admin', () => {
  for (const role of Object.keys(workspaceRoleLabels)) {
    assert.equal(canAccessAcademicAdmin(role), role === 'SYSTEM_ADMIN');
  }
  assert.equal(canAccessAcademicAdmin(undefined), false);
});

test('onboarding navigation is role-gated and permitted roles include system/faculty/main reps', () => {
  for (const role of Object.keys(workspaceRoleLabels)) {
    assert.equal(canAccessOnboarding(role), ['SYSTEM_ADMIN', 'FACULTY_ADMIN', 'MAIN_REP'].includes(role));
  }
  assert.equal(canAccessOnboarding(undefined), false);
});

test('initials come only from verified display names', () => {
  assert.equal(workspaceInitials('  Senan  Senujaya '), 'SS');
  assert.equal(workspaceInitials('Student'), 'S');
  assert.equal(workspaceInitials(''), '?');
});
