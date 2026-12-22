import 'server-only';
import { NextRequest, NextResponse } from 'next/server';
import { AUTH_COOKIE_NAME, verifyToken } from '@/lib/auth';
import { BACKEND_URL, PRIVATE_HEADERS } from '@/lib/session';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_BODY = 11 * 1024 * 1024;
const object = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isUuid = (v: unknown): v is string => typeof v === 'string' && uuid.test(v);
const date = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v + 'T00:00:00Z')) && new Date(v + 'T00:00:00Z').toISOString().slice(0, 10) === v;
const scopes = ['FACULTY', 'BATCH'];
const types = ['INCOME', 'EXPENSE'];
const statusMessages: Record<number, string> = {400:'Invalid ledger request',401:'Please sign in again',403:'You are not allowed to access this ledger',404:'Ledger resource not found',409:'The ledger operation could not be completed',413:'Upload is too large',415:'Unsupported content type',429:'Too many requests',502:'Ledger service returned an invalid response',503:'Ledger service unavailable'};
const safeDetails = new Set(['scope: Scope is required', 'facultyId: Faculty ID is required', 'type: Transaction type is required', 'amount: Amount is required', 'amount: Amount must be positive', 'amount: Amount must have at most 12 integer digits and 2 decimal places', 'category: Category is required', 'category: Category must not exceed 100 characters', 'description: Description is required', 'transactionDate: Transaction date is required', 'reason: Reversal reason must not exceed 1000 characters']);
const safeMessages = new Set(['File content does not match its declared type.', 'Unsupported file type.', 'File exceeds the configured size limit.', 'Receipt exceeds the 10 MiB file size limit.', 'Receipt must not be empty.', 'Validation failed for one or more fields', 'Ledger entry has already been reversed.', 'A reversal cannot itself be reversed.', 'Provide a faculty and a batch only for batch scope.', 'Start date must not be after end date.']);
export function fail(status: number, message?: string, details?: string[]) {
  return NextResponse.json({ status, error: statusMessages[status] || 'Ledger service error', message: message || statusMessages[status] || 'Ledger service unavailable', ...(details?.length ? { details } : {}) }, { status, headers: PRIVATE_HEADERS });
}
function errorFromBackend(status: number, data: unknown) {
  const safeStatus = [400,401,403,404,409,413,415,429].includes(status) ? status : 502;
  if (!object(data)) return fail(safeStatus);
  const details = Array.isArray(data.details) ? data.details.filter((d): d is string => typeof d === 'string' && safeDetails.has(d)) : [];
  return fail(safeStatus, typeof data.message === 'string' && safeMessages.has(data.message) ? data.message : undefined, details);
}
function sameOrigin(req: NextRequest) {
  try { const origin = new URL(`${req.nextUrl.protocol}//${req.headers.get('host') ?? req.nextUrl.host}`).origin;
    return req.headers.get('origin') === origin && req.headers.get('sec-fetch-site') !== 'cross-site';
  } catch { return false; }
}
async function boundedBody(req: NextRequest, limit: number): Promise<Uint8Array> {
  const size = req.headers.get('content-length');
  if (size && (!/^\d+$/.test(size) || Number(size) > limit)) throw new RangeError('too large');
  if (!req.body) return new Uint8Array();
  const reader = req.body.getReader(); const parts: Uint8Array[] = []; let total = 0;
  try { while (true) { const chunk = await reader.read(); if (chunk.done) break; total += chunk.value.byteLength;
    if (total > limit) { await reader.cancel(); throw new RangeError('too large'); } parts.push(chunk.value); } }
  finally { reader.releaseLock(); }
  const all = new Uint8Array(total); let offset = 0; for (const part of parts) { all.set(part, offset); offset += part.length; } return all;
}
function scopeValid(scope: unknown, faculty: unknown, batch: unknown) {
  return typeof scope === 'string' && scopes.includes(scope) && isUuid(faculty) && (scope === 'FACULTY' ? batch == null : isUuid(batch));
}
function entryInput(v: unknown) {
  if (!object(v) || !scopeValid(v.scope, v.facultyId, v.batchId ?? null) || typeof v.type !== 'string' || !types.includes(v.type)
      || typeof v.amount !== 'string'
      || !/^(?:0|[1-9]\d{0,11})(?:\.\d{1,2})?$/.test(v.amount) || !/[1-9]/.test(v.amount)
      || typeof v.category !== 'string' || !v.category.trim() || v.category.length > 100
      || typeof v.description !== 'string' || !v.description.trim() || v.description.length > 10000 || !date(v.transactionDate)) return null;
  return { scope: v.scope, facultyId: v.facultyId, batchId: v.batchId ?? null, type: v.type, amount: v.amount, category: v.category, description: v.description, transactionDate: v.transactionDate };
}
function responseEntry(v: unknown) {
  if (!object(v) || !isUuid(v.id) || !scopeValid(v.scope, v.facultyId, v.batchId) || typeof v.type !== 'string' || !types.includes(v.type)
      || typeof v.amount !== 'string' || !/^-?\d{1,12}(?:\.\d{1,2})?$/.test(v.amount) || typeof v.category !== 'string' || typeof v.description !== 'string'
      || !date(v.transactionDate) || !(v.creatorId === null || isUuid(v.creatorId))
      || !(v.creatorName === null || typeof v.creatorName === 'string') || typeof v.createdAt !== 'string'
      || Number.isNaN(Date.parse(v.createdAt)) || !(v.reversesEntryId === null || isUuid(v.reversesEntryId))
      || typeof v.hasReceipt !== 'boolean' || typeof v.hasBeenReversed !== 'boolean') return null;
  return { id:v.id, scope:v.scope, facultyId:v.facultyId, batchId:v.batchId, type:v.type, amount:v.amount, category:v.category, description:v.description, transactionDate:v.transactionDate, creatorId:v.creatorId, creatorName:v.creatorName, createdAt:v.createdAt, reversesEntryId:v.reversesEntryId, hasReceipt:v.hasReceipt, hasBeenReversed:v.hasBeenReversed };
}
function responseData(kind: Kind, data: unknown): unknown | null {
  if (kind === 'create' || kind === 'reverse') return responseEntry(data);
  if (kind === 'summary') {
    const decimal = (value: unknown) => typeof value === 'string' && value.length <= 10002 && /^-?\d{1,10000}(?:\.\d{1,2})?$/.test(value);
    if (!object(data) || !['totalIncome','totalExpenses','netBalance'].every(k => decimal(data[k]))) return null;
    return { totalIncome: data.totalIncome, totalExpenses: data.totalExpenses, netBalance: data.netBalance };
  }
  if (!object(data) || !Array.isArray(data.content) || !Number.isSafeInteger(data.number) || !Number.isSafeInteger(data.size)
      || !Number.isSafeInteger(data.totalElements) || !Number.isSafeInteger(data.totalPages) || (data.number as number) < 0 || (data.size as number) < 1 || (data.totalElements as number) < 0 || (data.totalPages as number) < 0) return null;
  const entries = data.content.map(responseEntry); if (entries.some(e => e === null)) return null;
  return { content: entries, number: data.number, size: data.size, totalElements: data.totalElements, totalPages: data.totalPages };
}
type Kind = 'list' | 'summary' | 'create' | 'reverse' | 'receipt';
export async function ledgerProxy(req: NextRequest, kind: Kind, id?: string) {
  const write = kind === 'create' || kind === 'reverse';
  if (write && !sameOrigin(req)) return fail(403, 'A same-origin request is required');
  const token = req.cookies.get(AUTH_COOKIE_NAME)?.value;
  if (!token || !await verifyToken(token)) return fail(401);
  if ((kind === 'reverse' || kind === 'receipt') && !isUuid(id)) return fail(400, 'Invalid entry ID');
  const allowed = kind === 'list' ? ['scope','facultyId','batchId','type','category','startDate','endDate','page','size'] : kind === 'create' ? [] : ['scope','facultyId','batchId'];
  const query = req.nextUrl.searchParams;
  for (const key of Array.from(query.keys())) if (!allowed.includes(key) || query.getAll(key).length !== 1) return fail(400, 'Invalid query parameters');
  if (kind !== 'create' && !scopeValid(query.get('scope'), query.get('facultyId'), query.get('batchId'))) return fail(400, 'Invalid ledger scope');
  if (kind === 'list') {
    if ((query.has('type') && !types.includes(query.get('type')!)) || (query.has('category') && (!query.get('category')!.trim() || query.get('category')!.length > 100))
        || (query.has('startDate') && !date(query.get('startDate'))) || (query.has('endDate') && !date(query.get('endDate')))
        || (query.has('startDate') && query.has('endDate') && query.get('startDate')! > query.get('endDate')!)
        || (query.has('page') && (!/^\d{1,7}$/.test(query.get('page')!) || Number(query.get('page')) > 1000000))
        || (query.has('size') && (!/^\d{1,3}$/.test(query.get('size')!) || Number(query.get('size')) < 1 || Number(query.get('size')) > 100))) return fail(400, 'Invalid ledger filters');
  }
  let body: string | FormData | undefined;
  let json = false;
  if (write) {
    const contentType = req.headers.get('content-type') || '';
    try {
      const raw = await boundedBody(req, kind === 'create' && contentType.toLowerCase().startsWith('multipart/form-data;') ? MAX_BODY : 32768);
      if (kind === 'create' && contentType.toLowerCase().startsWith('multipart/form-data;')) {
        const form = await new Request('http://localhost', { method:'POST', headers:{'Content-Type':contentType}, body:new Blob([raw.buffer as ArrayBuffer]) }).formData();
        if (Array.from(form.keys()).some(k => k !== 'entry' && k !== 'receipt') || form.getAll('entry').length !== 1 || form.getAll('receipt').length > 1) return fail(400);
        const part = form.get('entry'); const entry = entryInput(JSON.parse(typeof part === 'string' ? part : part ? await part.text() : 'null'));
        if (!entry) return fail(400);
        const receipt = form.get('receipt');
        if (receipt === null) { body = JSON.stringify(entry); json = true; }
        else if (typeof receipt === 'string' || receipt.size === 0 || !['application/pdf','image/jpeg','image/png'].includes(receipt.type)) return fail(400, 'Invalid receipt');
        else if (receipt.size > 10 * 1024 * 1024) return fail(413, 'Receipt exceeds the 10 MiB file size limit.');
        else { const outbound = new FormData(); outbound.append('entry', new Blob([JSON.stringify(entry)], { type:'application/json' }), 'entry.json'); outbound.append('receipt', receipt, 'receipt'); body = outbound; }
      } else if (contentType.split(';')[0].trim().toLowerCase() === 'application/json') {
        const parsed: unknown = raw.length ? JSON.parse(new TextDecoder().decode(raw)) : null;
        if (kind === 'create') { const entry = entryInput(parsed); if (!entry) return fail(400); body = JSON.stringify(entry); }
        else { if (!object(parsed) || Object.keys(parsed).some(k => k !== 'reason') || (parsed.reason != null && (typeof parsed.reason !== 'string' || parsed.reason.length > 1000))) return fail(400); body = JSON.stringify({ reason: parsed.reason ?? null }); }
        json = true;
      } else if (kind === 'reverse' && raw.length === 0) { body = '{}'; json = true; }
      else return fail(415);
    } catch (error) { return fail(error instanceof RangeError ? 413 : 400, error instanceof RangeError ? 'Receipt exceeds the 10 MiB file size limit.' : undefined); }
  }
  const suffix = kind === 'summary' ? '/summary' : kind === 'reverse' ? `/${id}/reverse` : kind === 'receipt' ? `/${id}/receipt` : '';
  const url = new URL(`${BACKEND_URL.replace(/\/$/, '')}/api/v1/ledger${suffix}`); url.search = query.toString();
  try {
    const upstream = await fetch(url, { method: write ? 'POST' : 'GET', cache:'no-store', redirect:'manual', signal:AbortSignal.timeout(30000),
      headers: { Authorization:`Bearer ${token}`, Accept: kind === 'receipt' ? 'application/octet-stream, application/json' : 'application/json', ...(json ? {'Content-Type':'application/json'} : {}) }, ...(body !== undefined ? { body } : {}) });
    if (!upstream.ok) { const data: unknown = await upstream.json().catch(() => null); return errorFromBackend(upstream.status, data); }
    if (upstream.status !== (write ? 201 : 200)) return fail(502);
    if (kind === 'receipt') {
      if (!upstream.body || upstream.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/octet-stream') return fail(502);
      return new NextResponse(upstream.body, { status:200, headers:{...PRIVATE_HEADERS, 'Content-Type':'application/octet-stream', 'Content-Disposition':'attachment; filename="receipt"', 'X-Content-Type-Options':'nosniff'} });
    }
    const data: unknown = await upstream.json().catch(() => null); const safe = responseData(kind, data);
    if (safe === null) return fail(502);
    return NextResponse.json(safe, { status: upstream.status, headers: PRIVATE_HEADERS });
  } catch { return fail(503); }
}
