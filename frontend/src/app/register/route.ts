import { NextRequest, NextResponse } from 'next/server';
import { POST as captureInvitation } from '../api/auth/invitation/route';
import { INVITATION_COOKIE_NAME } from '@/lib/auth';
import { PRIVATE_HEADERS } from '@/lib/session';

export async function GET(request: NextRequest) {
  const token = request.nextUrl.searchParams.get('token');
  const captured = await captureInvitation(new Request(request.url, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token }),
  }));
  const response = NextResponse.redirect(new URL('/auth/activate', request.url));
  const cookie = captured.cookies.get(INVITATION_COOKIE_NAME);
  if (cookie) response.cookies.set(cookie);
  Object.entries(PRIVATE_HEADERS).forEach(([key, value]) => response.headers.set(key, value));
  return response;
}
