import { NextRequest, NextResponse } from 'next/server';
import { AUTH_COOKIE_NAME, verifyToken } from '@/lib/auth';
import { BACKEND_URL, PRIVATE_HEADERS } from '@/lib/session';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Spring errors can include implementation details. Only these known public messages may cross this boundary.
const safeMessages = new Set([
  'Notice not found',
  'Only Main Reps and Sub Reps can delete notices.',
  'Reps can only delete batch notices.',
  'Authenticated account was not found.',
]);

function errorResponse(status: number, message?: string) {
  const defaults: Record<number, [string, string]> = {
    400: ['Bad Request', 'Invalid notice request'],
    401: ['Unauthorized', 'Please sign in again'],
    403: ['Forbidden', 'You are not allowed to delete this notice'],
    404: ['Not Found', 'Notice not found'],
  };
  const [error, fallback] = defaults[status] || ['Service Error', 'Noticeboard service unavailable'];
  return NextResponse.json({ status, error, message: message || fallback }, { status, headers: PRIVATE_HEADERS });
}

export async function noticeDeleteProxy(request: NextRequest, noticeId: string) {
  if (!uuid.test(noticeId)) return errorResponse(404);
  let destination: string;
  try {
    destination = new URL(`${request.nextUrl.protocol}//${request.headers.get('host') ?? request.nextUrl.host}`).origin;
  } catch { return errorResponse(403, 'A same-origin request is required'); }
  if (request.headers.get('origin') !== destination || request.headers.get('sec-fetch-site') === 'cross-site') {
    return errorResponse(403, 'A same-origin request is required');
  }
  const token = request.cookies.get(AUTH_COOKIE_NAME)?.value;
  if (!token || !await verifyToken(token)) return errorResponse(401);

  const url = `${BACKEND_URL.replace(/\/$/, '')}/api/v1/notices/${noticeId}`;
  try {
    const backend = await fetch(url, {
      method: 'DELETE', cache: 'no-store', redirect: 'manual', signal: AbortSignal.timeout(15000),
      headers: { Accept: 'application/json', Authorization: `Bearer ${token}` },
    });
    if (backend.status >= 300 && backend.status < 400) return errorResponse(502);
    if (backend.status === 204) return new NextResponse(null, { status: 204, headers: PRIVATE_HEADERS });
    if (backend.ok || backend.status >= 500) return errorResponse(backend.ok ? 502 : backend.status);
    const data: unknown = await backend.json().catch(() => null);
    const message = data && typeof data === 'object' ? (data as Record<string, unknown>).message : undefined;
    return errorResponse(backend.status, typeof message === 'string' && safeMessages.has(message) ? message : undefined);
  } catch {
    return errorResponse(503);
  }
}