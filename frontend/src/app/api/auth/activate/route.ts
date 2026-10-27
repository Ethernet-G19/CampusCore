import { cookies } from 'next/headers';
import { INVITATION_COOKIE_NAME } from '@/lib/auth';
import { NextResponse } from 'next/server';

const BACKEND_URL = process.env.BACKEND_URL || 'http://localhost:8080';

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { password, firstName, lastName } = body;
    const token = cookies().get(INVITATION_COOKIE_NAME)?.value;

    if (!token || !password || !firstName || !lastName) {
      return NextResponse.json({ error: 'All fields are required' }, { status: 400 });
    }

    const backendRes = await fetch(`${BACKEND_URL}/api/v1/auth/magic-link/redeem`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token, password, firstName, lastName }),
    });

    if (!backendRes.ok) {
      const status = backendRes.status;
      
      // Map backend validation or invalid token errors cleanly
      if (status === 400 || status === 401 || status === 403) {
        return NextResponse.json(
          { error: 'Invalid, expired, or previously used invitation' },
          { status: 400 }
        );
      }
      
      return NextResponse.json(
        { error: 'Activation failed on the server' }, 
        { status: status >= 500 ? 502 : 400 }
      );
    }

    const response = NextResponse.json({ success: true });
    response.cookies.set(INVITATION_COOKIE_NAME, '', { path: '/api/auth', maxAge: 0 });
    return response;

  } catch {
    return NextResponse.json({ error: 'Activation service unavailable' }, { status: 503 });
  }
}