import { NextRequest, NextResponse } from 'next/server';
import { AUTH_COOKIE_NAME, verifyToken } from '@/lib/auth';
import { BACKEND_URL, PRIVATE_HEADERS } from '@/lib/session';
import { parseNoticeDegrees } from '@/lib/notice-context';

export const dynamic = 'force-dynamic';

function failure(status: number) {
  return NextResponse.json({ status, error: 'Degree options unavailable',
    message: status === 401 ? 'Please sign in again' : 'Unable to load your degree options. Please retry.' },
  { status, headers: PRIVATE_HEADERS });
}

export async function GET(request: NextRequest) {
  const token = request.cookies.get(AUTH_COOKIE_NAME)?.value;
  if (!token || !await verifyToken(token)) return failure(401);
  try {
    const response = await fetch(`${BACKEND_URL.replace(/\/$/, '')}/api/v1/notices/degree-options`, {
      cache: 'no-store', redirect: 'manual', signal: AbortSignal.timeout(15000),
      headers: { Accept: 'application/json', Authorization: `Bearer ${token}` } });
    if (response.status !== 200) return failure([401, 403].includes(response.status) ? response.status : 502);
    const degrees = parseNoticeDegrees(await response.json());
    if (!degrees) return failure(502);
    return NextResponse.json(degrees, { headers: PRIVATE_HEADERS });
  } catch { return failure(503); }
}