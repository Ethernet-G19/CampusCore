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
const contract = load('src/lib/notice-contract.ts');

const facultyId = randomUUID();
const base = {
  id: randomUUID(), title: 'Batch meeting', content: 'Be on time.', category: 'ACADEMIC',
  authorId: randomUUID(), authorName: 'Test Rep', createdAt: '2026-11-27T12:00:00Z',
};
const batchNotice = { ...base, audience: 'BATCH', facultyId, facultyName: 'Computing',
  degreeId: null, batchId: null, batchNumber: 'B24', poll: null };
const degreeId = randomUUID();
const batchId = randomUUID();
const degreeNotice = { ...base, audience: 'DEGREE_BATCH', facultyId, facultyName: 'Computing',
  degreeId, batchId, batchNumber: null };
const pollSummary = { pollId: randomUUID(), question: 'Who leads?', closesAt: '2026-12-01T10:00:00Z',
  closedAt: null, open: true };
const request = { title: 'Vote', content: 'Please vote', category: 'ACADEMIC', audience: 'BATCH', facultyId: null,
  poll: { question: ' Who leads? ', closesAt: '2026-12-01T10:00:00Z', options: [' A ', 'B'] } };

test('BATCH response is accepted and null extras are left out', () => {
  assert.deepEqual(contract.parseNoticeResponse(batchNotice), {
    ...base, audience: 'BATCH', facultyId, facultyName: 'Computing', batchNumber: 'B24' });
});

test('DEGREE_BATCH response is accepted', () => {
  assert.deepEqual(contract.parseNoticeResponse(degreeNotice), {
    ...base, audience: 'DEGREE_BATCH', facultyId, facultyName: 'Computing', degreeId, batchId });
});

test('inconsistent batch shapes are rejected', () => {
  assert.equal(contract.parseNoticeResponse({ ...batchNotice, batchNumber: null }), null);
  assert.equal(contract.parseNoticeResponse({ ...degreeNotice, degreeId: null }), null);
  assert.equal(contract.parseNoticeResponse({ ...degreeNotice, batchNumber: 'B24' }), null);
  assert.equal(contract.parseNoticeResponse({ ...base, audience: 'GENERAL', facultyId: null,
    facultyName: null, batchNumber: 'B24' }), null);
  assert.equal(contract.parseNoticeResponse({ ...batchNotice, audience: 'COHORT' }), null);
});

test('poll summary is kept, extra fields are stripped, bad summaries are rejected', () => {
  const parsed = contract.parseNoticeResponse({ ...batchNotice, poll: { ...pollSummary, voters: ['private'] } });
  assert.deepEqual(parsed.poll, pollSummary);
  assert.equal(contract.parseNoticeResponse({ ...batchNotice, poll: { ...pollSummary, open: 'yes' } }), null);
  assert.equal(contract.parseNoticeResponse({ ...batchNotice, poll: { ...pollSummary, pollId: 'x' } }), null);
});

test('one bad notice still rejects the whole list', () => {
  assert.equal(contract.parseNoticeList([batchNotice, { ...batchNotice, id: 'bad' }]), null);
  assert.equal(contract.parseNoticeList([batchNotice, degreeNotice]).length, 2);
});

test('request: BATCH with a poll is accepted and trimmed', () => {
  assert.deepEqual(contract.parseNoticeRequest(request), {
    title: 'Vote', content: 'Please vote', category: 'ACADEMIC', audience: 'BATCH', facultyId: null,
    poll: { question: 'Who leads?', closesAt: '2026-12-01T10:00:00Z', options: ['A', 'B'] } });
});

test('request: DEGREE_BATCH needs a degree and BATCH must not name one', () => {
  const noPoll = { ...request, poll: undefined };
  assert.equal(contract.parseNoticeRequest({ ...noPoll, audience: 'DEGREE_BATCH' }), null);
  assert.deepEqual(contract.parseNoticeRequest({ ...noPoll, audience: 'DEGREE_BATCH', degreeId }).degreeId, degreeId);
  assert.equal(contract.parseNoticeRequest({ ...noPoll, degreeId }), null);
});

test('request: batch notices cannot name a faculty or use CAMPUS_LIFE', () => {
  assert.equal(contract.parseNoticeRequest({ ...request, facultyId }), null);
  assert.equal(contract.parseNoticeRequest({ ...request, category: 'CAMPUS_LIFE' }), null);
});

test('request: bad polls are rejected before forwarding', () => {
  const withPoll = (poll) => contract.parseNoticeRequest({ ...request, poll });
  const ok = request.poll;
  assert.equal(withPoll({ ...ok, options: ['Only one'] }), null);
  assert.equal(withPoll({ ...ok, options: Array.from({ length: 11 }, (_, i) => `o${i}`) }), null);
  assert.equal(withPoll({ ...ok, options: ['Yes', 'yes'] }), null);
  assert.equal(withPoll({ ...ok, options: ['Yes', '  '] }), null);
  assert.equal(withPoll({ ...ok, question: '  ' }), null);
  assert.equal(withPoll({ ...ok, closesAt: 'tomorrow' }), null);
  assert.equal(withPoll({ ...ok, voters: [] }), null);
});