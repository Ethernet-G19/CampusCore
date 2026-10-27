import { NextResponse } from 'next/server';

const BACKEND_URL = process.env.BACKEND_URL || 'http://localhost:8080';

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { token, password, firstName, lastName } = body;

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

    return NextResponse.json({ success: true });

  } catch {
    return NextResponse.json({ error: 'Activation service unavailable' }, { status: 503 });
  }
}