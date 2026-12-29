import { NextRequest, NextResponse } from 'next/server';
import { BACKEND_URL, PRIVATE_HEADERS, REFRESH_COOKIE_NAME, clearSession, sessionResponse } from './session';

// Spring serializes renewal and revocation across instances. Never cache credentials here.
export async function refreshSession(request: NextRequest, destination?: URL) {
  const fail = (status: number) => clearSession(destination
    ? NextResponse.redirect(new URL('/auth/login', request.url))
    : NextResponse.json({ error: 'Please sign in again' }, { status, headers: PRIVATE_HEADERS }));
  const refreshToken = request.cookies.get(REFRESH_COOKIE_NAME)?.value;
  if (!refreshToken) return fail(401);
  try {
    const backend = await fetch(`${BACKEND_URL}/api/v1/auth/refresh`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, cache: 'no-store',
      body: JSON.stringify({ refreshToken }),
    });
    if (!backend.ok) return fail(backend.status >= 500 ? 503 : 401);
    return await sessionResponse(await backend.json(), destination) || fail(401);
  } catch { return fail(503); }
}
