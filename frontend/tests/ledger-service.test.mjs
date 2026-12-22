import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { randomUUID } from 'node:crypto';
const require = createRequire(import.meta.url), ts = require('typescript');
const originalFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = originalFetch; });
function modules() {
 const cache = new Map();
 function load(file) { const filename = path.resolve(file); if (cache.has(filename)) return cache.get(filename).exports;
  const mod = {exports:{}}; cache.set(filename, mod);
  const code = ts.transpileModule(readFileSync(filename,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText;
  new Function('require','module','exports',code)((name) => name.startsWith('@/') ? load(path.resolve('src',name.slice(2))+'.ts') : name.startsWith('.') ? load(path.resolve(path.dirname(filename),name)+'.ts') : require(name),mod,mod.exports); return mod.exports; }
 return load;
}
const facultyId = randomUUID(), batchId = randomUUID(), id = randomUUID();
const selection = {scope:'BATCH',facultyId,batchId};
const entry = {id,scope:'BATCH',facultyId,batchId,type:'INCOME',amount:'1234.50',category:'Fees',description:'Payment',transactionDate:'2026-11-01',creatorId:randomUUID(),creatorName:'User',createdAt:'2026-11-01T00:00:00Z',reversesEntryId:null,hasReceipt:true,hasBeenReversed:false};

test('listing sends scope, filters and page to same-origin proxy and parses values', async () => {
 const service = modules()('src/services/ledgerService.ts');
 globalThis.fetch = async (url, options) => { assert.equal(url,`/api/ledger?scope=BATCH&facultyId=${facultyId}&batchId=${batchId}&page=2&size=20&type=INCOME&category=Fees&startDate=2026-01-01&endDate=2026-12-31`); assert.equal(options.credentials,'same-origin'); return Response.json({content:[entry],number:2,size:20,totalElements:41,totalPages:3}); };
 const result = await service.getLedgerEntries(selection,{type:'INCOME',category:' Fees ',startDate:'2026-01-01',endDate:'2026-12-31',page:2,size:20});
 assert.equal(result.content[0].amount,'1,234.50'); assert.equal(result.number,2); assert.equal(result.totalPages,3);
 assert.equal(result.content[0].hasBeenReversed,false);
});
test('summary formats decimal text without calculating and rejects unsafe values', async () => {
 const service = modules()('src/services/ledgerService.ts');
 globalThis.fetch = async () => Response.json({totalIncome:'1234.50',totalExpenses:'0.00',netBalance:'-20.01'});
 assert.deepEqual(await service.getLedgerSummary(selection),{totalIncome:'1,234.50',totalExpenses:'0.00',netBalance:'-20.01'});
 assert.equal(service.formatMoney('999999999999.99'),'999,999,999,999.99'); assert.equal(service.formatMoney('1000000000000.01'),null);
 assert.equal(service.formatMoney('1000000000000.01',true),'1,000,000,000,000.01');
 assert.equal(service.formatMoney('-0.05',true),'-0.05');
 globalThis.fetch = async () => Response.json({totalIncome:'1000000000000000.05',totalExpenses:'0.00',netBalance:'1000000000000000.05'});
 assert.equal((await service.getLedgerSummary(selection)).totalIncome,'1,000,000,000,000,000.05');
 globalThis.fetch = async () => Response.json({totalIncome:1e15,totalExpenses:'0.00',netBalance:'1e15'});
 await assert.rejects(service.getLedgerSummary(selection),{status:502});
});
test('401 triggers a single refresh and retry while 403 is not retried', async () => {
 const service = modules()('src/services/ledgerService.ts'); let calls=0, refreshes=0;
 globalThis.fetch = async url => { if (url === '/api/auth/refresh') { refreshes++; return Response.json({ok:true}); } calls++; return calls === 1 ? Response.json({}, {status:401}) : Response.json({totalIncome:'1.00',totalExpenses:'0.00',netBalance:'1.00'}); };
 await service.getLedgerSummary(selection); assert.equal(calls,2); assert.equal(refreshes,1);
 globalThis.fetch = async url => { assert.notEqual(url,'/api/auth/refresh'); return Response.json({message:'private details'}, {status:403}); };
 await assert.rejects(service.getLedgerSummary(selection), error => error.status === 403 && !error.message.includes('private'));
});
test('missing scope and malformed responses fail safely', async () => {
 const service = modules()('src/services/ledgerService.ts'); globalThis.fetch = () => assert.fail('invalid selection should not fetch');
 await assert.rejects(service.getLedgerSummary({scope:'BATCH',facultyId}),{status:400});
 globalThis.fetch = async () => Response.json({content:[{...entry,amount:'bad'}],number:0,size:20,totalElements:1,totalPages:1});
 await assert.rejects(service.getLedgerEntries(selection,{page:0,size:20}),{status:502});
});
test('abort propagates to requests and prevents retries', async () => {
 const service = modules()('src/services/ledgerService.ts'); const controller = new AbortController(); controller.abort();
 globalThis.fetch = async (_url, opts) => { assert.equal(opts.signal,controller.signal); throw new DOMException('Aborted','AbortError'); };
 await assert.rejects(service.getLedgerSummary(selection,controller.signal),{name:'AbortError'});
});

test('entry creation keeps decimal strings and uses same-origin JSON', async () => {
 const service = modules()('src/services/ledgerService.ts');
 const input = {...selection,type:'INCOME',amount:'999999999999.99',category:' Fees ',description:' Payment ',transactionDate:'2026-11-01'};
 globalThis.fetch = async (url, options) => { assert.equal(url,'/api/ledger'); assert.equal(options.method,'POST'); assert.equal(options.credentials,'same-origin'); const body = JSON.parse(options.body); assert.equal(body.amount,'999999999999.99'); assert.equal(body.batchId,batchId); return Response.json({id},{status:201}); };
 assert.equal(await service.createLedgerEntry(input),id);
});
test('multipart creation and reversal send correct parts and scope', async () => {
 const service = modules()('src/services/ledgerService.ts');
 const file = new File(['%PDF-1.7'],'private.pdf',{type:'application/pdf'});
 const input = {...selection,type:'EXPENSE',amount:'0.01',category:'Fees',description:'Payment',transactionDate:'2026-11-01'};
 globalThis.fetch = async (url, options) => { if (url === '/api/ledger') { assert(options.body instanceof FormData); assert.equal(options.headers,undefined); assert.equal(JSON.parse(await options.body.get('entry').text()).amount,'0.01'); assert.equal(options.body.get('receipt').name,'private.pdf'); }
 else { assert.equal(url,`/api/ledger/${id}/reverse?scope=BATCH&facultyId=${facultyId}&batchId=${batchId}`); assert.deepEqual(JSON.parse(options.body),{reason:'Correction'}); }
 return Response.json({id},{status:201}); };
 await service.createLedgerEntry(input,file); await service.reverseLedgerEntry(selection,id,' Correction ');
});
test('creation validation and failures do not fabricate success', async () => {
 const service = modules()('src/services/ledgerService.ts');
 const input = {...selection,type:'INCOME',amount:'0.001',category:'Fees',description:'Payment',transactionDate:'2026-11-01'};
 globalThis.fetch = () => assert.fail('invalid requests must not be sent');
 await assert.rejects(service.createLedgerEntry(input),{status:400});
 await assert.rejects(service.createLedgerEntry({...input,amount:'0'}),{status:400});
 await assert.rejects(service.createLedgerEntry({...input,amount:'1',transactionDate:'2026-02-30'}),{status:400});
 await assert.rejects(service.createLedgerEntry({...input,amount:'1'},new File(['x'],'bad.exe',{type:'application/octet-stream'})),{status:400});
 globalThis.fetch = async () => Response.json({message:'secret'}, {status:403});
 await assert.rejects(service.createLedgerEntry({...input,amount:'1'}),error => error.status===403 && !error.message.includes('secret'));
});
test('a 413 response tells the user the exact receipt limit', async () => {
 const service = modules()('src/services/ledgerService.ts');
 const input = {...selection,type:'INCOME',amount:'1.00',category:'Fees',description:'Payment',transactionDate:'2026-11-01'};
 globalThis.fetch = async () => Response.json({status:413,error:'Upload is too large',message:'Receipt exceeds the 10 MiB file size limit.'},{status:413});
 await assert.rejects(service.createLedgerEntry(input),error=>error.status===413&&error.message==='Receipt exceeds the 10 MiB file size limit.');
});
test('receipt checks binary signatures and rejects disguised content', async () => {
 const service = modules()('src/services/ledgerService.ts');
 globalThis.fetch = async url => { assert.equal(url,`/api/ledger/${id}/receipt?scope=BATCH&facultyId=${facultyId}&batchId=${batchId}`); return new Response(new Uint8Array([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a])); };
 assert.equal((await service.fetchLedgerReceipt(selection,id)).type,'image/png');
 globalThis.fetch = async () => new Response('not a valid receipt');
 await assert.rejects(service.fetchLedgerReceipt(selection,id),{status:415});
});
