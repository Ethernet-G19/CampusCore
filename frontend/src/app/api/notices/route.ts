import { NextRequest, NextResponse } from 'next/server';
import { AUTH_COOKIE_NAME, verifyToken } from '@/lib/auth';
import { BACKEND_URL, PRIVATE_HEADERS } from '@/lib/session';
import { isNoticeCategory, parseNoticeList, parseNoticeRequest, parseNoticeResponse } from '@/lib/notice-contract';

export const dynamic = 'force-dynamic';

const safeMessages = new Set([
  'GENERAL notices must not specify a faculty.',
  'FACULTY notices require a faculty ID.',
  'Validation failed for one or more fields',
  'Malformed JSON request body',
  'Authenticated account was not found.',
  'Your role is read-only for notices.',
  'Only System Admins can publish GENERAL notices.',
  'Your account is not assigned to a faculty.',
  'You cannot publish notices outside your faculty.',
    'DEGREE_BATCH notices require a degree ID.',
  'Your cohort has no batch in this degree.',
  'Only Main Reps and Sub Reps can publish batch notices.',
  'Your account is not assigned to a batch.',
  'Your batch has no batch number yet. Ask an administrator to set it.',
  'More than one batch in this degree has your batch number; ask an administrator to fix it.',
]);
const safeDetails = new Set([
  'title: Title is required', 'title: Title must not exceed 255 characters',
  'content: Content is required', 'category: Category is required', 'audience: Audience is required',
]);

function errorResponse(status: number, message?: string, details?: string[]) {
  const defaults: Record<number, [string, string]> = {
    400: ['Bad Request', 'Invalid notice request'],
    401: ['Unauthorized', 'Please sign in again'],
    403: ['Forbidden', 'You are not allowed to perform this notice operation'],
    404: ['Not Found', 'The requested notice resource was not found'],
    409: ['Conflict', 'The notice could not be published because of a data conflict'],
    415: ['Unsupported Media Type', 'Use an application/json request body'],
    429: ['Too Many Requests', 'Too many requests; please try again later'],
  };
  const [error, fallback] = defaults[status] || ['Service Error', 'Noticeboard service unavailable'];
  return NextResponse.json({ status, error, message: message || fallback,
    ...(details?.length ? { details } : {}) }, { status, headers: PRIVATE_HEADERS });
}

function backendError(status: number, data: unknown) {
  // Spring errors can include implementation details. Only known public messages may cross this boundary.
  if (status >= 500 || !data || typeof data !== 'object') return errorResponse(status);
  const { message, details } = data as Record<string, unknown>;
  const knownMessage = typeof message === 'string' && (safeMessages.has(message)
    || (status === 404 && /^(Faculty|Degree) not found with ID: [0-9a-f-]{36}$/.test(message)));
  const publicDetails = Array.isArray(details) ? details.filter((item): item is string =>
    typeof item === 'string' && safeDetails.has(item)) : [];
  return errorResponse(status, knownMessage ? message : undefined, publicDetails);
}

async function proxy(request: NextRequest, method: 'GET' | 'POST') {
  if (method === 'POST') {
    // Next can normalize nextUrl's hostname to the listening address (e.g. localhost).
    // Host is the actual browser destination; do not trust client-supplied forwarded hosts.
    let destinationOrigin: string;
    try {
      destinationOrigin = new URL(`${request.nextUrl.protocol}//${request.headers.get('host') ?? request.nextUrl.host}`).origin;
    } catch { return errorResponse(403, 'A same-origin request is required'); }
    if (request.headers.get('origin') !== destinationOrigin || request.headers.get('sec-fetch-site') === 'cross-site') {
      return errorResponse(403, 'A same-origin request is required');
    }
  }
  const token = request.cookies.get(AUTH_COOKIE_NAME)?.value;
  if (!token || !await verifyToken(token)) return errorResponse(401);

  const url = new URL(`${BACKEND_URL.replace(/\/$/, '')}/api/v1/notices`);
  let body: string | undefined;
  if (method === 'GET') {
    const categories = request.nextUrl.searchParams.getAll('category');
    if (categories.length > 1 || (categories.length === 1 && !isNoticeCategory(categories[0]))) {
      return errorResponse(400, 'Category must be ACADEMIC or CAMPUS_LIFE');
    }
    if (categories.length) url.searchParams.set('category', categories[0]);
  } else {
    if (request.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json') {
      return errorResponse(415);
    }
    let input: unknown;
    try { input = await request.json(); } catch { return errorResponse(400, 'Invalid JSON request body'); }
    const notice = parseNoticeRequest(input);
    if (!notice) return errorResponse(400, 'Provide valid notice fields and the matching audience/faculty combination');
    body = JSON.stringify(notice);
  }

  try {
    const backend = await fetch(url.toString(), {
      method, cache: 'no-store', redirect: 'manual', signal: AbortSignal.timeout(15000),
      headers: { Accept: 'application/json', Authorization: `Bearer ${token}`,
        ...(method === 'POST' ? { 'Content-Type': 'application/json' } : {}) },
      ...(body !== undefined ? { body } : {}),
    });
    if (backend.status >= 300 && backend.status < 400) return errorResponse(502);
    const data: unknown = await backend.json().catch(() => null);
    if (!backend.ok) return backendError(backend.status, data);
    if (backend.status !== (method === 'GET' ? 200 : 201)) return errorResponse(502);
    const notice = method === 'GET' ? parseNoticeList(data) : parseNoticeResponse(data);
    if (notice === null) return errorResponse(502, 'Invalid Noticeboard response');
    return NextResponse.json(notice, { status: backend.status, headers: PRIVATE_HEADERS });
  } catch {
    return errorResponse(503);
  }
}

export async function GET(request: NextRequest) { return proxy(request, 'GET'); }
export async function POST(request: NextRequest) { return proxy(request, 'POST'); }
