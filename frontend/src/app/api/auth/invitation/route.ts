import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { INVITATION_COOKIE_NAME } from '@/lib/auth';

export async function GET() {
  return NextResponse.json({ ready: Boolean(cookies().get(INVITATION_COOKIE_NAME)?.value) }, {
    headers: { 'Cache-Control': 'no-store' },
  });
}

export async function POST(request: Request) {
  try {
    const { token } = await request.json();
    if (typeof token !== 'string' || !token.trim() || token.length > 4096 || /[\s;\x00-\x1f\x7f]/.test(token)) {
      return NextResponse.json({ error: 'Invalid invitation token' }, { status: 400 });
    }
    // This is an unverified registration credential, never an authenticated session.
    // Redemption and the 48-hour single-use policy are enforced by the backend.
    const response = NextResponse.json({ ready: true });
    response.cookies.set(INVITATION_COOKIE_NAME, token, {
      httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax',
      path: '/api/auth', maxAge: 48 * 60 * 60,
    });
    return response;
  } catch {
    return NextResponse.json({ error: 'Invalid invitation request' }, { status: 400 });
  }
}
