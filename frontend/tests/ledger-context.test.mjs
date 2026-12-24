import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { randomBytes, randomUUID } from 'node:crypto';
import { SignJWT } from 'jose';

const require = createRequire(import.meta.url), ts = require('typescript');
const { NextRequest } = require('next/server');
const secret = randomBytes(64);
process.env.JWT_SECRET = secret.toString('base64');
process.env.BACKEND_URL = 'http://ledger-context.test';
const originalFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = originalFetch; });
function load(file) {
  const filename = path.resolve(file), mod = { exports:{} };
  const code = ts.transpileModule(readFileSync(filename,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText;
  new Function('require','module','exports',code)((name) => name === 'server-only' ? {} : name.startsWith('@/')
    ? load(path.resolve('src',name.slice(2))+'.ts') : name.startsWith('.') ? load(path.resolve(path.dirname(filename),name)+'.ts') : require(name),mod,mod.exports);
  return mod.exports;
}
async function token() { return new SignJWT({role:'ROLE_FACULTY_ADMIN'}).setProtectedHeader({alg:'HS512'}).setSubject('admin@example.test').setExpirationTime('5m').sign(secret); }
const facultyId=randomUUID(), batchId=randomUUID();
function request(jwt, suffix='') { return new NextRequest('https://campus.test/api/ledger/context'+suffix,{headers:{cookie:'campuscore_token='+jwt}}); }

test('faculty administrators receive live faculty and only batches returned by the authorized API',async()=>{
 const jwt=await token(); const calls=[];
 globalThis.fetch=async(url,init)=>{calls.push([String(url),init]);assert.equal(init.headers.Authorization,'Bearer '+jwt);assert.equal(init.headers.Cookie,undefined);return String(url).endsWith('/session')
  ? Response.json({displayName:'Ayesha Perera',role:'FACULTY_ADMIN',facultyId,facultyName:'Faculty of Computing',batchId:null,batchName:null})
  : Response.json([{id:batchId,name:'Software Engineering 2026',year:'2026',degreeId:randomUUID(),degreeName:'Software Engineering',facultyId:randomUUID()}]);};
 const route=load('src/app/api/ledger/context/route.ts'); const response=await route.GET(request(jwt,'?previewRole=SYSTEM_ADMIN'));
 assert.equal(response.status,200);assert.equal(response.headers.get('cache-control'),'no-store');
 assert.deepEqual(await response.json(),{displayName:'Ayesha Perera',role:'FACULTY_ADMIN',facultyId,facultyName:'Faculty of Computing',batches:[{id:batchId,name:'Software Engineering 2026',year:'2026',degreeName:'Software Engineering'}]});
 assert.equal(calls.length,2);assert(calls[1][0].endsWith('/batches'));
});

test('representatives must match their live session batch to the authorized batch list',async()=>{
 const jwt=await token();
 globalThis.fetch=async(url)=>String(url).endsWith('/session')
  ? Response.json({displayName:'Main Rep',role:'MAIN_REP',facultyId,facultyName:'Faculty of Computing',batchId,batchName:'Software Engineering 2026'})
  : Response.json([{id:batchId,name:'Software Engineering 2026',year:'2026',degreeName:'Software Engineering'}]);
 const response=await load('src/app/api/ledger/context/route.ts').GET(request(jwt));
 assert.equal(response.status,200);assert.equal((await response.json()).batches.length,1);
 globalThis.fetch=async(url)=>String(url).endsWith('/session')
  ? Response.json({displayName:'Main Rep',role:'MAIN_REP',facultyId,facultyName:'Faculty of Computing',batchId,batchName:'Software Engineering 2026'})
  : Response.json([{id:randomUUID(),name:'Other batch',year:'2026',degreeName:'Software Engineering'}]);
 const denied=await load('src/app/api/ledger/context/route.ts').GET(request(jwt));
 assert.equal(denied.status,403);
});

test('students receive only their live assigned batch and ignore client-supplied scope',async()=>{
 const jwt=await token();let calls=0;
 globalThis.fetch=async(url)=>{calls++;return String(url).endsWith('/session')
  ? Response.json({displayName:'Student',role:'STUDENT',facultyId,facultyName:'Faculty',batchId,batchName:'Software Engineering 2026'})
  : Response.json([{id:batchId,name:'Software Engineering 2026',year:'2026',degreeName:'Software Engineering'}]);};
 const response=await load('src/app/api/ledger/context/route.ts').GET(request(jwt,'?role=FACULTY_ADMIN&facultyId='+randomUUID()));
 assert.equal(response.status,200);assert.equal(calls,2);
 assert.deepEqual(await response.json(),{displayName:'Student',role:'STUDENT',facultyId,facultyName:'Faculty',batches:[{id:batchId,name:'Software Engineering 2026',year:'2026',degreeName:'Software Engineering'}]});
 globalThis.fetch=async(url)=>String(url).endsWith('/session')
  ? Response.json({displayName:'Student',role:'STUDENT',facultyId,facultyName:'Faculty',batchId:null,batchName:null})
  : Response.json([]);
 const missing=await load('src/app/api/ledger/context/route.ts').GET(request(jwt));
 assert.equal(missing.status,403);
});

test('system administrators cannot receive financial context',async()=>{
 const jwt=await token();let calls=0;
 globalThis.fetch=async()=>{calls++;return Response.json({displayName:'User',role:'SYSTEM_ADMIN',facultyId,facultyName:'Faculty',batchId:null,batchName:null});};
 const response=await load('src/app/api/ledger/context/route.ts').GET(request(jwt));
 assert.equal(response.status,403);assert.equal(calls,1);
});
