import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { randomUUID } from 'node:crypto';

const require = createRequire(import.meta.url);
const ts = require('typescript');

function load(relativePath) {
  const filename = path.resolve(relativePath);
  const module = { exports: {} };
  const code = ts.transpileModule(readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText;
  new Function('require', 'module', 'exports', code)((name) => require(name), module, module.exports);
  return module.exports;
}
const tabs = load('src/lib/notice-tabs.ts');
const contract = load('src/lib/notice-contract.ts');

const facultyId = randomUUID();
const degreeId = randomUUID();
const base = {
  id: randomUUID(), title: 'Lab moved', content: 'Hall B today.', category: 'ACADEMIC',
  authorId: randomUUID(), authorName: 'Test Rep', createdAt: '2026-11-28T10:00:00Z',
};

test('GENERAL and FACULTY audiences belong to the Campus Life tab', () => {
  for (const audience of ['GENERAL', 'FACULTY']) {
    assert.equal(tabs.tabForAudience(audience), 'CAMPUS_LIFE');
    assert.equal(tabs.categoryForAudience(audience), 'CAMPUS_LIFE');
  }
});

test('BATCH and DEGREE_BATCH audiences belong to the Academics tab', () => {
  for (const audience of ['BATCH', 'DEGREE_BATCH']) {
    assert.equal(tabs.tabForAudience(audience), 'ACADEMICS');
    assert.equal(tabs.categoryForAudience(audience), 'ACADEMIC');
  }
});

test('every notice appears in exactly one tab', () => {
  const feed = ['GENERAL', 'FACULTY', 'BATCH', 'DEGREE_BATCH'].map((audience) => ({ audience }));
  const academics = feed.filter((notice) => tabs.tabForAudience(notice.audience) === 'ACADEMICS');
  const campus = feed.filter((notice) => tabs.tabForAudience(notice.audience) === 'CAMPUS_LIFE');
  assert.equal(academics.length + campus.length, feed.length);
  assert.deepEqual(academics.map((notice) => notice.audience), ['BATCH', 'DEGREE_BATCH']);
  assert.deepEqual(campus.map((notice) => notice.audience), ['GENERAL', 'FACULTY']);
});

test('DEGREE_BATCH response keeps the degree name', () => {
  const parsed = contract.parseNoticeResponse({
    ...base, audience: 'DEGREE_BATCH', facultyId, facultyName: 'Computing',
    degreeId, batchId: randomUUID(), degreeName: 'AI',
  });
  assert.ok(parsed);
  assert.equal(parsed.degreeName, 'AI');
});

test('a degree name on a BATCH notice is rejected', () => {
  const parsed = contract.parseNoticeResponse({
    ...base, audience: 'BATCH', facultyId, facultyName: 'Computing', batchNumber: 'B24', degreeName: 'AI',
  });
  assert.equal(parsed, null);
});

test('request: a rep can send DEGREE_BATCH with a degree and the ACADEMIC category', () => {
  const parsed = contract.parseNoticeRequest({
    title: 'AI lab', content: 'Bring laptops.', category: 'ACADEMIC', audience: 'DEGREE_BATCH',
    facultyId: null, degreeId,
  });
  assert.ok(parsed);
  assert.equal(parsed.degreeId, degreeId);
});

test('request: DEGREE_BATCH without a degree, or with CAMPUS_LIFE, is rejected', () => {
  assert.equal(contract.parseNoticeRequest({
    title: 'x', content: 'y', category: 'ACADEMIC', audience: 'DEGREE_BATCH', facultyId: null,
  }), null);
  assert.equal(contract.parseNoticeRequest({
    title: 'x', content: 'y', category: 'CAMPUS_LIFE', audience: 'DEGREE_BATCH', facultyId: null, degreeId,
  }), null);
});
const notice = (id, audience, day, category = 'ACADEMIC') =>
  ({ id, audience, category, createdAt: `2026-12-${day}T10:00:00Z` });

test('Home places all four audiences by audience, newest first', () => {
  const feed = [
    notice('general', 'GENERAL', '01'), notice('faculty', 'FACULTY', '02'),
    notice('batch', 'BATCH', '03'), notice('degree', 'DEGREE_BATCH', '04'),
  ];
  const ids = (tab) => tabs.latestForTab(feed, tab).map((item) => item.id);
  assert.deepEqual(ids('ACADEMICS'), ['degree', 'batch']);
  assert.deepEqual(ids('CAMPUS_LIFE'), ['faculty', 'general']);
});

test('a legacy ACADEMIC + GENERAL notice shows under Campus Life', () => {
  const feed = [notice('legacy', 'GENERAL', '01', 'ACADEMIC')];
  assert.equal(tabs.latestForTab(feed, 'ACADEMICS').length, 0);
  assert.equal(tabs.latestForTab(feed, 'CAMPUS_LIFE')[0].id, 'legacy');
});

test('Home filters before taking the 5 newest', () => {
  const batch = ['01', '02', '03', '04', '05', '06'].map((day) => notice(`b${day}`, 'BATCH', day));
  const general = ['10', '11', '12', '13', '14'].map((day) => notice(`g${day}`, 'GENERAL', day));
  const result = tabs.latestForTab([...batch, ...general], 'ACADEMICS');
  assert.deepEqual(result.map((item) => item.id), ['b06', 'b05', 'b04', 'b03', 'b02']);
});