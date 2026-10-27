import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { BACKEND_URL, PRIVATE_HEADERS, REFRESH_COOKIE_NAME, clearSession } from '@/lib/session';

export async function POST() {
  const refreshToken = cookies().get(REFRESH_COOKIE_NAME)?.value;
  let revoked = true;
  if (refreshToken) {
    try {
      const backend = await fetch(`${BACKEND_URL}/api/v1/auth/logout`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, cache: 'no-store',
        body: JSON.stringify({ refreshToken }),
      });
      revoked = backend.ok;
    } catch { revoked = false; }
  }
  return clearSession(NextResponse.json({ success: revoked, redirectTo: '/auth/login',
    ...(!revoked ? { error: 'Signed out locally; server revocation could not be confirmed' } : {}) },
    { status: revoked ? 200 : 503, headers: PRIVATE_HEADERS }));
}
