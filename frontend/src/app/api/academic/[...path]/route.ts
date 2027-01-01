import { NextRequest, NextResponse } from 'next/server';
import { AUTH_COOKIE_NAME, verifyToken } from '@/lib/auth';
import { BACKEND_URL, PRIVATE_HEADERS } from '@/lib/session';

export const dynamic = 'force-dynamic';
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
type Entity = 'faculties' | 'degrees' | 'batches';
function failure(status: number, message: string) {
  return NextResponse.json({ status, error: 'Academic Request Failed', message }, { status, headers: PRIVATE_HEADERS });
}
function entityName(value: string): value is Entity { return ['faculties', 'degrees', 'batches'].includes(value); }
function parseEntity(input: unknown, entity: Entity) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return null;
  const value = input as Record<string, unknown>;
  if (typeof value.id !== 'string' || !uuid.test(value.id) || typeof value.name !== 'string') return null;
  const result: Record<string, string | null> = { id: value.id, name: value.name };
  if (entity === 'degrees') {
    if (typeof value.facultyId !== 'string' || !uuid.test(value.facultyId) || typeof value.facultyName !== 'string') return null;
    Object.assign(result, { facultyId: value.facultyId, facultyName: value.facultyName });
  }
  if (entity === 'batches') {
    if (typeof value.degreeId !== 'string' || !uuid.test(value.degreeId) || typeof value.degreeName !== 'string'
        || typeof value.year !== 'string' || !/^\d{4}$/.test(value.year)
        || !Object.hasOwn(value, 'batchNumber')
        || (value.batchNumber !== null && (typeof value.batchNumber !== 'string' || !/^B\d{1,6}$/.test(value.batchNumber)))) return null;
    Object.assign(result, { degreeId: value.degreeId, degreeName: value.degreeName, year: value.year,
      batchNumber: value.batchNumber });
  }
  return result;
}
async function proxy(request: NextRequest, segments: string[]) {
  const [entity, id, child] = segments;
  const method = request.method;
  if (!entityName(entity) || segments.length > 3 || (id !== undefined && !uuid.test(id))) return failure(404, 'Unknown academic endpoint');
  const relation = segments.length === 3 && ((entity === 'faculties' && child === 'degrees') || (entity === 'degrees' && child === 'batches'));
  if (segments.length === 3 && !relation) return failure(404, 'Unknown academic endpoint');
  if ((relation && method !== 'GET') || (method === 'POST' && id) || (['PUT', 'DELETE'].includes(method) && !id)
      || !['GET', 'POST', 'PUT', 'DELETE'].includes(method)) return failure(405, 'Method not allowed');
  if (method !== 'GET') {
    let origin: string;
    try { origin = new URL(`${request.nextUrl.protocol}//${request.headers.get('host') || request.nextUrl.host}`).origin; }
    catch { return failure(403, 'A same-origin request is required'); }
    if (request.headers.get('origin') !== origin || request.headers.get('sec-fetch-site') === 'cross-site') return failure(403, 'A same-origin request is required');
  }
  const token = request.cookies.get(AUTH_COOKIE_NAME)?.value;
  if (!token || !await verifyToken(token)) return failure(401, 'Please sign in again');
  const url = new URL(`${BACKEND_URL.replace(/\/$/, '')}/api/v1/${segments.join('/')}`);
  const filter = !id && method === 'GET' ? entity === 'degrees' ? 'facultyId' : entity === 'batches' ? 'degreeId' : null : null;
  for (const key of Array.from(request.nextUrl.searchParams.keys())) {
    const values = request.nextUrl.searchParams.getAll(key);
    if (key !== filter || values.length !== 1 || !uuid.test(values[0])) return failure(400, 'Invalid academic filter');
    url.searchParams.set(key, values[0]);
  }
  let body: string | undefined;
  if (method === 'POST' || method === 'PUT') {
    if (request.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json') return failure(415, 'Use an application/json request body');
    let input;
    try { input = await request.json(); } catch { return failure(400, 'Invalid JSON request body'); }
    if (!input || typeof input !== 'object' || Array.isArray(input)) return failure(400, 'Invalid academic payload');
    const allowed = entity === 'faculties' ? ['name'] : entity === 'degrees' ? ['name', 'facultyId'] : ['name', 'year', 'degreeId', 'batchNumber'];
    if (Object.keys(input).some(key => !allowed.includes(key)) || typeof input.name !== 'string' || !input.name.trim()
        || input.name.trim().length > (entity === 'batches' ? 100 : 150)) return failure(400, 'Provide a valid academic name and expected fields');
    if (entity === 'degrees' && (typeof input.facultyId !== 'string' || !uuid.test(input.facultyId))) return failure(400, 'Select a valid parent faculty');
    if (entity === 'batches' && (typeof input.degreeId !== 'string' || !uuid.test(input.degreeId) || typeof input.year !== 'string' || !/^\d{4}$/.test(input.year))) return failure(400, 'Provide a valid parent degree and four-digit year');
    // Spring owns string rules (trim, blank, pattern). JavaScript and Java trim differently, so only check the type here.
    if (entity === 'batches' && Object.hasOwn(input, 'batchNumber')
        && input.batchNumber !== null && typeof input.batchNumber !== 'string') {
      return failure(400, 'Provide a valid batch number');
    }
    body = JSON.stringify({ ...input, name: input.name.trim() });
  }
  try {
    const backend = await fetch(url.toString(), { method, body, cache: 'no-store', redirect: 'manual', signal: AbortSignal.timeout(15000),
      headers: { Accept: 'application/json', Authorization: `Bearer ${token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) } });
    if (backend.status >= 300 && backend.status < 400) return failure(502, 'Invalid academic service response');
    if (!backend.ok) {
      const messages: Record<number, string> = { 400: 'Invalid academic data', 401: 'Please sign in again',
        403: 'You do not have permission for this operation', 404: 'Academic record not found',
        409: 'This change conflicts with existing records. Check duplicate names and linked degrees or batches.' };
      return failure(backend.status >= 500 ? 502 : backend.status, messages[backend.status] || 'Academic request failed');
    }
    if (method === 'DELETE') return backend.status === 204 ? new NextResponse(null, { status: 204, headers: PRIVATE_HEADERS }) : failure(502, 'Invalid academic service response');
    if (backend.status !== (method === 'POST' ? 201 : 200)) return failure(502, 'Invalid academic service response');
    const data: unknown = await backend.json().catch(() => null);
    const responseEntity = relation ? child as Entity : entity;
    const list = method === 'GET' && (!id || relation);
    const parsed = list ? Array.isArray(data) ? data.map(item => parseEntity(item, responseEntity)) : null : parseEntity(data, responseEntity);
    if (parsed === null || (Array.isArray(parsed) && parsed.some(item => item === null))) return failure(502, 'Invalid academic service response');
    return NextResponse.json(parsed, { status: backend.status, headers: PRIVATE_HEADERS });
  } catch { return failure(503, 'Academic service unavailable. Please retry.'); }
}
type Context = { params: { path: string[] } };
export async function GET(request: NextRequest, context: Context) { return proxy(request, context.params.path); }
export async function POST(request: NextRequest, context: Context) { return proxy(request, context.params.path); }
export async function PUT(request: NextRequest, context: Context) { return proxy(request, context.params.path); }
export async function DELETE(request: NextRequest, context: Context) { return proxy(request, context.params.path); }
