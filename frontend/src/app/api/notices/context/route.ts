import { NextRequest, NextResponse } from 'next/server';
import { AUTH_COOKIE_NAME, verifyToken } from '@/lib/auth';
import { BACKEND_URL, PRIVATE_HEADERS } from '@/lib/session';
import { parseNoticeFaculties, parseNoticeSession } from '@/lib/notice-context';
import type { NoticeFaculty } from '@/types/notice-context';

export const dynamic = 'force-dynamic';

function failure(status: number) {
  return NextResponse.json({ status, error: 'Noticeboard context unavailable',
    message: status === 401 ? 'Please sign in again' : 'Unable to load your publishing permissions. Please retry.' },
  { status, headers: PRIVATE_HEADERS });
}

export async function GET(request: NextRequest) {
  const token = request.cookies.get(AUTH_COOKIE_NAME)?.value;
  if (!token || !await verifyToken(token)) return failure(401);
  const options: RequestInit = { cache: 'no-store', redirect: 'manual', signal: AbortSignal.timeout(15000),
    headers: { Accept: 'application/json', Authorization: `Bearer ${token}` } };
  try {
    const response = await fetch(`${BACKEND_URL.replace(/\/$/, '')}/api/v1/session`, options);
    if (response.status !== 200) return failure([401, 403].includes(response.status) ? response.status : 502);
    const session = parseNoticeSession(await response.json());
    if (!session) return failure(502);
    // Use the live account role returned by Spring, rather than a potentially older JWT role.
    let faculties: NoticeFaculty[] = [];
    if (session.role === 'SYSTEM_ADMIN') {
      const facultyResponse = await fetch(`${BACKEND_URL.replace(/\/$/, '')}/api/v1/faculties`, options);
      if (facultyResponse.status !== 200) return failure([401, 403].includes(facultyResponse.status) ? facultyResponse.status : 502);
      const parsed = parseNoticeFaculties(await facultyResponse.json());
      if (!parsed) return failure(502);
      faculties = parsed;
    }
    return NextResponse.json({ ...session, faculties }, { headers: PRIVATE_HEADERS });
  } catch { return failure(503); }
}
