import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
const require=createRequire(import.meta.url),ts=require('typescript'),original=globalThis.fetch;
afterEach(()=>{globalThis.fetch=original;delete globalThis[Symbol.for('campuscore.refresh-client.v1')];});
function clients(){
 const cache=new Map();function load(file){file=path.resolve(file);if(cache.has(file))return cache.get(file).exports;
 const m={exports:{}};cache.set(file,m);const code=ts.transpileModule(readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText;
 new Function('require','module','exports',code)(name=>name.startsWith('@/')?load('src/'+name.slice(2)+'.ts'):name.startsWith('.')?load(path.resolve(path.dirname(file),name)+'.ts'):require(name),m,m.exports);return m.exports;}
 return {booking:load('src/services/bookingService.ts'),notices:load('src/services/noticeService.ts'),refresh:load('src/services/refresh-client.ts')};
}
const ok=url=>Response.json(url.includes('/context')?{displayName:'Audit Student',role:'STUDENT',facultyId:null,facultyName:null,faculties:[]}:[]);
test('workspace identity, notice feed and booking requests share one secure renewal',async()=>{
 const {booking,notices}=clients();const seen=new Set();let renewals=0;
 globalThis.fetch=async(url,options)=>{assert.equal(options.credentials,'same-origin');assert.equal(options.cache,'no-store');assert.equal(options.headers?.Authorization,undefined);
 if(url==='/api/auth/refresh'){renewals++;await new Promise(r=>setTimeout(r,10));return Response.json({});}
 if(!seen.has(url)){seen.add(url);return Response.json({},{status:401});}return ok(url);};
 await Promise.all([notices.getNoticeContext(),notices.getNotices(),booking.getFacilities(),booking.getMyBookings()]);assert.equal(renewals,1);
});
test('late cross-service 401 reuses a completed renewal generation',async()=>{
 const {booking,notices}=clients();let renewals=0,calls=0,release;const late=new Promise(r=>release=r);
 globalThis.fetch=async url=>{if(url==='/api/auth/refresh'){renewals++;return Response.json({});}if(url.includes('/context'))return ++calls===1?late:ok(url);return renewals?ok(url):Response.json({},{status:401});};
 const a=notices.getNoticeContext();await booking.getFacilities();release(Response.json({},{status:401}));await a;assert.equal(renewals,1);
});
for(const status of [401,503])test(`failed ${status} renewal is shared without request replay`,async()=>{
 const {booking,notices}=clients();let renewals=0,calls=0;
 globalThis.fetch=async url=>{if(url==='/api/auth/refresh'){renewals++;await new Promise(r=>setTimeout(r,10));return Response.json({},{status});}calls++;return Response.json({},{status:401});};
 const result=await Promise.allSettled([notices.getNoticeContext(),booking.getFacilities()]);assert.ok(result.every(r=>r.status==='rejected'&&r.reason.status===status));assert.equal(renewals,1);assert.equal(calls,2);
});
for(const status of [400,403,409])test(`${status} never starts renewal or automatic replay`,async()=>{
 const {booking,notices}=clients();let calls=0;globalThis.fetch=async url=>{assert.notEqual(url,'/api/auth/refresh');calls++;return Response.json({},{status});};
 const result=await Promise.allSettled([notices.getNotices(),booking.getFacilities()]);assert.ok(result.every(r=>r.status==='rejected'&&r.reason.status===status));assert.equal(calls,2);
});
test('persistent 401 retries the original request only once',async()=>{
 const {refresh}=clients();let renewals=0,attempts=0;globalThis.fetch=async url=>{if(url==='/api/auth/refresh'){renewals++;return Response.json({});}attempts++;return Response.json({},{status:401});};
 assert.equal((await refresh.requestWithRefresh('/api/bookings/me',{method:'GET'})).status,401);assert.equal(renewals,1);assert.equal(attempts,2);
});
test('uncertain mutation failure never retries',async()=>{
 const {refresh}=clients();let calls=0;globalThis.fetch=async()=>{calls++;throw Error('Disconnected');};await assert.rejects(refresh.requestWithRefresh('/api/bookings',{method:'POST'}),e=>e.status===0);assert.equal(calls,1);
});
test('T6-compatible exports use the same coordinator',async()=>{
 const {refresh}=clients();let renewals=0;globalThis.fetch=async url=>{if(url==='/api/auth/refresh')renewals++;return Response.json({});};await Promise.all([refresh.refreshOnce(),refresh.refreshOnce()]);assert.equal(renewals,1);assert.equal((await refresh.send('/api/notices',{method:'GET'})).status,200);
});

test('separate client entry module instances share runtime renewal state',async()=>{
 const a=clients(),b=clients();let renewals=0;const seen=new Set();
 globalThis.fetch=async url=>{if(url==='/api/auth/refresh'){renewals++;await new Promise(r=>setTimeout(r,10));return Response.json({});}if(!seen.has(url)){seen.add(url);return Response.json({},{status:401});}return ok(url);};
 await Promise.all([a.notices.getNoticeContext(),b.booking.getFacilities()]);assert.equal(renewals,1);
});
