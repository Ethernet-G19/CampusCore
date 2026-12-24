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
const secret = randomBytes(64);
process.env.JWT_SECRET = secret.toString('base64');
process.env.BACKEND_URL = 'http://ledger-backend.test';
const oldFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = oldFetch; });
function loader() {
  const cache = new Map();
  function load(file) {
    const filename = path.resolve(file);
    if (cache.has(filename)) return cache.get(filename).exports;
    const module = { exports: {} }; cache.set(filename, module);
    const code = ts.transpileModule(readFileSync(filename, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText;
    new Function('require', 'module', 'exports', code)((name) => {
      if (name === 'server-only') return {};
      if (name.startsWith('@/')) return load(path.resolve('src', name.slice(2)) + '.ts');
      if (name.startsWith('.')) return load(path.resolve(path.dirname(filename), name) + '.ts');
      return require(name);
    }, module, module.exports);
    return module.exports;
  }
  return load;
}
async function token(exp = '5m') { return new SignJWT({role:'ROLE_FACULTY_ADMIN'}).setProtectedHeader({alg:'HS512'}).setSubject('actor@example.test').setExpirationTime(exp).sign(secret); }
const faculty = randomUUID(), id = randomUUID(), creator = randomUUID();
const query = `scope=FACULTY&facultyId=${faculty}`;
const entry = {id,scope:'FACULTY',facultyId:faculty,batchId:null,type:'INCOME',amount:'10.25',category:'Fees',description:'Payment',transactionDate:'2026-11-23',creatorId:creator,creatorName:'User',createdAt:'2026-11-23T00:00:00Z',reversesEntryId:null,hasReceipt:true,hasBeenReversed:false};
const input = {scope:'FACULTY',facultyId:faculty,batchId:null,type:'INCOME',amount:'10.25',category:'Fees',description:'Payment',transactionDate:'2026-11-23'};
function req(pathname, jwt, options = {}) { return new NextRequest(`https://campus.test${pathname}`, { ...options, headers: { ...(jwt ? {cookie:`campuscore_token=${jwt}`} : {}), ...(options.headers || {}) } }); }

test('listing forwards only server bearer and strips internal fields', async () => {
 const jwt = await token(); globalThis.fetch = async (url, init) => { assert.equal(String(url), `http://ledger-backend.test/api/v1/ledger?${query}&page=1&size=10`); assert.equal(init.headers.Authorization, `Bearer ${jwt}`); assert.equal(init.headers.Cookie, undefined); return Response.json({content:[{...entry,receiptStorageKey:'secret',accessToken:'secret'}],number:1,size:10,totalElements:1,totalPages:2}); };
 const response = await loader()('src/app/api/ledger/route.ts').GET(req(`/api/ledger?${query}&page=1&size=10`, jwt));
 assert.equal(response.status,200); assert.equal(response.headers.get('cache-control'),'no-store'); const data = await response.json(); assert.deepEqual(data.content,[entry]); assert(!JSON.stringify(data).includes('secret'));
});
test('listing accepts privacy-redacted Student rows without creator identity', async () => {
 const jwt=await token();const studentRow={...entry,scope:'BATCH',batchId:randomUUID(),category:'Batch transaction',description:'Transaction recorded for this batch.',creatorId:null,creatorName:null,hasReceipt:false};
 globalThis.fetch=async()=>Response.json({content:[studentRow],number:0,size:20,totalElements:1,totalPages:1});
 const response=await loader()('src/app/api/ledger/route.ts').GET(req(`/api/ledger?scope=BATCH&facultyId=${faculty}&batchId=${studentRow.batchId}&page=0&size=20`,jwt));
 assert.equal(response.status,200);assert.deepEqual((await response.json()).content,[studentRow]);
});
test('missing, expired, invalid scope and cross-origin fail before backend', async () => {
 globalThis.fetch = () => assert.fail('must not call backend'); const route = loader()('src/app/api/ledger/route.ts');
 assert.equal((await route.GET(req(`/api/ledger?${query}`, null))).status,401);
 assert.equal((await route.GET(req(`/api/ledger?${query}`, await token(1)))).status,401);
 assert.equal((await route.GET(req('/api/ledger?scope=FACULTY&facultyId=bad', await token()))).status,400);
 assert.equal((await route.POST(req('/api/ledger', await token(), {method:'POST',headers:{origin:'https://evil.test','content-type':'application/json'},body:JSON.stringify(input)}))).status,403);
});
test('multipart is rebuilt with JSON part and safe receipt name', async () => {
 const jwt = await token(); const form = new FormData(); form.append('entry',new Blob([JSON.stringify({...input,createdBy:'forged'})],{type:'application/json'}),'entry.json'); form.append('receipt',new Blob(['%PDF-1.7'],{type:'application/pdf'}),'private.pdf');
 globalThis.fetch = async (url, init) => { assert.equal(init.headers.Authorization, `Bearer ${jwt}`); assert.equal(init.headers['Content-Type'],undefined); assert(init.body instanceof FormData); assert.equal(JSON.parse(await init.body.get('entry').text()).createdBy,undefined); assert.equal(init.body.get('receipt').name,'receipt'); return Response.json({...entry,receiptStorageKey:'private'},{status:201}); };
 const result = await loader()('src/app/api/ledger/route.ts').POST(req('/api/ledger',jwt,{method:'POST',headers:{origin:'https://campus.test'},body:form})); assert.equal(result.status,201); assert.deepEqual(await result.json(),entry);
});
test('receipt remains binary and rejects invalid id', async () => {
 const jwt = await token(); const route = loader()('src/app/api/ledger/[entryId]/receipt/route.ts');
 globalThis.fetch = async () => new Response(new Uint8Array([0,255,42]), {headers:{'content-type':'application/octet-stream','content-disposition':'attachment; filename="secret-path"','set-cookie':'secret=1'}});
 const result = await route.GET(req(`/api/ledger/${id}/receipt?${query}`,jwt),{params:{entryId:id}});
 assert.deepEqual([...new Uint8Array(await result.arrayBuffer())],[0,255,42]); assert.equal(result.headers.get('content-disposition'),'attachment; filename="receipt"'); assert.equal(result.headers.get('set-cookie'),null);
 assert.equal((await route.GET(req(`/api/ledger/bad/receipt?${query}`,jwt),{params:{entryId:'bad'}})).status,400);
});
test('receipt accepts JSON errors and preserves a sanitized missing receipt 404', async () => {
  const jwt = await token();
  globalThis.fetch = async (_url, init) => {
    const accepted = init.headers.Accept.split(',').map(type => type.trim());
    if (!accepted.includes('application/json')) return new Response(null, { status: 500 });
    assert.ok(accepted.includes('application/octet-stream'));
    return Response.json({ message: 'private storage path' }, { status: 404 });
  };
  const response = await loader()('src/app/api/ledger/[entryId]/receipt/route.ts')
    .GET(req(`/api/ledger/${id}/receipt?${query}`, jwt), { params: { entryId: id } });
  assert.equal(response.status, 404);
  assert.equal((await response.json()).message, 'Ledger resource not found');
});

test('backend validation is allowlisted and internal errors are hidden', async () => {
 const jwt = await token(); globalThis.fetch = async () => Response.json({message:'private stacktrace',details:['amount: Amount must be positive','password: secret']},{status:400});
 const result = await loader()('src/app/api/ledger/route.ts').POST(req('/api/ledger',jwt,{method:'POST',headers:{origin:'https://campus.test','content-type':'application/json'},body:JSON.stringify(input)}));
 assert.equal(result.status,400); const body = await result.json(); assert.deepEqual(body.details,['amount: Amount must be positive']); assert(!JSON.stringify(body).includes('secret')); assert(!JSON.stringify(body).includes('stacktrace'));
});

test('summary and reversal use scoped URLs and sanitize responses', async () => {
 const jwt = await token(); const load = loader();
 globalThis.fetch = async (url, init) => {
   assert.equal(init.headers.Authorization, `Bearer ${jwt}`);
   if (String(url).includes('/summary')) { assert.equal(String(url), `http://ledger-backend.test/api/v1/ledger/summary?${query}`); return Response.json({totalIncome:'10.25',totalExpenses:'2.00',netBalance:'8.25',secret:'hidden'}); }
   assert.equal(String(url), `http://ledger-backend.test/api/v1/ledger/${id}/reverse?${query}`); assert.deepEqual(JSON.parse(init.body),{reason:'Correction'});
   return Response.json({...entry,type:'EXPENSE',reversesEntryId:id,receiptStorageKey:'hidden'},{status:201});
 };
 const summary = await load('src/app/api/ledger/summary/route.ts').GET(req(`/api/ledger/summary?${query}`,jwt));
 assert.deepEqual(await summary.json(),{totalIncome:'10.25',totalExpenses:'2.00',netBalance:'8.25'});
 const reverse = await load('src/app/api/ledger/[entryId]/reverse/route.ts').POST(req(`/api/ledger/${id}/reverse?${query}`,jwt,{method:'POST',headers:{origin:'https://campus.test','content-type':'application/json'},body:JSON.stringify({reason:'Correction'})}),{params:{entryId:id}});
 assert.equal(reverse.status,201); assert.equal((await reverse.json()).type,'EXPENSE');
});

test('receiptless multipart creates an entry through the backend JSON endpoint', async () => {
  const jwt = await token();
  const form = new FormData();
  form.append('entry', new Blob([JSON.stringify(input)], {type:'application/json'}), 'entry.json');
  const created = {...entry, hasReceipt:false};
  globalThis.fetch = async (url, init) => {
    assert.equal(String(url), 'http://ledger-backend.test/api/v1/ledger');
    assert.equal(init.method, 'POST');
    assert.equal(init.headers.Authorization, 'Bearer ' + jwt);
    assert.equal(init.headers['Content-Type'], 'application/json');
    assert.deepEqual(JSON.parse(init.body), input);
    return Response.json(created, {status:201});
  };
  const result = await loader()('src/app/api/ledger/route.ts').POST(req('/api/ledger', jwt, {
    method:'POST', headers:{origin:'https://campus.test'}, body:form
  }));
  assert.equal(result.status, 201);
  assert.deepEqual(await result.json(), created);
});

test('multipart without receipt forwards JSON and backend failure is sanitized', async () => {
 const jwt = await token(); const form = new FormData(); form.append('entry',new Blob([JSON.stringify(input)],{type:'application/json'}),'entry.json');
 globalThis.fetch = async (_url, init) => { assert.equal(init.headers['Content-Type'],'application/json'); assert.deepEqual(JSON.parse(init.body),input); return Response.json({message:'internal filesystem path'}, {status:500}); };
 const result = await loader()('src/app/api/ledger/route.ts').POST(req('/api/ledger',jwt,{method:'POST',headers:{origin:'https://campus.test'},body:form}));
 assert.equal(result.status,502); assert(!(await result.text()).includes('filesystem'));
});
test('creation forwards validated decimal strings without numeric conversion', async () => {
 const jwt = await token(); const exact = {...input,amount:'999999999999.99'};
 globalThis.fetch = async (_url, options) => { assert.equal(JSON.parse(options.body).amount,'999999999999.99'); return Response.json(entry,{status:201}); };
 const result = await loader()('src/app/api/ledger/route.ts').POST(req('/api/ledger',jwt,{method:'POST',headers:{origin:'https://campus.test','content-type':'application/json'},body:JSON.stringify(exact)}));
 assert.equal(result.status,201);
});
