// Run after booking-live with the same freshly prepared private cluster and fixture accounts.
import assert from 'node:assert/strict';
import { readFileSync, realpathSync } from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import ts from 'typescript';

const require = createRequire(import.meta.url);
const stateFile = realpathSync(process.env.T8B_LIVE_STATE_PATH);
const runtime = path.dirname(stateFile);
assert.equal(path.dirname(runtime), realpathSync('/tmp'));
assert.match(path.basename(runtime), /^campuscore-t8b-live-[a-z0-9_]+$/);
const state = JSON.parse(readFileSync(stateFile));
assert.equal(realpathSync(state.data), path.join(runtime, 'postgres-data'));
assert.equal(readFileSync(path.join(state.data, 't8b-disposable-live-database'), 'utf8'), state.applicationDatabase);
const origin = 'http://localhost:' + Number(state.frontendPort);
const { actors, facultyA } = JSON.parse(readFileSync(path.join(runtime, 'fixtures.json')));
const browser = await require(process.env.PLAYWRIGHT_MODULE || 'playwright-core').chromium.launch({
  executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH, headless: true,
});
try {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto(origin + '/auth/login');
  const login = await context.request.post(origin + '/api/auth/login', {
    data: { identifier: actors.facultyA.email, password: actors.facultyA.password },
  });
  assert.equal(login.status(), 200);
  // Load the actual service sources in one browser realm with the same shared state.
  const sources = {};
  function collect(id) {
    if (sources[id]) return;
    const source = readFileSync(path.join('src', id + '.ts'), 'utf8');
    const js = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS } }).outputText;
    sources[id] = js.replace(/require\("([^"]+)"\)/g, (_, target) => {
      const resolved = target.startsWith('@/') ? target.slice(2) : path.join(path.dirname(id), target);
      collect(resolved);
      return 'require(' + JSON.stringify(resolved) + ')';
    });
  }
  for (const service of ['noticeService','pollService','ledgerService','bookingService']) collect('services/' + service);
  await page.evaluate(sources => {
    const cache = {};
    function load(id) {
      if (!cache[id]) {
        cache[id] = {};
        new Function('exports','require','process', sources[id])(cache[id], load, { env: { NEXT_PUBLIC_API_URL: '/api/v1' } });
      }
      return cache[id];
    }
    window.clients = Object.fromEntries(['notice','poll','ledger','booking'].map(name => [name, load('services/' + name + 'Service')]));
  }, sources);
  const scope = { scope:'FACULTY', facultyId:facultyA.id };
  const pollId = await page.evaluate(async facultyId => {
    const notice = await window.clients.notice.createNotice({ title:'Combined review', content:'Integration test', category:'CAMPUS_LIFE',
      audience:'FACULTY', facultyId, poll:{ question:'Attend?', closesAt:new Date(Date.now()+86400000).toISOString(), options:['Yes','No'] } });
    return notice.poll.pollId;
  }, facultyA.id);
  await context.clearCookies({name:'campuscore_token'});
  const rejected = new Set();
  let renewals = 0;
  page.on('response', response => {
    const url = new URL(response.url());
    if (response.status() === 401) rejected.add(url.pathname);
    if (url.pathname === '/api/auth/refresh') renewals++;
  });
  await page.evaluate(async ({scope,pollId}) => {
    const {notice,poll,ledger,booking} = window.clients;
    await Promise.all([notice.getNotices(), poll.getPollResults(pollId), ledger.getLedgerSummary(scope), booking.getMyBookings()]);
  }, {scope,pollId});
  assert.equal(renewals,1);
  assert.equal(rejected.size,4);
  console.log('PASS four services recover with one refresh');
  const outcome = await page.evaluate(async ({scope,pollId}) => {
    const {poll,ledger} = window.clients;
    const before = await ledger.getLedgerSummary(scope);
    const entry = await ledger.createLedgerEntry({...scope, type:'INCOME', amount:'21.35', category:'Test', description:'Combined verification', transactionDate:new Date().toISOString().slice(0,10)});
    const added = await ledger.getLedgerSummary(scope);
    const reversals = await Promise.allSettled([1,2].map(() => ledger.reverseLedgerEntry(scope,entry,'Correction')));
    const after = await ledger.getLedgerSummary(scope);
    const options = (await poll.getPollResults(pollId)).options;
    const votes = await Promise.allSettled([1,2].map(() => poll.votePoll(pollId,options[0].id)));
    const statuses = rows => rows.map(row => row.status === 'fulfilled' ? 200 : row.reason.status).sort();
    return {before,added,after,reversals:statuses(reversals),votes:statuses(votes),count:(await poll.getPollResults(pollId)).totalVotes};
  }, {scope,pollId});
  assert.deepEqual(outcome.reversals,[200,409]);
  assert.equal(Math.round((Number(outcome.added.netBalance)-Number(outcome.before.netBalance))*100),2135);
  assert.equal(outcome.after.netBalance,outcome.before.netBalance);
  console.log('PASS ledger summary and duplicate reversal');
  assert.deepEqual(outcome.votes,[200,409]); assert.equal(outcome.count,1);
  console.log('PASS duplicate ballot and persisted poll results');
} finally { await browser.close(); }
